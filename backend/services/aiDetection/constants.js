/**
 * Shared AI-detection constants (provider-agnostic).
 * Adapters register in aiDetectionProvider.js (e.g. sapling).
 */

const PROVIDER_NONE = "none";

const STATUSES = Object.freeze({
  PROVIDER_NOT_CONNECTED: "provider_not_connected",
  QUEUED: "queued",
  PROCESSING: "processing",
  COMPLETED: "completed",
  FAILED: "failed",
});

const NOT_CONNECTED_MESSAGE =
  "No AI detection provider is connected. Configure a supported provider to enable AI detection checks.";

module.exports = {
  PROVIDER_NONE,
  STATUSES,
  NOT_CONNECTED_MESSAGE,
};
