/**
 * Profile picture validation for Student/Teacher uploads.
 * Enforces JPG/JPEG/PNG/WEBP, 5 MB max, MIME + magic-byte checks.
 */

const fs = require("fs");
const path = require("path");
const { extensionOf, makeSafeFilename } = require("./uploadAllowlist");

const MAX_PROFILE_PICTURE_BYTES = 5 * 1024 * 1024;
const PROFILE_PICTURE_EXTENSIONS = Object.freeze([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
]);
const PROFILE_PICTURE_MIME_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function startsWith(buffer, bytes) {
  if (!buffer || buffer.length < bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buffer[i] !== bytes[i]) return false;
  }
  return true;
}

function startsAscii(buffer, text) {
  return startsWith(buffer, Buffer.from(text, "ascii"));
}

function asciiAt(buffer, offset, text) {
  if (!buffer || buffer.length < offset + text.length) return false;
  return buffer.subarray(offset, offset + text.length).toString("ascii") === text;
}

function detectImageKind(buffer) {
  if (!buffer || !buffer.length) return null;
  if (startsWith(buffer, Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg";
  if (startsWith(buffer, Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "png";
  if (startsAscii(buffer, "RIFF") && asciiAt(buffer, 8, "WEBP")) return "webp";
  return null;
}

function mimeMatchesKind(mime, kind) {
  const type = String(mime || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (!PROFILE_PICTURE_MIME_TYPES.includes(type)) return false;
  if (kind === "jpeg") return type === "image/jpeg";
  if (kind === "png") return type === "image/png";
  if (kind === "webp") return type === "image/webp";
  return false;
}

function extensionMatchesKind(ext, kind) {
  const normalized = String(ext || "").toLowerCase();
  if (kind === "jpeg") return normalized === ".jpg" || normalized === ".jpeg";
  if (kind === "png") return normalized === ".png";
  if (kind === "webp") return normalized === ".webp";
  return false;
}

/**
 * Validate raw bytes + declared metadata for a profile picture.
 * @returns {{ ok: true, kind: string } | { ok: false, code: string, message: string }}
 */
function validateProfilePictureBytes(buffer, { originalname = "", mimetype = "" } = {}) {
  if (!buffer || !buffer.length) {
    return {
      ok: false,
      code: "PROFILE_PICTURE_EMPTY",
      message: "The uploaded image is invalid or corrupted.",
    };
  }
  if (buffer.length > MAX_PROFILE_PICTURE_BYTES) {
    return {
      ok: false,
      code: "PROFILE_PICTURE_TOO_LARGE",
      message: "Profile picture must not exceed 5 MB.",
    };
  }

  const ext = extensionOf(originalname);
  if (!PROFILE_PICTURE_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      code: "PROFILE_PICTURE_TYPE",
      message: "Only JPG, JPEG, PNG and WEBP files are allowed.",
    };
  }

  const kind = detectImageKind(buffer.subarray(0, Math.min(buffer.length, 16)));
  if (!kind) {
    return {
      ok: false,
      code: "PROFILE_PICTURE_CORRUPT",
      message: "The uploaded image is invalid or corrupted.",
    };
  }
  if (!extensionMatchesKind(ext, kind) || !mimeMatchesKind(mimetype, kind)) {
    return {
      ok: false,
      code: "PROFILE_PICTURE_MIME",
      message: "Only JPG, JPEG, PNG and WEBP files are allowed.",
    };
  }
  return { ok: true, kind };
}

/**
 * Validate a multer file (disk path or in-memory buffer).
 */
async function validateProfilePictureUpload(file) {
  if (!file) return { ok: true, file: null };

  const size = Number(file.size || 0);
  if (size <= 0) {
    return {
      ok: false,
      code: "PROFILE_PICTURE_EMPTY",
      message: "The uploaded image is invalid or corrupted.",
    };
  }
  if (size > MAX_PROFILE_PICTURE_BYTES) {
    return {
      ok: false,
      code: "PROFILE_PICTURE_TOO_LARGE",
      message: "Profile picture must not exceed 5 MB.",
    };
  }

  let buffer = file.buffer;
  if ((!buffer || !buffer.length) && file.path) {
    try {
      buffer = await fs.promises.readFile(file.path);
    } catch {
      return {
        ok: false,
        code: "PROFILE_PICTURE_CORRUPT",
        message: "The uploaded image is invalid or corrupted.",
      };
    }
  }

  return validateProfilePictureBytes(buffer, {
    originalname: file.originalname || file.filename || "",
    mimetype: file.mimetype || "",
  });
}

function isAllowedProfilePictureExtension(filename) {
  return PROFILE_PICTURE_EXTENSIONS.includes(extensionOf(filename));
}

function isAllowedProfilePictureMime(mimetype) {
  const type = String(mimetype || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  return PROFILE_PICTURE_MIME_TYPES.includes(type);
}

/** Unique server-side name; extension taken from allowlisted original only. */
function makeSafeProfileFilename(originalname) {
  const ext = extensionOf(originalname);
  const safeExt = PROFILE_PICTURE_EXTENSIONS.includes(ext) ? ext : ".jpg";
  // Reuse allowlist helper for uniqueness, then force allowlisted extension.
  const generated = makeSafeFilename(`profile${safeExt}`);
  const stem = path.basename(generated, path.extname(generated));
  return `${stem}${safeExt}`;
}

module.exports = {
  MAX_PROFILE_PICTURE_BYTES,
  PROFILE_PICTURE_EXTENSIONS,
  PROFILE_PICTURE_MIME_TYPES,
  detectImageKind,
  validateProfilePictureBytes,
  validateProfilePictureUpload,
  isAllowedProfilePictureExtension,
  isAllowedProfilePictureMime,
  makeSafeProfileFilename,
};
