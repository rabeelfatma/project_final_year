/**
 * Provider-agnostic plagiarism facade.
 *
 * Selects an adapter from PLAGIARISM_PROVIDER (server-only). When unset or
 * "none", uses the null adapter — feature UI stays available but no scores
 * are generated. Future providers register in `adapters` without changing
 * routes or Teacher UI components.
 *
 * Local Jaccard peer comparison must never be returned as a provider result.
 */

const {
  PROVIDER_NONE,
  MODES,
  STATUSES,
  NOT_CONNECTED_MESSAGE,
} = require("./plagiarism/constants");
const nullAdapter = require("./plagiarism/nullAdapter");

/**
 * Registry for future provider adapters.
 * Example (when a vendor is chosen):
 *   copyleaks: require("./plagiarism/copyleaksAdapter"),
 * Adapters must export: id, isConfigured, getConnectionState, readConfig,
 * createSubmission, getSubmissionStatus, getReport.
 */
const adapters = Object.freeze({
  // Intentionally empty until a provider is explicitly selected and implemented.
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
  const id = normalizeProviderId(env.PLAGIARISM_PROVIDER);
  if (id === PROVIDER_NONE) return nullAdapter;

  const adapter = adapters[id];
  if (!adapter) {
    return {
      id,
      readConfig() {
        return { providerId: id, studentRepoEnabled: false };
      },
      isConfigured() {
        return false;
      },
      getConnectionState() {
        return {
          connected: false,
          provider: id,
          status: STATUSES.PROVIDER_NOT_CONNECTED,
          modes: {
            external_sources: false,
            student_paper_repository: false,
          },
          message: `Plagiarism provider "${id}" is not implemented yet. ${NOT_CONNECTED_MESSAGE}`,
        };
      },
      async createSubmission() {
        const error = new Error(
          `Plagiarism provider "${id}" is not implemented yet.`
        );
        error.code = "PROVIDER_NOT_IMPLEMENTED";
        error.status = 503;
        throw error;
      },
      async getSubmissionStatus() {
        const error = new Error(
          `Plagiarism provider "${id}" is not implemented yet.`
        );
        error.code = "PROVIDER_NOT_IMPLEMENTED";
        error.status = 503;
        throw error;
      },
      async getReport() {
        const error = new Error(
          `Plagiarism provider "${id}" is not implemented yet.`
        );
        error.code = "PROVIDER_NOT_IMPLEMENTED";
        error.status = 503;
        throw error;
      },
    };
  }
  return adapter;
}

function readConfig(env = process.env) {
  return resolveAdapter(env).readConfig(env);
}

function isConfigured(env = process.env) {
  return Boolean(resolveAdapter(env).isConfigured(env));
}

function getConnectionState(env = process.env) {
  return resolveAdapter(env).getConnectionState(env);
}

function getActiveProviderId(env = process.env) {
  const state = getConnectionState(env);
  return state.provider || PROVIDER_NONE;
}

function assertValidMode(mode) {
  const value = String(mode || "").trim();
  if (value !== MODES.EXTERNAL_SOURCES && value !== MODES.STUDENT_PAPER_REPOSITORY) {
    const error = new Error(
      "Invalid check mode. Use external_sources or student_paper_repository."
    );
    error.code = "INVALID_MODE";
    error.status = 400;
    throw error;
  }
  return value;
}

async function createSubmission(payload, env = process.env) {
  return resolveAdapter(env).createSubmission(payload);
}

async function getSubmissionStatus(providerSubmissionId, env = process.env) {
  return resolveAdapter(env).getSubmissionStatus(providerSubmissionId);
}

async function getReport(providerReportId, env = process.env) {
  return resolveAdapter(env).getReport(providerReportId);
}

/** Public DTO — never include secrets or raw provider payloads. */
function toPublicCheck(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return {
    _id: plain._id,
    submission: plain.submission,
    assignment: plain.assignment,
    teacherId: plain.teacherId,
    studentId: plain.studentId,
    mode: plain.mode,
    checkKind: plain.checkKind || "plagiarism",
    runId: plain.runId || null,
    provider: plain.provider || PROVIDER_NONE,
    status: plain.status,
    checkType: "plagiarism",
    similarityPercent:
      plain.status === STATUSES.COMPLETED &&
      plain.similarityPercent !== null &&
      plain.similarityPercent !== undefined &&
      Number.isFinite(Number(plain.similarityPercent))
        ? Number(plain.similarityPercent)
        : null,
    matchedSources: Array.isArray(plain.matchedSources) ? plain.matchedSources : [],
    highlightedPassages: Array.isArray(plain.highlightedPassages)
      ? plain.highlightedPassages
      : [],
    reportAvailable: Boolean(plain.reportAvailable && plain.providerReportId),
    errorCode: plain.errorCode || "",
    errorMessage: plain.errorMessage || "",
    requestedAt: plain.requestedAt || plain.createdAt || null,
    completedAt: plain.completedAt || null,
    student: plain.student || null,
    assignmentTitle: plain.assignmentTitle || null,
    submissionOriginalFileName: plain.submissionOriginalFileName || null,
  };
}

module.exports = {
  MODES,
  STATUSES,
  PROVIDER_NONE,
  NOT_CONNECTED_MESSAGE,
  adapters,
  resolveAdapter,
  readConfig,
  isConfigured,
  getConnectionState,
  getActiveProviderId,
  assertValidMode,
  createSubmission,
  getSubmissionStatus,
  getReport,
  toPublicCheck,
};
