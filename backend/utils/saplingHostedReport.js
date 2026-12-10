/**
 * Sapling hosted AI report helpers.
 * Only accepts genuine https://*.sapling.ai URLs returned by the provider.
 * Never invents report URLs or logs private report locations / HTML bodies.
 */

const ALLOWED_HOST_SUFFIX = "sapling.ai";

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isAllowedSaplingReportUrl(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || !/^https:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    const host = String(parsed.hostname || "").toLowerCase();
    if (host !== ALLOWED_HOST_SUFFIX && !host.endsWith(`.${ALLOWED_HOST_SUFFIX}`)) {
      return false;
    }
    // Hosted AI reports live under /ai-detector/report or /report paths Sapling returns.
    const path = String(parsed.pathname || "").toLowerCase();
    if (!path.includes("/report") && !path.includes("/ai-detector")) {
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

function escapeAttr(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Safe fetch diagnostics — never includes URL, HTML, tokens, or student text.
 * @param {object} partial
 */
function buildFetchMeta(partial = {}) {
  return {
    httpStatus:
      partial.httpStatus != null && Number.isFinite(Number(partial.httpStatus))
        ? Number(partial.httpStatus)
        : null,
    contentType:
      typeof partial.contentType === "string"
        ? partial.contentType.slice(0, 80)
        : null,
    redirected: Boolean(partial.redirected),
    responseBytes:
      partial.responseBytes != null && Number.isFinite(Number(partial.responseBytes))
        ? Number(partial.responseBytes)
        : null,
    failureCategory:
      typeof partial.failureCategory === "string"
        ? partial.failureCategory
        : null,
  };
}

/**
 * Convert root-relative and protocol-relative asset URLs to absolute Sapling URLs.
 * Required for srcdoc/blob embeds where about:srcdoc / blob: bases break "/static/..." loads.
 * @param {string} html
 * @param {string} reportUrl
 * @returns {string}
 */
function absolutizeSaplingAssetUrls(html, reportUrl) {
  let origin;
  try {
    origin = new URL(reportUrl).origin;
  } catch (_) {
    return html;
  }
  if (!/^https:\/\/([a-z0-9-]+\.)*sapling\.ai$/i.test(origin)) {
    return html;
  }

  return String(html || "").replace(
    /\s(src|href)=["']([^"']+)["']/gi,
    (full, attr, rawUrl) => {
      const value = String(rawUrl || "").trim();
      if (!value || value.startsWith("#") || value.startsWith("data:") || value.startsWith("javascript:")) {
        return full;
      }
      if (/^https?:\/\//i.test(value)) {
        return full;
      }
      if (value.startsWith("//")) {
        return ` ${attr}="https:${value}"`;
      }
      if (value.startsWith("/")) {
        return ` ${attr}="${origin}${value}"`;
      }
      // Relative path — resolve against the genuine report URL directory.
      try {
        return ` ${attr}="${new URL(value, reportUrl).toString()}"`;
      } catch (_) {
        return full;
      }
    }
  );
}

/**
 * Rewrite Sapling HTML so assets load under srcdoc/blob embeds and CSP meta
 * does not block in-app display. Preserves Sapling inline bootstrap
 * (API_HOSTNAME / aiDetectReportToken).
 * @param {string} html
 * @param {string} reportUrl
 * @returns {string}
 */
function prepareEmbeddableSaplingHtml(html, reportUrl) {
  let out = String(html || "");
  if (!out.trim()) return "";

  // Drop meta CSP that would deny embedding; our Teacher iframe uses srcdoc/blob.
  out = out.replace(
    /<meta\b[^>]*http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*>/gi,
    ""
  );

  out = absolutizeSaplingAssetUrls(out, reportUrl);

  const baseTag = `<base href="${escapeAttr(reportUrl)}" target="_blank" />`;
  if (/<head\b[^>]*>/i.test(out)) {
    out = out.replace(/<head\b[^>]*>/i, (open) => `${open}\n${baseTag}`);
  } else if (/<html\b[^>]*>/i.test(out)) {
    out = out.replace(/<html\b[^>]*>/i, (open) => `${open}<head>${baseTag}</head>`);
  } else {
    out = `<!DOCTYPE html><html><head>${baseTag}</head><body>${out}</body></html>`;
  }
  return out;
}

/**
 * Fetch the original Sapling-hosted report HTML for a previously stored URL.
 * Returns a structured result so callers can surface a safe failure category.
 * @param {string} reportUrl
 * @returns {Promise<{ ok: true, html: string, meta: object } | { ok: false, html: null, meta: object }>}
 */
async function fetchSaplingOriginalReportHtml(reportUrl) {
  if (!isAllowedSaplingReportUrl(reportUrl)) {
    return {
      ok: false,
      html: null,
      meta: buildFetchMeta({ failureCategory: "INVALID_OR_DISALLOWED_URL" }),
    };
  }

  let response;
  try {
    response = await fetch(reportUrl, {
      method: "GET",
      redirect: "follow",
      headers: {
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        // Browser-like UA; some CDNs reject empty clients. Never log the URL.
        "User-Agent":
          "Mozilla/5.0 (compatible; QuickCheckHub-TeacherReportProxy/1.0)",
      },
    });
  } catch (_) {
    return {
      ok: false,
      html: null,
      meta: buildFetchMeta({ failureCategory: "PROVIDER_NETWORK_ERROR" }),
    };
  }

  const contentType = String(response.headers.get("content-type") || "");
  const baseMeta = {
    httpStatus: response.status,
    contentType,
    redirected: Boolean(response.redirected),
  };

  if (!response.ok) {
    return {
      ok: false,
      html: null,
      meta: buildFetchMeta({
        ...baseMeta,
        failureCategory:
          response.status === 404
            ? "PROVIDER_REPORT_NOT_FOUND"
            : "PROVIDER_HTTP_ERROR",
      }),
    };
  }

  // After redirects, re-validate final URL stays on Sapling.
  try {
    if (response.url && !isAllowedSaplingReportUrl(response.url)) {
      return {
        ok: false,
        html: null,
        meta: buildFetchMeta({
          ...baseMeta,
          failureCategory: "PROVIDER_REDIRECT_BLOCKED",
        }),
      };
    }
  } catch (_) {
    return {
      ok: false,
      html: null,
      meta: buildFetchMeta({
        ...baseMeta,
        failureCategory: "PROVIDER_REDIRECT_BLOCKED",
      }),
    };
  }

  const ctLower = contentType.toLowerCase();
  if (ctLower && !ctLower.includes("html") && !ctLower.includes("text/plain")) {
    return {
      ok: false,
      html: null,
      meta: buildFetchMeta({
        ...baseMeta,
        failureCategory: "UNEXPECTED_CONTENT_TYPE",
      }),
    };
  }

  let html;
  try {
    html = await response.text();
  } catch (_) {
    return {
      ok: false,
      html: null,
      meta: buildFetchMeta({
        ...baseMeta,
        failureCategory: "PROVIDER_BODY_READ_ERROR",
      }),
    };
  }

  const responseBytes = Buffer.byteLength(String(html || ""), "utf8");
  if (!String(html || "").trim()) {
    return {
      ok: false,
      html: null,
      meta: buildFetchMeta({
        ...baseMeta,
        responseBytes,
        failureCategory: "EMPTY_PROVIDER_HTML",
      }),
    };
  }

  const finalUrl =
    response.url && isAllowedSaplingReportUrl(response.url)
      ? response.url
      : reportUrl;
  const prepared = prepareEmbeddableSaplingHtml(html, finalUrl);
  if (!prepared) {
    return {
      ok: false,
      html: null,
      meta: buildFetchMeta({
        ...baseMeta,
        responseBytes,
        failureCategory: "HTML_PREPARE_FAILED",
      }),
    };
  }

  return {
    ok: true,
    html: prepared,
    meta: buildFetchMeta({
      ...baseMeta,
      responseBytes,
      failureCategory: null,
    }),
  };
}

function userMessageForFetchFailure(meta) {
  const category = meta?.failureCategory || "ORIGINAL_REPORT_FETCH_FAILED";
  switch (category) {
    case "INVALID_OR_DISALLOWED_URL":
      return "The stored Sapling report link is missing or not a valid Sapling report URL.";
    case "PROVIDER_NETWORK_ERROR":
      return "QuickCheck Hub could not reach Sapling to retrieve the original report.";
    case "PROVIDER_REPORT_NOT_FOUND":
      return "Sapling returned report not found. The hosted link may have expired or been revoked.";
    case "PROVIDER_HTTP_ERROR":
      return "Sapling refused or failed the original report request. Try Open Original Sapling AI Report.";
    case "PROVIDER_REDIRECT_BLOCKED":
      return "Sapling redirected the report link outside the allowed Sapling report host.";
    case "UNEXPECTED_CONTENT_TYPE":
      return "Sapling returned a non-HTML response for the original report.";
    case "EMPTY_PROVIDER_HTML":
      return "Sapling returned an empty report page.";
    case "HTML_PREPARE_FAILED":
      return "The Sapling report HTML could not be prepared for in-app display.";
    default:
      return "Unable to retrieve the original Sapling AI report content. Use Open Original Sapling AI Report as a fallback.";
  }
}

module.exports = {
  isAllowedSaplingReportUrl,
  prepareEmbeddableSaplingHtml,
  absolutizeSaplingAssetUrls,
  fetchSaplingOriginalReportHtml,
  buildFetchMeta,
  userMessageForFetchFailure,
};
