/**
 * Registration University → Department → Degree Program catalog.
 * Frontend mirror: frontend/src/utils/registrationCatalog.js
 * Admin multi-campus lists remain in campusDepartments.js.
 *
 * New registrations: COMSATS Vehari + predefined departments/programs only.
 * Existing records with other values remain readable; they are rejected on new submit.
 */

const COMSATS_VEHARI_UNIVERSITY =
  "COMSATS University Islamabad, Vehari Campus";

/** Legacy short campus key still used by Admin filters / older records. */
const COMSATS_VEHARI_CAMPUS_KEY = "Vehari";

/** Rejected placeholders from prior registration flows (new submissions only). */
const OTHER_UNIVERSITY = "Other University";
const OTHER_DEPARTMENT = "Other Department";
const OTHER_DEGREE_PROGRAM = "Other Degree Program";

const UNIVERSITY_OPTIONS = Object.freeze([COMSATS_VEHARI_UNIVERSITY]);

const VEHARI_DEPARTMENT_PROGRAMS = Object.freeze({
  "Department of Management Sciences": Object.freeze([
    "BS Business Administration (BS-BA)",
    "BS Accounting and Finance",
    "MS Management Sciences",
    "PhD Management Sciences",
    "MBA (2 Years)",
  ]),
  "Department of Economics": Object.freeze([
    "BS Economics with Data Science",
    "BS Economics",
    "MS Economics",
    "PhD Economics",
  ]),
  "Department of Humanities": Object.freeze([
    "BS English",
    "MS English Linguistics",
    "PhD English Linguistics",
  ]),
  "Department of Mathematics": Object.freeze([
    "BS Mathematics with Data Science",
    "BS Mathematics",
    "MS Mathematics",
    "PhD Mathematics",
  ]),
  "Department of Environmental Sciences": Object.freeze([
    "BS Environmental Sciences",
    "BS Agriculture",
    "MS Environmental Sciences",
    "PhD Environmental Sciences",
  ]),
  "Department of Biotechnology": Object.freeze([
    "BS Biotechnology",
    "MS Biotechnology",
    "PhD Biotechnology",
  ]),
  "Department of Computer Science": Object.freeze([
    "Bachelor of Computer Science",
    "Bachelor of Software Engineering",
  ]),
});

const VEHARI_DEPARTMENTS = Object.freeze(
  Object.keys(VEHARI_DEPARTMENT_PROGRAMS)
);

const LEGACY_DEPARTMENT_ALIASES = Object.freeze({
  "Management Sciences": "Department of Management Sciences",
  Economics: "Department of Economics",
  Humanities: "Department of Humanities",
  Mathematics: "Department of Mathematics",
  "Environmental Sciences": "Department of Environmental Sciences",
  Biotechnology: "Department of Biotechnology",
  "Computer Science": "Department of Computer Science",
});

const MAX_UNIVERSITY = 160;
const MAX_DEPARTMENT = 120;
const MAX_DEGREE_PROGRAM = 160;

