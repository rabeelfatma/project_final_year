/**
 * Phase 2 — Student/Teacher registration profiles (isolated mocks only).
 * No production DB, no seeds, no live Mongo connection required for controller mocks.
 */
const assert = require("node:assert/strict");
const { describe, it, beforeEach, afterEach } = require("node:test");
const path = require("path");
const fs = require("fs");

const {
  validateRegistrationProfile,
  parseAcademicSession,
  provisionalAcademicYear,
} = require("../utils/registrationProfileValidation");
const {
  CAMPUSES,
  CAMPUS_DEPARTMENTS,
  isValidCampusDepartment,
} = require("../utils/campusDepartments");
const {
  toAdminRegistrationRequest,
  toPublicReapplicationInfo,
} = require("../utils/registrationApplication");
const {
  validStudentProfile,
  validTeacherProfile,
} = require("./fixtures/registrationProfiles");

const controllerPath = path.resolve(__dirname, "../controllers/authController.js");
const userPath = path.resolve(__dirname, "../models/User.js");
const tokenPath = path.resolve(__dirname, "../utils/tokenUtils.js");
const rateLimitModelPath = path.resolve(__dirname, "../models/AuthRateLimit.js");
const rateLimitServicePath = path.resolve(__dirname, "../services/authRateLimit.js");
const transactionalEmailPath = path.resolve(
  __dirname,
  "../services/transactionalEmail.js"
);
const emailVerificationPath = path.resolve(
  __dirname,
  "../services/emailVerificationService.js"
);
const frontendCatalogPath = path.resolve(
  __dirname,
  "../../frontend/src/utils/campusDepartments.js"
);

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function installSignupMocks({ emailConfigured = true, sendOk = true } = {}) {
  require.cache[transactionalEmailPath] = {
    id: transactionalEmailPath,
    filename: transactionalEmailPath,
    loaded: true,
    exports: {
      getEmailConfig: () => ({
        configured: emailConfigured,
        apiKey: emailConfigured ? "re_test" : "",
        fromEmail: emailConfigured ? "QuickCheck Hub <noreply@example.com>" : "",
        publicAppUrl: emailConfigured ? "https://app.example.com" : "",
      }),
    },
  };
  require.cache[emailVerificationPath] = {
    id: emailVerificationPath,
    filename: emailVerificationPath,
    loaded: true,
    exports: {
      issueEmailVerificationToken: async () => ({
        rawToken: "a".repeat(64),
        expiresHours: 24,
      }),
      sendSignupVerificationEmail: async () =>
        sendOk
          ? { ok: true }
          : { ok: false, code: "EMAIL_PROVIDER_ERROR", message: "fail" },
    },
  };
  require.cache[rateLimitServicePath] = {
    id: rateLimitServicePath,
    filename: rateLimitServicePath,
    loaded: true,
    exports: {
      assertWithinRateLimit: async () => ({ ok: true }),
      DEFAULT_WINDOW_MS: 60_000,
    },
  };
  require.cache[rateLimitModelPath] = {
    id: rateLimitModelPath,
    filename: rateLimitModelPath,
    loaded: true,
    exports: {},
  };
  require.cache[tokenPath] = {
    id: tokenPath,
    filename: tokenPath,
    loaded: true,
    exports: () => "jwt-test",
  };
}

function loadAuthController(userMock) {
  delete require.cache[controllerPath];
  installSignupMocks({ emailConfigured: true, sendOk: true });
  require.cache[userPath] = {
    id: userPath,
    filename: userPath,
    loaded: true,
    exports: userMock,
  };
  delete require.cache[require.resolve("../utils/authPassword")];
  delete require.cache[require.resolve("../utils/emailValidation")];
  delete require.cache[require.resolve("../utils/registrationProfileValidation")];
  return require(controllerPath);
}

