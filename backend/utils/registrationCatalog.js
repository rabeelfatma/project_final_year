/**
 * Registration University → Department → Degree Program catalog.
 * Frontend mirror: frontend/src/utils/registrationCatalog.js
 * Admin multi-campus lists remain in campusDepartments.js.
 */

const COMSATS_VEHARI_UNIVERSITY =
  "COMSATS University Islamabad, Vehari Campus";
const OTHER_UNIVERSITY = "Other University";
const OTHER_DEPARTMENT = "Other Department";
const OTHER_DEGREE_PROGRAM = "Other Degree Program";

/** Legacy short campus key still used by Admin filters / older records. */
const COMSATS_VEHARI_CAMPUS_KEY = "Vehari";

const UNIVERSITY_OPTIONS = Object.freeze([
  COMSATS_VEHARI_UNIVERSITY,
  OTHER_UNIVERSITY,
]);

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
  "Economics": "Department of Economics",
  "Humanities": "Department of Humanities",
  "Mathematics": "Department of Mathematics",
  "Environmental Sciences": "Department of Environmental Sciences",
  "Biotechnology": "Department of Biotechnology",
  "Computer Science": "Department of Computer Science",
});

const MAX_UNIVERSITY = 160;
const MAX_DEPARTMENT = 120;
const MAX_DEGREE_PROGRAM = 160;

function trimText(value, max) {
  if (value == null || typeof value !== "string") return "";
  return value.trim().slice(0, max);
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
  if (universityOption === COMSATS_VEHARI_UNIVERSITY) {
    return VEHARI_DEPARTMENTS.slice();
  }
  if (universityOption === OTHER_UNIVERSITY) {
    return [OTHER_DEPARTMENT];
  }
  return [];
}

function degreeProgramsForDepartment(universityOption, departmentOption) {
  if (universityOption === OTHER_UNIVERSITY) {
    return departmentOption === OTHER_DEPARTMENT
      ? [OTHER_DEGREE_PROGRAM]
      : [];
  }
  if (universityOption !== COMSATS_VEHARI_UNIVERSITY) return [];
  const dept = normalizeVehariDepartment(departmentOption);
  if (!dept) return [];
  return [...VEHARI_DEPARTMENT_PROGRAMS[dept], OTHER_DEGREE_PROGRAM];
}

function isCatalogDegreeProgram(department, degreeProgram) {
  const dept = normalizeVehariDepartment(department);
  if (!dept) return false;
  const program = trimText(degreeProgram, MAX_DEGREE_PROGRAM);
  return VEHARI_DEPARTMENT_PROGRAMS[dept].includes(program);
}

/**
 * Resolve UI option fields into persisted campus / department / degreeProgram.
 * Never persists Other University / Other Department / Other Degree Program placeholders.
 */
function resolveRegistrationPlacement({
  universityOption,
  universityName,
  departmentOption,
  departmentName,
  degreeProgramOption,
  degreeProgramName,
  requireDegreeProgram = true,
} = {}) {
  const uniOpt = trimText(universityOption, MAX_UNIVERSITY);
  if (!uniOpt || !UNIVERSITY_OPTIONS.includes(uniOpt)) {
    return {
      ok: false,
      message: "Select a University.",
      code: "UNIVERSITY_REQUIRED",
    };
  }

  let campus = "";
  if (uniOpt === COMSATS_VEHARI_UNIVERSITY) {
    campus = COMSATS_VEHARI_UNIVERSITY;
  } else {
    campus = trimText(universityName, MAX_UNIVERSITY);
    if (!campus) {
      return {
        ok: false,
        message: "Enter University Name.",
        code: "UNIVERSITY_NAME_REQUIRED",
      };
    }
    if (
      campus.toLowerCase() === OTHER_UNIVERSITY.toLowerCase() ||
      campus.toLowerCase() === COMSATS_VEHARI_UNIVERSITY.toLowerCase()
    ) {
      return {
        ok: false,
        message: "Enter the actual university name.",
        code: "UNIVERSITY_NAME_INVALID",
      };
    }
  }

  const deptOpt = trimText(departmentOption, MAX_DEPARTMENT);
  let department = "";
  if (uniOpt === OTHER_UNIVERSITY) {
    if (deptOpt !== OTHER_DEPARTMENT) {
      return {
        ok: false,
        message: "Select Other Department.",
        code: "DEPARTMENT_REQUIRED",
      };
    }
    department = trimText(departmentName, MAX_DEPARTMENT);
    if (!department) {
      return {
        ok: false,
        message: "Enter Department Name.",
        code: "DEPARTMENT_NAME_REQUIRED",
      };
    }
    if (department.toLowerCase() === OTHER_DEPARTMENT.toLowerCase()) {
      return {
        ok: false,
        message: "Enter the actual department name.",
        code: "DEPARTMENT_NAME_INVALID",
      };
    }
  } else {
    const normalizedDept = normalizeVehariDepartment(deptOpt);
    if (!normalizedDept) {
      return {
        ok: false,
        message: "Select a valid Department.",
        code: "DEPARTMENT_INVALID",
      };
    }
    department = normalizedDept;
  }

  if (!requireDegreeProgram) {
    return { ok: true, campus, department, degreeProgram: null };
  }

  const progOpt = trimText(degreeProgramOption, MAX_DEGREE_PROGRAM);

  function resolveCustomDegreeProgram() {
    const degreeProgram = trimText(degreeProgramName, MAX_DEGREE_PROGRAM);
    if (!degreeProgram) {
      return {
        ok: false,
        message: "Enter Degree Program Name.",
        code: "DEGREE_PROGRAM_NAME_REQUIRED",
      };
    }
    if (degreeProgram.toLowerCase() === OTHER_DEGREE_PROGRAM.toLowerCase()) {
      return {
        ok: false,
        message: "Enter the actual degree program name.",
        code: "DEGREE_PROGRAM_NAME_INVALID",
      };
    }
    return { ok: true, campus, department, degreeProgram };
  }

  if (uniOpt === OTHER_UNIVERSITY) {
    if (progOpt !== OTHER_DEGREE_PROGRAM) {
      return {
        ok: false,
        message: "Select Other Degree Program.",
        code: "DEGREE_PROGRAM_REQUIRED",
      };
    }
    return resolveCustomDegreeProgram();
  }

  if (!progOpt) {
    return {
      ok: false,
      message: "Select a Degree Program.",
      code: "DEGREE_PROGRAM_REQUIRED",
    };
  }
  if (progOpt === OTHER_DEGREE_PROGRAM) {
    return resolveCustomDegreeProgram();
  }
  if (!isCatalogDegreeProgram(department, progOpt)) {
    return {
      ok: false,
      message: "Degree Program is not offered for the selected Department.",
      code: "DEGREE_PROGRAM_DEPARTMENT_MISMATCH",
    };
  }
  return { ok: true, campus, department, degreeProgram: progOpt };
}

