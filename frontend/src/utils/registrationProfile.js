/**
 * Client-side Student/Teacher registration profile helpers.
 * Server re-validates every field independently.
 */

import {
  COMSATS_VEHARI_UNIVERSITY,
  OTHER_DEPARTMENT,
  OTHER_DEGREE_PROGRAM,
  OTHER_UNIVERSITY,
  UNIVERSITY_OPTIONS,
  departmentsForUniversityOption,
  degreeProgramsForDepartment,
  hydrateRegistrationOptions,
  resolveRegistrationPlacement,
} from "./registrationCatalog";

export {
  COMSATS_VEHARI_UNIVERSITY,
  OTHER_DEPARTMENT,
  OTHER_DEGREE_PROGRAM,
  OTHER_UNIVERSITY,
  UNIVERSITY_OPTIONS,
  departmentsForUniversityOption,
  degreeProgramsForDepartment,
  hydrateRegistrationOptions,
};

export const SEMESTER_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8];
export const COURSE_TYPES = ["Theory", "Lab"];
export const MAX_CREDIT_HOURS = 6;
export const MIN_CREDIT_HOURS = 0.5;

const REGISTRATION_NUMBER_RE = /^[A-Za-z0-9][A-Za-z0-9._/\-]{2,39}$/;
const ACADEMIC_SESSION_RE = /^(\d{4})-(\d{4})$/;
const CONTACT_RE = /^\+?[0-9][0-9\s\-()]{6,28}[0-9]$/;

export function emptyTeachingEntry() {
  return {
    departmentOption: "",
    departmentName: "",
    degreeProgramOption: "",
    degreeProgramName: "",
    semester: "",
    subjectName: "",
    courseCode: "",
    creditHours: "",
    courseType: "",
    section: "",
  };
}

