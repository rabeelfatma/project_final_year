/**
 * Server-only Gmail/SMTP transport helper (Nodemailer).
 * Env (names only — never log secret values):
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM
 *
 * Inject `nodemailerImpl` / `createTransport` for isolated tests (no real network).
 */

function parseSmtpSecure(value) {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return false;
  return raw === "1" || raw === "true" || raw === "yes";
}

function parseSmtpPort(value, secure) {
  const n = Number.parseInt(String(value ?? "").trim(), 10);
  if (Number.isFinite(n) && n > 0 && n <= 65535) return n;
  return secure ? 465 : 587;
}

/**
 * Read SMTP settings without logging credentials.
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} env
 */
function getSmtpConfig(env = process.env) {
  const host = String(env.SMTP_HOST || "").trim();
  const user = String(env.SMTP_USER || "").trim();
  const pass = String(env.SMTP_PASS || "").trim();
  const fromEmail = String(env.SMTP_FROM || "").trim();
  const secure = parseSmtpSecure(env.SMTP_SECURE);
  const port = parseSmtpPort(env.SMTP_PORT, secure);

  return {
    host,
    port,
    secure,
    user,
    pass,
    fromEmail,
    configured: Boolean(host && user && pass && fromEmail),
  };
}

/**
 * Build a Nodemailer transport from SMTP env.
 * Returns null when SMTP is not fully configured.
 *
 * @param {object} [options]
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [options.env]
 * @param {{ createTransport?: Function }|null} [options.nodemailerImpl]
 * @returns {{ transport: object, fromEmail: string, host: string, port: number, secure: boolean }|null}
 */
function createSmtpTransport({
  env = process.env,
  nodemailerImpl = null,
} = {}) {
  const cfg = getSmtpConfig(env);
  if (!cfg.configured) return null;

  let nm = nodemailerImpl;
  if (!nm) {
    // Lazy require so tests can inject a mock without loading the real package path.
    // eslint-disable-next-line global-require
    nm = require("nodemailer");
  }
  if (!nm || typeof nm.createTransport !== "function") {
    return null;
  }

  const transport = nm.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });

  return {
    transport,
    fromEmail: cfg.fromEmail,
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
  };
}

/**
 * Send one message via SMTP.
 * Never falls back to another provider — caller decides transport selection.
 *
 * @returns {Promise<
 *   | { ok: true, transport: "smtp" }
 *   | { ok: false, code: string, message: string, category?: string, providerStatus?: number|null }
 * >}
 */
async function sendSmtpEmail(
  { to, subject, text, html },
  {
    env = process.env,
    nodemailerImpl = null,
    createTransportImpl = null,
  } = {}
) {
  const cfg = getSmtpConfig(env);
  if (!cfg.configured) {
    return {
      ok: false,
      code: "EMAIL_NOT_CONFIGURED",
      message: "SMTP email is not configured.",
      category: "not_configured",
      providerStatus: null,
    };
  }

  let created;
  try {
    if (typeof createTransportImpl === "function") {
      created = createTransportImpl({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: { user: cfg.user, pass: cfg.pass },
      });
    } else {
      created = createSmtpTransport({ env, nodemailerImpl });
    }
  } catch (err) {
    const errorName =
      err && typeof err === "object" && err.name
        ? String(err.name).slice(0, 64)
        : "Error";
    return {
      ok: false,
      code: "EMAIL_TRANSPORT_UNAVAILABLE",
      message: "Email transport is unavailable.",
      category: "transport_unavailable",
      providerStatus: null,
      errorName,
    };
  }

  if (!created || !created.transport || typeof created.transport.sendMail !== "function") {
    return {
      ok: false,
      code: "EMAIL_TRANSPORT_UNAVAILABLE",
      message: "Email transport is unavailable.",
      category: "transport_unavailable",
      providerStatus: null,
    };
  }

  try {
    await created.transport.sendMail({
      from: created.fromEmail || cfg.fromEmail,
      to,
      subject,
      text,
      html,
    });
    return { ok: true, transport: "smtp" };
  } catch (err) {
    const responseCode =
      err && typeof err === "object" && Number.isFinite(Number(err.responseCode))
        ? Number(err.responseCode)
        : null;
    const errorName =
      err && typeof err === "object" && err.name
        ? String(err.name).slice(0, 64)
        : "Error";
    return {
      ok: false,
      code: "EMAIL_PROVIDER_ERROR",
      message: "Email provider rejected the message.",
      category: responseCode ? "smtp_rejected" : "network_failure",
      providerStatus: responseCode,
      errorName,
    };
  }
}

module.exports = {
  getSmtpConfig,
  createSmtpTransport,
  sendSmtpEmail,
  parseSmtpSecure,
  parseSmtpPort,
};
