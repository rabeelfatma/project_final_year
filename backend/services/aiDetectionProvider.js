/**
 * Provider-agnostic AI detection facade.
 *
 * Selects an adapter from AI_DETECTION_PROVIDER (server-only). When unset or
 * "none", uses the null adapter — UI stays available but no AI probabilities
 * are generated. Future providers register in `adapters` without changing
 * Teacher UI components.
 *
 * Gemini assignment evaluation is a separate grading feature and must never
 * be returned as an AI-detection probability.
 */

const {
  PROVIDER_NONE,
  STATUSES,
  NOT_CONNECTED_MESSAGE,
} = require("./aiDetection/constants");
const nullAdapter = require("./aiDetection/nullAdapter");

/**
 * Registry for AI-detection adapters.
 * Select via AI_DETECTION_PROVIDER (e.g. sapling).
 */
const adapters = Object.freeze({
  sapling: require("./aiDetection/saplingAdapter"),
});

function normalizeProviderId(value) {
  const id = String(value || "")
    .trim()
    .toLowerCase();
  if (!id || id === "none" || id === "off" || id === "disabled" || id === "false") {
    return PROVIDER_NONE;
  }
  return id;
}

function resolveAdapter(env = process.env) {
  const id = normalizeProviderId(env.AI_DETECTION_PROVIDER);
  if (id === PROVIDER_NONE) return nullAdapter;

  const adapter = adapters[id];
  if (!adapter) {
    return {
      id,
      readConfig() {
        return { providerId: id };
      },
      isConfigured() {
        return false;
      },
      getConnectionState() {
        return {
          connected: false,
          provider: id,
          status: STATUSES.PROVIDER_NOT_CONNECTED,
          message: `AI detection provider "${id}" is not implemented yet. ${NOT_CONNECTED_MESSAGE}`,
        };
      },
      async createSubmission() {
        const error = new Error(
          `AI detection provider "${id}" is not implemented yet.`
        );
        error.code = "PROVIDER_NOT_IMPLEMENTED";
        error.status = 503;
        throw error;
      },
      async getSubmissionStatus() {
        const error = new Error(
          `AI detection provider "${id}" is not implemented yet.`
        );
        error.code = "PROVIDER_NOT_IMPLEMENTED";
        error.status = 503;
        throw error;
      },
      async getReport() {
        const error = new Error(
          `AI detection provider "${id}" is not implemented yet.`
        );
        error.code = "PROVIDER_NOT_IMPLEMENTED";
        error.status = 503;
        throw error;
      },
    };
  }
  return adapter;
}

function getActiveProviderId(env = process.env) {
  return normalizeProviderId(env.AI_DETECTION_PROVIDER);
}

function isConfigured(env = process.env) {
  return Boolean(resolveAdapter(env).isConfigured(env));
}

function getConnectionState(env = process.env) {
  return resolveAdapter(env).getConnectionState(env);
}

function readConfig(env = process.env) {
  return resolveAdapter(env).readConfig(env);
}

async function createSubmission(payload, env = process.env) {
  return resolveAdapter(env).createSubmission(payload, env);
}

async function getSubmissionStatus(providerSubmissionId, env = process.env) {
  return resolveAdapter(env).getSubmissionStatus(providerSubmissionId, env);
}

async function getReport(providerReportId, env = process.env) {
  return resolveAdapter(env).getReport(providerReportId, env);
}

function toPublicCheck(row) {
  if (!row || typeof row !== "object") return null;
  const aiProbability =
    row.status === STATUSES.COMPLETED &&
    row.aiProbability !== null &&
    row.aiProbability !== undefined &&
    Number.isFinite(Number(row.aiProbability))
      ? Number(row.aiProbability)
      : null;

  const meta =
    row.providerMeta && typeof row.providerMeta === "object" ? row.providerMeta : {};

  return {
    _id: row._id,
    submission: row.submission,
    assignment: row.assignment,
    teacherId: row.teacherId,
    studentId: row.studentId,
    checkKind: row.checkKind || "ai_detection",
    runId: row.runId || null,
    provider: row.provider || PROVIDER_NONE,
    providerSubmissionId: row.providerSubmissionId || null,
    providerReportId: row.providerReportId || null,
    status: row.status || STATUSES.PROVIDER_NOT_CONNECTED,
    aiProbability,
    reportAvailable: Boolean(row.reportAvailable) && aiProbability !== null,
    errorCode: row.errorCode || "",
    errorMessage: row.errorMessage || "",
    requestedAt: row.requestedAt || row.createdAt || null,
    completedAt: row.completedAt || null,
    createdAt: row.createdAt || null,
    student: row.student || null,
    assignmentTitle: row.assignmentTitle || "",
    submissionOriginalFileName: row.submissionOriginalFileName || "",
    checkType: "ai_detection",
    // Safe summary fields only — full evidence is via getReport.
    verdict: meta.verdict ?? null,
    providerMeta: {
      verdict: meta.verdict ?? null,
      aiFraction: meta.aiFraction ?? null,
      version: meta.version ?? null,
      lowConfidence: Boolean(meta.lowConfidence),
    },
  };
}

module.exports = {
  PROVIDER_NONE,
  STATUSES,
  NOT_CONNECTED_MESSAGE,
  adapters,
  getActiveProviderId,
  isConfigured,
  getConnectionState,
  readConfig,
  createSubmission,
  getSubmissionStatus,
  getReport,
  toPublicCheck,
  resolveAdapter,
};
