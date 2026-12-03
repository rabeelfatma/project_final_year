/**
 * Server-side validation for public Student/Teacher registration profiles.
 * Never trusts client-derived Batch or Academic Year.
 */

const {
  normalizeCampus,
  isValidCampusDepartment,
} = require("./campusDepartments");

const MAX_SHORT = 80;
const MAX_MEDIUM = 120;
const MAX_LONG = 200;
const MAX_REGISTRATION_NUMBER = 40;
const MAX_FACULTY_ID = 40;
const MAX_SECTION = 40;
const MAX_COURSE_CODE = 40;
const MAX_SUBJECT = 160;
const MAX_DEGREE_PROGRAM = 160;
const MAX_DESIGNATION = 120;
const MAX_CONTACT = 30;
const MAX_TEACHING_ENTRIES = 20;
const MIN_CREDIT_HOURS = 0.5;
const MAX_CREDIT_HOURS = 6;
const SEMESTERS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
const COURSE_TYPES = Object.freeze(["Theory", "Lab"]);

/** Configurable registration-number shape (campus formats vary). */
const REGISTRATION_NUMBER_RE = /^[A-Za-z0-9][A-Za-z0-9._/\-]{2,39}$/;
const ACADEMIC_SESSION_RE = /^(\d{4})-(\d{4})$/;
const CONTACT_RE = /^\+?[0-9][0-9\s\-()]{6,28}[0-9]$/;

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
      message: "Academic Session is required (for example 2022-2026).",
      code: "ACADEMIC_SESSION_REQUIRED",
    };
  }
  const match = text.match(ACADEMIC_SESSION_RE);
  if (!match) {
    return {
      ok: false,
      message: "Academic Session must use YYYY-YYYY format (for example 2022-2026).",
      code: "ACADEMIC_SESSION_FORMAT",
    };
  }
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    return {
      ok: false,
      message: "Academic Session must use YYYY-YYYY format (for example 2022-2026).",
      code: "ACADEMIC_SESSION_FORMAT",
    };
  }
  if (start < 1990 || end > 2100) {
    return {
      ok: false,
      message: "Academic Session years are out of range.",
      code: "ACADEMIC_SESSION_RANGE",
    };
  }
  if (end <= start) {
    return {
      ok: false,
      message: "Academic Session end year must be later than the start year.",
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
      message: `${label} must be between 1 and 8.`,
      code: "SEMESTER_INVALID",
    };
  }
  return { ok: true, value: n };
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
  const text = trimString(raw, MAX_REGISTRATION_NUMBER).toUpperCase();
  if (!text) {
    return {
      ok: false,
      message: "Registration Number is required.",
      code: "REGISTRATION_NUMBER_REQUIRED",
    };
  }
  if (!REGISTRATION_NUMBER_RE.test(text)) {
    return {
      ok: false,
      message:
        "Enter a valid Registration Number (letters, numbers, and - . _ / only).",
      code: "REGISTRATION_NUMBER_FORMAT",
    };
  }
  return { ok: true, value: text };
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
  if (!REGISTRATION_NUMBER_RE.test(text)) {
    return {
      ok: false,
      message:
        "Enter a valid Faculty/Employee ID (letters, numbers, and - . _ / only).",
      code: "FACULTY_ID_FORMAT",
    };
  }
  return { ok: true, value: text };
}

function normalizeContactNumber(raw) {
  const text = trimString(raw, MAX_CONTACT);
  if (!text) {
    return {
      ok: false,
      message: "Contact Number is required.",
      code: "CONTACT_REQUIRED",
    };
  }
  if (!CONTACT_RE.test(text)) {
    return {
      ok: false,
      message: "Enter a valid contact number.",
      code: "CONTACT_FORMAT",
    };
  }
  const digits = text.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) {
    return {
      ok: false,
      message: "Contact Number must contain 10 to 15 digits.",
      code: "CONTACT_FORMAT",
    };
  }
  return { ok: true, value: text };
}

