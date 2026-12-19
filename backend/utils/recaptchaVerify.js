/**
 * Google reCAPTCHA v2 server-side verification.
 * Secret stays server-only (RECAPTCHA_SECRET_KEY). Never expose to Vite/VITE_*.
 */

const SITEVERIFY_URL = "https://www.google.com/recaptcha/api/siteverify";

function getRecaptchaSecret() {
  const secret = String(process.env.RECAPTCHA_SECRET_KEY || "").trim();
  return secret || null;
}

function isRecaptchaConfigured() {
  return Boolean(getRecaptchaSecret());
}

/**
 * @param {string|undefined|null} token client g-recaptcha-response
 * @param {string|undefined|null} remoteip optional client IP
 * @returns {Promise<{ ok: boolean, skipped?: boolean, message?: string, score?: number }>}
 */
async function verifyRecaptchaToken(token, remoteip) {
  const secret = getRecaptchaSecret();
  if (!secret) {
    return { ok: true, skipped: true };
  }

  const responseToken = String(token || "").trim();
  if (!responseToken) {
    return {
      ok: false,
      message: "Please complete the CAPTCHA verification.",
    };
  }

  const body = new URLSearchParams();
  body.set("secret", secret);
  body.set("response", responseToken);
  if (remoteip) body.set("remoteip", String(remoteip));

  let payload;
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    payload = await res.json();
  } catch {
    return {
      ok: false,
      message: "CAPTCHA verification is temporarily unavailable. Please try again.",
    };
  }

  if (!payload || payload.success !== true) {
    return {
      ok: false,
      message: "CAPTCHA verification failed. Please try again.",
    };
  }

  return { ok: true };
}

module.exports = {
  getRecaptchaSecret,
  isRecaptchaConfigured,
  verifyRecaptchaToken,
};
