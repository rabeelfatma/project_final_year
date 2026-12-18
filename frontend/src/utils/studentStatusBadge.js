/**
 * Canonical student assignment status labels / tones for badges + filters.
 * Maps backend submission + schedule fields into a consistent set of statuses.
 * An assignment may carry multiple statuses at once (e.g. Active + Submitted).
 */
import { studentActivityState } from "./studentAssignmentActivity";

export const STUDENT_STATUS_OPTIONS = [
  { id: "all", label: "All statuses" },
  { id: "completed", label: "Completed" },
  { id: "submitted", label: "Submitted" },
  { id: "published", label: "Published" },
  { id: "in_progress", label: "In progress" },
  { id: "active", label: "Active" },
  { id: "deactive", label: "Deactive" },
  { id: "pending", label: "Pending" },
];

const STATUS_META = {
  completed: { id: "completed", label: "Completed", tone: "completed" },
  submitted: { id: "submitted", label: "Submitted", tone: "submitted" },
  published: { id: "published", label: "Published", tone: "published" },
  in_progress: { id: "in_progress", label: "In progress", tone: "in-progress" },
  active: { id: "active", label: "Active", tone: "active" },
  deactive: { id: "deactive", label: "Deactive", tone: "deactive" },
  pending: { id: "pending", label: "Pending", tone: "pending" },
};

export function getStatusMeta(statusId) {
  return STATUS_META[statusId] || null;
}

function isAssignmentSubmitted(asgn) {
  const status = String(asgn?.status || "").toLowerCase();
  return Boolean(
    asgn?.isSubmitted === true ||
      asgn?.submissionId ||
      ["submitted", "published", "graded", "ai_graded"].includes(status)
  );
}

function isAssignmentPublished(asgn) {
  const status = String(asgn?.status || "").toUpperCase();
  return Boolean(
    status === "PUBLISHED" ||
      asgn?.aiPublished === true ||
      asgn?.teacherMarksPublished === true ||
      asgn?.teacherFeedbackPublished === true
  );
}

/**
 * All status ids that currently apply to this assignment (for filter AND matching).
 */
export function collectStudentAssignmentStatusIds(asgn, nowMs = Date.now()) {
  const ids = new Set();
  const activity = studentActivityState(asgn, nowMs);
  ids.add(activity.active ? "active" : "deactive");

  const submitted = isAssignmentSubmitted(asgn);
  const published = isAssignmentPublished(asgn);

  if (published) {
    ids.add("published");
    ids.add("completed");
    ids.add("submitted");
  } else if (submitted) {
    ids.add("submitted");
    ids.add("in_progress");
  } else {
    ids.add("pending");
  }

  return [...ids];
}

export function assignmentMatchesStatusFilter(asgn, filterId, nowMs = Date.now()) {
  if (!filterId || filterId === "all") return true;
  return collectStudentAssignmentStatusIds(asgn, nowMs).includes(filterId);
}

/** Primary lifecycle badge (submission / evaluation). */
export function getPrimarySubmissionStatus(asgn) {
  if (isAssignmentPublished(asgn)) return STATUS_META.published;
  if (isAssignmentSubmitted(asgn)) return STATUS_META.submitted;
  return STATUS_META.pending;
}

/** Schedule window badge (Active / Deactive). */
export function getActivityStatus(asgn, nowMs = Date.now()) {
  const activity = studentActivityState(asgn, nowMs);
  return activity.active ? STATUS_META.active : STATUS_META.deactive;
}
