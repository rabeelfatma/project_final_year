/**
 * Server-side validation for public Student/Teacher registration profiles.
 * Never trusts client-derived Batch or Academic Year.
 */

const {
  validatePersistedPlacement,
  MAX_DEGREE_PROGRAM,
} = require("./registrationCatalog");

const MAX_SHORT = 80;
const MAX_MEDIUM = 120;
const MAX_LONG = 200;
const MAX_REGISTRATION_NUMBER = 20;
const MAX_FACULTY_ID = 40;
const MAX_SECTION = 10;
const MAX_COURSE_CODE = 40;
const MAX_SUBJECT = 160;
const MAX_DESIGNATION = 120;
const MAX_CONTACT = 30;
const MAX_TEACHING_ENTRIES = 20;
const MIN_CREDIT_HOURS = 0.5;
const MAX_CREDIT_HOURS = 6;
const SEMESTERS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
const COURSE_TYPES = Object.freeze(["Theory", "Lab"]);

/**
 * Registration numbers: LLDD-LL(L)(L)-D(D)(D), e.g. SP23-BSE-032.
 * Length falls within 1–20 for all matches of this pattern.
 */
const REGISTRATION_NUMBER_RE =
  /^[A-Za-z]{2}[0-9]{2}-[A-Za-z]{2,4}-[0-9]{1,3}$/;
/** Faculty IDs keep the longer existing design limit. */
const FACULTY_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._/\-]{0,39}$/;
/** Section: 1–10 chars, letters and digits only, must include at least one letter. */
const SECTION_RE = /^(?=.*[A-Za-z])[A-Za-z0-9]{1,10}$/;
const COURSE_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;
const ACADEMIC_SESSION_RE = /^(\d{4})-(\d{4})$/;
const CONTACT_ERROR =
  "Enter a valid Pakistani mobile number (e.g. 03001234567 or +923001234567).";
const ACADEMIC_SESSION_ERROR =
  "Enter a valid Academic Session, e.g. 2022-2026.";

function trimString(value, max) {
  if (value == null || typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function requiredText(value, label, max = MAX_MEDIUM) {
  const text = trimString(value, max);
  if (!text) {
    return { ok: false, message: `${label} is required.`, code: "FIELD_REQUIRED" };
  }
  return { ok: true, value: text };
}

function parseAcademicSession(raw) {
  const text = trimString(raw, 20);
  if (!text) {
    return {
      ok: false,
      message: ACADEMIC_SESSION_ERROR,
      code: "ACADEMIC_SESSION_REQUIRED",
    };
  }
  const match = text.match(ACADEMIC_SESSION_RE);
  if (!match) {
    return {
      ok: false,
      message: ACADEMIC_SESSION_ERROR,
      code: "ACADEMIC_SESSION_FORMAT",
    };
  }
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    return {
      ok: false,
      message: ACADEMIC_SESSION_ERROR,
      code: "ACADEMIC_SESSION_FORMAT",
    };
  }
  if (start < 1990 || end > 2100) {
    return {
      ok: false,
      message: ACADEMIC_SESSION_ERROR,
      code: "ACADEMIC_SESSION_RANGE",
    };
  }
  if (end <= start) {
    return {
      ok: false,
      message: ACADEMIC_SESSION_ERROR,
      code: "ACADEMIC_SESSION_ORDER",
    };
  }
  return {
    ok: true,
    academicSession: `${start}-${end}`,
    batch: String(start),
  };
}

function parseSemester(raw, label = "Semester") {
  const n = Number(raw);
  if (!Number.isInteger(n) || !SEMESTERS.includes(n)) {
    return {
      ok: false,
      message: "Please select a valid semester.",
      code: "SEMESTER_INVALID",
    };
  }
  return { ok: true, value: n };
}

function normalizeSection(raw, label = "Section") {
  const text = trimString(raw, MAX_SECTION + 5);
  if (!text) {
    return {
      ok: false,
      message: "Enter a valid Section.",
      code: "SECTION_REQUIRED",
    };
  }
  if (text.length > MAX_SECTION || !SECTION_RE.test(text)) {
    return {
      ok: false,
      message: "Enter a valid Section.",
      code: "SECTION_INVALID",
    };
  }
  return { ok: true, value: text };
}

function normalizeCourseCode(raw, label = "Course Code") {
  const text = trimString(raw, MAX_COURSE_CODE).toUpperCase();
  if (!text) {
    return {
      ok: false,
      message: `${label} is required.`,
      code: "COURSE_CODE_REQUIRED",
    };
  }
  if (!COURSE_CODE_RE.test(text)) {
    return {
      ok: false,
      message: `Enter a valid ${label}.`,
      code: "COURSE_CODE_INVALID",
    };
  }
  return { ok: true, value: text };
}

function parseCreditHours(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < MIN_CREDIT_HOURS || n > MAX_CREDIT_HOURS) {
    return {
      ok: false,
      message: `Credit Hours must be a number between ${MIN_CREDIT_HOURS} and ${MAX_CREDIT_HOURS}.`,
      code: "CREDIT_HOURS_INVALID",
    };
  }
  // Allow halves (1, 1.5, 2, …).
  if (Math.round(n * 2) !== n * 2) {
    return {
      ok: false,
      message: "Credit Hours must be a whole number or half increment (for example 1 or 1.5).",
      code: "CREDIT_HOURS_INVALID",
    };
  }
  return { ok: true, value: n };
}

