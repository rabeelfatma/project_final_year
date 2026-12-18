/**
 * Pure helpers for Teacher Content Check (AI Detection & Plagiarism).
 * Isolated for unit tests — no network / DOM.
 */

export const CONTENT_CHECK_TYPES = Object.freeze({
  AI_DETECTION: "ai_detection",
  PLAGIARISM: "plagiarism",
  BOTH: "both",
});

export const CONTENT_CHECK_TYPE_LABELS = Object.freeze({
  [CONTENT_CHECK_TYPES.AI_DETECTION]: "AI Detection",
  [CONTENT_CHECK_TYPES.PLAGIARISM]: "Plagiarism Check",
  [CONTENT_CHECK_TYPES.BOTH]: "Both (AI & Plagiarism)",
});

export function isValidContentCheckType(value) {
  return Object.values(CONTENT_CHECK_TYPES).includes(String(value || ""));
}

export function normalizeContentCheckType(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === CONTENT_CHECK_TYPES.AI_DETECTION) return CONTENT_CHECK_TYPES.AI_DETECTION;
  if (raw === CONTENT_CHECK_TYPES.BOTH) return CONTENT_CHECK_TYPES.BOTH;
  return CONTENT_CHECK_TYPES.PLAGIARISM;
}

export function contentCheckTypeLabel(value) {
  const type = normalizeContentCheckType(value);
  return CONTENT_CHECK_TYPE_LABELS[type] || CONTENT_CHECK_TYPE_LABELS[CONTENT_CHECK_TYPES.PLAGIARISM];
}

export function describeContentCheckRequirements({ assignmentIds, checkType } = {}) {
  const hasAssignments = Array.isArray(assignmentIds)
    ? assignmentIds.map(String).filter(Boolean).length > 0
    : false;
  if (hasAssignments && isValidContentCheckType(checkType)) return null;
  if (!hasAssignments) return "Please select at least one assignment.";
  return "Please select a check type: AI Detection, Plagiarism Check, or Both.";
}

export function canRunContentCheck({ assignmentIds, checkType } = {}) {
  return describeContentCheckRequirements({ assignmentIds, checkType }) === null;
}

/**
 * Merge plagiarism + AI detection history into unified Content Check History rows.
 * Never invents scores — only maps real API fields.
 */
export function mergeContentCheckHistory({
  plagiarismChecks = [],
  aiDetectionChecks = [],
} = {}) {
  const plagRows = Array.isArray(plagiarismChecks) ? plagiarismChecks : [];
  const aiRows = Array.isArray(aiDetectionChecks) ? aiDetectionChecks : [];

  const byRun = new Map();

  for (const row of plagRows) {
    const runId = String(row?.runId || "").trim();
    const key = runId
      ? `run:${runId}:${String(row?.submission || "")}`
      : `plag:${String(row?._id || "")}`;
    const existing = byRun.get(key) || {
      id: key,
      runId: runId || null,
      plagiarismCheckId: null,
      aiDetectionCheckId: null,
      assignment: row.assignment,
      assignmentTitle: row.assignmentTitle || "Assignment",
      student: row.student || null,
      submission: row.submission,
      requestedAt: row.requestedAt || row.createdAt || null,
      plagiarismStatus: null,
      similarityPercent: null,
      aiStatus: null,
      aiProbability: null,
      checkType: CONTENT_CHECK_TYPES.PLAGIARISM,
      status: row.status || "",
      reportAvailable: false,
      plagiarismRow: null,
      aiRow: null,
    };
    existing.plagiarismCheckId = row._id;
    existing.plagiarismStatus = row.status || null;
    existing.similarityPercent =
      row.status === "completed" &&
      row.similarityPercent !== null &&
      row.similarityPercent !== undefined &&
      Number.isFinite(Number(row.similarityPercent))
        ? Number(row.similarityPercent)
        : null;
    existing.plagiarismRow = row;
    existing.reportAvailable = Boolean(existing.reportAvailable || row.reportAvailable);
    if (row.checkKind === "both" || existing.aiDetectionCheckId) {
      existing.checkType = CONTENT_CHECK_TYPES.BOTH;
    } else {
      existing.checkType = CONTENT_CHECK_TYPES.PLAGIARISM;
    }
    existing.status = pickCombinedStatus(existing.plagiarismStatus, existing.aiStatus);
    const ts = new Date(row.requestedAt || row.createdAt || 0).getTime();
    const prev = new Date(existing.requestedAt || 0).getTime();
    if (Number.isFinite(ts) && ts > prev) existing.requestedAt = row.requestedAt || row.createdAt;
    byRun.set(key, existing);
  }

  for (const row of aiRows) {
    const runId = String(row?.runId || "").trim();
    const key = runId
      ? `run:${runId}:${String(row?.submission || "")}`
      : `ai:${String(row?._id || "")}`;
    const existing = byRun.get(key) || {
      id: key,
      runId: runId || null,
      plagiarismCheckId: null,
      aiDetectionCheckId: null,
      assignment: row.assignment,
      assignmentTitle: row.assignmentTitle || "Assignment",
      student: row.student || null,
      submission: row.submission,
      requestedAt: row.requestedAt || row.createdAt || null,
      plagiarismStatus: null,
      similarityPercent: null,
      aiStatus: null,
      aiProbability: null,
      checkType: CONTENT_CHECK_TYPES.AI_DETECTION,
      status: row.status || "",
      reportAvailable: false,
      plagiarismRow: null,
      aiRow: null,
    };
    existing.aiDetectionCheckId = row._id;
    existing.aiStatus = row.status || null;
    existing.aiProbability =
      row.status === "completed" &&
      row.aiProbability !== null &&
      row.aiProbability !== undefined &&
      Number.isFinite(Number(row.aiProbability))
        ? Number(row.aiProbability)
        : null;
    existing.aiRow = row;
    existing.reportAvailable = Boolean(existing.reportAvailable || row.reportAvailable);
    if (row.checkKind === "both" || existing.plagiarismCheckId) {
      existing.checkType = CONTENT_CHECK_TYPES.BOTH;
    } else {
      existing.checkType = CONTENT_CHECK_TYPES.AI_DETECTION;
    }
    existing.status = pickCombinedStatus(existing.plagiarismStatus, existing.aiStatus);
    const ts = new Date(row.requestedAt || row.createdAt || 0).getTime();
    const prev = new Date(existing.requestedAt || 0).getTime();
    if (Number.isFinite(ts) && ts > prev) existing.requestedAt = row.requestedAt || row.createdAt;
    if (!existing.assignmentTitle && row.assignmentTitle) {
      existing.assignmentTitle = row.assignmentTitle;
    }
    if (!existing.student && row.student) existing.student = row.student;
    byRun.set(key, existing);
  }

  return [...byRun.values()].sort((a, b) => {
    const aMs = new Date(a.requestedAt || 0).getTime();
    const bMs = new Date(b.requestedAt || 0).getTime();
    return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
  });
}

