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
  // Must belong to a student — never treat teacher question/reference materials as solutions.
  const hasStudent = Boolean(
    submission.student ||
      submission.studentId ||
      submission.studentName ||
      submission.studentRegNo
  );
  if (!hasStudent) return false;
  const name =
    submission.originalFileName ||
    submission.submissionOriginalFileName ||
    "";
  // Require an original solution filename (not assignment question path alone).
  if (!name && !submission.file) return false;
  const checkName = name || String(submission.file || "");
  if (!isSaplingDetectionExtension(checkName)) return false;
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

/** Concise label derived from the real Sapling allowlist — no duplicate hardcoded UI lists. */
export function saplingSupportedExtensionsLabel() {
  return SAPLING_DETECTION_EXTENSIONS.map((ext) =>
    String(ext || "").toUpperCase()
  ).join(", ");
}

/**
 * Keep only assignments that have at least one eligible student solution file.
 * Teacher question/reference files never count.
 */
export function filterAssignmentsWithEligibleSubmissions(
  assignments,
  submissions
) {
  const rows = Array.isArray(assignments) ? assignments : [];
  const allSubs = Array.isArray(submissions) ? submissions : [];
  return rows.filter((asgn) => {
    const id = String(asgn?._id || "").trim();
    if (!id) return false;
    const related = allSubs.filter(
      (sub) => String(sub?.assignment?._id || sub?.assignment || "") === id
    );
    return filterSaplingEligibleSubmissions(related).length > 0;
  });
}

/**
 * Flatten eligible student solutions for detection cards (one row per submission).
 */
export function buildEligibleDetectionSubmissionRows(assignments, submissions) {
  const asgnList = Array.isArray(assignments) ? assignments : [];
  const allSubs = Array.isArray(submissions) ? submissions : [];
  const rows = [];
  for (const asgn of asgnList) {
    const assignmentId = String(asgn?._id || "").trim();
    if (!assignmentId) continue;
    const related = allSubs.filter(
      (sub) =>
        String(sub?.assignment?._id || sub?.assignment || "") === assignmentId
    );
    for (const sub of filterSaplingEligibleSubmissions(related)) {
      rows.push({ assignment: asgn, assignmentId, submission: sub });
    }
  }
  return rows;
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
