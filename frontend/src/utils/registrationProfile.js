/**
 * Client-side Student/Teacher registration profile helpers.
 * Server re-validates every field independently.
 */

import {
  COMSATS_VEHARI_UNIVERSITY,
  UNIVERSITY_OPTIONS,
  departmentsForUniversityOption,
  degreeProgramsForDepartment,
  hydrateRegistrationOptions,
  resolveRegistrationPlacement,
} from "./registrationCatalog";

export {
  COMSATS_VEHARI_UNIVERSITY,
  UNIVERSITY_OPTIONS,
  departmentsForUniversityOption,
  degreeProgramsForDepartment,
  hydrateRegistrationOptions,
};

export const SEMESTER_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8];
export const COURSE_TYPES = ["Theory", "Lab"];
export const MAX_CREDIT_HOURS = 6;
export const MIN_CREDIT_HOURS = 0.5;
export const MAX_REGISTRATION_NUMBER = 20;
export const MAX_SECTION = 10;
export const MAX_FACULTY_ID = 40;
export const MAX_COURSE_CODE = 40;
export const MAX_SUBJECT = 160;
export const MAX_DESIGNATION = 120;

/** Registration numbers: LLDD-LL(L)(L)-D(D)(D), e.g. SP23-BSE-032. */
const REGISTRATION_NUMBER_RE =
  /^[A-Za-z]{2}[0-9]{2}-[A-Za-z]{2,4}-[0-9]{1,3}$/;
const FACULTY_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._/\-]{0,39}$/;
/** Section: 1–10 chars, letters and digits only, must include at least one letter. */
const SECTION_RE = /^(?=.*[A-Za-z])[A-Za-z0-9]{1,10}$/;
const COURSE_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;
const ACADEMIC_SESSION_RE = /^(\d{4})-(\d{4})$/;
const CONTACT_ERROR =
  "Enter a valid Pakistani mobile number (e.g. 03001234567 or +923001234567).";
const ACADEMIC_SESSION_ERROR =
  "Enter a valid Academic Session, e.g. 2022-2026.";

export function emptyTeachingEntry() {
  return {
    departmentOption: "",
    degreeProgramOption: "",
    semester: "",
    subjectName: "",
    courseCode: "",
    creditHours: "",
    courseType: [],
    section: "",
  };
}

/** Normalize legacy string or array courseType to a unique Theory/Lab array. */
export function normalizeCourseTypeSelection(raw) {
  let values = [];
  if (typeof raw === "string") {
    const text = raw.trim();
    if (text) values = [text];
  } else if (Array.isArray(raw)) {
    values = raw.map((v) => String(v || "").trim()).filter(Boolean);
  }
  const seen = new Set();
  const normalized = [];
  for (const value of values) {
    if (!COURSE_TYPES.includes(value) || seen.has(value)) continue;
    seen.add(value);
    normalized.push(value);
  }
  normalized.sort(
    (a, b) => COURSE_TYPES.indexOf(a) - COURSE_TYPES.indexOf(b)
  );
  return normalized;
}

export function emptyUniversityFields() {
  return {
    universityOption: "",
    departmentOption: "",
    degreeProgramOption: "",
  };
}

export function deriveBatchFromAcademicSession(session) {
  if (typeof session !== "string") return "";
  const match = session.trim().match(ACADEMIC_SESSION_RE);
  return match ? match[1] : "";
}

export function academicSessionMessage(raw) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return ACADEMIC_SESSION_ERROR;
  }
  const match = raw.trim().match(ACADEMIC_SESSION_RE);
  if (!match) return ACADEMIC_SESSION_ERROR;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 1990 ||
    end > 2100 ||
    end <= start
  ) {
    return ACADEMIC_SESSION_ERROR;
  }
  return "";
}

export function registrationNumberMessage(raw) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return "Registration Number is required.";
  }
  const trimmed = raw.trim();
  if (/\s/.test(trimmed)) {
    return "Enter a valid Registration Number (e.g. SP23-BSE-032).";
  }
  if (trimmed.length > MAX_REGISTRATION_NUMBER) {
    return "Registration Number cannot exceed 20 characters.";
  }
  const value = trimmed.toUpperCase();
  if (!REGISTRATION_NUMBER_RE.test(value)) {
    return "Enter a valid Registration Number (e.g. SP23-BSE-032).";
  }
  return "";
}

export function facultyIdMessage(raw) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return "Faculty/Employee ID is required.";
  }
  const text = raw.trim().toUpperCase().slice(0, MAX_FACULTY_ID);
  if (!FACULTY_ID_RE.test(text)) {
    return "Enter a valid Faculty/Employee ID (letters, numbers, and - . _ / only).";
  }
  return "";
}

/**
 * Pakistani mobile: 03XXXXXXXXX or +923XXXXXXXXX (spaces/hyphens allowed).
 * Returns normalized +923XXXXXXXXX on success.
 */
