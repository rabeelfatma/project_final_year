/**
 * Teacher-dashboard-only status map — single source of truth for dropdown
 * options, filter values, pill labels, colours, and tooltips.
 * Frontend mapping only; never invents backend enums or DB values.
 */

export const TEACHER_STATUS = Object.freeze({
  ALL: "all",
  // Submissions
  AWAITING: "awaiting",
  AI_PROCESSING: "ai_processing",
  AI_GRADED: "ai_graded",
  GRADED: "graded",
  PUBLISHED: "published",
  FAILED: "failed",
  // Detection (Plagiarism & History)
  NOT_CHECKED: "not_checked",
  IN_PROGRESS: "in_progress",
  COMPLETED: "completed",
});

/** @type {Record<string, { key: string, label: string, labelUpper?: string, color: string, tooltip: string }>} */
export const teacherStatusConfig = Object.freeze({
  [TEACHER_STATUS.AWAITING]: {
    key: TEACHER_STATUS.AWAITING,
    label: "Awaiting Evaluation",
    labelUpper: "AWAITING EVALUATION",
    color: "#fbbf24",
    tooltip: "Waiting for AI or teacher evaluation.",
  },
  [TEACHER_STATUS.AI_PROCESSING]: {
    key: TEACHER_STATUS.AI_PROCESSING,
    label: "AI Processing",
    labelUpper: "AI PROCESSING",
    color: "#60a5fa",
    tooltip: "AI evaluation is currently running.",
  },
  [TEACHER_STATUS.AI_GRADED]: {
    key: TEACHER_STATUS.AI_GRADED,
    label: "AI Graded",
    labelUpper: "AI GRADED",
    color: "#2dd4bf",
    tooltip: "AI evaluation finished. Teacher review may still be pending.",
  },
  [TEACHER_STATUS.GRADED]: {
    key: TEACHER_STATUS.GRADED,
    label: "Graded",
    labelUpper: "GRADED",
    color: "#4ade80",
    tooltip: "Teacher grade has been entered.",
  },
  [TEACHER_STATUS.PUBLISHED]: {
    key: TEACHER_STATUS.PUBLISHED,
    label: "Published",
    labelUpper: "PUBLISHED",
    color: "#c4b5fd",
    tooltip: "Results have been published to the student.",
  },
  [TEACHER_STATUS.FAILED]: {
    key: TEACHER_STATUS.FAILED,
    label: "Failed",
    labelUpper: "FAILED",
    color: "#f87171",
    tooltip: "Could not be completed. Try again.",
  },
  [TEACHER_STATUS.NOT_CHECKED]: {
    key: TEACHER_STATUS.NOT_CHECKED,
    label: "Not Checked",
    color: "#22d3ee",
    tooltip: "No AI or plagiarism check has been run yet.",
  },
  [TEACHER_STATUS.IN_PROGRESS]: {
    key: TEACHER_STATUS.IN_PROGRESS,
    label: "In Progress",
    color: "#60a5fa",
    tooltip: "A check is queued or currently running.",
  },
  [TEACHER_STATUS.COMPLETED]: {
    key: TEACHER_STATUS.COMPLETED,
    label: "Completed",
    color: "#4ade80",
    tooltip: "All requested checks finished successfully.",
  },
});

export const SUBMISSION_STATUS_FILTER_OPTIONS = Object.freeze([
  TEACHER_STATUS.ALL,
  TEACHER_STATUS.AWAITING,
  TEACHER_STATUS.AI_PROCESSING,
  TEACHER_STATUS.AI_GRADED,
  TEACHER_STATUS.GRADED,
  TEACHER_STATUS.PUBLISHED,
  TEACHER_STATUS.FAILED,
]);

export const DETECTION_STATUS_FILTER_OPTIONS = Object.freeze([
  TEACHER_STATUS.ALL,
  TEACHER_STATUS.NOT_CHECKED,
  TEACHER_STATUS.IN_PROGRESS,
  TEACHER_STATUS.COMPLETED,
  TEACHER_STATUS.FAILED,
]);

export const HISTORY_STATUS_FILTER_OPTIONS = Object.freeze([
  TEACHER_STATUS.ALL,
  TEACHER_STATUS.IN_PROGRESS,
  TEACHER_STATUS.COMPLETED,
  TEACHER_STATUS.FAILED,
]);

/** Evaluation History (AI Evaluate runs) status dropdown. */
export const EVALUATION_HISTORY_STATUS_FILTER_OPTIONS = Object.freeze([
  TEACHER_STATUS.ALL,
  TEACHER_STATUS.AI_PROCESSING,
  TEACHER_STATUS.AI_GRADED,
  TEACHER_STATUS.GRADED,
  TEACHER_STATUS.PUBLISHED,
  TEACHER_STATUS.FAILED,
]);

