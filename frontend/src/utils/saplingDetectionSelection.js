/**
 * Sapling AI Detection & Plagiarism selection filters (Teacher Content Check only).
 * Does not affect normal academic uploads or Gemini AI Evaluation.
 */

export const SAPLING_DETECTION_EXTENSIONS = Object.freeze([
  "pdf",
  "docx",
  "pptx",
  "odt",
  "txt",
  "md",
  "html",
  "htm",
]);

export const SAPLING_MAX_FILE_BYTES = 30 * 1024 * 1024; // 30 MiB

export const SAPLING_NO_ELIGIBLE_MESSAGE =
  "No eligible student solution files are available for Sapling AI Detection & Plagiarism. Supported formats: PDF, DOCX, PPTX, ODT, TXT, MD, HTML, HTM (max 30 MB per file). Teacher assignment/reference files are never checked as student solutions.";

const EXT_SET = new Set(SAPLING_DETECTION_EXTENSIONS);

export function extensionOfFileName(fileName = "") {
  const base = String(fileName || "").split(/[\\/]/).pop() || "";
  const dot = base.lastIndexOf(".");
  if (dot < 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1).toLowerCase();
}

export function isSaplingDetectionExtension(fileNameOrExt) {
  const raw = String(fileNameOrExt || "").trim().toLowerCase();
  if (!raw) return false;
  const ext = raw.startsWith(".")
    ? raw.slice(1)
    : raw.includes(".")
      ? extensionOfFileName(raw)
      : raw;
  return EXT_SET.has(ext);
}

export function resolveSubmissionFileSize(submission) {
  const n = Number(submission?.fileSize ?? submission?.size ?? submission?.bytes);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Student solution rows only — never assignment question/reference materials.
 */
export function isSaplingEligibleStudentSubmission(submission) {
  if (!submission) return false;
  if (submission.isAssignmentMaterial || submission.isTeacherReference) {
    return false;
  }
  // Must be a student submission document (has student + solution file).
  const name =
    submission.originalFileName ||
    submission.submissionOriginalFileName ||
    submission.file ||
    "";
  if (!isSaplingDetectionExtension(name)) return false;
  const size = resolveSubmissionFileSize(submission);
  if (size != null && size > SAPLING_MAX_FILE_BYTES) return false;
  if (size != null && size <= 0) return false;
  return true;
}

export function filterSaplingEligibleSubmissions(submissions) {
  return (Array.isArray(submissions) ? submissions : []).filter((row) =>
    isSaplingEligibleStudentSubmission(row)
  );
}

export function describeSaplingEligibilityForAssignment({
  submissions,
  assignmentId,
} = {}) {
  const target = String(assignmentId || "").trim();
  const rows = (Array.isArray(submissions) ? submissions : []).filter(
    (sub) =>
      !target ||
      String(sub?.assignment?._id || sub?.assignment || "") === target
  );
  const eligible = filterSaplingEligibleSubmissions(rows);
  return {
    total: rows.length,
    eligibleCount: eligible.length,
    eligible,
    message: eligible.length ? null : SAPLING_NO_ELIGIBLE_MESSAGE,
  };
}
