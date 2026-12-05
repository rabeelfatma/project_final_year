/**
 * Admin Application Details — student/teacher profile fields.
 * Isolated mocks only. Never connects to quickcheck_rabeel_demo.
 */
const assert = require("node:assert/strict");
const { describe, it, beforeEach, afterEach } = require("node:test");
const path = require("path");
const fs = require("fs");

const {
  toAdminRegistrationRequest,
  registrationProfileFields,
  ADMIN_REGISTRATION_REQUEST_SELECT,
} = require("../utils/registrationApplication");
const {
  applyRegistrationProfile,
  validateRegistrationProfile,
} = require("../utils/registrationProfileValidation");
const {
  validStudentProfile,
  validTeacherProfile,
} = require("./fixtures/registrationProfiles");

const adminControllerPath = path.resolve(__dirname, "../controllers/adminController.js");
const userPath = path.resolve(__dirname, "../models/User.js");
const frontendProfilePath = path.resolve(
  __dirname,
  "../../frontend/src/utils/registrationProfile.js"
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

function displayOrNA(value) {
  if (value == null) return "N/A";
  const text = String(value).trim();
  return text ? text : "N/A";
}

describe("Admin registration profile select contract", () => {
  it("includes every Student Application Details field in the Admin select list", () => {
    for (const field of [
      "registrationNumber",
      "campus",
      "department",
      "degreeProgram",
      "program",
      "batch",
      "academicSession",
      "currentSemester",
      "section",
    ]) {
      assert.match(ADMIN_REGISTRATION_REQUEST_SELECT, new RegExp(`\\b${field}\\b`));
    }
  });

  it("includes Teacher profile and teachingInformation in the Admin select list", () => {
    for (const field of [
      "facultyEmployeeId",
      "campus",
      "department",
      "designation",
      "contactNumber",
      "teachingInformation",
    ]) {
      assert.match(ADMIN_REGISTRATION_REQUEST_SELECT, new RegExp(`\\b${field}\\b`));
    }
  });

  it("adminController list/detail use ADMIN_REGISTRATION_REQUEST_SELECT", () => {
    const src = fs.readFileSync(adminControllerPath, "utf8");
    assert.match(src, /ADMIN_REGISTRATION_REQUEST_SELECT/);
    assert.match(src, /exports\.getRegistrationRequest/);
    assert.match(src, /toAdminRegistrationRequest/);
  });
});

describe("Signup → applyRegistrationProfile → Admin projection", () => {
  it("persists student fields and Admin projection returns real values (not empty)", () => {
    const check = validateRegistrationProfile("student", {
      ...validStudentProfile({
        registrationNumber: "fa22-bse-042",
        academicSession: "2022-2026",
        currentSemester: 3,
        section: "B",
      }),
    });
    assert.equal(check.ok, true);

    const userPayload = {
      name: "Ada Student",
      email: "ada.student@example.com",
      role: "student",
      approvalStatus: "pending",
    };
    applyRegistrationProfile(userPayload, check.profile, "student");

    assert.equal(userPayload.registrationNumber, "FA22-BSE-042");
    assert.equal(userPayload.campus, check.profile.campus);
    assert.equal(userPayload.department, "Department of Computer Science");
    assert.equal(userPayload.degreeProgram, "Bachelor of Software Engineering");
    assert.equal(userPayload.batch, "2022");
    assert.equal(userPayload.academicSession, "2022-2026");
    assert.equal(userPayload.currentSemester, 3);
    assert.equal(userPayload.section, "B");

    const leanDoc = { _id: "stu-1", ...userPayload, emailVerified: true, applicationHistory: [] };
    const admin = toAdminRegistrationRequest(leanDoc);

    assert.equal(displayOrNA(admin.registrationNumber), "FA22-BSE-042");
    assert.equal(displayOrNA(admin.campus), check.profile.campus);
    assert.equal(displayOrNA(admin.department), "Department of Computer Science");
    assert.equal(displayOrNA(admin.degreeProgram), "Bachelor of Software Engineering");
    assert.equal(displayOrNA(admin.batch), "2022");
    assert.equal(displayOrNA(admin.academicSession), "2022-2026");
    assert.equal(displayOrNA(admin.currentSemester), "3");
    assert.equal(displayOrNA(admin.section), "B");
  });

  it("shows N/A only when legacy pending records lack profile fields", () => {
    const legacy = toAdminRegistrationRequest({
      _id: "legacy-1",
      name: "Legacy Student",
      email: "legacy@example.com",
      role: "student",
      approvalStatus: "pending",
      emailVerified: true,
      applicationAttempt: 1,
      applicationHistory: [],
    });
    const profile = registrationProfileFields(legacy);
    assert.equal(displayOrNA(profile.registrationNumber), "N/A");
    assert.equal(displayOrNA(profile.campus), "N/A");
    assert.equal(displayOrNA(profile.department), "N/A");
    assert.equal(displayOrNA(profile.degreeProgram), "N/A");
    assert.equal(displayOrNA(profile.batch), "N/A");
    assert.equal(displayOrNA(profile.academicSession), "N/A");
    assert.equal(displayOrNA(profile.currentSemester), "N/A");
    assert.equal(displayOrNA(profile.section), "N/A");
  });

  it("keeps multi-department teacher teaching entries in Admin projection", () => {
    const check = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({
        teachingInformation: [
          validTeacherProfile().teachingInformation[0],
          {
            department: "Department of Economics",
            degreeProgram: "BS Economics",
            semester: 5,
            subjectName: "Marketing",
            courseCode: "MKT-301",
            creditHours: 3,
            courseType: "Theory",
            section: "B",
          },
        ],
      }),
    });
    assert.equal(check.ok, true);
    const userPayload = {
      name: "Tea",
      email: "tea@example.com",
      role: "teacher",
      approvalStatus: "pending",
    };
    applyRegistrationProfile(userPayload, check.profile, "teacher");
    const admin = toAdminRegistrationRequest({
      _id: "tea-1",
      ...userPayload,
      emailVerified: true,
      applicationHistory: [],
    });
    assert.equal(admin.facultyEmployeeId, "FAC-VEH-1001");
    assert.equal(admin.department, "Department of Computer Science");
    assert.equal(admin.teachingInformation.length, 2);
    assert.equal(admin.teachingInformation[1].department, "Department of Economics");
    assert.equal(admin.teachingInformation[1].section, "B");
    assert.equal(admin.teachingInformation[0].courseCode, "CSC301");
    assert.equal(admin.teachingInformation[1].courseCode, "MKT-301");
    assert.notEqual(admin.teachingInformation[0].courseCode, admin.teachingInformation[0].subjectName);
  });

  it("persists and projects Course Code for every teaching entry (including reapply overwrite)", () => {
    const first = validateRegistrationProfile(
      "teacher",
      validTeacherProfile({
        teachingInformation: [
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Software Engineering",
            semester: 8,
            subjectName: "Artificial Intelligence",
            courseCode: "1023",
            creditHours: 4,
            courseType: "Theory",
            section: "A",
          },
        ],
      })
    );
    assert.equal(first.ok, true);
    const user = {
      name: "AI Teacher",
      email: "ai@example.com",
      role: "teacher",
      approvalStatus: "rejected",
    };
    applyRegistrationProfile(user, first.profile, "teacher");
    assert.equal(user.teachingInformation[0].courseCode, "1023");
    assert.equal(user.teachingInformation[0].subjectName, "Artificial Intelligence");

    const reapply = validateRegistrationProfile(
      "teacher",
      validTeacherProfile({
        teachingInformation: [
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Software Engineering",
            semester: 8,
            subjectName: "Artificial Intelligence",
            courseCode: "ai-409",
            creditHours: 4,
            courseType: "Theory",
            section: "A",
          },
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Software Engineering",
            semester: 6,
            subjectName: "Databases",
            courseCode: "db-220",
            creditHours: 3,
            courseType: "Lab",
            section: "B",
          },
        ],
      })
    );
    assert.equal(reapply.ok, true);
    applyRegistrationProfile(user, reapply.profile, "teacher");
    const admin = toAdminRegistrationRequest({
      _id: "tea-reapply-1",
      ...user,
      emailVerified: true,
      applicationAttempt: 2,
      applicationHistory: [],
    });
    assert.equal(admin.teachingInformation.length, 2);
    assert.equal(admin.teachingInformation[0].courseCode, "AI-409");
    assert.equal(admin.teachingInformation[1].courseCode, "DB-220");
  });

  it("legacy teaching entries without Course Code project as empty (UI shows N/A)", () => {
    const admin = toAdminRegistrationRequest({
      _id: "legacy-tea",
      name: "Legacy",
      email: "legacy.tea@example.com",
      role: "teacher",
      approvalStatus: "pending",
      emailVerified: true,
      teachingInformation: [
        {
          department: "Computer Science",
          degreeProgram: "BS CS",
          semester: 4,
          subjectName: "Networks",
          creditHours: 3,
          courseType: "Theory",
          section: "A",
        },
      ],
      applicationHistory: [],
    });
    assert.equal(admin.teachingInformation[0].courseCode, "");
    assert.equal(displayOrNA(admin.teachingInformation[0].courseCode), "N/A");
  });
});