function normalizeRegistrationNumber(raw) {
  const trimmed =
    raw == null || typeof raw !== "string" ? "" : raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      message: "Registration Number is required.",
      code: "REGISTRATION_NUMBER_REQUIRED",
    };
  }
  if (/\s/.test(trimmed)) {
    return {
      ok: false,
      message:
        "Enter a valid Registration Number (e.g. SP23-BSE-032).",
      code: "REGISTRATION_NUMBER_FORMAT",
    };
  }
  if (trimmed.length > MAX_REGISTRATION_NUMBER) {
    return {
      ok: false,
      message: "Registration Number cannot exceed 20 characters.",
      code: "REGISTRATION_NUMBER_TOO_LONG",
    };
  }
  const text = trimmed.toUpperCase();
  if (!REGISTRATION_NUMBER_RE.test(text)) {
    return {
      ok: false,
      message:
        "Enter a valid Registration Number (e.g. SP23-BSE-032).",
      code: "REGISTRATION_NUMBER_FORMAT",
    };
  }
  return { ok: true, value: text };
}

/**
 * Normalize courseType to a de-duplicated Theory/Lab array.
 * Accepts arrays, legacy single strings, and JSON/comma-separated strings.
 */
function normalizeCourseTypes(raw, label = "Course Type") {
  let values = [];
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text) {
      values = [];
    } else if (
      (text.startsWith("[") && text.endsWith("]")) ||
      text.includes(",")
    ) {
      try {
        const parsed = text.startsWith("[") ? JSON.parse(text) : null;
        if (Array.isArray(parsed)) {
          values = parsed.map((v) => String(v == null ? "" : v).trim());
        } else {
          values = text.split(",").map((v) => v.trim());
        }
      } catch {
        values = text.split(",").map((v) => v.trim());
      }
    } else {
      values = [text];
    }
  } else if (Array.isArray(raw)) {
    values = raw.map((v) => String(v == null ? "" : v).trim()).filter(Boolean);
  } else if (raw != null) {
    return {
      ok: false,
      message: `${label} must be Theory, Lab, or both.`,
      code: "COURSE_TYPE_INVALID",
    };
  }

  values = values.filter(Boolean);

  if (values.length === 0) {
    return {
      ok: false,
      message: `${label} must include Theory and/or Lab.`,
      code: "COURSE_TYPE_REQUIRED",
    };
  }

  const seen = new Set();
  const normalized = [];
  for (const value of values) {
    if (!COURSE_TYPES.includes(value)) {
      return {
        ok: false,
        message: `${label} must be Theory, Lab, or both.`,
        code: "COURSE_TYPE_INVALID",
      };
    }
    if (seen.has(value)) {
      return {
        ok: false,
        message: `${label} contains duplicate values.`,
        code: "COURSE_TYPE_DUPLICATE",
      };
    }
    seen.add(value);
    normalized.push(value);
  }

  // Stable order: Theory then Lab.
  normalized.sort(
    (a, b) => COURSE_TYPES.indexOf(a) - COURSE_TYPES.indexOf(b)
  );
  return { ok: true, value: normalized.slice() };
}