export function emptyUniversityFields() {
  return {
    universityOption: "",
    universityName: "",
    departmentOption: "",
    departmentName: "",
    degreeProgramOption: "",
    degreeProgramName: "",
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

function placementErrorMap(result, {
  universityKey = "universityOption",
  universityNameKey = "universityName",
  departmentKey = "departmentOption",
  departmentNameKey = "departmentName",
  degreeKey = "degreeProgramOption",
  degreeNameKey = "degreeProgramName",
} = {}) {
  if (result.ok) return {};
  const code = result.code || "";
  if (code === "UNIVERSITY_REQUIRED") {
    return { [universityKey]: result.message };
  }
  if (
    code === "UNIVERSITY_NAME_REQUIRED" ||
    code === "UNIVERSITY_NAME_INVALID"
  ) {
    return { [universityNameKey]: result.message };
  }
  if (
    code === "DEPARTMENT_REQUIRED" ||
    code === "DEPARTMENT_INVALID" ||
    code === "DEPARTMENT_CAMPUS_MISMATCH"
  ) {
    return { [departmentKey]: result.message };
  }
  if (
    code === "DEPARTMENT_NAME_REQUIRED" ||
    code === "DEPARTMENT_NAME_INVALID"
  ) {
    return { [departmentNameKey]: result.message };
  }
  if (
    code === "DEGREE_PROGRAM_REQUIRED" ||
    code === "DEGREE_PROGRAM_DEPARTMENT_MISMATCH"
  ) {
    return { [degreeKey]: result.message };
  }
  if (
    code === "DEGREE_PROGRAM_NAME_REQUIRED" ||
    code === "DEGREE_PROGRAM_NAME_INVALID"
  ) {
    return { [degreeNameKey]: result.message };
  }
  return { [universityKey]: result.message };
}

export function validateStudentProfileFields(form) {
  const errors = {};
  const regMsg = registrationNumberMessage(form.registrationNumber);
  if (regMsg) errors.registrationNumber = regMsg;

  const placement = resolveRegistrationPlacement({
    universityOption: form.universityOption,
    universityName: form.universityName,
    departmentOption: form.departmentOption,
    departmentName: form.departmentName,
    degreeProgramOption: form.degreeProgramOption,
    degreeProgramName: form.degreeProgramName,
    requireDegreeProgram: true,
  });
  Object.assign(errors, placementErrorMap(placement));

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

export function validateTeachingEntry(entry, universityOption, index) {
  const errors = {};
  const prefix = `teaching_${index}_`;

  if (!universityOption) {
    errors[`${prefix}departmentOption`] = "Select a University first.";
  } else if (!entry.departmentOption?.trim()) {
    errors[`${prefix}departmentOption`] = "Department is required.";
  } else if (
    entry.departmentOption === OTHER_DEPARTMENT &&
    !entry.departmentName?.trim()
  ) {
    errors[`${prefix}departmentName`] = "Enter Department Name.";
  } else if (
    universityOption === COMSATS_VEHARI_UNIVERSITY &&
    !departmentsForUniversityOption(universityOption).includes(
      entry.departmentOption
    )
  ) {
    errors[`${prefix}departmentOption`] = "Select a valid Department.";
  } else if (
    universityOption === OTHER_UNIVERSITY &&
    entry.departmentOption !== OTHER_DEPARTMENT
  ) {
    errors[`${prefix}departmentOption`] = "Select Other Department.";
  }

  if (!entry.degreeProgramOption?.trim()) {
    errors[`${prefix}degreeProgramOption`] = "Degree Program is required.";
  } else if (
    entry.degreeProgramOption === OTHER_DEGREE_PROGRAM &&
    !entry.degreeProgramName?.trim()
  ) {
    errors[`${prefix}degreeProgramName`] = "Enter Degree Program Name.";
  } else if (
    universityOption === OTHER_UNIVERSITY &&
    entry.degreeProgramOption !== OTHER_DEGREE_PROGRAM
  ) {
    errors[`${prefix}degreeProgramOption`] = "Select Other Degree Program.";
  } else if (
    universityOption === COMSATS_VEHARI_UNIVERSITY &&
    entry.degreeProgramOption !== OTHER_DEGREE_PROGRAM
  ) {
    const allowed = degreeProgramsForDepartment(
      universityOption,
      entry.departmentOption
    );
    if (!allowed.includes(entry.degreeProgramOption)) {
      errors[`${prefix}degreeProgramOption`] =
        "Degree Program is not offered for the selected Department.";
    }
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

  const placement = resolveRegistrationPlacement({
    universityOption: form.universityOption,
    universityName: form.universityName,
    departmentOption: form.departmentOption,
    departmentName: form.departmentName,
    requireDegreeProgram: false,
  });
  Object.assign(
    errors,
    placementErrorMap(placement, {
      degreeKey: "departmentOption",
      degreeNameKey: "departmentName",
    })
  );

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
      Object.assign(
        errors,
        validateTeachingEntry(entry, form.universityOption, index)
      );
      const dept =
        entry.departmentOption === OTHER_DEPARTMENT
          ? entry.departmentName
          : entry.departmentOption;
      const prog =
        entry.degreeProgramOption === OTHER_DEGREE_PROGRAM
          ? entry.degreeProgramName
          : entry.degreeProgramOption;
      const key = [
        dept,
        prog,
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
  const placement = resolveRegistrationPlacement({
    universityOption: form.universityOption,
    universityName: form.universityName,
    departmentOption: form.departmentOption,
    departmentName: form.departmentName,
    degreeProgramOption: form.degreeProgramOption,
    degreeProgramName: form.degreeProgramName,
    requireDegreeProgram: true,
  });
  if (!placement.ok) {
    throw new Error(placement.message);
  }
  return {
    registrationNumber: form.registrationNumber.trim(),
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
    universityName: form.universityName,
    departmentOption: form.departmentOption,
    departmentName: form.departmentName,
    requireDegreeProgram: false,
  });
  if (!placement.ok) {
    throw new Error(placement.message);
  }
  return {
    facultyEmployeeId: form.facultyEmployeeId.trim(),
    campus: placement.campus,
    department: placement.department,
    designation: form.designation.trim(),
    contactNumber: form.contactNumber.trim(),
    teachingInformation: (form.teachingInformation || []).map((entry) => {
      const entryPlacement = resolveRegistrationPlacement({
        universityOption: form.universityOption,
        universityName: form.universityName,
        departmentOption: entry.departmentOption,
        departmentName: entry.departmentName,
        degreeProgramOption: entry.degreeProgramOption,
        degreeProgramName: entry.degreeProgramName,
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
        courseCode: entry.courseCode.trim(),
        creditHours: Number(entry.creditHours),
        courseType: entry.courseType,
        section: entry.section.trim(),
      };
    }),
  };
}