export function normalizePakistaniMobile(raw) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return {
      ok: false,
      message: "Contact Number is required.",
    };
  }
  const text = raw.trim();
  if (!/^\+?[\d\s-]+$/.test(text)) {
    return { ok: false, message: CONTACT_ERROR };
  }
  const plusCount = (text.match(/\+/g) || []).length;
  if (plusCount > 1 || (plusCount === 1 && !text.startsWith("+"))) {
    return { ok: false, message: CONTACT_ERROR };
  }
  const digits = text.replace(/\D/g, "");
  let national = "";
  if (digits.startsWith("92") && digits.length === 12) {
    national = digits.slice(2);
  } else if (digits.startsWith("03") && digits.length === 11) {
    national = digits.slice(1);
  } else {
    return { ok: false, message: CONTACT_ERROR };
  }
  if (!/^3[0-9]{9}$/.test(national)) {
    return { ok: false, message: CONTACT_ERROR };
  }
  return { ok: true, value: `+92${national}` };
}

export function contactNumberMessage(raw) {
  const result = normalizePakistaniMobile(raw);
  return result.ok ? "" : result.message;
}

export function sectionMessage(raw) {
  if (raw == null || typeof raw !== "string") {
    return "Enter a valid Section.";
  }
  const text = raw.trim();
  if (!text || text.length > MAX_SECTION || !SECTION_RE.test(text)) {
    return "Enter a valid Section.";
  }
  return "";
}

export function courseCodeMessage(raw) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return "Course Code is required.";
  }
  const text = raw.trim().toUpperCase().slice(0, MAX_COURSE_CODE);
  if (!COURSE_CODE_RE.test(text)) {
    return "Enter a valid Course Code.";
  }
  return "";
}

function requiredMessage(raw, label) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return `${label} is required.`;
  }
  return "";
}

function placementErrorMap(result, {
  universityKey = "universityOption",
  departmentKey = "departmentOption",
  degreeKey = "degreeProgramOption",
} = {}) {
  if (result.ok) return {};
  const code = result.code || "";
  if (
    code === "UNIVERSITY_REQUIRED" ||
    code === "UNIVERSITY_INVALID"
  ) {
    return { [universityKey]: result.message };
  }
  if (
    code === "DEPARTMENT_REQUIRED" ||
    code === "DEPARTMENT_INVALID" ||
    code === "DEPARTMENT_CAMPUS_MISMATCH"
  ) {
    return { [departmentKey]: result.message };
  }
  if (
    code === "DEGREE_PROGRAM_REQUIRED" ||
    code === "DEGREE_PROGRAM_INVALID" ||
    code === "DEGREE_PROGRAM_DEPARTMENT_MISMATCH"
  ) {
    return { [degreeKey]: result.message };
  }
  return { [universityKey]: result.message };
}

export function validateStudentProfileFields(form) {
  const errors = {};
  const regMsg = registrationNumberMessage(form.registrationNumber);
  if (regMsg) errors.registrationNumber = regMsg;

  const placement = resolveRegistrationPlacement({
    universityOption: form.universityOption,
    departmentOption: form.departmentOption,
    degreeProgramOption: form.degreeProgramOption,
    requireDegreeProgram: true,
  });
  Object.assign(errors, placementErrorMap(placement));

  const sessionMsg = academicSessionMessage(form.academicSession);
  if (sessionMsg) errors.academicSession = sessionMsg;

  const semester = Number(form.currentSemester);
  if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
    errors.currentSemester = "Please select a valid semester.";
  }

  const secMsg = sectionMessage(form.section);
  if (secMsg) errors.section = secMsg;

  return errors;
}

export function validateTeachingEntry(entry, universityOption, index) {
  const errors = {};
  const prefix = `teaching_${index}_`;

  if (!universityOption) {
    errors[`${prefix}departmentOption`] = "Please select a valid University.";
  } else if (!entry.departmentOption?.trim()) {
    errors[`${prefix}departmentOption`] = "Please select a Department.";
  } else if (
    !departmentsForUniversityOption(universityOption).includes(
      entry.departmentOption
    )
  ) {
    errors[`${prefix}departmentOption`] =
      "Please select a valid Department for this University.";
  }

  if (!entry.degreeProgramOption?.trim()) {
    errors[`${prefix}degreeProgramOption`] = "Please select a Degree Program.";
  } else {
    const allowed = degreeProgramsForDepartment(
      universityOption,
      entry.departmentOption
    );
    if (!allowed.includes(entry.degreeProgramOption)) {
      errors[`${prefix}degreeProgramOption`] =
        "This Degree Program does not belong to the selected Department.";
    }
  }

  const semester = Number(entry.semester);
  if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
    errors[`${prefix}semester`] = "Please select a valid semester.";
  }

  const subject = String(entry.subjectName || "").trim();
  if (!subject) {
    errors[`${prefix}subjectName`] = "Subject Name is required.";
  } else if (subject.length > MAX_SUBJECT) {
    errors[`${prefix}subjectName`] = "Subject Name is too long.";
  }

  const codeMsg = courseCodeMessage(entry.courseCode);
  if (codeMsg) errors[`${prefix}courseCode`] = codeMsg;

  const credits = Number(entry.creditHours);
  if (
    !Number.isFinite(credits) ||
    credits < MIN_CREDIT_HOURS ||
    credits > MAX_CREDIT_HOURS ||
    Math.round(credits * 2) !== credits * 2
  ) {
    errors[`${prefix}creditHours`] =
      `Credit Hours must be between ${MIN_CREDIT_HOURS} and ${MAX_CREDIT_HOURS}.`;
  }
  const selectedTypes = normalizeCourseTypeSelection(entry.courseType);
  if (selectedTypes.length === 0) {
    errors[`${prefix}courseType`] = "Select Theory and/or Lab.";
  } else if (
    Array.isArray(entry.courseType) &&
    entry.courseType.length !== selectedTypes.length
  ) {
    errors[`${prefix}courseType`] = "Course Type contains invalid or duplicate values.";
  }

  const secMsg = sectionMessage(entry.section);
  if (secMsg) errors[`${prefix}section`] = secMsg;

  return errors;
}

