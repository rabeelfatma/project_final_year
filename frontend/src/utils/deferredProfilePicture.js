/**
 * Secure deferred profile-picture stash for public signup.
 * Images are validated client-side, previewed, then uploaded only after
 * approved login via the existing authenticated PUT /user/profile pipeline.
 */

const DB_NAME = "quickcheck_hub_deferred";
const STORE = "profilePictures";
const DB_VERSION = 1;
const PENDING_EMAIL_KEY = "qc_pending_profile_picture_email";

export const PROFILE_PICTURE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
export const PROFILE_PICTURE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const PROFILE_PICTURE_ALLOWED_TYPES = Object.freeze([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export function validateProfilePictureFile(file) {
  if (!file) return { ok: true, file: null };
  if (!(file instanceof File)) {
    return { ok: false, message: "Choose a valid image file." };
  }
  const type = String(file.type || "").toLowerCase();
  if (!PROFILE_PICTURE_ALLOWED_TYPES.includes(type)) {
    return {
      ok: false,
      message: "Profile picture must be PNG, JPEG, WebP, or GIF.",
    };
  }
  if (file.size <= 0 || file.size > PROFILE_PICTURE_MAX_BYTES) {
    return {
      ok: false,
      message: "Profile picture must be 5 MB or smaller.",
    };
  }
  const name = String(file.name || "");
  if (name.includes("..") || name.includes("/") || name.includes("\\")) {
    return { ok: false, message: "Invalid profile picture filename." };
  }
  return { ok: true, file };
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
  const check = validateProfilePictureFile(file);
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