function normalizeRaw(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

/** Map raw provider/check status → teacher detection key (provider_not_connected → failed). */
export function normalizeTeacherDetectionRawStatus(raw) {
  const value = normalizeRaw(raw);
  if (!value) return null;
  if (value === "provider_not_connected") return TEACHER_STATUS.FAILED;
  if (value === "queued" || value === "processing" || value === "running") {
    return TEACHER_STATUS.IN_PROGRESS;
  }
  if (value === "completed") return TEACHER_STATUS.COMPLETED;
  if (value === "failed" || value === "error") return TEACHER_STATUS.FAILED;
  if (value === "not_checked" || value === "pending") return TEACHER_STATUS.NOT_CHECKED;
  // Legacy frontend-only "partially_checked" collapses to in progress.
  if (value === "partially_checked") return TEACHER_STATUS.IN_PROGRESS;
  if (value === "in_progress") return TEACHER_STATUS.IN_PROGRESS;
  return null;
}

function isRunningKey(key) {
  return key === TEACHER_STATUS.IN_PROGRESS;
}

function isCompletedKey(key) {
  return key === TEACHER_STATUS.COMPLETED;
}

function isFailedKey(key) {
  return key === TEACHER_STATUS.FAILED;
}

/**
 * Derive a single detection status from AI + plagiarism sides.
 * Order: any Failed → any running → all finished → nothing run.
 */
export function deriveTeacherDetectionPairStatus(
  aiStatus,
  plagiarismStatus,
  { treatAsBoth = false } = {}
) {
  const aiKey = normalizeTeacherDetectionRawStatus(aiStatus);
  const plagKey = normalizeTeacherDetectionRawStatus(plagiarismStatus);
  const hasAi = aiKey != null;
  const hasPlag = plagKey != null;

  if (!hasAi && !hasPlag) return TEACHER_STATUS.NOT_CHECKED;

  const bothSides = treatAsBoth || (hasAi && hasPlag);

  if (bothSides) {
    if (isFailedKey(aiKey) || isFailedKey(plagKey)) return TEACHER_STATUS.FAILED;
    if (isRunningKey(aiKey) || isRunningKey(plagKey)) return TEACHER_STATUS.IN_PROGRESS;
    if (isCompletedKey(aiKey) && isCompletedKey(plagKey)) {
      return TEACHER_STATUS.COMPLETED;
    }
    // One side finished / missing / not finished — still in progress until both complete.
    if (hasAi || hasPlag) return TEACHER_STATUS.IN_PROGRESS;
    return TEACHER_STATUS.NOT_CHECKED;
  }

  const only = hasAi ? aiKey : plagKey;
  if (isFailedKey(only)) return TEACHER_STATUS.FAILED;
  if (isRunningKey(only)) return TEACHER_STATUS.IN_PROGRESS;
  if (isCompletedKey(only)) return TEACHER_STATUS.COMPLETED;
  return TEACHER_STATUS.NOT_CHECKED;
}

/** History / merged row → teacher status key. */
export function mapTeacherHistoryStatus(row) {
  const checkType = String(row?.checkType || "").toLowerCase();
  const aiKind = String(row?.aiRow?.checkKind || "").toLowerCase();
  const plagKind = String(row?.plagiarismRow?.checkKind || "").toLowerCase();
  const treatAsBoth =
    checkType === "both" ||
    aiKind === "both" ||
    plagKind === "both" ||
    (Boolean(row?.aiStatus || row?.aiDetectionCheckId || row?.aiRow) &&
      Boolean(row?.plagiarismStatus || row?.plagiarismCheckId || row?.plagiarismRow));

  if (treatAsBoth) {
    return deriveTeacherDetectionPairStatus(row?.aiStatus, row?.plagiarismStatus, {
      treatAsBoth: true,
    });
  }

  const raw = row?.status || row?.aiStatus || row?.plagiarismStatus;
  return (
    normalizeTeacherDetectionRawStatus(raw) || TEACHER_STATUS.NOT_CHECKED
  );
}

/** Submission raw status → teacher status key. */
export function mapTeacherSubmissionStatus(rawStatus) {
  const value = String(rawStatus || "").trim();
  const lower = value.toLowerCase();
  if (value === "PUBLISHED" || lower === "published") return TEACHER_STATUS.PUBLISHED;
  if (value === "AI_GRADED") return TEACHER_STATUS.AI_GRADED;
  if (value === "AI_PROCESSING") return TEACHER_STATUS.AI_PROCESSING;
  if (["graded", "GRADED", "Graded", "REVIEWED"].includes(value)) {
    return TEACHER_STATUS.GRADED;
  }
  if (lower === "failed" || lower === "error" || value === "FAILED") {
    return TEACHER_STATUS.FAILED;
  }
  return TEACHER_STATUS.AWAITING;
}

export function teacherStatusMatchesFilter(mappedKey, filterValue) {
  const filter = String(filterValue || TEACHER_STATUS.ALL);
  if (filter === TEACHER_STATUS.ALL) return true;
  // Legacy filter value from older UI sessions.
  if (filter === "partially_checked") {
    return mappedKey === TEACHER_STATUS.IN_PROGRESS;
  }
  return String(mappedKey) === filter;
}

export function getTeacherStatusMeta(key) {
  if (key === "partially_checked") {
    return teacherStatusConfig[TEACHER_STATUS.IN_PROGRESS];
  }
  return teacherStatusConfig[key] || teacherStatusConfig[TEACHER_STATUS.NOT_CHECKED];
}

export function teacherStatusFilterLabel(key) {
  if (key === TEACHER_STATUS.ALL) return "All Statuses";
  return getTeacherStatusMeta(key).label;
}

export function teacherStatusPillClass(key) {
  const resolved =
    key === "partially_checked" ? TEACHER_STATUS.IN_PROGRESS : key;
  return `teacher-status-pill teacher-status-pill--${resolved}`;
}

export function teacherSubmissionPillClass(key) {
  return `qc-status-badge qc-submissions-status teacher-sub-status teacher-sub-status--${key}`;
}
