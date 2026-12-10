/**
 * Shared Sapling HTTP helpers (server-only).
 * Never log SAPLING_API_KEY or Authorization headers.
 */
const crypto = require("crypto");

const SAPLING_API_BASE = "https://api.sapling.ai/api/v1";

function readSaplingApiKey(env = process.env) {
  return String(env.SAPLING_API_KEY || "").trim();
}

function hasSaplingApiKey(env = process.env) {
  return Boolean(readSaplingApiKey(env));
}

function newProviderIds(prefix) {
  const id = `${prefix}_${crypto.randomBytes(12).toString("hex")}`;
  return { providerSubmissionId: id, providerReportId: id };
}

function mapSaplingHttpError(status, body) {
  const code =
    (body && (body.code || body.error_code)) ||
    (status === 401
      ? "invalid_api_key"
      : status === 402
        ? "payment_required"
        : status === 413
          ? "file_too_large"
          : status === 429
            ? "rate_limited"
            : status === 502
              ? "upstream_error"
              : status === 503
                ? "service_unavailable"
                : "PROVIDER_ERROR");
  const message =
    (body && (body.msg || body.error || body.message)) ||
    `Sapling request failed (${status}).`;
  const error = new Error(String(message));
  error.code = String(code).toUpperCase();
  error.status = status >= 400 && status < 600 ? status : 502;
  return error;
}

/**
 * POST multipart file to a Sapling file endpoint.
 * Auth via Authorization Bearer. jsonParams must only include documented options
 * for that endpoint (never invent fields — unknown options return 400).
 */
async function postSaplingFile({
  path,
  buffer,
  fileName,
  jsonParams = {},
  env = process.env,
  fetchImpl = globalThis.fetch,
}) {
  const key = readSaplingApiKey(env);
  if (!key) {
    const error = new Error("SAPLING_API_KEY is not configured.");
    error.code = "PROVIDER_NOT_CONNECTED";
    error.status = 503;
    throw error;
  }
  if (typeof fetchImpl !== "function") {
    const error = new Error("Fetch API is unavailable in this runtime.");
    error.code = "PROVIDER_ERROR";
    error.status = 500;
    throw error;
  }

  const form = new FormData();
  const safeName = String(fileName || "submission.bin").replace(/[/\\]/g, "_");
  form.append("file", new Blob([buffer]), safeName);
  // Key is sent via Bearer only so jsonParams stay endpoint-safe.
  form.append("jsonParams", JSON.stringify(jsonParams || {}));

  let response;
  try {
    response = await fetchImpl(`${SAPLING_API_BASE}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
      },
      body: form,
    });
  } catch (networkError) {
    const error = new Error(
      networkError?.message || "Unable to reach Sapling API."
    );
    error.code = "UPSTREAM_ERROR";
    error.status = 502;
    throw error;
  }

  let body = null;
  const text = await response.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { msg: text || "Invalid JSON from Sapling." };
  }

  if (!response.ok) {
    throw mapSaplingHttpError(response.status, body);
  }
  return body;
}

/** Convert Sapling 0..1 fraction to UI-facing 0..100 percent. */
function toPercent(fraction) {
  if (fraction === null || fraction === undefined) return null;
  const n = Number(fraction);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 10000) / 100;
}

module.exports = {
  SAPLING_API_BASE,
  readSaplingApiKey,
  hasSaplingApiKey,
  newProviderIds,
  mapSaplingHttpError,
  postSaplingFile,
  toPercent,
};
