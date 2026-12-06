/**
 * Shared plagiarism-check constants (provider-agnostic).
 */

const PROVIDER_NONE = "none";

const MODES = Object.freeze({
  EXTERNAL_SOURCES: "external_sources",
  STUDENT_PAPER_REPOSITORY: "student_paper_repository",
});

const STATUSES = Object.freeze({
  PROVIDER_NOT_CONNECTED: "provider_not_connected",
  QUEUED: "queued",
  PROCESSING: "processing",
  COMPLETED: "completed",
  FAILED: "failed",
});

const NOT_CONNECTED_MESSAGE =
  "No plagiarism provider is connected. Configure a supported provider to enable plagiarism checks.";

module.exports = {
  PROVIDER_NONE,
  MODES,
  STATUSES,
  NOT_CONNECTED_MESSAGE,
};
