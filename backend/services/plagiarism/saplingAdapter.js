/**
 * Sapling Plagiarism adapter — POST /api/v1/file-plagiarism
 * Docs: https://sapling.ai/docs/api/plagiarism/
 *
 * Web/document search only (external_sources). Student-paper repository is
 * not supported by this Sapling endpoint (use Source Match for private docs).
 */
const {
  MODES,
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
    String(env.PLAGIARISM_PROVIDER || "").trim().toLowerCase() ===
      PROVIDER_ID && hasSaplingApiKey(env)
  );
}

function readConfig(env = process.env) {
  return {
    providerId: PROVIDER_ID,
    studentRepoEnabled: false,
    configured: isConfigured(env),
  };
}

function getConnectionState(env = process.env) {
  if (!isConfigured(env)) {
    return {
      connected: false,
      provider: PROVIDER_ID,
      status: STATUSES.PROVIDER_NOT_CONNECTED,
      modes: {
        external_sources: false,
        student_paper_repository: false,
      },
      message: hasSaplingApiKey(env)
        ? `Set PLAGIARISM_PROVIDER=${PROVIDER_ID} to enable Sapling plagiarism.`
        : NOT_CONNECTED_MESSAGE,
    };
  }
  return {
    connected: true,
    provider: PROVIDER_ID,
    status: "connected",
    modes: {
      external_sources: true,
      student_paper_repository: false,
    },
    message: "Sapling Plagiarism is connected (web sources).",
  };
}

function mapSources(body) {
  const sources = Array.isArray(body?.sources) ? body.sources : [];
  return sources.map((s) => {
    const percent =
      s.matched_fraction !== undefined && s.matched_fraction !== null
        ? toPercent(s.matched_fraction)
        : null;
    const excerpt =
      Array.isArray(s.spans) && s.spans[0]
        ? s.spans[0].source_excerpt || s.spans[0].text || null
        : null;
    return {
      url: s.url || null,
      title: s.title || null,
      domain: s.domain || null,
      verified: s.verified || null,
      // Persist both names: schema historically used `percent`/`detail`.
      score: percent,
      percent,
      matchedWords: s.matched_words ?? null,
      excerpt,
      detail: excerpt || "",
    };
  });
}

function mapHighlightedPassages(body) {
  const sources = Array.isArray(body?.sources) ? body.sources : [];
  const passages = [];
  for (const s of sources) {
    const spans = Array.isArray(s.spans) ? s.spans : [];
    for (const span of spans) {
      const similarity =
        span.similarity !== undefined && span.similarity !== null
          ? toPercent(span.similarity)
          : null;
      passages.push({
        text: span.text || null,
        sourceExcerpt: span.source_excerpt || null,
        matchType: span.match_type || null,
        similarity,
        // Schema aliases for durable list/report DTOs.
        percent: similarity,
        sourceTitle: s.title || null,
        start: span.start ?? null,
        end: span.end ?? null,
        url: s.url || null,
        title: s.title || null,
        verified: span.verified || s.verified || null,
      });
    }
  }
  return passages;
}

function sanitizePlagiarismBody(body) {
  if (!body || typeof body !== "object") return null;
  return {
    plagiarism_detected: body.plagiarism_detected,
    similarity: body.similarity,
    exact_similarity: body.exact_similarity,
    minor_changes_similarity: body.minor_changes_similarity,
    matched_words: body.matched_words,
    text_words: body.text_words,
    // Provider input text when returned — span offsets index this string.
    text: typeof body.text === "string" ? body.text : undefined,
    sources: Array.isArray(body.sources) ? body.sources : [],
    sentences: Array.isArray(body.sentences) ? body.sentences : undefined,
    search_coverage: body.search_coverage,
    version: body.version,
    document: body.document,
  };
}

async function createSubmission({ submission, mode }, env = process.env) {
  if (!isConfigured(env)) {
    const error = new Error("Sapling Plagiarism is not configured.");
    error.code = "PROVIDER_NOT_CONNECTED";
    error.status = 503;
    throw error;
  }

  if (mode === MODES.STUDENT_PAPER_REPOSITORY) {
    const error = new Error(
      "Sapling plagiarism checks web sources only. Student-paper repository mode is not supported."
    );
    error.code = "MODE_NOT_SUPPORTED";
    error.status = 400;
    throw error;
  }

  const { buffer, fileName } = await loadStudentSolutionFile(submission);
  // file-plagiarism: only documented options in jsonParams (Bearer supplies key).
  const body = await postSaplingFile({
    path: "/file-plagiarism",
    buffer,
    fileName,
    jsonParams: {
      include_minor_changes: true,
      exclude_bibliography: true,
    },
    env,
  });

  const ids = newProviderIds("sapling_plagiarism");
  const report = sanitizePlagiarismBody(body);
  cacheReport(ids.providerSubmissionId, report);

  return {
    status: STATUSES.COMPLETED,
    providerSubmissionId: ids.providerSubmissionId,
    providerReportId: ids.providerReportId,
    similarityPercent: toPercent(body?.similarity),
    reportAvailable: true,
    matchedSources: mapSources(body),
    highlightedPassages: mapHighlightedPassages(body),
    providerMeta: {
      provider: PROVIDER_ID,
      version: body?.version ?? null,
      plagiarismDetected: Boolean(body?.plagiarism_detected),
      matchCount: Array.isArray(body?.sources) ? body.sources.length : 0,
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
      similarityPercent: toPercent(report.similarity),
      reportAvailable: true,
      matchedSources: mapSources(report),
      highlightedPassages: mapHighlightedPassages(report),
      providerMeta: {
        provider: PROVIDER_ID,
        version: report.version ?? null,
        plagiarismDetected: Boolean(report.plagiarism_detected),
        matchCount: Array.isArray(report.sources) ? report.sources.length : 0,
      },
    };
  }
  return {
    status: STATUSES.COMPLETED,
    similarityPercent: null,
    reportAvailable: false,
    matchedSources: [],
    highlightedPassages: [],
    providerMeta: { provider: PROVIDER_ID },
  };
}

/**
 * Optional in-memory enrichment only.
 * Controllers must prefer Mongo `reportEvidence` / matchedSources and must not
 * require this cache. Returns null when expired/missing — never invents evidence.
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
  _clearReportCacheForTests,
};