export function validateTeacherProfileFields(form) {
  const errors = {};
  const facultyMsg = facultyIdMessage(form.facultyEmployeeId);
  if (facultyMsg) errors.facultyEmployeeId = facultyMsg;

  const placement = resolveRegistrationPlacement({
    universityOption: form.universityOption,
    departmentOption: form.departmentOption,
    requireDegreeProgram: false,
  });
  Object.assign(errors, placementErrorMap(placement));

  const designationMsg = requiredMessage(form.designation, "Designation");
  if (designationMsg) {
    errors.designation = designationMsg;
  } else if (String(form.designation).trim().length > MAX_DESIGNATION) {
    errors.designation = "Designation is too long.";
  }

  const contactMsg = contactNumberMessage(form.contactNumber);
  if (contactMsg) errors.contactNumber = contactMsg;

  const entries = Array.isArray(form.teachingInformation)
    ? form.teachingInformation
    : [];
  if (entries.length === 0) {
    errors.teachingInformation = "Add at least one Teaching Information entry.";
  } else {
    const seen = new Set();
    entries.forEach((entry, index) => {
      Object.assign(
        errors,
        validateTeachingEntry(entry, form.universityOption, index)
      );
      const key = [
        entry.departmentOption,
        entry.degreeProgramOption,
        entry.semester,
        entry.subjectName,
        entry.courseCode,
        normalizeCourseTypeSelection(entry.courseType).join("+"),
        entry.section,
      ]
        .map((v) => String(v || "").trim().toLowerCase())
        .join("|");
      if (seen.has(key)) {
        errors[`teaching_${index}_duplicate`] =
          "Duplicate Teaching Information entries are not allowed.";
      }
      seen.add(key);
    });
  }

  return errors;
}

export function buildStudentPayload(form) {
  const placement = resolveRegistrationPlacement({
    universityOption: form.universityOption,
    departmentOption: form.departmentOption,
    degreeProgramOption: form.degreeProgramOption,
    requireDegreeProgram: true,
  });
  if (!placement.ok) {
    throw new Error(placement.message);
  }
  const registrationNumber = form.registrationNumber.trim().toUpperCase();
  return {
    registrationNumber,
    campus: placement.campus,
    department: placement.department,
    degreeProgram: placement.degreeProgram,
    academicSession: form.academicSession.trim(),
    currentSemester: Number(form.currentSemester),
    section: form.section.trim(),
  };
}

export function buildTeacherPayload(form) {
  const placement = resolveRegistrationPlacement({
    universityOption: form.universityOption,
    departmentOption: form.departmentOption,
    requireDegreeProgram: false,
  });
  if (!placement.ok) {
    throw new Error(placement.message);
  }
  return {
    facultyEmployeeId: form.facultyEmployeeId.trim().toUpperCase(),
    campus: placement.campus,
    department: placement.department,
    designation: form.designation.trim(),
    contactNumber: normalizePakistaniMobile(form.contactNumber).value,
    teachingInformation: (form.teachingInformation || []).map((entry) => {
      const entryPlacement = resolveRegistrationPlacement({
        universityOption: form.universityOption,
        departmentOption: entry.departmentOption,
        degreeProgramOption: entry.degreeProgramOption,
        requireDegreeProgram: true,
      });
      if (!entryPlacement.ok) {
        throw new Error(entryPlacement.message);
      }
      return {
        department: entryPlacement.department,
        degreeProgram: entryPlacement.degreeProgram,
        semester: Number(entry.semester),
        subjectName: entry.subjectName.trim(),
        courseCode: entry.courseCode.trim().toUpperCase(),
        creditHours: Number(entry.creditHours),
        courseType: normalizeCourseTypeSelection(entry.courseType),
        section: entry.section.trim(),
      };
    }),
  };
}
