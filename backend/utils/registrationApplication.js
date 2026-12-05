/**
 * Public registration reapplication helpers (QC-23).
 * Keeps applicant-visible fields separate from Admin-only review data.
 * Never includes password or password hashes.
 */

const MAX_REJECTION_REASON_LENGTH = 500;

/**
 * Fields required by Admin Application Details.
 * Keep listRegistrationRequests / detail fetches in sync with this list.
 */
const ADMIN_REGISTRATION_REQUEST_SELECT = [
  "name",
  "email",
  "role",
  "approvalStatus",
  "createdAt",
  "approvedAt",
  "rejectedAt",
  "isAllowedLogin",
  "emailVerified",
  "emailVerifiedAt",
  "rejectionReason",
  "reapplicationDisabled",
  "applicationAttempt",
  "lastSubmittedAt",
  "applicationHistory",
  "previousName",
  "previousEmail",
  "previousRole",
  "pendingEmail",
  // Student / Teacher registration profile (Phase 2)
  "registrationNumber",
  "campus",
  "department",
  "program",
  "degreeProgram",
  "batch",
  "academicSession",
  "currentSemester",
  "section",
  "facultyEmployeeId",
  "designation",
  "contactNumber",
  "teachingInformation",
  "profilePicture",
].join(" ");

function sanitizeRejectionReason(reason) {
  if (reason == null) return null;
  if (typeof reason !== "string") return null;
  const trimmed = reason.trim().slice(0, MAX_REJECTION_REASON_LENGTH);
  return trimmed.length ? trimmed : null;
}

function currentAttempt(user) {
  const n = Number(user?.applicationAttempt);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

function submittedAtFor(user) {
  return user?.lastSubmittedAt || user?.createdAt || null;
}

function buildHistoryEntry({
  attempt,
  submittedAt,
  decision,
  rejectionReason = null,
  decidedBy = null,
  decidedAt = null,
  name = null,
  email = null,
  role = null,
  previousName = null,
  previousEmail = null,
  previousRole = null,
}) {
  return {
    attempt: attempt || 1,
    submittedAt: submittedAt || null,
    decidedAt: decidedAt || new Date(),
    decision,
    rejectionReason: rejectionReason || null,
    decidedBy: decidedBy || null,
    name: name || null,
    email: email || null,
    role: role || null,
    previousName: previousName || null,
    previousEmail: previousEmail || null,
    previousRole: previousRole || null,
  };
}

function normalizeCourseTypeForDisplay(courseType) {
  if (Array.isArray(courseType)) {
    return courseType
      .map((v) => String(v || "").trim())
      .filter(Boolean);
  }
  if (typeof courseType === "string" && courseType.trim()) {
    return [courseType.trim()];
  }
  return [];
}

function mapTeachingEntry(entry) {
  if (!entry) return null;
  // Prefer courseCode; accept rare legacy aliases without inventing values.
  const courseCode = entry.courseCode || entry.code || entry.course_code || "";
  const courseTypes = normalizeCourseTypeForDisplay(entry.courseType);
  return {
    department: entry.department || "",
    degreeProgram: entry.degreeProgram || "",
    semester: entry.semester ?? "",
    subjectName: entry.subjectName || entry.subject || "",
    courseCode: courseCode ? String(courseCode) : "",
    creditHours: entry.creditHours ?? "",
    // Keep array for Admin/UI; join for compact legacy consumers.
    courseType: courseTypes,
    courseTypeLabel: courseTypes.join(", "),
    section: entry.section || "",
    academicYear: entry.academicYear || null,
  };
}

function registrationProfileFields(user) {
  const teaching = Array.isArray(user?.teachingInformation)
    ? user.teachingInformation.map(mapTeachingEntry).filter(Boolean)
    : [];
  return {
    registrationNumber: user?.registrationNumber || "",
    campus: user?.campus || "",
    department: user?.department || "",
    degreeProgram: user?.degreeProgram || user?.program || "",
    program: user?.program || user?.degreeProgram || "",
    batch: user?.batch || "",
    academicSession: user?.academicSession || "",
    currentSemester: user?.currentSemester ?? "",
    section: user?.section || "",
    facultyEmployeeId: user?.facultyEmployeeId || "",
    designation: user?.designation || "",
    contactNumber: user?.contactNumber || "",
    teachingInformation: teaching,
    profilePicture: user?.profilePicture || "",
  };
}

/** Safe payload for a rejected applicant considering reapplication. */
function toPublicReapplicationInfo(user) {
  if (!user) return null;
  return {
    // Stable account identity for reapply — never use editable form email for lookup.
    accountId: user._id != null ? String(user._id) : null,
    email: user.email,
    role: user.role,
    name: user.name || "",
    rejectionReason: user.rejectionReason || null,
    applicationAttempt: currentAttempt(user),
    ...registrationProfileFields(user),
  };
}

function mapHistoryEntry(h) {
  return {
    attempt: h.attempt || null,
    submittedAt: h.submittedAt || null,
    decidedAt: h.decidedAt || null,
    decision: h.decision || null,
    rejectionReason: h.rejectionReason || null,
    name: h.name || null,
    email: h.email || null,
    role: h.role || null,
    previousName: h.previousName || null,
    previousEmail: h.previousEmail || null,
    previousRole: h.previousRole || null,
  };
}

/** Admin list/detail projection — never includes password or internal secrets. */
function toAdminRegistrationRequest(user) {
  const attempt = currentAttempt(user);
  const history = Array.isArray(user.applicationHistory)
    ? user.applicationHistory.map(mapHistoryEntry)
    : [];

  const priorRejections = history.filter((h) => h.decision === "rejected");
  const previousRejectionReason =
    user.rejectionReason ||
    (priorRejections.length
      ? priorRejections[priorRejections.length - 1].rejectionReason
      : null);

  const displayEmail = user.pendingEmail || user.email;

  return {
    id: String(user._id),
    name: user.name,
    email: displayEmail,
    currentEmail: user.email,
    pendingEmail: user.pendingEmail || null,
    role: user.role,
    approvalStatus: user.approvalStatus || "approved",
    emailVerified: user.emailVerified === true,
    emailVerifiedAt: user.emailVerifiedAt || null,
    createdAt: user.createdAt,
    approvedAt: user.approvedAt || null,
    rejectedAt: user.rejectedAt || null,
    rejectionReason: user.rejectionReason || null,
    previousRejectionReason,
    reapplicationDisabled: user.reapplicationDisabled === true,
    applicationAttempt: attempt,
    lastSubmittedAt: user.lastSubmittedAt || null,
    reapplied: attempt > 1,
    previousName: user.previousName || null,
    previousEmail: user.previousEmail || null,
    previousRole: user.previousRole || null,
    applicationHistory: history,
    ...registrationProfileFields(user),
  };
}

module.exports = {
  MAX_REJECTION_REASON_LENGTH,
  ADMIN_REGISTRATION_REQUEST_SELECT,
  sanitizeRejectionReason,
  currentAttempt,
  submittedAtFor,
  buildHistoryEntry,
  toPublicReapplicationInfo,
  toAdminRegistrationRequest,
  registrationProfileFields,
};
