/**
 * Resolve the public API origin used in email verification links.
 * Prefer explicit PUBLIC_API_URL (or API_PUBLIC_URL).
 * On Vercel Production, use the stable Production API host — do not prefer
 * VERCEL_URL (deployment-specific host) or email links break after redeploy.
 * On Preview, fall back to VERCEL_URL so branch deployments work without
 * hardcoded aliases. Never taken from request Host.
 *
 * Production / Vercel Production must never emit localhost or 127.0.0.1 links.
 * An explicit loopback PUBLIC_API_URL is ignored in production and replaced
 * with the stable Production API origin.
 */

const PRODUCTION_API_ORIGIN = "https://quickcheck-hub-backend.vercel.app";

function normalizeOrigin(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

function isLoopbackHostname(hostname) {
  const h = String(hostname || "")
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "0.0.0.0";
}

function isPrivateLanHostname(hostname) {
  const h = String(hostname || "").toLowerCase();
  if (/^10(?:\.\d{1,3}){3}$/.test(h)) return true;
  if (/^192\.168(?:\.\d{1,3}){2}$/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2}$/.test(h)) return true;
  if (/^169\.254(?:\.\d{1,3}){2}$/.test(h)) return true;
  return false;
}

function hostnameFromUrl(url) {
  try {
    return new URL(String(url || "")).hostname;
  } catch {
    return "";
  }
}

function isLoopbackApiUrl(url) {
  const host = hostnameFromUrl(url);
  if (host) return isLoopbackHostname(host);
  return /localhost|127\.0\.0\.1|\[::1\]/i.test(String(url || ""));
}

function isPrivateLanApiUrl(url) {
  const host = hostnameFromUrl(url);
  if (host) return isPrivateLanHostname(host);
  return false;
}

/**
 * True for stable Production (Vercel Production or NODE_ENV=production off Preview).
 * Vercel Preview keeps NODE_ENV=production but VERCEL_ENV=preview — not stable prod.
 */
function isStableProductionEnv(env = process.env) {
  const vercelEnv = String(env.VERCEL_ENV || "").toLowerCase();
  if (vercelEnv === "production") return true;
  if (vercelEnv === "preview" || vercelEnv === "development") return false;
  return String(env.NODE_ENV || "").toLowerCase() === "production";
}

/**
 * Production must use a public HTTPS API origin (never loopback / private LAN).
 * Local development may use http://127.0.0.1:PORT or a LAN IP.
 */
function isUsablePublicApiUrl(url, env = process.env) {
  if (!url) return false;
  if (!isStableProductionEnv(env)) return true;
  if (isLoopbackApiUrl(url)) return false;
  if (isPrivateLanApiUrl(url)) return false;
  try {
    if (new URL(String(url)).protocol !== "https:") return false;
  } catch {
    return false;
  }
  return true;
}

function parseExplicitApiOrigin(value) {
  const explicit = normalizeOrigin(value);
  if (!explicit) return "";
  try {
    const withScheme = /^https?:\/\//i.test(explicit)
      ? explicit
      : `https://${explicit}`;
    const u = new URL(withScheme);
    return `${u.protocol}//${u.host}`;
  } catch {
    return explicit.replace(/\/api\/?$/i, "");
  }
}

/**
 * @returns {string} Absolute API origin without trailing slash (no /api suffix), or "".
 */
function resolvePublicApiUrl(env = process.env) {
  const explicit = parseExplicitApiOrigin(
    env.PUBLIC_API_URL || env.API_PUBLIC_URL
  );
  // Honor explicit only when safe for this environment.
  if (explicit && isUsablePublicApiUrl(explicit, env)) {
    return explicit;
  }

  const vercelEnv = String(env.VERCEL_ENV || "").toLowerCase();
  // Stable Production alias — VERCEL_URL on prod is the ephemeral deployment host.
  if (vercelEnv === "production") {
    return PRODUCTION_API_ORIGIN;
  }

  const vercelHost = String(env.VERCEL_URL || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
  if (vercelHost) {
    return `https://${vercelHost}`;
  }

  if (isStableProductionEnv(env)) {
    return PRODUCTION_API_ORIGIN;
  }

  // Local / non-production only — never reached for Vercel Production.
  const port = String(env.PORT || "5000").trim() || "5000";
  return `http://127.0.0.1:${port}`;
}

/**
 * API root including a single /api suffix (no trailing slash).
 */
function resolvePublicApiRoot(env = process.env) {
  const origin = resolvePublicApiUrl(env);
  if (!origin) return "";
  if (/\/api$/i.test(origin)) return origin;
  return `${origin}/api`;
}

module.exports = {
  PRODUCTION_API_ORIGIN,
  isLoopbackApiUrl,
  isPrivateLanApiUrl,
  isStableProductionEnv,
  isUsablePublicApiUrl,
  parseExplicitApiOrigin,
  resolvePublicApiUrl,
  resolvePublicApiRoot,
};
