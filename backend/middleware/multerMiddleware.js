
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { getUploadsRoot, ensureUploadSubdirs } = require("../utils/uploadsPath");
const {
  usesObjectStorage,
  persistMulterFile,
  relativeStoredPath,
} = require("../utils/storedFiles");
const { assertR2Ready } = require("../utils/objectStorage");
const {
  ACADEMIC_EXTENSIONS,
  MESSAGE_EXTENSIONS,
  PROFILE_EXTENSIONS,
  isVideoExtension,
  makeSafeFilename,
  evaluateOriginalFilename,
  MAX_PROXIED_UPLOAD_BYTES_VERCEL,
  MAX_PROXIED_UPLOAD_BYTES_LOCAL,
} = require("../utils/uploadAllowlist");
const { validateAcademicContent } = require("../utils/academicFileContent");
const {
  MAX_PROFILE_PICTURE_BYTES,
  isAllowedProfilePictureMime,
  makeSafeProfileFilename,
  validateProfilePictureBytes,
} = require("../utils/profilePictureValidation");

// Soft-init: must not throw on Vercel read-only filesystem at module load.
try {
  ensureUploadSubdirs();
} catch (_) {
  /* ensureUploadSubdirs already swallows FS errors; keep load resilient */
}

const ensureDir = (dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
};

const getUploadFolder = (req) => {
  const route = String(req.originalUrl || "").toLowerCase();
  if (route.includes("submit") || route.includes("submission")) return "submissions";
  if (route.includes("assignment")) return "assignments";
  if (route.includes("profile")) return "profilePictures";
  if (route.includes("message")) return "messages";
  if (route.includes("/ai/") || route.includes("evaluate-ai")) return "others";
  return "others";
};

const getUploadPath = (req) => {
  return path.join(getUploadsRoot(), getUploadFolder(req));
};

/** Ephemeral uploads stay in memory and are not written to R2. */
function isEphemeralUpload(req) {
  const route = String(req.originalUrl || "").toLowerCase();
  return (
    route.includes("/evaluate-ai") ||
    route.includes("/api/ai/chat") ||
    route.includes("/ai/chat")
  );
}

const diskStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    try {
      const uploadPath = getUploadPath(req);
      ensureDir(uploadPath);
      cb(null, uploadPath);
    } catch (error) {
      cb(error);
    }
  },

  filename: function (req, file, cb) {
    try {
      const folder = getUploadFolder(req);
      const finalName =
        folder === "profilePictures"
          ? makeSafeProfileFilename(file.originalname)
          : makeSafeFilename(file.originalname);
      const uploadPath = getUploadPath(req);
      ensureDir(uploadPath);
      cb(null, finalName);
    } catch (error) {
      cb(error);
    }
  },
});

/**
 * Memory + R2 put for durable routes when object storage is configured.
 * Ephemeral AI/reference uploads keep the buffer only (no R2 write).
 */
const r2AwareStorage = {
  _handleFile(req, file, cb) {
    const ephemeral = isEphemeralUpload(req);
    if (!ephemeral) {
      try {
        assertR2Ready();
      } catch (error) {
        return cb(error);
      }
    }

    const chunks = [];
    let size = 0;
    let settled = false;
    const isVercel = process.env.VERCEL === "1";
    const limit = ephemeral
      ? isVercel
        ? MAX_PROXIED_UPLOAD_BYTES_VERCEL
        : MAX_PROXIED_UPLOAD_BYTES_LOCAL
      : isVercel
        ? MAX_PROXIED_UPLOAD_BYTES_VERCEL
        : MAX_PROXIED_UPLOAD_BYTES_LOCAL;

    const settle = (err, info) => {
      if (settled) return;
      settled = true;
      if (err) return cb(err);
      return cb(null, info);
    };

    file.stream.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      const folderEarly = getUploadFolder(req);
      const effectiveLimit =
        folderEarly === "profilePictures"
          ? Math.min(limit, MAX_PROFILE_PICTURE_BYTES)
          : limit;
      if (size > effectiveLimit) {
        file.stream.destroy();
        settle(
          new Error(
            folderEarly === "profilePictures"
              ? "Profile picture must not exceed 5 MB."
              : "File size exceeds the limit."
          )
        );
        return;
      }
      chunks.push(chunk);
    });
    file.stream.on("error", (err) => settle(err));
    file.stream.on("end", async () => {
      if (settled) return;
      try {
        const buffer = Buffer.concat(chunks);
        const folder = getUploadFolder(req);
        const filename =
          folder === "profilePictures"
            ? makeSafeProfileFilename(file.originalname)
            : makeSafeFilename(file.originalname);

        if (folder === "profilePictures") {
          const picture = validateProfilePictureBytes(buffer, {
            originalname: file.originalname,
            mimetype: file.mimetype,
          });
          if (!picture.ok) {
            const pictureErr = new Error(picture.message);
            pictureErr.code = picture.code;
            pictureErr.statusCode = 400;
            return settle(pictureErr);
          }
        }

        if (folder === "assignments" || folder === "submissions") {
          if (!buffer.length) {
            const emptyErr = new Error("File is empty.");
            emptyErr.code = "UPLOAD_EMPTY";
            emptyErr.statusCode = 400;
            return settle(emptyErr);
          }
          const content = validateAcademicContent(
            file.originalname,
            buffer.subarray(0, 512)
          );
          if (!content.ok) {
            const contentErr = new Error(content.message);
            contentErr.code = content.code;
            contentErr.statusCode = 400;
            return settle(contentErr);
          }
        }

        if (ephemeral) {
          return settle(null, {
            destination: "",
            filename,
            path: "",
            buffer,
            size: buffer.length,
            storage: "memory",
          });
        }

        const stored = relativeStoredPath(folder, filename);
        await persistMulterFile(
          { filename, buffer, mimetype: file.mimetype },
          folder
        );
        return settle(null, {
          destination: "r2",
          filename,
          path: stored,
          size: buffer.length,
          storage: "r2",
          storedPath: stored,
          // Keep bytes for profileController's shared validator (path is an R2 key, not local FS).
          ...(folder === "profilePictures" ? { buffer } : {}),
        });
      } catch (error) {
        return settle(error);
      }
    });
  },

  _removeFile(req, file, cb) {
    cb(null);
  },
};

