/**
 * Server-only password-reset email delivery.
 * Primary: Gmail SMTP (Nodemailer) when SMTP_* is configured.
 * Fallback: Resend HTTP API only when SMTP is not configured.
 * Never silently falls back to Resend after an SMTP send failure.
 *
 * No React bundle usage. Inject fetchImpl / SMTP mocks for tests (no real network).
 *
 * SMTP env:
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM
 * Resend env (fallback):
 *   RESEND_API_KEY, PASSWORD_RESET_FROM_EMAIL
 * Shared:
 *   PUBLIC_APP_URL (FRONTEND_URL / CLIENT_ORIGIN as fallback)
 */

const {
  resolvePublicAppUrl,
  isUsablePublicAppUrl,
} = require("../utils/publicAppUrl");
const { getSmtpConfig, sendSmtpEmail } = require("./smtpTransport");

function getResetEmailConfig(env = process.env) {
  const apiKey = String(env.RESEND_API_KEY || "").trim();
  const resendFromEmail = String(env.PASSWORD_RESET_FROM_EMAIL || "").trim();
  const smtp = getSmtpConfig(env);
  const resolved = resolvePublicAppUrl(env);
  const publicAppUrl = isUsablePublicAppUrl(resolved, env) ? resolved : "";

  const smtpReady = Boolean(smtp.configured && publicAppUrl);
  const resendReady = Boolean(apiKey && resendFromEmail && publicAppUrl);
  const transport = smtpReady ? "smtp" : resendReady ? "resend" : null;
  const fromEmail =
    transport === "smtp"
      ? smtp.fromEmail
      : transport === "resend"
        ? resendFromEmail
        : resendFromEmail || smtp.fromEmail || "";

  return {
    apiKey,
    fromEmail,
    publicAppUrl,
    transport,
    smtpConfigured: smtpReady,
    resendConfigured: resendReady,
    configured: Boolean(transport),
  };
}

function buildResetLink(publicAppUrl, rawToken) {
  // Put the one-time token in the URL fragment so it is not sent to the server
  // in normal navigation requests / access logs (email clients open the page; JS reads the hash).
  const base = String(publicAppUrl || "").replace(/\/+$/, "");
  return `${base}/reset-password#${encodeURIComponent(rawToken)}`;
}

function buildResetEmailContent({ resetLink, expiresMinutes }) {
  const subject = "QuickCheck Hub password reset";
  const text = [
    "You requested a password reset for your QuickCheck Hub account.",
    "",
    `Open this link to set a new password (expires in ${expiresMinutes} minutes):`,
    resetLink,
    "",
    "If you did not request this, you can ignore this email.",
    "Do not share this link.",
  ].join("\n");

  const html = `
    <p>You requested a password reset for your QuickCheck Hub account.</p>
    <p><a href="${resetLink}">Set a new password</a> (expires in ${expiresMinutes} minutes).</p>
    <p>If you did not request this, you can ignore this email. Do not share this link.</p>
  `.trim();

  return { subject, text, html };
}

/**
 * @returns {{ ok: true, transport?: string } | { ok: false, code: string, message: string }}
 */
async function sendPasswordResetEmail(
  { to, rawToken, expiresMinutes = 15 },
  {
    env = process.env,
    fetchImpl = globalThis.fetch,
    nodemailerImpl = null,
    createTransportImpl = null,
    sendSmtpEmailImpl = null,
  } = {}
) {
  const config = getResetEmailConfig(env);
  if (!config.configured) {
    return {
      ok: false,
      code: "EMAIL_NOT_CONFIGURED",
      message: "Password recovery email is not configured.",
    };
  }

  const resetLink = buildResetLink(config.publicAppUrl, rawToken);
  const content = buildResetEmailContent({
    resetLink,
    expiresMinutes,
  });

  // Primary: SMTP. On failure, do NOT fall back to Resend.
  if (config.transport === "smtp") {
    const smtpSend =
      typeof sendSmtpEmailImpl === "function" ? sendSmtpEmailImpl : sendSmtpEmail;
    try {
      const result = await smtpSend(
        {
          to,
          subject: content.subject,
          text: content.text,
          html: content.html,
        },
        { env, nodemailerImpl, createTransportImpl }
      );
      if (result && result.ok) {
        return { ok: true, transport: "smtp" };
      }
      return {
        ok: false,
        code: (result && result.code) || "EMAIL_PROVIDER_ERROR",
        message:
          (result && result.message) || "Email provider rejected the message.",
      };
    } catch (_) {
      return {
        ok: false,
        code: "EMAIL_PROVIDER_ERROR",
        message: "Email provider request failed.",
      };
    }
  }

  // Fallback: Resend HTTP — only when SMTP is not configured.
  if (typeof fetchImpl !== "function") {
    return {
      ok: false,
      code: "EMAIL_TRANSPORT_UNAVAILABLE",
      message: "Email transport is unavailable.",
    };
  }

  try {
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.fromEmail,
        to: [to],
        subject: content.subject,
        text: content.text,
        html: content.html,
      }),
    });

    if (!response.ok) {
      return {
        ok: false,
        code: "EMAIL_PROVIDER_ERROR",
        message: "Email provider rejected the message.",
      };
    }

    return { ok: true, transport: "resend" };
  } catch (_) {
    return {
      ok: false,
      code: "EMAIL_PROVIDER_ERROR",
      message: "Email provider request failed.",
    };
  }
}

module.exports = {
  getResetEmailConfig,
  buildResetLink,
  buildResetEmailContent,
  sendPasswordResetEmail,
};
