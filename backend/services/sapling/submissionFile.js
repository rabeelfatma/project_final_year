/**
 * Load a student solution file for Sapling file endpoints.
 * Never loads teacher question/material files as submissions.
 */
const storedFiles = require("../../utils/storedFiles");
const {
  evaluateSaplingDetectionSubmission,
} = require("../../utils/saplingDetectionAllowlist");

function isTeacherMaterialSubmission(submission) {
  return Boolean(
    submission?.isAssignmentMaterial || submission?.isTeacherReference
  );
}

/**
 * @param {object} submission — Mongo Submission-like document
 * @returns {Promise<{ buffer: Buffer, fileName: string, mimeType: string, sizeBytes: number }>}
 */
async function loadStudentSolutionFile(submission) {
  if (!submission || !submission.file) {
    const error = new Error("Submission has no stored solution file.");
    error.code = "SUBMISSION_FILE_MISSING";
    error.status = 400;
    throw error;
  }

  if (isTeacherMaterialSubmission(submission)) {
    const error = new Error(
      "Teacher question files cannot be sent as student submissions."
    );
    error.code = "INVALID_FILE_ROLE";
    error.status = 400;
    throw error;
  }

  const eligibility = await evaluateSaplingDetectionSubmission(submission, {
    getByteLength: (stored) => storedFiles.getByteLength(stored),
  });
  if (!eligibility.ok) {
    const error = new Error(eligibility.message || "File is not eligible.");
    error.code = eligibility.code || "FILE_NOT_ELIGIBLE";
    error.status = 400;
    throw error;
  }

  const buffer = await storedFiles.readBuffer(submission.file);
  if (!buffer || !buffer.length) {
    const error = new Error("Submission file is empty or unreadable.");
    error.code = "SUBMISSION_FILE_EMPTY";
    error.status = 400;
    throw error;
  }

  const fileName = String(
    submission.originalFileName || submission.file || "submission.bin"
  ).replace(/[/\\]/g, "_");

  return {
    buffer,
    fileName,
    mimeType: String(submission.fileMimeType || "application/octet-stream"),
    sizeBytes: buffer.length,
  };
}

module.exports = {
  loadStudentSolutionFile,
  isTeacherMaterialSubmission,
};