const isVercel = process.env.VERCEL === "1";

/** Pick R2 or disk per request so tests can toggle env without stale module state. */
const adaptiveStorage = {
  _handleFile(req, file, cb) {
    // Vercel always uses r2AwareStorage (ephemeral=memory; durable requires R2).
    // Local uses R2 when configured, otherwise classic disk under backend/uploads.
    if (process.env.VERCEL === "1" || usesObjectStorage()) {
      return r2AwareStorage._handleFile(req, file, cb);
    }
    return diskStorage._handleFile(req, file, cb);
  },
  _removeFile(req, file, cb) {
    if (process.env.VERCEL === "1" || usesObjectStorage()) {
      return r2AwareStorage._removeFile(req, file, cb);
    }
    return diskStorage._removeFile(req, file, cb);
  },
};

const upload = multer({
  // When R2 is configured (local or Vercel), durable proxied uploads go through R2.
  // Without R2, fall back to local disk (legacy / offline).
  storage: adaptiveStorage,

  limits: {
    // Proxied multipart only. 200 MB durable files use backend-authorized
    // presigned direct-to-R2 uploads (see /api/files/presign).
    fileSize: isVercel
      ? MAX_PROXIED_UPLOAD_BYTES_VERCEL
      : MAX_PROXIED_UPLOAD_BYTES_LOCAL,
  },

  fileFilter: (req, file, cb) => {
    const named = evaluateOriginalFilename(file.originalname);
    if (!named.ok) return cb(new Error(named.message));
    const folder = getUploadFolder(req);
    const ext = path.extname(named.basename).toLowerCase();
    const route = String(req.originalUrl || "").toLowerCase();

    if (folder === "profilePictures") {
      if (!PROFILE_EXTENSIONS.includes(ext)) {
        return cb(new Error("Only JPG, JPEG, PNG and WEBP files are allowed."));
      }
      if (!isAllowedProfilePictureMime(file.mimetype)) {
        return cb(new Error("Only JPG, JPEG, PNG and WEBP files are allowed."));
      }
      // Enforce 5 MB for profile pictures regardless of general proxied limits.
      const declared = Number(req.headers?.["content-length"] || 0);
      if (declared > MAX_PROFILE_PICTURE_BYTES + 256 * 1024) {
        return cb(new Error("Profile picture must not exceed 5 MB."));
      }
      return cb(null, true);
    }

    if (folder === "messages" || route.includes("/voice")) {
      if (MESSAGE_EXTENSIONS.includes(ext)) return cb(null, true);
      return cb(new Error("File type is not supported."));
    }

    // Academic + AI ephemeral: shared allowlist without the nine video containers.
    if (isVideoExtension(ext)) {
      return cb(new Error("File type is not supported."));
    }

    if (ACADEMIC_EXTENSIONS.includes(ext) || MESSAGE_EXTENSIONS.includes(ext)) {
      return cb(null, true);
    }

    return cb(new Error("File type is not supported."));
  },
});

module.exports = upload;
module.exports.isEphemeralUpload = isEphemeralUpload;
module.exports.r2AwareStorage = r2AwareStorage;
module.exports.makeSafeFilename = makeSafeFilename;
module.exports.getUploadFolder = getUploadFolder;
module.exports.adaptiveStorage = adaptiveStorage;