function trimText(value, max) {
  if (value == null || typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function isRejectedPlaceholder(value) {
  const text = trimText(value, Math.max(MAX_UNIVERSITY, MAX_DEGREE_PROGRAM));
  if (!text) return false;
  const lower = text.toLowerCase();
  return (
    lower === OTHER_UNIVERSITY.toLowerCase() ||
    lower === OTHER_DEPARTMENT.toLowerCase() ||
    lower === OTHER_DEGREE_PROGRAM.toLowerCase()
  );
}

function isComsatsVehariUniversity(value) {
  const text = trimText(value, MAX_UNIVERSITY);
  if (!text) return false;
  if (text.toLowerCase() === COMSATS_VEHARI_UNIVERSITY.toLowerCase()) {
    return true;
  }
  if (text.toLowerCase() === COMSATS_VEHARI_CAMPUS_KEY.toLowerCase()) {
    return true;
  }
  return false;
}

function normalizeVehariDepartment(department) {
  const text = trimText(department, MAX_DEPARTMENT);
  if (!text) return "";
  if (VEHARI_DEPARTMENT_PROGRAMS[text]) return text;
  const alias = LEGACY_DEPARTMENT_ALIASES[text];
  if (alias && VEHARI_DEPARTMENT_PROGRAMS[alias]) return alias;
  return "";
}

function departmentsForUniversityOption(universityOption) {
  if (
    universityOption === COMSATS_VEHARI_UNIVERSITY ||
    isComsatsVehariUniversity(universityOption)
  ) {
    return VEHARI_DEPARTMENTS.slice();
  }
  return [];
}

function degreeProgramsForDepartment(universityOption, departmentOption) {
  if (
    universityOption !== COMSATS_VEHARI_UNIVERSITY &&
    !isComsatsVehariUniversity(universityOption)
  ) {
    return [];
  }
  const dept = normalizeVehariDepartment(departmentOption);
  if (!dept) return [];
  return VEHARI_DEPARTMENT_PROGRAMS[dept].slice();
}

function isCatalogDegreeProgram(department, degreeProgram) {
  const dept = normalizeVehariDepartment(department);
  if (!dept) return false;
  const program = trimText(degreeProgram, MAX_DEGREE_PROGRAM);
  return VEHARI_DEPARTMENT_PROGRAMS[dept].includes(program);
}

/**
 * Resolve UI option fields into persisted campus / department / degreeProgram.
 */
function resolveRegistrationPlacement({
  universityOption,
  departmentOption,
  degreeProgramOption,
  requireDegreeProgram = true,
} = {}) {
  const uniOpt = trimText(universityOption, MAX_UNIVERSITY);
  if (!uniOpt || uniOpt !== COMSATS_VEHARI_UNIVERSITY) {
    return {
      ok: false,
      message: "Please select a valid University.",
      code: "UNIVERSITY_REQUIRED",
    };
  }
  if (isRejectedPlaceholder(uniOpt)) {
    return {
      ok: false,
      message: "Please select a valid University.",
      code: "UNIVERSITY_INVALID",
    };
  }

  const campus = COMSATS_VEHARI_UNIVERSITY;
  const deptOpt = trimText(departmentOption, MAX_DEPARTMENT);
  if (!deptOpt) {
    return {
      ok: false,
      message: "Please select a Department.",
      code: "DEPARTMENT_REQUIRED",
    };
  }
  if (isRejectedPlaceholder(deptOpt)) {
    return {
      ok: false,
      message: "Please select a valid Department for this University.",
      code: "DEPARTMENT_INVALID",
    };
  }
  const department = normalizeVehariDepartment(deptOpt);
  if (!department) {
    return {
      ok: false,
      message: "Please select a valid Department for this University.",
      code: "DEPARTMENT_INVALID",
    };
  }

  if (!requireDegreeProgram) {
    return { ok: true, campus, department, degreeProgram: null };
  }

  const progOpt = trimText(degreeProgramOption, MAX_DEGREE_PROGRAM);
  if (!progOpt) {
    return {
      ok: false,
      message: "Please select a Degree Program.",
      code: "DEGREE_PROGRAM_REQUIRED",
    };
  }
  if (isRejectedPlaceholder(progOpt)) {
    return {
      ok: false,
      message: "This Degree Program does not belong to the selected Department.",
      code: "DEGREE_PROGRAM_INVALID",
    };
  }
  if (!isCatalogDegreeProgram(department, progOpt)) {
    return {
      ok: false,
      message: "This Degree Program does not belong to the selected Department.",
      code: "DEGREE_PROGRAM_DEPARTMENT_MISMATCH",
    };
  }
  return { ok: true, campus, department, degreeProgram: progOpt };
}

/**
 * Validate already-resolved persisted values (API body) for new registrations.
 */
function validatePersistedPlacement({
  campus,
  department,
  degreeProgram,
  requireDegreeProgram = true,
} = {}) {
  const campusText = trimText(campus, MAX_UNIVERSITY);
  const departmentText = trimText(department, MAX_DEPARTMENT);
  const programText = trimText(degreeProgram, MAX_DEGREE_PROGRAM);

  if (!campusText) {
    return {
      ok: false,
      message: "Please select a valid University.",
      code: "UNIVERSITY_REQUIRED",
    };
  }
  if (isRejectedPlaceholder(campusText) || !isComsatsVehariUniversity(campusText)) {
    return {
      ok: false,
      message: "Please select a valid University.",
      code: "UNIVERSITY_INVALID",
    };
  }
  if (!departmentText) {
    return {
      ok: false,
      message: "Please select a Department.",
      code: "DEPARTMENT_REQUIRED",
    };
  }
  if (isRejectedPlaceholder(departmentText)) {
    return {
      ok: false,
      message: "Please select a valid Department for this University.",
      code: "DEPARTMENT_INVALID",
    };
  }
  const dept = normalizeVehariDepartment(departmentText);
  if (!dept) {
    return {
      ok: false,
      message: "Please select a valid Department for this University.",
      code: "DEPARTMENT_INVALID",
    };
  }

  if (!requireDegreeProgram) {
    return {
      ok: true,
      campus: COMSATS_VEHARI_UNIVERSITY,
      department: dept,
      degreeProgram: null,
    };
  }

  if (!programText) {
    return {
      ok: false,
      message: "Please select a Degree Program.",
      code: "DEGREE_PROGRAM_REQUIRED",
    };
  }
  if (isRejectedPlaceholder(programText)) {
    return {
      ok: false,
      message: "This Degree Program does not belong to the selected Department.",
      code: "DEGREE_PROGRAM_INVALID",
    };
  }
  if (!isCatalogDegreeProgram(dept, programText)) {
    return {
      ok: false,
      message: "This Degree Program does not belong to the selected Department.",
      code: "DEGREE_PROGRAM_DEPARTMENT_MISMATCH",
    };
  }

  return {
    ok: true,
    campus: COMSATS_VEHARI_UNIVERSITY,
    department: dept,
    degreeProgram: programText,
  };
}

/**
 * Hydrate registration form option fields from a stored profile.
 * Non-catalog legacy values leave dropdowns empty so the user must reselect.
 */
function hydrateRegistrationOptions(profile = {}) {
  const campus = trimText(profile.campus, MAX_UNIVERSITY);
  const department = trimText(profile.department, MAX_DEPARTMENT);
  const degreeProgram = trimText(
    profile.degreeProgram ?? profile.program,
    MAX_DEGREE_PROGRAM
  );

  if (!isComsatsVehariUniversity(campus)) {
    return {
      universityOption: "",
      departmentOption: "",
      degreeProgramOption: "",
    };
  }

  const dept = normalizeVehariDepartment(department);
  if (!dept) {
    return {
      universityOption: COMSATS_VEHARI_UNIVERSITY,
      departmentOption: "",
      degreeProgramOption: "",
    };
  }

  return {
    universityOption: COMSATS_VEHARI_UNIVERSITY,
    departmentOption: dept,
    degreeProgramOption: isCatalogDegreeProgram(dept, degreeProgram)
      ? degreeProgram
      : "",
  };
}

module.exports = {
  COMSATS_VEHARI_UNIVERSITY,
  COMSATS_VEHARI_CAMPUS_KEY,
  OTHER_UNIVERSITY,
  OTHER_DEPARTMENT,
  OTHER_DEGREE_PROGRAM,
  UNIVERSITY_OPTIONS,
  VEHARI_DEPARTMENTS,
  VEHARI_DEPARTMENT_PROGRAMS,
  MAX_UNIVERSITY,
  MAX_DEPARTMENT,
  MAX_DEGREE_PROGRAM,
  isComsatsVehariUniversity,
  normalizeVehariDepartment,
  departmentsForUniversityOption,
  degreeProgramsForDepartment,
  isCatalogDegreeProgram,
  resolveRegistrationPlacement,
  validatePersistedPlacement,
  hydrateRegistrationOptions,
};