function campusDepartmentPair(campusRaw, departmentRaw) {
  const campus = normalizeCampus(campusRaw);
  if (!campus) {
    return {
      ok: false,
      message: "Select a valid Campus.",
      code: "CAMPUS_INVALID",
    };
  }
  const department = trimString(departmentRaw, MAX_MEDIUM);
  if (!department) {
    return {
      ok: false,
      message: "Department is required.",
      code: "DEPARTMENT_REQUIRED",
    };
  }
  if (!isValidCampusDepartment(campus, department)) {
    return {
      ok: false,
      message: "Department is not offered at the selected Campus.",
      code: "DEPARTMENT_CAMPUS_MISMATCH",
    };
  }
  return { ok: true, campus, department };
}

/**
 * Provisional Academic Year until an official academic calendar is defined.
 * Uses the UTC calendar year at submission time — reported as a blocker for owner confirmation.
 */
function provisionalAcademicYear(now = new Date()) {
  return String(now.getUTCFullYear());
}

function teachingEntryKey(entry) {
  return [
    entry.department,
    entry.degreeProgram,
    entry.semester,
    entry.subjectName,
    entry.courseCode,
    entry.courseType,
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
    const deptPair = campusDepartmentPair(campus, raw.department);
    if (!deptPair.ok) {
      return {
        ok: false,
        message: `${label}: ${deptPair.message}`,
        code: deptPair.code,
      };
    }
    const degree = requiredText(raw.degreeProgram, `${label} Degree Program`, MAX_DEGREE_PROGRAM);
    if (!degree.ok) return degree;
    const semester = parseSemester(raw.semester, `${label} Semester`);
    if (!semester.ok) return semester;
    const subject = requiredText(raw.subjectName, `${label} Subject Name`, MAX_SUBJECT);
    if (!subject.ok) return subject;
    const courseCode = requiredText(raw.courseCode, `${label} Course Code`, MAX_COURSE_CODE);
    if (!courseCode.ok) return courseCode;
    const credits = parseCreditHours(raw.creditHours);
    if (!credits.ok) {
      return { ok: false, message: `${label}: ${credits.message}`, code: credits.code };
    }
    const courseType = trimString(raw.courseType, 20);
    if (!COURSE_TYPES.includes(courseType)) {
      return {
        ok: false,
        message: `${label}: Course Type must be Theory or Lab.`,
        code: "COURSE_TYPE_INVALID",
      };
    }
    const section = requiredText(raw.section, `${label} Section`, MAX_SECTION);
    if (!section.ok) return section;

    const entry = {
      department: deptPair.department,
      degreeProgram: degree.value,
      semester: semester.value,
      subjectName: subject.value,
      courseCode: courseCode.value.toUpperCase(),
      creditHours: credits.value,
      courseType,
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

  const campusDept = campusDepartmentPair(body?.campus, body?.department);
  if (!campusDept.ok) return campusDept;

  const program = requiredText(body?.degreeProgram ?? body?.program, "Degree Program", MAX_DEGREE_PROGRAM);
  if (!program.ok) return program;

  const session = parseAcademicSession(body?.academicSession);
  if (!session.ok) return session;

  // Never trust client batch — always derive from session start year.
  const semester = parseSemester(body?.currentSemester ?? body?.semester, "Current Semester");
  if (!semester.ok) return semester;

  const section = requiredText(body?.section, "Section", MAX_SECTION);
  if (!section.ok) return section;

  return {
    ok: true,
    profile: {
      registrationNumber: reg.value,
      campus: campusDept.campus,
      department: campusDept.department,
      program: program.value,
      degreeProgram: program.value,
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

  const campusDept = campusDepartmentPair(body?.campus, body?.department);
  if (!campusDept.ok) return campusDept;

  const designation = requiredText(body?.designation, "Designation", MAX_DESIGNATION);
  if (!designation.ok) return designation;

  const contact = normalizeContactNumber(body?.contactNumber);
  if (!contact.ok) return contact;

  const teaching = validateTeachingEntries(
    body?.teachingInformation,
    campusDept.campus,
    now
  );
  if (!teaching.ok) return teaching;

  return {
    ok: true,
    profile: {
      campus: campusDept.campus,
      department: campusDept.department,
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
};
