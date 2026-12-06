/**
 * Secure deferred profile-picture stash for public signup.
 * Images are validated client-side, previewed, then uploaded only after
 * approved login via the existing authenticated PUT /user/profile pipeline.
 */

const DB_NAME = "quickcheck_hub_deferred";
const STORE = "profilePictures";
const DB_VERSION = 1;
const PENDING_EMAIL_KEY = "qc_pending_profile_picture_email";

export const PROFILE_PICTURE_ACCEPT = "image/png,image/jpeg,image/jpg,image/webp";
export const PROFILE_PICTURE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const PROFILE_PICTURE_ALLOWED_TYPES = Object.freeze([
  "image/png",
  "image/jpeg",
  "image/webp",
]);
export const PROFILE_PICTURE_ALLOWED_EXTENSIONS = Object.freeze([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
]);

function normalizeProfilePictureMime(mime) {
  const type = String(mime || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (type === "image/jpg") return "image/jpeg";
  return type;
}

function extensionOf(name) {
  const match = String(name || "")
    .toLowerCase()
    .match(/(\.[a-z0-9]+)$/);
  return match ? match[1] : "";
}

function startsWithBytes(bytes, signature) {
  if (!bytes || bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return false;
  }
  return true;
}

function detectImageKind(bytes) {
  if (!bytes || !bytes.length) return null;
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47])) return "png";
  if (
    bytes.length >= 12 &&
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

function mimeMatchesKind(mime, kind) {
  const type = normalizeProfilePictureMime(mime);
  if (!PROFILE_PICTURE_ALLOWED_TYPES.includes(type)) return false;
  if (kind === "jpeg") return type === "image/jpeg";
  if (kind === "png") return type === "image/png";
  if (kind === "webp") return type === "image/webp";
  return false;
}

function extensionMatchesKind(ext, kind) {
  if (kind === "jpeg") return ext === ".jpg" || ext === ".jpeg";
  if (kind === "png") return ext === ".png";
  if (kind === "webp") return ext === ".webp";
  return false;
}

export function validateProfilePictureFile(file) {
  if (!file) return { ok: true, file: null };
  if (!(file instanceof File) && !(file instanceof Blob)) {
    return { ok: false, message: "Please upload a profile picture." };
  }
  if (file.size <= 0) {
    return {
      ok: false,
      message: "The uploaded image is invalid or corrupted.",
    };
  }
  if (file.size > PROFILE_PICTURE_MAX_BYTES) {
    return {
      ok: false,
      message: "Profile picture must not exceed 5 MB.",
    };
  }

  const name = String(file.name || "");
  if (name.includes("..") || name.includes("/") || name.includes("\\")) {
    return { ok: false, message: "Invalid profile picture filename." };
  }

  const ext = extensionOf(name);
  const type = normalizeProfilePictureMime(file.type);
  if (
    !PROFILE_PICTURE_ALLOWED_TYPES.includes(type) ||
    (ext && !PROFILE_PICTURE_ALLOWED_EXTENSIONS.includes(ext))
  ) {
    return {
      ok: false,
      message: "Only JPG, JPEG, PNG and WEBP files are allowed.",
    };
  }

  return { ok: true, file, pendingMagicCheck: true };
}

/**
 * Async MIME/magic validation — call after sync checks when reading the file.
 */
export async function validateProfilePictureFileDeep(file) {
  const sync = validateProfilePictureFile(file);
  if (!sync.ok || !sync.file) return sync;

  try {
    const header = new Uint8Array(await sync.file.slice(0, 16).arrayBuffer());
    const kind = detectImageKind(header);
    if (!kind) {
      return {
        ok: false,
        message: "The uploaded image is invalid or corrupted.",
      };
    }
    const ext = extensionOf(sync.file.name);
    const mime = sync.file.type;
    if (
      (ext && !extensionMatchesKind(ext, kind)) ||
      !mimeMatchesKind(mime, kind)
    ) {
      return {
        ok: false,
        message: "Only JPG, JPEG, PNG and WEBP files are allowed.",
      };
    }
    return { ok: true, file: sync.file };
  } catch {
    return {
      ok: false,
      message: "The uploaded image is invalid or corrupted.",
    };
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "email" });
      }
    };
    request.onsuccess = () => resolve(request.result);
  });
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export async function stashDeferredProfilePicture(email, file) {
  const normalized = normalizeEmail(email);
  const check = await validateProfilePictureFileDeep(file);
  if (!normalized || !check.ok || !check.file) return false;
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE).put({
        email: normalized,
        blob: check.file,
        name: check.file.name || "profile.jpg",
        type: check.file.type || "image/jpeg",
        savedAt: Date.now(),
      });
    });
    db.close();
    localStorage.setItem(PENDING_EMAIL_KEY, normalized);
    return true;
  } catch {
    return false;
  }
}

export async function takeDeferredProfilePicture(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  try {
    const db = await openDb();
    const row = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(normalized);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!row?.blob) return null;
    return new File([row.blob], row.name || "profile.jpg", {
      type: row.type || "image/jpeg",
    });
  } catch {
    return null;
  }
}

export async function clearDeferredProfilePicture(email) {
  const normalized = normalizeEmail(email);
  try {
    if (normalized) {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.objectStore(STORE).delete(normalized);
      });
      db.close();
    }
  } catch {
    /* ignore */
  }
  const pending = localStorage.getItem(PENDING_EMAIL_KEY);
  if (!normalized || pending === normalized) {
    localStorage.removeItem(PENDING_EMAIL_KEY);
  }
}

/**
 * After approved login, upload any stashed signup picture through the secure profile API.
 */
export async function flushDeferredProfilePicture({ email, name, api }) {
  const normalized = normalizeEmail(email);
  if (!normalized || !api) return null;
  const file = await takeDeferredProfilePicture(normalized);
  if (!file) return null;
  try {
    const form = new FormData();
    form.append("name", String(name || "User").trim() || "User");
    form.append("email", normalized);
    form.append("profilePicture", file);
    const { data } = await api.put("/user/profile", form);
    await clearDeferredProfilePicture(normalized);
    if (data?.profilePicture) {
      localStorage.setItem("userProfilePicture", data.profilePicture);
      window.dispatchEvent(
        new CustomEvent("quickcheck:profile-saved", { detail: data })
      );
    }
    return data;
  } catch {
    return null;
  }
}