describe("listRegistrationRequests / getRegistrationRequest (mocked User)", () => {
  let adminCtrl;
  let lastSelect = "";
  let storedUsers = [];

  beforeEach(() => {
    lastSelect = "";
    storedUsers = [];
    delete require.cache[adminControllerPath];
    delete require.cache[userPath];

    require.cache[userPath] = {
      id: userPath,
      filename: userPath,
      loaded: true,
      exports: {
        find(filter) {
          const rows = storedUsers.filter((u) => {
            if (filter.role?.$in && !filter.role.$in.includes(u.role)) return false;
            if (filter.approvalStatus && u.approvalStatus !== filter.approvalStatus) {
              return false;
            }
            return true;
          });
          const chain = {
            select(fields) {
              lastSelect = String(fields || "");
              return chain;
            },
            sort() {
              return chain;
            },
            lean: async () =>
              rows.map((row) => {
                // Simulate Mongo .select() — only keep requested fields + _id.
                const allowed = new Set(lastSelect.split(/\s+/).filter(Boolean));
                const out = { _id: row._id };
                for (const key of Object.keys(row)) {
                  if (key === "_id" || allowed.has(key)) out[key] = row[key];
                }
                return out;
              }),
          };
          return chain;
        },
        findById(id) {
          const row = storedUsers.find((u) => String(u._id) === String(id)) || null;
          return {
            select(fields) {
              lastSelect = String(fields || "");
              return {
                lean: async () => {
                  if (!row) return null;
                  const allowed = new Set(lastSelect.split(/\s+/).filter(Boolean));
                  const out = { _id: row._id };
                  for (const key of Object.keys(row)) {
                    if (key === "_id" || allowed.has(key)) out[key] = row[key];
                  }
                  return out;
                },
              };
            },
          };
        },
        countDocuments: async () => 0,
      },
    };

    adminCtrl = require("../controllers/adminController");
  });

  afterEach(() => {
    delete require.cache[adminControllerPath];
    delete require.cache[userPath];
  });

  it("listRegistrationRequests returns persisted student profile fields", async () => {
    storedUsers = [
      {
        _id: "stu-live-1",
        name: "Student One",
        email: "one@example.com",
        role: "student",
        approvalStatus: "pending",
        emailVerified: true,
        registrationNumber: "FA22-BSE-001",
        campus: "Lahore",
        department: "Computer Science",
        degreeProgram: "BS CS",
        program: "BS CS",
        batch: "2022",
        academicSession: "2022-2026",
        currentSemester: 4,
        section: "A",
        applicationAttempt: 1,
        applicationHistory: [],
        secretShouldNotLeak: "nope",
      },
    ];

    const res = mockRes();
    await adminCtrl.listRegistrationRequests({ query: { status: "pending" } }, res);
    assert.equal(res.statusCode, 200);
    assert.match(lastSelect, /registrationNumber/);
    assert.match(lastSelect, /academicSession/);
    assert.equal(res.body.requests.length, 1);
    const row = res.body.requests[0];
    assert.equal(row.registrationNumber, "FA22-BSE-001");
    assert.equal(row.campus, "Lahore");
    assert.equal(row.department, "Computer Science");
    assert.equal(row.degreeProgram, "BS CS");
    assert.equal(row.batch, "2022");
    assert.equal(row.academicSession, "2022-2026");
    assert.equal(row.currentSemester, 4);
    assert.equal(row.section, "A");
    assert.equal(row.secretShouldNotLeak, undefined);
  });

  it("getRegistrationRequest returns the same student fields for Application Details", async () => {
    storedUsers = [
      {
        _id: "stu-detail-1",
        name: "Detail Student",
        email: "detail@example.com",
        role: "student",
        approvalStatus: "pending",
        emailVerified: true,
        registrationNumber: "SP23-BCS-009",
        campus: "Wah",
        department: "Mathematics",
        degreeProgram: "BS Mathematics",
        program: "BS Mathematics",
        batch: "2023",
        academicSession: "2023-2027",
        currentSemester: 2,
        section: "C",
        applicationAttempt: 1,
        applicationHistory: [],
      },
    ];

    const res = mockRes();
    await adminCtrl.getRegistrationRequest({ params: { id: "stu-detail-1" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.registrationNumber, "SP23-BCS-009");
    assert.equal(res.body.campus, "Wah");
    assert.equal(res.body.department, "Mathematics");
    assert.equal(res.body.degreeProgram, "BS Mathematics");
    assert.equal(res.body.batch, "2023");
    assert.equal(res.body.academicSession, "2023-2027");
    assert.equal(res.body.currentSemester, 2);
    assert.equal(res.body.section, "C");
  });
});

describe("Frontend student signup payload contract", () => {
  it("buildStudentPayload source includes all Admin-visible student fields except derived batch", () => {
    const src = fs.readFileSync(frontendProfilePath, "utf8");
    assert.match(src, /export function buildStudentPayload/);
    assert.match(src, /registrationNumber/);
    assert.match(src, /campus/);
    assert.match(src, /department/);
    assert.match(src, /degreeProgram/);
    assert.match(src, /academicSession/);
    assert.match(src, /currentSemester/);
    assert.match(src, /section/);
    // Batch is server-derived — must not be trusted from the client payload builder.
    assert.doesNotMatch(
      src.slice(src.indexOf("export function buildStudentPayload")),
      /batch:\s*form\.batch/
    );
  });
});
