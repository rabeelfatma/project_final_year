/** Session-only Google registration ticket (never localStorage / never password). */

const STORAGE_KEY = "qc_google_registration_ticket";
const PREFILL_KEY = "qc_google_registration_prefill";

export function storeGoogleRegistrationSession({ ticket, email, name } = {}) {
  try {
    if (ticket) sessionStorage.setItem(STORAGE_KEY, String(ticket));
    sessionStorage.setItem(
      PREFILL_KEY,
      JSON.stringify({
        email: String(email || "").trim(),
        name: String(name || "").trim(),
      })
    );
  } catch {
    /* ignore quota / private mode */
  }
}

export function readGoogleRegistrationTicket() {
  try {
    return String(sessionStorage.getItem(STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function readGoogleRegistrationPrefill() {
  try {
    const raw = sessionStorage.getItem(PREFILL_KEY);
    if (!raw) return { email: "", name: "" };
    const parsed = JSON.parse(raw);
    return {
      email: String(parsed?.email || "").trim(),
      name: String(parsed?.name || "").trim(),
    };
  } catch {
    return { email: "", name: "" };
  }
}

export function clearGoogleRegistrationSession() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(PREFILL_KEY);
  } catch {
    /* ignore */
  }
}
