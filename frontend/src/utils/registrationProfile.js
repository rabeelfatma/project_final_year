/**
 * Client-side Student/Teacher registration profile helpers.
 * Server re-validates every field independently.
 */

import {
  CAMPUSES,
  departmentsForCampus,
  isValidCampusDepartment,
  normalizeCampus,
} from "./campusDepartments";

export { CAMPUSES, departmentsForCampus };

export const SEMESTER_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8];
export const COURSE_TYPES = ["Theory", "Lab"];
export const MAX_CREDIT_HOURS = 6;
export const MIN_CREDIT_HOURS = 0.5;

const REGISTRATION_NUMBER_RE = /^[A-Za-z0-9][A-Za-z0-9._/\-]{2,39}$/;
const ACADEMIC_SESSION_RE = /^(\d{4})-(\d{4})$/;
const CONTACT_RE = /^\+?[0-9][0-9\s\-()]{6,28}[0-9]$/;

export function emptyTeachingEntry() {
  return {
    department: "",
    degreeProgram: "",
    semester: "",
    subjectName: "",
    courseCode: "",
    creditHours: "",
    courseType: "",
    section: "",
  };
}

export function deriveBatchFromAcademicSession(session) {
  if (typeof session !== "string") return "";
  const match = session.trim().match(ACADEMIC_SESSION_RE);
  return match ? match[1] : "";
}

export function academicSessionMessage(raw) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return "Academic Session is required (for example 2022-2026).";
  }
  const match = raw.trim().match(ACADEMIC_SESSION_RE);
  if (!match) {
    return "Academic Session must use YYYY-YYYY format (for example 2022-2026).";
  }
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (end <= start) {
    return "Academic Session end year must be later than the start year.";
  }
  return "";
}

export function registrationNumberMessage(raw) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return "Registration Number is required.";
  }
  const value = raw.trim().toUpperCase();
  if (!REGISTRATION_NUMBER_RE.test(value)) {
    return "Enter a valid Registration Number (letters, numbers, and - . _ / only).";
  }
  return "";
}

export function facultyIdMessage(raw) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return "Faculty/Employee ID is required.";
  }
  if (!REGISTRATION_NUMBER_RE.test(raw.trim().toUpperCase())) {
    return "Enter a valid Faculty/Employee ID (letters, numbers, and - . _ / only).";
  }
  return "";
}

export function contactNumberMessage(raw) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return "Contact Number is required.";
  }
  const text = raw.trim();
  if (!CONTACT_RE.test(text)) return "Enter a valid contact number.";
  const digits = text.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) {
    return "Contact Number must contain 10 to 15 digits.";
  }
  return "";
}

function requiredMessage(raw, label) {
  if (raw == null || typeof raw !== "string" || !raw.trim()) {
    return `${label} is required.`;
  }
  return "";
}

export function validateStudentProfileFields(form) {
  const errors = {};
  const regMsg = registrationNumberMessage(form.registrationNumber);
  if (regMsg) errors.registrationNumber = regMsg;

  if (!normalizeCampus(form.campus)) errors.campus = "Select a Campus.";
  if (!form.department?.trim()) errors.department = "Department is required.";
  else if (!isValidCampusDepartment(form.campus, form.department)) {
    errors.department = "Department is not offered at the selected Campus.";
  }

  const programMsg = requiredMessage(form.degreeProgram, "Degree Program");
  if (programMsg) errors.degreeProgram = programMsg;

  const sessionMsg = academicSessionMessage(form.academicSession);
  if (sessionMsg) errors.academicSession = sessionMsg;

  const semester = Number(form.currentSemester);
  if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
    errors.currentSemester = "Select a semester from 1 to 8.";
  }

  const sectionMsg = requiredMessage(form.section, "Section");
  if (sectionMsg) errors.section = sectionMsg;

  return errors;
}

export function validateTeachingEntry(entry, campus, index) {
  const errors = {};
  const prefix = `teaching_${index}_`;
  if (!entry.department?.trim()) {
    errors[`${prefix}department`] = "Department is required.";
  } else if (!isValidCampusDepartment(campus, entry.department)) {
    errors[`${prefix}department`] =
      "Department is not offered at the selected Campus.";
  }
  if (!entry.degreeProgram?.trim()) {
    errors[`${prefix}degreeProgram`] = "Degree Program is required.";
  }
  const semester = Number(entry.semester);
  if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
    errors[`${prefix}semester`] = "Select a semester from 1 to 8.";
  }
  if (!entry.subjectName?.trim()) {
    errors[`${prefix}subjectName`] = "Subject Name is required.";
  }
  if (!entry.courseCode?.trim()) {
    errors[`${prefix}courseCode`] = "Course Code is required.";
  }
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
  if (!COURSE_TYPES.includes(entry.courseType)) {
    errors[`${prefix}courseType`] = "Select Theory or Lab.";
  }
  if (!entry.section?.trim()) {
    errors[`${prefix}section`] = "Section is required.";
  }
  return errors;
}

export function validateTeacherProfileFields(form) {
  const errors = {};
  const facultyMsg = facultyIdMessage(form.facultyEmployeeId);
  if (facultyMsg) errors.facultyEmployeeId = facultyMsg;

  if (!normalizeCampus(form.campus)) errors.campus = "Select a Campus.";
  if (!form.department?.trim()) errors.department = "Department is required.";
  else if (!isValidCampusDepartment(form.campus, form.department)) {
    errors.department = "Department is not offered at the selected Campus.";
  }

  const designationMsg = requiredMessage(form.designation, "Designation");
  if (designationMsg) errors.designation = designationMsg;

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
      Object.assign(errors, validateTeachingEntry(entry, form.campus, index));
      const key = [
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
  return {
    registrationNumber: form.registrationNumber.trim(),
    campus: normalizeCampus(form.campus),
    department: form.department.trim(),
    degreeProgram: form.degreeProgram.trim(),
    academicSession: form.academicSession.trim(),
    currentSemester: Number(form.currentSemester),
    section: form.section.trim(),
  };
}

export function buildTeacherPayload(form) {
  return {
    facultyEmployeeId: form.facultyEmployeeId.trim(),
    campus: normalizeCampus(form.campus),
    department: form.department.trim(),
    designation: form.designation.trim(),
    contactNumber: form.contactNumber.trim(),
    teachingInformation: (form.teachingInformation || []).map((entry) => ({
      department: entry.department.trim(),
      degreeProgram: entry.degreeProgram.trim(),
      semester: Number(entry.semester),
      subjectName: entry.subjectName.trim(),
      courseCode: entry.courseCode.trim(),
      creditHours: Number(entry.creditHours),
      courseType: entry.courseType,
      section: entry.section.trim(),
    })),
  };
}