/**
 * Validate already-resolved persisted values (API body).
 * Accepts COMSATS catalog combinations and free-text Other University placements.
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
      message: "University is required.",
      code: "UNIVERSITY_REQUIRED",
    };
  }
  if (
    campusText.toLowerCase() === OTHER_UNIVERSITY.toLowerCase() ||
    campusText.toLowerCase() === OTHER_DEPARTMENT.toLowerCase()
  ) {
    return {
      ok: false,
      message: "Enter the actual university name.",
      code: "UNIVERSITY_NAME_INVALID",
    };
  }
  if (!departmentText) {
    return {
      ok: false,
      message: "Department is required.",
      code: "DEPARTMENT_REQUIRED",
    };
  }
  if (departmentText.toLowerCase() === OTHER_DEPARTMENT.toLowerCase()) {
    return {
      ok: false,
      message: "Enter the actual department name.",
      code: "DEPARTMENT_NAME_INVALID",
    };
  }

  if (isComsatsVehariUniversity(campusText)) {
    const dept = normalizeVehariDepartment(departmentText);
    if (!dept) {
      return {
        ok: false,
        message: "Department is not offered at COMSATS Vehari Campus.",
        code: "DEPARTMENT_CAMPUS_MISMATCH",
      };
    }
    if (requireDegreeProgram) {
      if (!programText) {
        return {
          ok: false,
          message: "Degree Program is required.",
          code: "DEGREE_PROGRAM_REQUIRED",
        };
      }
      if (
        programText.toLowerCase() === OTHER_DEGREE_PROGRAM.toLowerCase()
      ) {
        return {
          ok: false,
          message: "Enter the actual degree program name.",
          code: "DEGREE_PROGRAM_NAME_INVALID",
        };
      }
      // Catalog program OR any other non-placeholder custom program.
      return {
        ok: true,
        campus: COMSATS_VEHARI_UNIVERSITY,
        department: dept,
        degreeProgram: programText,
      };
    }
    return {
      ok: true,
      campus: COMSATS_VEHARI_UNIVERSITY,
      department: dept,
      degreeProgram: null,
    };
  }

  // Other University — free-text names (already trimmed / non-placeholder).
  if (requireDegreeProgram) {
    if (!programText) {
      return {
        ok: false,
        message: "Degree Program is required.",
        code: "DEGREE_PROGRAM_REQUIRED",
      };
    }
    if (programText.toLowerCase() === OTHER_DEGREE_PROGRAM.toLowerCase()) {
      return {
        ok: false,
        message: "Enter the actual degree program name.",
        code: "DEGREE_PROGRAM_NAME_INVALID",
      };
    }
    return {
      ok: true,
      campus: campusText,
      department: departmentText,
      degreeProgram: programText,
    };
  }

  return {
    ok: true,
    campus: campusText,
    department: departmentText,
    degreeProgram: null,
  };
}

/**
 * Hydrate registration form option fields from a stored profile.
 */
function hydrateRegistrationOptions(profile = {}) {
  const campus = trimText(profile.campus, MAX_UNIVERSITY);
  const department = trimText(profile.department, MAX_DEPARTMENT);
  const degreeProgram = trimText(
    profile.degreeProgram ?? profile.program,
    MAX_DEGREE_PROGRAM
  );

  if (isComsatsVehariUniversity(campus)) {
    const dept = normalizeVehariDepartment(department);
    const departmentOption = dept || OTHER_DEPARTMENT;
    let degreeProgramOption = "";
    let degreeProgramName = "";
    if (dept && isCatalogDegreeProgram(dept, degreeProgram)) {
      degreeProgramOption = degreeProgram;
    } else if (degreeProgram) {
      degreeProgramOption = OTHER_DEGREE_PROGRAM;
      degreeProgramName = degreeProgram;
    }
    return {
      universityOption: COMSATS_VEHARI_UNIVERSITY,
      universityName: "",
      departmentOption,
      departmentName: dept ? "" : department,
      degreeProgramOption,
      degreeProgramName,
    };
  }

  if (!campus) {
    return {
      universityOption: "",
      universityName: "",
      departmentOption: "",
      departmentName: "",
      degreeProgramOption: "",
      degreeProgramName: "",
    };
  }

  return {
    universityOption: OTHER_UNIVERSITY,
    universityName: campus,
    departmentOption: OTHER_DEPARTMENT,
    departmentName: department,
    degreeProgramOption: OTHER_DEGREE_PROGRAM,
    degreeProgramName: degreeProgram,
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