function pickCombinedStatus(plagiarismStatus, aiStatus) {
  const statuses = [plagiarismStatus, aiStatus].filter(Boolean);
  if (!statuses.length) return "";
  if (statuses.some((s) => s === "queued" || s === "processing")) return "processing";
  if (statuses.every((s) => s === "completed")) return "completed";
  if (statuses.some((s) => s === "failed")) return "failed";
  if (statuses.some((s) => s === "provider_not_connected")) return "provider_not_connected";
  return statuses[0];
}

export function filterContentCheckHistory({
  rows,
  search = "",
  assignmentFilter = "all",
  statusFilter = "all",
  checkTypeFilter = "all",
} = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const q = String(search || "").trim().toLowerCase();
  const assignmentId = String(assignmentFilter || "all");
  const status = String(statusFilter || "all");
  const checkType = String(checkTypeFilter || "all");

  return list.filter((row) => {
    if (assignmentId !== "all") {
      const id = String(row?.assignment?._id || row?.assignment || "");
      if (id !== assignmentId) return false;
    }
    if (checkType !== "all" && String(row?.checkType || "") !== checkType) return false;
    if (status !== "all") {
      const derived = String(row?.status || "");
      if (status === "in_progress") {
        if (derived !== "processing" && derived !== "queued") return false;
      } else if (derived !== status) {
        return false;
      }
    }
    if (q) {
      const title = String(row?.assignmentTitle || "").toLowerCase();
      const student = String(row?.student?.name || "").toLowerCase();
      const reg = String(row?.student?.registrationNumber || "").toLowerCase();
      if (!title.includes(q) && !student.includes(q) && !reg.includes(q)) {
        return false;
      }
    }
    return true;
  });
}