function normalizeFacultyId(raw) {
  const text = trimString(raw, MAX_FACULTY_ID).toUpperCase();
  if (!text) {
    return {
      ok: false,
      message: "Faculty/Employee ID is required.",
      code: "FACULTY_ID_REQUIRED",
    };
  }
  if (!FACULTY_ID_RE.test(text)) {
    return {
      ok: false,
      message:
        "Enter a valid Faculty/Employee ID (letters, numbers, and - . _ / only).",
      code: "FACULTY_ID_FORMAT",
    };
  }
  return { ok: true, value: text };
}

/**
 * Pakistani mobile numbers only.
 * Accepts 03XXXXXXXXX / +923XXXXXXXXX with optional spaces or hyphens.
 * Stores normalized E.164-style value: +923XXXXXXXXX
 */
function normalizeContactNumber(raw) {
  const text = trimString(raw, MAX_CONTACT);
  if (!text) {
    return {
      ok: false,
      message: "Contact Number is required.",
      code: "CONTACT_REQUIRED",
    };
  }

  // Digits plus optional leading + and formatting spaces/hyphens only.
  if (!/^\+?[\d\s-]+$/.test(text)) {
    return {
      ok: false,
      message: CONTACT_ERROR,
      code: "CONTACT_FORMAT",
    };
  }
  const plusCount = (text.match(/\+/g) || []).length;
  if (plusCount > 1 || (plusCount === 1 && !text.startsWith("+"))) {
    return {
      ok: false,
      message: CONTACT_ERROR,
      code: "CONTACT_FORMAT",
    };
  }

  const digits = text.replace(/\D/g, "");
  let national = "";
  if (digits.startsWith("92") && digits.length === 12) {
    national = digits.slice(2);
  } else if (digits.startsWith("03") && digits.length === 11) {
    national = digits.slice(1);
  } else {
    return {
      ok: false,
      message: CONTACT_ERROR,
      code: "CONTACT_FORMAT",
    };
  }

  // Mobile national number: 3 followed by 9 digits.
  if (!/^3[0-9]{9}$/.test(national)) {
    return {
      ok: false,
      message: CONTACT_ERROR,
      code: "CONTACT_FORMAT",
    };
  }

  return { ok: true, value: `+92${national}` };
}

/**
 * Provisional Academic Year until an official academic calendar is defined.
 * Uses the UTC calendar year at submission time — reported as a blocker for owner confirmation.
 */
function provisionalAcademicYear(now = new Date()) {
  return String(now.getUTCFullYear());
}

function teachingEntryKey(entry) {
  const types = Array.isArray(entry.courseType)
    ? entry.courseType.join("+")
    : entry.courseType;
  return [
    entry.department,
    entry.degreeProgram,
    entry.semester,
    entry.subjectName,
    entry.courseCode,
    types,
    entry.section,
  ]
    .map((v) => String(v || "").trim().toLowerCase())
    .join("|");
}

