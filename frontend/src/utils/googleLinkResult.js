/** Session-only Google account-link result (Settings flash). */

const STORAGE_KEY = "qc_google_link_result";

export function storeGoogleLinkResult(payload = {}) {
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ok: Boolean(payload.ok),
        pending: Boolean(payload.pending),
        message: String(payload.message || "").trim(),
        code: String(payload.code || "").trim(),
        googleEmail: String(payload.googleEmail || "").trim(),
        registeredEmail: String(payload.registeredEmail || "").trim(),
      })
    );
  } catch {
    /* ignore */
  }
}

export function readGoogleLinkResult() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearGoogleLinkResult() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
