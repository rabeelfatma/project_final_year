/**
 * Central JWT access helpers — prevent Bearer null / empty / double-Bearer
 * and clear junk left in storage from older builds.
 *
 * Remember Me:
 * - persist=true  → localStorage (survives browser restart until JWT expiry / logout)
 * - persist=false → sessionStorage (cleared when the browser session ends)
 * Never stores passwords.
 */

const TOKEN_KEY = "token";
const PERSIST_FLAG_KEY = "qc_auth_persist";

const AUTH_KEYS = [
  "token",
  "role",
  "userName",
  "userRegNo",
  "userEmail",
  "userProfilePicture",
];

/** Loose JWT shape: header.payload.signature (base64url-ish). */
function looksLikeJwt(value) {
  const parts = String(value || "").split(".");
  if (parts.length !== 3) return false;
  return parts.every((p) => p.length > 0 && /^[A-Za-z0-9_-]+$/.test(p));
}

function safeGet(store, key) {
  try {
    if (!store) return null;
    return store.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(store, key, value) {
  try {
    if (!store) return;
    store.setItem(key, value);
  } catch {
    /* ignore quota / private mode */
  }
}

function safeRemove(store, key) {
  try {
    if (!store) return;
    store.removeItem(key);
  } catch {
    /* ignore */
  }
}

/**
 * Normalize a raw storage value into a bare JWT string, or null if unusable.
 */
export function normalizeAuthToken(raw) {
  if (raw == null) return null;
  let value = String(raw).trim();
  if (!value) return null;
  if (/^(null|undefined|false)$/i.test(value)) return null;

  // Strip accidental "Bearer " prefixes (including duplicates).
  while (/^bearer\s+/i.test(value)) {
    value = value.replace(/^bearer\s+/i, "").trim();
  }
  if (!value) return null;
  if (!looksLikeJwt(value)) return null;
  return value;
}

function readRawToken() {
  const sessionRaw =
    typeof sessionStorage !== "undefined"
      ? safeGet(sessionStorage, TOKEN_KEY)
      : null;
  const localRaw =
    typeof localStorage !== "undefined" ? safeGet(localStorage, TOKEN_KEY) : null;

  // Prefer session token when present (Remember Me unchecked).
  if (sessionRaw) return { raw: sessionRaw, store: sessionStorage };
  if (localRaw) return { raw: localRaw, store: localStorage };
  return { raw: null, store: null };
}

/** Read a valid JWT from sessionStorage or localStorage. Clears junk values. */
export function getAuthToken() {
  const { raw, store } = readRawToken();
  if (!raw) return null;
  const token = normalizeAuthToken(raw);
  if (!token) {
    safeRemove(store, TOKEN_KEY);
    return null;
  }
  return token;
}

/**
 * Persist JWT in localStorage (Remember Me) or sessionStorage (session-only).
 * @param {string} token
 * @param {{ persist?: boolean }} [options]
 */
export function setAuthToken(token, options = {}) {
  const persist = options.persist !== false;
  const normalized = normalizeAuthToken(token);
  if (!normalized) {
    throw new Error("Login did not return a valid authentication token.");
  }

  // Avoid duplicate tokens across stores.
  if (typeof localStorage !== "undefined") safeRemove(localStorage, TOKEN_KEY);
  if (typeof sessionStorage !== "undefined") safeRemove(sessionStorage, TOKEN_KEY);

  const store = persist ? localStorage : sessionStorage;
  safeSet(store, TOKEN_KEY, normalized);
  if (typeof localStorage !== "undefined") {
    safeSet(localStorage, PERSIST_FLAG_KEY, persist ? "1" : "0");
  }
  return normalized;
}

/**
 * Write non-secret session profile fields to the same store as the JWT.
 * Never accepts or stores a password.
 */
export function setAuthSessionProfile(profile = {}, options = {}) {
  const persist = options.persist !== false;
  const store = persist ? localStorage : sessionStorage;

  AUTH_KEYS.filter((key) => key !== TOKEN_KEY).forEach((key) => {
    safeRemove(localStorage, key);
    safeRemove(sessionStorage, key);
  });

  Object.entries(profile).forEach(([key, value]) => {
    if (!AUTH_KEYS.includes(key) || key === TOKEN_KEY) return;
    if (value == null || value === "") return;
    safeSet(store, key, String(value));
  });
}

/** Read a session profile field from sessionStorage, then localStorage. */
export function getAuthSessionItem(key) {
  if (!AUTH_KEYS.includes(key)) return null;
  const fromSession =
    typeof sessionStorage !== "undefined" ? safeGet(sessionStorage, key) : null;
  if (fromSession != null && fromSession !== "") return fromSession;
  if (typeof localStorage !== "undefined") return safeGet(localStorage, key);
  return null;
}

export function clearAuthSession() {
  AUTH_KEYS.forEach((key) => {
    if (typeof localStorage !== "undefined") safeRemove(localStorage, key);
    if (typeof sessionStorage !== "undefined") safeRemove(sessionStorage, key);
  });
  if (typeof localStorage !== "undefined") safeRemove(localStorage, PERSIST_FLAG_KEY);
}

/** Authorization header object, or empty object when no valid token. */
export function getAuthHeader() {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function isAuthenticated() {
  return Boolean(getAuthToken());
}
