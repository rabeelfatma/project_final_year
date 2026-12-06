/**
 * Default plagiarism adapter when no external provider is selected.
 * Never invents similarity scores. Never calls third-party APIs.
 */

const {
  PROVIDER_NONE,
  STATUSES,
  NOT_CONNECTED_MESSAGE,
} = require("./constants");

function readConfig() {
  return {
    providerId: PROVIDER_NONE,
    studentRepoEnabled: false,
  };
}

function isConfigured() {
  return false;
}

function getConnectionState() {
  return {
    connected: false,
    provider: PROVIDER_NONE,
    status: STATUSES.PROVIDER_NOT_CONNECTED,
    modes: {
      external_sources: false,
      student_paper_repository: false,
    },
    message: NOT_CONNECTED_MESSAGE,
  };
}

async function createSubmission() {
  const error = new Error(NOT_CONNECTED_MESSAGE);
  error.code = "PROVIDER_NOT_CONNECTED";
  error.status = 503;
  throw error;
}

async function getSubmissionStatus() {
  const error = new Error(NOT_CONNECTED_MESSAGE);
  error.code = "PROVIDER_NOT_CONNECTED";
  error.status = 503;
  throw error;
}

async function getReport() {
  const error = new Error(NOT_CONNECTED_MESSAGE);
  error.code = "PROVIDER_NOT_CONNECTED";
  error.status = 503;
  throw error;
}

module.exports = {
  id: PROVIDER_NONE,
  readConfig,
  isConfigured,
  getConnectionState,
  createSubmission,
  getSubmissionStatus,
  getReport,
};
