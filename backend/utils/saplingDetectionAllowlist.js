/**
 * Sapling AI Detection & Plagiarism restrictions ONLY.
 * Does not affect normal academic uploads (200 MiB / full allowlist)
 * or Gemini AI Evaluation.
 */

const path = require("path");

const SAPLING_DETECTION_EXTENSIONS = Object.freeze([
  ".pdf",
  ".docx",
  ".pptx",
  ".odt",
  ".txt",
  ".md",
  ".html",
  ".htm",
]);

const SAPLING_DETECTION_EXT_SET = new Set(SAPLING_DETECTION_EXTENSIONS);

/** Sapling file endpoints: 30 MB per file. */
const SAPLING_MAX_FILE_BYTES = 30 * 1024 * 1024;

const NO_ELIGIBLE_MESSAGE =
  "No eligible student solution files are available for Sapling AI Detection & Plagiarism. Supported formats: PDF, DOCX, PPTX, ODT, TXT, MD, HTML, HTM (max 30 MB per file). Teacher assignment/reference files are never checked as student solutions.";

function normalizeExt(nameOrExt) {
  const raw = String(nameOrExt || "").trim().toLowerCase();
  if (!raw) return "";
  const base = path.basename(raw.replace(/\\/g, "/"));
  const dot = base.lastIndexOf(".");
  if (dot < 0) {
    return raw.startsWith(".") ? raw : `.${raw}`;
  }
  return base.slice(dot).toLowerCase();
}

function extensionOfSubmission(submission) {
  const name =
    submission?.originalFileName ||
    submission?.submissionOriginalFileName ||
    submission?.file ||
    "";
  return normalizeExt(name);
}

function isSaplingDetectionExtension(nameOrExt) {
  const ext = normalizeExt(nameOrExt);
  return SAPLING_DETECTION_EXT_SET.has(ext);
}

function resolveDeclaredSize(submission) {
  const candidates = [
    submission?.fileSize,
    submission?.size,
    submission?.bytes,
  ];
  for (const value of candidates) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

/**
 * Synchronous eligibility using filename + known size.
 * When size is unknown (null), extension-only gate applies; callers that can
 * resolve storage size should re-check with evaluateSaplingDetectionFileAsync.
 */
function evaluateSaplingDetectionFile({
  originalFileName,
  filePath,
  fileSize,
} = {}) {
  const name = originalFileName || filePath || "";
  if (!isSaplingDetectionExtension(name)) {
    return {
      ok: false,
      code: "SAPLING_UNSUPPORTED_TYPE",
      message:
        "This file type is not supported for Sapling AI Detection & Plagiarism. Use PDF, DOCX, PPTX, ODT, TXT, MD, HTML, or HTM.",
    };
  }
  if (fileSize != null && Number.isFinite(Number(fileSize))) {
    const size = Number(fileSize);
    if (size <= 0) {
      return {
        ok: false,
        code: "SAPLING_EMPTY_FILE",
        message: "The student solution file is empty.",
      };
    }
    if (size > SAPLING_MAX_FILE_BYTES) {
      return {
        ok: false,
        code: "SAPLING_FILE_TOO_LARGE",
        message:
          "Student solution files larger than 30 MB cannot be checked with Sapling AI Detection & Plagiarism.",
      };
    }
  }
  return { ok: true, extension: normalizeExt(name) };
}

function isSaplingEligibleSubmission(submission) {
  if (!submission) return false;
  // Never treat teacher assignment materials as student solutions.
  if (submission.isAssignmentMaterial || submission.isTeacherReference) {
    return false;
  }
  const result = evaluateSaplingDetectionFile({
    originalFileName: submission.originalFileName || submission.file,
    filePath: submission.file,
    fileSize: resolveDeclaredSize(submission),
  });
  return result.ok;
}

function filterSaplingEligibleSubmissions(submissions) {
  return (Array.isArray(submissions) ? submissions : []).filter((row) =>
    isSaplingEligibleSubmission(row)
  );
}

/**
 * Resolve byte length from object storage / local disk when needed.
 * @param {object} submission
 * @param {{ getByteLength?: (stored: string) => Promise<number|null> }} [deps]
 */
async function evaluateSaplingDetectionSubmission(submission, deps = {}) {
  const base = evaluateSaplingDetectionFile({
    originalFileName: submission?.originalFileName || submission?.file,
    filePath: submission?.file,
    fileSize: resolveDeclaredSize(submission),
  });
  if (!base.ok) return base;

  let size = resolveDeclaredSize(submission);
  if (size == null && submission?.file && typeof deps.getByteLength === "function") {
    try {
      size = await deps.getByteLength(submission.file);
    } catch {
      size = null;
    }
  }
  if (size == null && submission?.file) {
    try {
      const storedFiles = require("./storedFiles");
      if (typeof storedFiles.getByteLength === "function") {
        size = await storedFiles.getByteLength(submission.file);
      }
    } catch {
      size = null;
    }
  }

  if (size == null || !Number.isFinite(Number(size)) || Number(size) <= 0) {
    return {
      ok: false,
      code: "SAPLING_SIZE_UNKNOWN",
      message:
        "Unable to verify the student solution file size for Sapling AI Detection & Plagiarism. Re-upload the solution or ensure the stored file is reachable.",
    };
  }

  return evaluateSaplingDetectionFile({
    originalFileName: submission?.originalFileName || submission?.file,
    filePath: submission?.file,
    fileSize: size,
  });
}

module.exports = {
  SAPLING_DETECTION_EXTENSIONS,
  SAPLING_MAX_FILE_BYTES,
  NO_ELIGIBLE_MESSAGE,
  normalizeExt,
  extensionOfSubmission,
  isSaplingDetectionExtension,
  evaluateSaplingDetectionFile,
  isSaplingEligibleSubmission,
  filterSaplingEligibleSubmissions,
  evaluateSaplingDetectionSubmission,
};
