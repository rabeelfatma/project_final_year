/**
 * Role-aware self-profile updates for Student / Teacher / Admin.
 * Ownership is enforced by the controller (JWT subject only).
 * Never accepts password, role, or approval fields.
 *
 * Student / Teacher: picture-only (identity and registration fields are read-only).
 * Admin: name, email, and picture.
 */

const FORBIDDEN_BODY_KEYS = Object.freeze([
  "password",
  "passwordChangedAt",
  "tokenVersion",
  "role",
  "approvalStatus",
  "approvedAt",
  "approvedBy",
  "rejectedAt",
  "rejectedBy",
  "rejectionReason",
  "reapplicationDisabled",
  "applicationAttempt",
  "applicationHistory",
  "emailVerified",
  "emailVerifiedAt",
  "pendingEmail",
  "isAllowedLogin",
  "previousName",
  "previousEmail",
  "previousRole",
]);

function parseMaybeJson(value) {
  if (value == null) return value;
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (!text) return value;
  if (
    (text.startsWith("{") && text.endsWith("}")) ||
    (text.startsWith("[") && text.endsWith("]"))
  ) {
    try {
      return JSON.parse(text);
    } catch {
      return value;
    }
  }
  return value;
}

function stripForbiddenKeys(body = {}) {
  const cleaned = { ...body };
  for (const key of FORBIDDEN_BODY_KEYS) {
    delete cleaned[key];
  }
  delete cleaned.profilePicture;
  return cleaned;
}

function hasStudentProfilePayload(body) {
  return (
    body.registrationNumber != null ||
    body.campus != null ||
    body.department != null ||
    body.degreeProgram != null ||
    body.program != null ||
    body.academicSession != null ||
    body.currentSemester != null ||
    body.section != null ||
    body.batch != null
  );
}

function hasTeacherProfilePayload(body) {
  return (
    body.facultyEmployeeId != null ||
    body.campus != null ||
    body.department != null ||
    body.designation != null ||
    body.contactNumber != null ||
    body.teachingInformation != null ||
    body.subject != null
  );
}

function normalizeComparableEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeComparableName(value) {
  return String(value || "").trim();
}

/**
 * Build a safe Mongo $set patch for the authenticated user.
 * Student/Teacher cannot change personal, registration, employment, or teaching fields.
 */
function buildSelfProfileUpdate(user, rawBody = {}) {
  if (!user || !user.role) {
    return { ok: false, message: "Unable to update profile.", code: "PROFILE_USER_MISSING" };
  }

  const body = stripForbiddenKeys(rawBody);
  body.teachingInformation = parseMaybeJson(body.teachingInformation);

  const role = user.role;
  const storedName = normalizeComparableName(user.name);
  const storedEmail = normalizeComparableEmail(user.email);

  if (role === "admin") {
    const name = normalizeComparableName(body.name);
    const email = normalizeComparableEmail(body.email);
    if (!name || !email) {
      return {
        ok: false,
        message: "Name and email are required.",
        code: "PROFILE_NAME_EMAIL_REQUIRED",
      };
    }
    return { ok: true, update: { name, email }, role };
  }

  if (role === "student" || role === "teacher") {
    if (
      (role === "student" && hasStudentProfilePayload(body)) ||
      (role === "teacher" && hasTeacherProfilePayload(body)) ||
      (role === "student" && hasTeacherProfilePayload(body)) ||
      (role === "teacher" && hasStudentProfilePayload(body))
    ) {
      return {
        ok: false,
        message: "Personal details are read-only. Only the profile picture can be changed.",
        code: "PROFILE_FIELDS_READONLY",
      };
    }

    const requestedName = normalizeComparableName(body.name);
    const requestedEmail = normalizeComparableEmail(body.email);

    // Clients may omit name/email on picture-only uploads; when provided they must match.
    if (requestedName && requestedName !== storedName) {
      return {
        ok: false,
        message: "Personal details are read-only. Only the profile picture can be changed.",
        code: "PROFILE_FIELDS_READONLY",
      };
    }
    if (requestedEmail && requestedEmail !== storedEmail) {
      return {
        ok: false,
        message: "Personal details are read-only. Only the profile picture can be changed.",
        code: "PROFILE_FIELDS_READONLY",
      };
    }

    // Preserve identity fields from the authenticated record — never trust client overrides.
    return {
      ok: true,
      update: {
        name: user.name,
        email: user.email,
      },
      role,
      pictureOnly: true,
    };
  }

  return {
    ok: false,
    message: "Unsupported account role for profile update.",
    code: "PROFILE_ROLE_UNSUPPORTED",
  };
}

/**
 * Apply unset paths for unique sparse identity fields without storing null.
 */
function applyUnsetPaths(mongoUpdate, unsetPaths = []) {
  if (!unsetPaths.length) return mongoUpdate;
  const next = { ...mongoUpdate };
  if (!next.$unset) next.$unset = {};
  for (const path of unsetPaths) {
    next.$unset[path] = 1;
    if (next.$set) delete next.$set[path];
  }
  return next;
}

module.exports = {
  FORBIDDEN_BODY_KEYS,
  parseMaybeJson,
  buildSelfProfileUpdate,
  applyUnsetPaths,
  hasStudentProfilePayload,
  hasTeacherProfilePayload,
};
