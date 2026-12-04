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
  it("exposes only COMSATS Vehari and Other University options", () => {
    assert.deepEqual(UNIVERSITY_OPTIONS, [
      COMSATS_VEHARI_UNIVERSITY,
      OTHER_UNIVERSITY,
    ]);
    assert.equal(VEHARI_DEPARTMENTS.length, 7);
    assert.ok(
      VEHARI_DEPARTMENTS.includes("Department of Computer Science")
    );
    assert.ok(
      VEHARI_DEPARTMENT_PROGRAMS["Department of Computer Science"].includes(
        "Bachelor of Software Engineering"
      )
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

  it("lists Other Degree Program for every Vehari department", () => {
    for (const dept of VEHARI_DEPARTMENTS) {
      const programs = degreeProgramsForDepartment(
        COMSATS_VEHARI_UNIVERSITY,
        dept
      );
      assert.ok(programs.includes(OTHER_DEGREE_PROGRAM));
      assert.ok(programs.length > 1);
    }
  });

  it("resolves Other University to actual entered names", () => {
    const resolved = resolveRegistrationPlacement({
      universityOption: OTHER_UNIVERSITY,
      universityName: " University of Lahore ",
      departmentOption: OTHER_DEPARTMENT,
      departmentName: " Department of Computer Science ",
      degreeProgramOption: OTHER_DEGREE_PROGRAM,
      degreeProgramName: " BS Artificial Intelligence ",
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.campus, "University of Lahore");
    assert.equal(resolved.department, "Department of Computer Science");
    assert.equal(resolved.degreeProgram, "BS Artificial Intelligence");
  });

  it("rejects placeholder values as persisted names", () => {
    assert.equal(
      validatePersistedPlacement({
        campus: OTHER_UNIVERSITY,
        department: "CS",
        degreeProgram: "BS",
      }).ok,
      false
    );
    assert.equal(
      resolveRegistrationPlacement({
        universityOption: COMSATS_VEHARI_UNIVERSITY,
        departmentOption: "Department of Computer Science",
        degreeProgramOption: OTHER_DEGREE_PROGRAM,
        degreeProgramName: OTHER_DEGREE_PROGRAM,
      }).ok,
      false
    );
  });

  it("rejects unknown COMSATS departments", () => {
    const result = validateRegistrationProfile("student", {
      ...validStudentProfile({
        department: "Pharmacy",
      }),
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, "DEPARTMENT_CAMPUS_MISMATCH");
  });

  it("accepts Other Degree Program custom values for COMSATS", () => {
    const result = validateRegistrationProfile("student", {
      ...validStudentProfile({
        degreeProgram: "BS Artificial Intelligence",
      }),
    });
    assert.equal(result.ok, true);
    assert.equal(result.profile.degreeProgram, "BS Artificial Intelligence");
  });

  it("accepts teacher profiles with independent teaching entry programs", () => {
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
            degreeProgram: "Custom Teaching Program",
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
    assert.equal(
      result.profile.teachingInformation[1].degreeProgram,
      "Custom Teaching Program"
    );
  });

  it("hydrates stored Other University profiles into form options", () => {
    const hydrated = hydrateRegistrationOptions({
      campus: "University of Lahore",
      department: "Department of Computer Science",
      degreeProgram: "BS Artificial Intelligence",
    });
    assert.equal(hydrated.universityOption, OTHER_UNIVERSITY);
    assert.equal(hydrated.universityName, "University of Lahore");
    assert.equal(hydrated.departmentOption, OTHER_DEPARTMENT);
    assert.equal(hydrated.degreeProgramOption, OTHER_DEGREE_PROGRAM);
  });

  it("PublicSignup uses University label and not seven-campus registration list", () => {
    const src = fs.readFileSync(signupPath, "utf8");
    assert.match(src, />\s*University\s*</);
    assert.match(src, /UNIVERSITY_OPTIONS/);
    assert.match(src, /OTHER_UNIVERSITY/);
    assert.match(src, /Enter University Name/);
    assert.match(src, /Enter Department Name/);
    assert.match(src, /Enter Degree Program Name/);
    assert.match(src, /option value="" disabled/);
    assert.doesNotMatch(src, /CAMPUSES\.map/);
    assert.doesNotMatch(src, /Select Campus</);
  });

  it("Other University department dropdown is only Other Department", () => {
    assert.deepEqual(departmentsForUniversityOption(OTHER_UNIVERSITY), [
      OTHER_DEPARTMENT,
    ]);
  });
});