describe("Phase 2 campus/department catalog", () => {
  it("exposes the seven campuses and owner-supplied departments only", () => {
    assert.deepEqual(CAMPUSES, [
      "Islamabad",
      "Lahore",
      "Wah",
      "Abbottabad",
      "Attock",
      "Sahiwal",
      "Vehari",
    ]);
    assert.equal(isValidCampusDepartment("Islamabad", "Computer Science"), true);
    assert.equal(isValidCampusDepartment("Islamabad", "Pharmacy"), false);
    assert.equal(isValidCampusDepartment("Vehari", "Computer Science"), true);
    assert.equal(isValidCampusDepartment("Vehari", "Pharmacy"), false);
    assert.ok(CAMPUS_DEPARTMENTS.Wah.includes("Mechanical Engineering"));
  });

  it("keeps frontend and backend catalogs aligned", () => {
    const frontendSource = fs.readFileSync(frontendCatalogPath, "utf8");
    for (const campus of CAMPUSES) {
      assert.match(frontendSource, new RegExp(campus));
      for (const dept of CAMPUS_DEPARTMENTS[campus]) {
        assert.match(frontendSource, new RegExp(dept.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
      }
    }
  });
});

describe("Phase 2 profile validation helpers", () => {
  it("derives batch from academic session and rejects invalid ranges", () => {
    const ok = parseAcademicSession("2022-2026");
    assert.equal(ok.ok, true);
    assert.equal(ok.batch, "2022");
    assert.equal(ok.academicSession, "2022-2026");
    assert.equal(parseAcademicSession("2026-2022").ok, false);
    assert.equal(parseAcademicSession("2022/2026").ok, false);
  });

  it("accepts student profile and ignores client batch", () => {
    const result = validateRegistrationProfile("student", {
      ...validStudentProfile(),
      batch: "1999",
    });
    assert.equal(result.ok, true);
    assert.equal(result.profile.batch, "2022");
    assert.equal(result.profile.registrationNumber, "FA22-BSE-001");
  });

  it("rejects non-catalog department/program combinations for COMSATS Vehari", () => {
    const result = validateRegistrationProfile("student", {
      ...validStudentProfile({
        department: "Pharmacy",
        degreeProgram: "BS Pharmacy",
      }),
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, "DEPARTMENT_INVALID");
  });

  it("requires teaching information and stamps provisional academic year", () => {
    const missing = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({ teachingInformation: [] }),
    });
    assert.equal(missing.ok, false);

    const fixedNow = new Date(Date.UTC(2026, 0, 15));
    const ok = validateRegistrationProfile(
      "teacher",
      validTeacherProfile(),
      fixedNow
    );
    assert.equal(ok.ok, true);
    assert.equal(ok.profile.teachingInformation[0].academicYear, "2026");
    assert.equal(provisionalAcademicYear(fixedNow), "2026");
  });

  it("rejects incomplete and duplicate teaching entries", () => {
    const incomplete = validateRegistrationProfile(
      "teacher",
      validTeacherProfile({
        teachingInformation: [
          {
            department: "Department of Computer Science",
            degreeProgram: "",
            semester: 3,
            subjectName: "Data Structures",
            courseCode: "CSC301",
            creditHours: 3,
            courseType: "Theory",
            section: "B",
          },
        ],
      })
    );
    assert.equal(incomplete.ok, false);

    const entry = validTeacherProfile().teachingInformation[0];
    const dup = validateRegistrationProfile(
      "teacher",
      validTeacherProfile({
        teachingInformation: [entry, { ...entry }],
      })
    );
    assert.equal(dup.ok, false);
    assert.equal(dup.code, "TEACHING_DUPLICATE");
  });
});

describe("Phase 2 public signup persistence (mocked User.create)", () => {
  let createdPayload = null;

  beforeEach(() => {
    createdPayload = null;
  });

  afterEach(() => {
    delete require.cache[controllerPath];
  });

  it("persists manually entered student registration fields without auto roll generation", async () => {
    const auth = loadAuthController({
      findOne: async () => null,
      create: async (payload) => {
        createdPayload = payload;
        return { ...payload, _id: "stu-p2-1" };
      },
    });
    const res = mockRes();
    await auth.requestPublicSignup(
      {
        ip: "127.0.0.1",
        body: {
          name: "Student Phase2",
          email: "student.phase2@example.com",
          password: "Secure1!pass",
          confirmPassword: "Secure1!pass",
          role: "student",
          ...validStudentProfile({
            registrationNumber: "sp23-BSE-032",
            academicSession: "2023-2027",
          }),
          batch: "1111",
        },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.token, undefined);
    assert.equal(createdPayload.registrationNumber, "SP23-BSE-032");
    assert.equal(
      createdPayload.campus,
      "COMSATS University Islamabad, Vehari Campus"
    );
    assert.equal(
      createdPayload.department,
      "Department of Computer Science"
    );
    assert.equal(
      createdPayload.degreeProgram,
      "Bachelor of Software Engineering"
    );
    assert.equal(createdPayload.academicSession, "2023-2027");
    assert.equal(createdPayload.batch, "2023");
    assert.equal(createdPayload.currentSemester, 5);
    assert.equal(createdPayload.section, "A");
    assert.equal(createdPayload.approvalStatus, "pending");
    assert.equal(createdPayload.isAllowedLogin, false);
    assert.equal(createdPayload.emailVerified, false);
    assert.doesNotMatch(createdPayload.registrationNumber, /^FA26-BCS-|^SP26-BCS-/);
  });

  it("persists teacher teaching information with system academic year", async () => {
    const auth = loadAuthController({
      findOne: async () => null,
      create: async (payload) => {
        createdPayload = payload;
        return { ...payload, _id: "tea-p2-1" };
      },
    });
    const res = mockRes();
    await auth.requestPublicSignup(
      {
        ip: "127.0.0.1",
        body: {
          name: "Teacher Phase2",
          email: "teacher.phase2@example.com",
          password: "Secure1!pass",
          confirmPassword: "Secure1!pass",
          role: "teacher",
          ...validTeacherProfile({
            facultyEmployeeId: "fac-veh-77",
            teachingInformation: [
              validTeacherProfile().teachingInformation[0],
              {
                department: "Department of Mathematics",
                degreeProgram: "BS Mathematics",
                semester: 2,
                subjectName: "Calculus",
                courseCode: "MTH101",
                creditHours: 3,
                courseType: "Lab",
                section: "C",
              },
            ],
          }),
        },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(createdPayload.facultyEmployeeId, "FAC-VEH-77");
    assert.equal(
      createdPayload.campus,
      "COMSATS University Islamabad, Vehari Campus"
    );
    assert.equal(createdPayload.teachingInformation.length, 2);
    assert.deepEqual(createdPayload.teachingInformation[0].courseType, ["Theory"]);
    assert.deepEqual(createdPayload.teachingInformation[1].courseType, ["Lab"]);
    assert.equal(createdPayload.teachingInformation[0].academicYear, String(new Date().getUTCFullYear()));
    assert.equal(createdPayload.subject, "Data Structures");
    assert.equal(createdPayload.contactNumber, "+923001234567");
    assert.equal(createdPayload.registrationNumber, undefined);
  });

  it("persists Theory and Lab together and normalizes contact number", async () => {
    const auth = loadAuthController({
      findOne: async () => null,
      create: async (payload) => {
        createdPayload = payload;
        return { ...payload, _id: "tea-p2-both" };
      },
    });
    const res = mockRes();
    await auth.requestPublicSignup(
      {
        ip: "127.0.0.1",
        body: {
          name: "Teacher Both Types",
          email: "teacher.both@example.com",
          password: "Secure1!pass",
          confirmPassword: "Secure1!pass",
          role: "teacher",
          ...validTeacherProfile({
            facultyEmployeeId: "FAC-VEH-88",
            contactNumber: "+92-300-1234567",
            teachingInformation: [
              {
                department: "Department of Computer Science",
                degreeProgram: "Bachelor of Computer Science",
                semester: 3,
                subjectName: "Data Structures",
                courseCode: "CSC301",
                creditHours: 3,
                courseType: ["Theory", "Lab"],
                section: "B",
              },
            ],
          }),
        },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.deepEqual(createdPayload.teachingInformation[0].courseType, [
      "Theory",
      "Lab",
    ]);
    assert.equal(createdPayload.contactNumber, "+923001234567");
  });

  it("rejects duplicate registration numbers", async () => {
    const auth = loadAuthController({
      findOne: async (query) => {
        if (query?.email) return null;
        if (query?.registrationNumber === "FA22-BSE-001") {
          return { _id: "other", email: "other@example.com" };
        }
        return null;
      },
      create: async () => {
        throw new Error("should not create");
      },
    });
    const res = mockRes();
    await auth.requestPublicSignup(
      {
        ip: "127.0.0.1",
        body: {
          name: "Dup Student",
          email: "dup.student@example.com",
          password: "Secure1!pass",
          confirmPassword: "Secure1!pass",
          role: "student",
          ...validStudentProfile(),
        },
      },
      res
    );
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, "REGISTRATION_NUMBER_IN_USE");
  });

  it("rejects password confirmation mismatch on public signup", async () => {
    const auth = loadAuthController({
      findOne: async () => null,
      create: async () => {
        throw new Error("should not create");
      },
    });
    const res = mockRes();
    await auth.requestPublicSignup(
      {
        ip: "127.0.0.1",
        body: {
          name: "Mismatch",
          email: "mismatch@example.com",
          password: "Secure1!pass",
          confirmPassword: "Secure1!other",
          role: "student",
          ...validStudentProfile({ registrationNumber: "FA22-BSE-333" }),
        },
      },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, "PASSWORD_MISMATCH");
  });
});

describe("Phase 2 admin/reapply projections", () => {
  it("includes student and teacher profile fields for Admin review", () => {
    const student = toAdminRegistrationRequest({
      _id: "s1",
      name: "Stu",
      email: "stu@example.com",
      role: "student",
      approvalStatus: "pending",
      emailVerified: true,
      registrationNumber: "FA22-BSE-001",
      campus: "Islamabad",
      department: "Computer Science",
      degreeProgram: "BS SE",
      batch: "2022",
      academicSession: "2022-2026",
      currentSemester: 4,
      section: "A",
      applicationAttempt: 1,
      applicationHistory: [],
    });
    assert.equal(student.registrationNumber, "FA22-BSE-001");
    assert.equal(student.campus, "Islamabad");
    assert.equal(student.batch, "2022");

    const teacher = toPublicReapplicationInfo({
      _id: "t1",
      name: "Tea",
      email: "tea@example.com",
      role: "teacher",
      facultyEmployeeId: "FAC-1",
      campus: "Lahore",
      department: "Computer Science",
      designation: "Lecturer",
      contactNumber: "03001234567",
      teachingInformation: validTeacherProfile().teachingInformation,
      applicationAttempt: 2,
      rejectionReason: "Incomplete",
    });
    assert.equal(teacher.facultyEmployeeId, "FAC-1");
    assert.equal(teacher.teachingInformation.length, 1);
  });
});
