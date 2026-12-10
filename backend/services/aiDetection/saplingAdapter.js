/**
 * Sapling AI Detection adapter — POST /api/v1/file-aidetect
 * Docs: https://sapling.ai/docs/api/detector/
 *
 * File endpoint jsonParams may only include documented options
 * (key via Bearer here; optional zero_retention / create_report).
 * File uploads already return sentence scores / score_string.
 */
const {
  STATUSES,
  NOT_CONNECTED_MESSAGE,
} = require("./constants");
const {
  hasSaplingApiKey,
  newProviderIds,
  postSaplingFile,
  toPercent,
} = require("../sapling/client");
const { loadStudentSolutionFile } = require("../sapling/submissionFile");
const { isAllowedSaplingReportUrl } = require("../../utils/saplingHostedReport");

const PROVIDER_ID = "sapling";
const reportCache = new Map();
const CACHE_TTL_MS = 30 * 60 * 1000;

function cacheReport(providerSubmissionId, report) {
  reportCache.set(String(providerSubmissionId), {
    report,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

function readCachedReport(providerSubmissionId) {
  if (!providerSubmissionId) return null;
  const entry = reportCache.get(String(providerSubmissionId));
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    reportCache.delete(String(providerSubmissionId));
    return null;
  }
  return entry.report;
}

function normalizeIdArg(arg) {
  if (arg && typeof arg === "object") {
    return (
      arg.providerSubmissionId ||
      arg.providerReportId ||
      arg.id ||
      null
    );
  }
  return arg || null;
}

function isConfigured(env = process.env) {
  return (
    String(env.AI_DETECTION_PROVIDER || "").trim().toLowerCase() ===
      PROVIDER_ID && hasSaplingApiKey(env)
  );
}

function readConfig(env = process.env) {
  return {
    providerId: PROVIDER_ID,
    configured: isConfigured(env),
  };
}

function getConnectionState(env = process.env) {
  if (!isConfigured(env)) {
    return {
      connected: false,
      provider: PROVIDER_ID,
      status: STATUSES.PROVIDER_NOT_CONNECTED,
      message: hasSaplingApiKey(env)
        ? `Set AI_DETECTION_PROVIDER=${PROVIDER_ID} to enable Sapling AI Detection.`
        : NOT_CONNECTED_MESSAGE,
    };
  }
  return {
    connected: true,
    provider: PROVIDER_ID,
    status: "connected",
    message: "Sapling AI Detection is connected.",
  };
}

/**
 * Sapling shareable report object from create_report: true.
 * Never invents a URL — only keeps genuine Sapling https report URLs.
 */
function sanitizeHostedReport(report) {
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    return null;
  }
  const url = typeof report.url === "string" ? report.url.trim() : "";
  if (!isAllowedSaplingReportUrl(url)) {
    return null;
  }
  return {
    id: report.id != null && String(report.id).trim() ? String(report.id) : null,
    url,
    shared_at: report.shared_at ?? null,
    expires_at: report.expires_at ?? null,
  };
}

function sanitizeAiBody(body) {
  if (!body || typeof body !== "object") return null;
  const hostedReport = sanitizeHostedReport(body.report);
  const skipReason =
    typeof body.report_skip_reason === "string" && body.report_skip_reason.trim()
      ? body.report_skip_reason.trim()
      : undefined;
  return {
    // Sapling AI Detector fields (do not invent missing ones).
    score: body.score,
    score_string: body.score_string,
    ai_fraction: body.ai_fraction,
    verdict: body.verdict,
    // Provider document text — offsets in segments/sentence_scores index this string.
    text: typeof body.text === "string" ? body.text : undefined,
    segments: Array.isArray(body.segments) ? body.segments : undefined,
    low_confidence: body.low_confidence,
    low_confidence_reasons: Array.isArray(body.low_confidence_reasons)
      ? body.low_confidence_reasons
      : undefined,
    sentence_scores: Array.isArray(body.sentence_scores)
      ? body.sentence_scores
      : undefined,
    version: body.version,
    language: body.language,
    document: body.document,
    // Hosted shareable report (only when Sapling returned a real https URL).
    hostedReport: hostedReport || undefined,
    report_skip_reason: skipReason,
  };
}

async function createSubmission({ submission }, env = process.env) {
  if (!isConfigured(env)) {
    const error = new Error("Sapling AI Detection is not configured.");
    error.code = "PROVIDER_NOT_CONNECTED";
    error.status = 503;
    throw error;
  }

  const { buffer, fileName } = await loadStudentSolutionFile(submission);
  // file-aidetect: documented jsonParams only (Bearer supplies key).
  // create_report: true requests Sapling's shareable hosted report URL.
  // Do not send zero_retention together with create_report (docs: 400).
  const body = await postSaplingFile({
    path: "/file-aidetect",
    buffer,
    fileName,
    jsonParams: { create_report: true },
    env,
  });

  const ids = newProviderIds("sapling_aidetect");
  const report = sanitizeAiBody(body);
  cacheReport(ids.providerSubmissionId, report);

  const hostedReport = report?.hostedReport || null;
  const skipReason = report?.report_skip_reason || null;

  return {
    status: STATUSES.COMPLETED,
    providerSubmissionId: ids.providerSubmissionId,
    providerReportId: ids.providerReportId,
    aiProbability: toPercent(body?.score),
    reportAvailable: true,
    providerMeta: {
      provider: PROVIDER_ID,
      verdict: body?.verdict ?? null,
      aiFraction: body?.ai_fraction ?? null,
      version: body?.version ?? null,
      lowConfidence: Boolean(body?.low_confidence),
      // Persist hosted report for Teacher openUrl; list DTO must not expose this.
      hostedReport: hostedReport || null,
      reportSkipReason: skipReason,
    },
    report,
  };
}

async function getSubmissionStatus(providerSubmissionIdOrPayload) {
  const providerSubmissionId = normalizeIdArg(providerSubmissionIdOrPayload);
  const report = readCachedReport(providerSubmissionId);
  if (report) {
    return {
      status: STATUSES.COMPLETED,
      providerReportId: providerSubmissionId,
      aiProbability: toPercent(report.score),
      reportAvailable: true,
      providerMeta: {
        provider: PROVIDER_ID,
        verdict: report.verdict ?? null,
        aiFraction: report.ai_fraction ?? null,
        version: report.version ?? null,
        lowConfidence: Boolean(report.low_confidence),
        hostedReport: report.hostedReport || null,
        reportSkipReason: report.report_skip_reason || null,
      },
    };
  }
  // Sync API: result already persisted on create; refresh without cache is a no-op.
  return {
    status: STATUSES.COMPLETED,
    aiProbability: null,
    reportAvailable: false,
    providerMeta: { provider: PROVIDER_ID },
  };
}

/**
 * Optional in-memory enrichment only.
 * Controllers must prefer Mongo `reportEvidence` and must not require this cache.
 * Returns null when expired/missing — never invents evidence.
 */
async function getReport(providerReportIdOrPayload) {
  const id = normalizeIdArg(providerReportIdOrPayload);
  return readCachedReport(id);
}

function _clearReportCacheForTests() {
  reportCache.clear();
}

module.exports = {
  id: PROVIDER_ID,
  readConfig,
  isConfigured,
  getConnectionState,
  createSubmission,
  getSubmissionStatus,
  getReport,
  sanitizeHostedReport,
  sanitizeAiBody,
  _clearReportCacheForTests,
};