function validateTeachingEntries(entries, campus, now = new Date()) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return {
      ok: false,
      message: "Add at least one Teaching Information entry.",
      code: "TEACHING_REQUIRED",
    };
  }
  if (entries.length > MAX_TEACHING_ENTRIES) {
    return {
      ok: false,
      message: `You can add at most ${MAX_TEACHING_ENTRIES} teaching entries.`,
      code: "TEACHING_TOO_MANY",
    };
  }

  const academicYear = provisionalAcademicYear(now);
  const normalized = [];
  const seen = new Set();

  for (let i = 0; i < entries.length; i += 1) {
    const raw = entries[i] || {};
    const label = `Teaching entry ${i + 1}`;
    const placement = validatePersistedPlacement({
      campus,
      department: raw.department,
      degreeProgram: raw.degreeProgram,
      requireDegreeProgram: true,
    });
    if (!placement.ok) {
      return {
        ok: false,
        message: `${label}: ${placement.message}`,
        code: placement.code,
      };
    }
    const semester = parseSemester(raw.semester, `${label} Semester`);
    if (!semester.ok) return semester;
    const subject = requiredText(raw.subjectName, `${label} Subject Name`, MAX_SUBJECT);
    if (!subject.ok) return subject;
    const courseCode = normalizeCourseCode(raw.courseCode, `${label} Course Code`);
    if (!courseCode.ok) return courseCode;
    const credits = parseCreditHours(raw.creditHours);
    if (!credits.ok) {
      return { ok: false, message: `${label}: ${credits.message}`, code: credits.code };
    }
    const courseType = normalizeCourseTypes(raw.courseType, `${label} Course Type`);
    if (!courseType.ok) {
      return {
        ok: false,
        message: courseType.message.startsWith(label)
          ? courseType.message
          : `${label}: ${courseType.message}`,
        code: courseType.code,
      };
    }
    const section = normalizeSection(raw.section, `${label} Section`);
    if (!section.ok) {
      return {
        ok: false,
        message: `${label}: ${section.message}`,
        code: section.code,
      };
    }

    const entry = {
      department: placement.department,
      degreeProgram: placement.degreeProgram,
      semester: semester.value,
      subjectName: subject.value,
      courseCode: courseCode.value,
      creditHours: credits.value,
      courseType: courseType.value,
      section: section.value,
      academicYear,
    };
    const key = teachingEntryKey(entry);
    if (seen.has(key)) {
      return {
        ok: false,
        message: "Duplicate Teaching Information entries are not allowed.",
        code: "TEACHING_DUPLICATE",
      };
    }
    seen.add(key);
    normalized.push(entry);
  }

  return { ok: true, teachingInformation: normalized, academicYear };
}

function hasText(value) {
  return typeof value === "string" && value.trim() !== "";
}

function rejectForeignRoleFields(body, role) {
  if (role === "student") {
    if (
      hasText(body?.facultyEmployeeId) ||
      hasText(body?.designation) ||
      hasText(body?.contactNumber) ||
      (Array.isArray(body?.teachingInformation) && body.teachingInformation.length > 0)
    ) {
      return {
        ok: false,
        message: "Teacher-only fields cannot be submitted for a Student registration.",
        code: "ROLE_FIELD_MISMATCH",
      };
    }
  }
  if (role === "teacher") {
    if (
      hasText(body?.registrationNumber) ||
      hasText(body?.academicSession) ||
      hasText(body?.batch) ||
      (body?.currentSemester != null && String(body.currentSemester).trim() !== "") ||
      hasText(body?.section)
    ) {
      // Teacher section lives inside teaching entries; top-level section is student-only.
      return {
        ok: false,
        message: "Student-only fields cannot be submitted for a Teacher registration.",
        code: "ROLE_FIELD_MISMATCH",
      };
    }
  }
  return { ok: true };
}

function validateStudentRegistrationProfile(body) {
  const foreign = rejectForeignRoleFields(body, "student");
  if (!foreign.ok) return foreign;

  const reg = normalizeRegistrationNumber(body?.registrationNumber);
  if (!reg.ok) return reg;

  const placement = validatePersistedPlacement({
    campus: body?.campus,
    department: body?.department,
    degreeProgram: body?.degreeProgram ?? body?.program,
    requireDegreeProgram: true,
  });
  if (!placement.ok) return placement;

  const session = parseAcademicSession(body?.academicSession);
  if (!session.ok) return session;

  // Never trust client batch — always derive from session start year.
  const semester = parseSemester(body?.currentSemester ?? body?.semester, "Current Semester");
  if (!semester.ok) return semester;

  const section = normalizeSection(body?.section, "Section");
  if (!section.ok) return section;

  return {
    ok: true,
    profile: {
      registrationNumber: reg.value,
      campus: placement.campus,
      department: placement.department,
      program: placement.degreeProgram,
      degreeProgram: placement.degreeProgram,
      academicSession: session.academicSession,
      batch: session.batch,
      currentSemester: semester.value,
      section: section.value,
      teachingInformation: [],
    },
  };
}

