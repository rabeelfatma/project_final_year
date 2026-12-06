/**
 * Role-aware self-profile updates for Student / Teacher / Admin.
 * Ownership is enforced by the controller (JWT subject only).
 * Never accepts password, role, or approval fields.
 */

const {
  validateStudentRegistrationProfile,
  validateTeacherRegistrationProfile,
} = require("./registrationProfileValidation");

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
    body.section != null
  );
}

function hasTeacherProfilePayload(body) {
  return (
    body.facultyEmployeeId != null ||
    body.campus != null ||
    body.department != null ||
    body.designation != null ||
    body.contactNumber != null ||
    body.teachingInformation != null
  );
}

/**
 * Build a safe Mongo $set / document patch for the authenticated user.
 * Identity keys (registrationNumber / facultyEmployeeId) stay locked to the
 * existing approved record — clients may view them but cannot change them.
 */
function buildSelfProfileUpdate(user, rawBody = {}) {
  if (!user || !user.role) {
    return { ok: false, message: "Unable to update profile.", code: "PROFILE_USER_MISSING" };
  }

  const body = stripForbiddenKeys(rawBody);
  body.teachingInformation = parseMaybeJson(body.teachingInformation);

  const name = String(body.name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  if (!name || !email) {
    return {
      ok: false,
      message: "Name and email are required.",
      code: "PROFILE_NAME_EMAIL_REQUIRED",
    };
  }

  const update = { name, email };
  const role = user.role;

  if (role === "admin") {
    // Admin My Profile stays name / email / picture only.
    return { ok: true, update, role };
  }

  if (role === "student") {
    if (!hasStudentProfilePayload(body)) {
      return { ok: true, update, role };
    }

    const lockedRegistrationNumber = user.registrationNumber;
    const studentBody = {
      registrationNumber: lockedRegistrationNumber || body.registrationNumber,
      campus: body.campus,
      department: body.department,
      degreeProgram: body.degreeProgram ?? body.program,
      program: body.program ?? body.degreeProgram,
      academicSession: body.academicSession,
      currentSemester: body.currentSemester,
      section: body.section,
    };

    const validated = validateStudentRegistrationProfile(studentBody);
    if (!validated.ok) return validated;

    // Reject attempts to change registration number via body mismatch.
    if (
      lockedRegistrationNumber &&
      body.registrationNumber &&
      String(body.registrationNumber).trim().toUpperCase() !==
        String(lockedRegistrationNumber).toUpperCase()
    ) {
      return {
        ok: false,
        message: "Registration Number cannot be changed from My Profile.",
        code: "REGISTRATION_NUMBER_LOCKED",
      };
    }

    Object.assign(update, validated.profile);
    // Keep opposite-role fields cleared without touching unique sparse teacher id via $set null.
    update.designation = null;
    update.contactNumber = null;
    update.teachingInformation = [];
    update.subject = null;
    return { ok: true, update, role, unset: ["facultyEmployeeId"] };
  }

  if (role === "teacher") {
    if (!hasTeacherProfilePayload(body)) {
      return { ok: true, update, role };
    }

    const lockedFacultyId = user.facultyEmployeeId;
    const teacherBody = {
      facultyEmployeeId: lockedFacultyId || body.facultyEmployeeId,
      campus: body.campus,
      department: body.department,
      designation: body.designation,
      contactNumber: body.contactNumber,
      teachingInformation: body.teachingInformation,
    };

    const validated = validateTeacherRegistrationProfile(teacherBody);
    if (!validated.ok) return validated;

    if (
      lockedFacultyId &&
      body.facultyEmployeeId &&
      String(body.facultyEmployeeId).trim().toUpperCase() !==
        String(lockedFacultyId).toUpperCase()
    ) {
      return {
        ok: false,
        message: "Faculty/Employee ID cannot be changed from My Profile.",
        code: "FACULTY_ID_LOCKED",
      };
    }

    // Preserve academicYear on existing teaching entries when the client sends it.
    const incoming = Array.isArray(body.teachingInformation)
      ? body.teachingInformation
      : [];
    const mergedTeaching = validated.profile.teachingInformation.map((entry, index) => {
      const priorYear = String(incoming[index]?.academicYear || "").trim();
      if (/^\d{4}$/.test(priorYear)) {
        return { ...entry, academicYear: priorYear };
      }
      const existingYear = String(
        (Array.isArray(user.teachingInformation)
          ? user.teachingInformation[index]?.academicYear
          : "") || ""
      ).trim();
      if (/^\d{4}$/.test(existingYear)) {
        return { ...entry, academicYear: existingYear };
      }
      return entry;
    });

    Object.assign(update, {
      ...validated.profile,
      teachingInformation: mergedTeaching,
      subject: mergedTeaching[0]?.subjectName || null,
      program: null,
      degreeProgram: null,
      academicSession: null,
      batch: null,
      currentSemester: null,
      section: null,
    });
    return { ok: true, update, role, unset: ["registrationNumber"] };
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