export function filterEvaluationHistory({
  evaluations,
  search = "",
  assignmentFilter = "all",
  statusFilter = "all",
} = {}) {
  const list = Array.isArray(evaluations) ? evaluations : [];
  const q = String(search || "").trim().toLowerCase();
  const assignmentId = String(assignmentFilter || "all");
  const status = String(statusFilter || "all");

  return list.filter((row) => {
    if (assignmentId !== "all") {
      const id = String(row?.assignmentId || row?.assignment?._id || "");
      if (id !== assignmentId) return false;
    }
    if (status !== "all") {
      if (status === "published" && row?.publicationStatus !== "published") return false;
      if (status === "unpublished" && row?.publicationStatus !== "unpublished") return false;
      if (
        status !== "published" &&
        status !== "unpublished" &&
        String(row?.status || "").toLowerCase() !== status
      ) {
        return false;
      }
    }
    if (q) {
      const title = String(row?.assignmentTitle || "").toLowerCase();
      const student = String(row?.student?.name || "").toLowerCase();
      if (!title.includes(q) && !student.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Latest real AI / plagiarism percentages for an assignment (never invented).
 */
function sortNewestCheck(a, b) {
  const aMs = new Date(a?.requestedAt || a?.createdAt || 0).getTime();
  const bMs = new Date(b?.requestedAt || b?.createdAt || 0).getTime();
  return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
}

function matchAssignmentId(row, assignmentId) {
  return (
    String(row?.assignment?._id || row?.assignment || row?.assignmentId || "") ===
    String(assignmentId || "")
  );
}

function matchSubmissionId(row, submissionId) {
  const target = String(submissionId || "").trim();
  if (!target) return false;
  return String(row?.submission?._id || row?.submission || "") === target;
}

function scoreFromCompletedCheck(row, field) {
  if (!row || row.status !== "completed") return null;
  const value = row?.[field];
  if (value === null || value === undefined) return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

export function summarizeAssignmentDetectionScores(assignmentId, {
  plagiarismChecks = [],
  aiDetectionChecks = [],
} = {}) {
  const target = String(assignmentId || "").trim();
  if (!target) {
    return {
      aiProbability: null,
      similarityPercent: null,
      aiStatus: null,
      plagiarismStatus: null,
      latestAiRow: null,
      latestPlagiarismRow: null,
    };
  }

  const latestAi = (Array.isArray(aiDetectionChecks) ? aiDetectionChecks : [])
    .filter((row) => matchAssignmentId(row, target))
    .sort(sortNewestCheck)[0] || null;
  const latestPlag = (Array.isArray(plagiarismChecks) ? plagiarismChecks : [])
    .filter((row) => matchAssignmentId(row, target))
    .sort(sortNewestCheck)[0] || null;

  return {
    aiProbability: scoreFromCompletedCheck(latestAi, "aiProbability"),
    similarityPercent: scoreFromCompletedCheck(latestPlag, "similarityPercent"),
    aiStatus: latestAi?.status || null,
    plagiarismStatus: latestPlag?.status || null,
    latestAiRow: latestAi,
    latestPlagiarismRow: latestPlag,
  };
}

/**
 * Prefer submission-scoped checks; fall back to assignment latest.
 * Never invents percentages.
 */
export function summarizeSubmissionDetectionScores(
  submissionId,
  assignmentId,
  { plagiarismChecks = [], aiDetectionChecks = [] } = {}
) {
  const subId = String(submissionId || "").trim();
  const asgnId = String(assignmentId || "").trim();

  const pickLatest = (rows, preferSubmission) => {
    const list = Array.isArray(rows) ? rows : [];
    if (preferSubmission && subId) {
      const scoped = list
        .filter((row) => matchSubmissionId(row, subId))
        .sort(sortNewestCheck);
      if (scoped[0]) return scoped[0];
    }
    if (!asgnId) return null;
    return (
      list.filter((row) => matchAssignmentId(row, asgnId)).sort(sortNewestCheck)[0] ||
      null
    );
  };

  const latestAi = pickLatest(aiDetectionChecks, true);
  const latestPlag = pickLatest(plagiarismChecks, true);

  return {
    aiProbability: scoreFromCompletedCheck(latestAi, "aiProbability"),
    similarityPercent: scoreFromCompletedCheck(latestPlag, "similarityPercent"),
    aiStatus: latestAi?.status || null,
    plagiarismStatus: latestPlag?.status || null,
    latestAiRow: latestAi,
    latestPlagiarismRow: latestPlag,
  };
}

export function deriveAssignmentContentCheckStatus(assignmentId, {
  plagiarismChecks = [],
  aiDetectionChecks = [],
} = {}) {
  const target = String(assignmentId || "").trim();
  if (!target) return "not_checked";
  const rows = [
    ...(Array.isArray(plagiarismChecks) ? plagiarismChecks : []),
    ...(Array.isArray(aiDetectionChecks) ? aiDetectionChecks : []),
  ]
    .filter((row) => {
      const id = String(row?.assignment?._id || row?.assignment || row?.assignmentId || "");
      return id === target;
    })
    .sort((a, b) => {
      const aMs = new Date(a?.requestedAt || a?.createdAt || 0).getTime();
      const bMs = new Date(b?.requestedAt || b?.createdAt || 0).getTime();
      return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
    });

  if (!rows.length) return "not_checked";
  if (rows.some((row) => row?.status === "queued" || row?.status === "processing")) {
    return "in_progress";
  }
  const latest = rows[0]?.status;
  if (latest === "completed") return "completed";
  if (latest === "failed") return "failed";
  if (latest === "provider_not_connected") return "provider_not_connected";
  return "not_checked";
}