function validateTeacherRegistrationProfile(body, now = new Date()) {
  const foreign = rejectForeignRoleFields(body, "teacher");
  if (!foreign.ok) return foreign;

  const faculty = normalizeFacultyId(body?.facultyEmployeeId);
  if (!faculty.ok) return faculty;

  const placement = validatePersistedPlacement({
    campus: body?.campus,
    department: body?.department,
    degreeProgram: body?.degreeProgram,
    requireDegreeProgram: false,
  });
  if (!placement.ok) return placement;

  const designation = requiredText(body?.designation, "Designation", MAX_DESIGNATION);
  if (!designation.ok) return designation;

  const contact = normalizeContactNumber(body?.contactNumber);
  if (!contact.ok) return contact;

  const teaching = validateTeachingEntries(
    body?.teachingInformation,
    placement.campus,
    now
  );
  if (!teaching.ok) return teaching;

  return {
    ok: true,
    profile: {
      campus: placement.campus,
      department: placement.department,
      facultyEmployeeId: faculty.value,
      designation: designation.value,
      contactNumber: contact.value,
      teachingInformation: teaching.teachingInformation,
    },
  };
}

function validateRegistrationProfile(role, body, now = new Date()) {
  if (role === "student") return validateStudentRegistrationProfile(body);
  if (role === "teacher") return validateTeacherRegistrationProfile(body, now);
  return {
    ok: false,
    message: "Only Teacher or Student registration requests are accepted",
    code: "INVALID_ROLE",
  };
}

function unsetPath(user, path) {
  if (!user || !path) return;
  if (typeof user.set === "function") {
    user.set(path, undefined);
  } else {
    delete user[path];
  }
}

function clearOppositeRoleFields(user, role) {
  if (role === "student") {
    // Omit unique teacher id (do not store null — sparse unique index).
    unsetPath(user, "facultyEmployeeId");
    user.designation = null;
    user.contactNumber = null;
    user.teachingInformation = [];
    user.subject = null;
  } else if (role === "teacher") {
    unsetPath(user, "registrationNumber");
    user.program = null;
    user.degreeProgram = null;
    user.academicSession = null;
    user.batch = null;
    user.currentSemester = null;
    user.section = null;
  }
}

function applyRegistrationProfile(user, profile, role) {
  clearOppositeRoleFields(user, role);
  user.campus = profile.campus;
  user.department = profile.department;

  if (role === "student") {
    user.registrationNumber = profile.registrationNumber;
    user.program = profile.program;
    user.degreeProgram = profile.degreeProgram;
    user.academicSession = profile.academicSession;
    user.batch = profile.batch;
    user.currentSemester = profile.currentSemester;
    user.section = profile.section;
  } else if (role === "teacher") {
    user.facultyEmployeeId = profile.facultyEmployeeId;
    user.designation = profile.designation;
    user.contactNumber = profile.contactNumber;
    user.teachingInformation = profile.teachingInformation;
    // Keep legacy single subject in sync with the first teaching entry for older Admin UIs.
    user.subject = profile.teachingInformation[0]?.subjectName || null;
  }
}

module.exports = {
  MAX_CREDIT_HOURS,
  MIN_CREDIT_HOURS,
  MAX_REGISTRATION_NUMBER,
  MAX_SECTION,
  SEMESTERS,
  COURSE_TYPES,
  parseAcademicSession,
  provisionalAcademicYear,
  validateRegistrationProfile,
  validateStudentRegistrationProfile,
  validateTeacherRegistrationProfile,
  applyRegistrationProfile,
  clearOppositeRoleFields,
  normalizeRegistrationNumber,
  normalizeFacultyId,
  normalizeSection,
  normalizeCourseCode,
  normalizeCourseTypes,
  normalizeContactNumber,
};
