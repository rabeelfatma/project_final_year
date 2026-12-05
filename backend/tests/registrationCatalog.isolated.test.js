/**
 * Registration university/department/program catalog — isolated only.
 */
const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("fs");
const path = require("path");

const {
  COMSATS_VEHARI_UNIVERSITY,
  OTHER_UNIVERSITY,
  OTHER_DEPARTMENT,
  OTHER_DEGREE_PROGRAM,
  UNIVERSITY_OPTIONS,
  VEHARI_DEPARTMENTS,
  VEHARI_DEPARTMENT_PROGRAMS,
  departmentsForUniversityOption,
  degreeProgramsForDepartment,
  resolveRegistrationPlacement,
  validatePersistedPlacement,
  hydrateRegistrationOptions,
} = require("../utils/registrationCatalog");
const {
  validateRegistrationProfile,
} = require("../utils/registrationProfileValidation");
const {
  validStudentProfile,
  validTeacherProfile,
} = require("./fixtures/registrationProfiles");

const frontendCatalogPath = path.resolve(
  __dirname,
  "../../frontend/src/utils/registrationCatalog.js"
);
const signupPath = path.resolve(
  __dirname,
  "../../frontend/src/pages/authentication/PublicSignup.jsx"
);

describe("registration catalog", () => {
  it("exposes only COMSATS Vehari university option", () => {
    assert.deepEqual(UNIVERSITY_OPTIONS, [COMSATS_VEHARI_UNIVERSITY]);
    assert.equal(VEHARI_DEPARTMENTS.length, 7);
    assert.ok(
      VEHARI_DEPARTMENTS.includes("Department of Computer Science")
    );
  });

  it("keeps frontend and backend registration catalogs aligned", () => {
    const frontendSource = fs.readFileSync(frontendCatalogPath, "utf8");
    assert.match(frontendSource, /COMSATS University Islamabad, Vehari Campus/);
    for (const dept of VEHARI_DEPARTMENTS) {
      assert.match(
        frontendSource,
        new RegExp(dept.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      );
      for (const program of VEHARI_DEPARTMENT_PROGRAMS[dept]) {
        assert.match(
          frontendSource,
          new RegExp(program.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        );
      }
    }
  });

  it("lists only the seven predefined departments", () => {
    assert.deepEqual(
      departmentsForUniversityOption(COMSATS_VEHARI_UNIVERSITY),
      VEHARI_DEPARTMENTS.slice()
    );
    assert.ok(!departmentsForUniversityOption(COMSATS_VEHARI_UNIVERSITY).includes(OTHER_DEPARTMENT));
  });

  it("lists only department-specific predefined programs", () => {
    for (const dept of VEHARI_DEPARTMENTS) {
      const programs = degreeProgramsForDepartment(
        COMSATS_VEHARI_UNIVERSITY,
        dept
      );
      assert.deepEqual(programs, VEHARI_DEPARTMENT_PROGRAMS[dept].slice());
      assert.ok(!programs.includes(OTHER_DEGREE_PROGRAM));
    }
  });

  it("accepts valid COMSATS predefined department/program", () => {
    const resolved = resolveRegistrationPlacement({
      universityOption: COMSATS_VEHARI_UNIVERSITY,
      departmentOption: "Department of Computer Science",
      degreeProgramOption: "Bachelor of Software Engineering",
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.campus, COMSATS_VEHARI_UNIVERSITY);
    assert.equal(resolved.department, "Department of Computer Science");
    assert.equal(resolved.degreeProgram, "Bachelor of Software Engineering");
  });

  it("rejects Other University / Other Department / Other Degree Program", () => {
    assert.equal(
      resolveRegistrationPlacement({
        universityOption: OTHER_UNIVERSITY,
        departmentOption: "Department of Computer Science",
        degreeProgramOption: "Bachelor of Software Engineering",
      }).ok,
      false
    );
    assert.equal(
      resolveRegistrationPlacement({
        universityOption: COMSATS_VEHARI_UNIVERSITY,
        departmentOption: OTHER_DEPARTMENT,
        degreeProgramOption: "Bachelor of Software Engineering",
      }).ok,
      false
    );
    assert.equal(
      resolveRegistrationPlacement({
        universityOption: COMSATS_VEHARI_UNIVERSITY,
        departmentOption: "Department of Computer Science",
        degreeProgramOption: OTHER_DEGREE_PROGRAM,
      }).ok,
      false
    );
    assert.equal(
      validatePersistedPlacement({
        campus: "University of Lahore",
        department: "Department of Computer Science",
        degreeProgram: "Bachelor of Software Engineering",
      }).ok,
      false
    );
    assert.equal(
      validatePersistedPlacement({
        campus: COMSATS_VEHARI_UNIVERSITY,
        department: "Pharmacy",
        degreeProgram: "BS Pharmacy",
      }).ok,
      false
    );
  });

  it("rejects mismatched department/program combinations", () => {
    const result = validateRegistrationProfile("student", {
      ...validStudentProfile({
        department: "Department of Computer Science",
        degreeProgram: "BS English",
      }),
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, "DEGREE_PROGRAM_DEPARTMENT_MISMATCH");
  });

  it("accepts teacher profiles with independent predefined teaching entries", () => {
    const result = validateRegistrationProfile(
      "teacher",
      validTeacherProfile({
        teachingInformation: [
          {
            department: "Department of Mathematics",
            degreeProgram: "BS Mathematics",
            semester: 2,
            subjectName: "Calculus",
            courseCode: "MTH101",
            creditHours: 3,
            courseType: "Theory",
            section: "A",
          },
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Computer Science",
            semester: 4,
            subjectName: "AI Lab",
            courseCode: "CSC450",
            creditHours: 1,
            courseType: "Lab",
            section: "B",
          },
        ],
      })
    );
    assert.equal(result.ok, true);
    assert.equal(result.profile.teachingInformation.length, 2);
  });

  it("hydrates only COMSATS catalog profiles", () => {
    const hydrated = hydrateRegistrationOptions({
      campus: COMSATS_VEHARI_UNIVERSITY,
      department: "Department of Computer Science",
      degreeProgram: "Bachelor of Software Engineering",
    });
    assert.equal(hydrated.universityOption, COMSATS_VEHARI_UNIVERSITY);
    assert.equal(
      hydrated.departmentOption,
      "Department of Computer Science"
    );
    assert.equal(
      hydrated.degreeProgramOption,
      "Bachelor of Software Engineering"
    );

    const other = hydrateRegistrationOptions({
      campus: "University of Lahore",
      department: "Department of Computer Science",
      degreeProgram: "Bachelor of Software Engineering",
    });
    assert.equal(other.universityOption, "");
  });

  it("PublicSignup has no Other options or manual Other inputs", () => {
    const src = fs.readFileSync(signupPath, "utf8");
    assert.match(src, />\s*University\s*</);
    assert.match(src, /UNIVERSITY_OPTIONS/);
    assert.doesNotMatch(src, /OTHER_UNIVERSITY/);
    assert.doesNotMatch(src, /OTHER_DEPARTMENT/);
    assert.doesNotMatch(src, /OTHER_DEGREE_PROGRAM/);
    assert.doesNotMatch(src, /Enter University Name/);
    assert.doesNotMatch(src, /Enter Department Name/);
    assert.doesNotMatch(src, /Enter Degree Program Name/);
    assert.doesNotMatch(src, /CAMPUSES\.map/);
  });
});
