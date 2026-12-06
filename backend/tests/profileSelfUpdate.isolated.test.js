/**
 * Isolated My Profile self-update validation — no live DB.
 */
const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("fs");
const path = require("path");

const {
  buildSelfProfileUpdate,
  FORBIDDEN_BODY_KEYS,
} = require("../utils/profileSelfUpdate");
const {
  validStudentProfile,
  validTeacherProfile,
} = require("./fixtures/registrationProfiles");
const {
  COMSATS_VEHARI_UNIVERSITY,
} = require("../utils/registrationCatalog");

const profileControllerSrc = fs.readFileSync(
  path.resolve(__dirname, "../controllers/profileController.js"),
  "utf8"
);
const profilePageSrc = fs.readFileSync(
  path.resolve(
    __dirname,
    "../../frontend/src/pages/account/ProfilePage.jsx"
  ),
  "utf8"
);
const settingsSrc = fs.readFileSync(
  path.resolve(
    __dirname,
    "../../frontend/src/pages/account/SettingsPage.jsx"
  ),
  "utf8"
);

describe("profileSelfUpdate permitted fields", () => {
  it("updates admin name/email only and ignores registration payloads", () => {
    const result = buildSelfProfileUpdate(
      { _id: "a1", role: "admin", email: "admin@example.com" },
      {
        name: "Admin User",
        email: "admin2@example.com",
        registrationNumber: "FA22-BSE-001",
        password: "secret",
        role: "student",
      }
    );
    assert.equal(result.ok, true);
    assert.deepEqual(result.update, {
      name: "Admin User",
      email: "admin2@example.com",
    });
    assert.equal(result.update.password, undefined);
    assert.equal(result.update.role, undefined);
  });

  it("applies validated student registration fields and locks registration number", () => {
    const student = {
      _id: "s1",
      role: "student",
      registrationNumber: "FA22-BSE-001",
    };
    const body = {
      name: "Ada Student",
      email: "ada@example.com",
      ...validStudentProfile({
        registrationNumber: "FA22-BSE-999",
        currentSemester: 6,
        section: "B",
      }),
    };
    const locked = buildSelfProfileUpdate(student, body);
    assert.equal(locked.ok, false);
    assert.equal(locked.code, "REGISTRATION_NUMBER_LOCKED");

    const ok = buildSelfProfileUpdate(student, {
      ...body,
      registrationNumber: "FA22-BSE-001",
    });
    assert.equal(ok.ok, true);
    assert.equal(ok.update.registrationNumber, "FA22-BSE-001");
    assert.equal(ok.update.currentSemester, 6);
    assert.equal(ok.update.section, "B");
    assert.equal(ok.update.batch, "2022");
    assert.equal(ok.update.campus, COMSATS_VEHARI_UNIVERSITY);
    assert.deepEqual(ok.update.teachingInformation, []);
    assert.ok(FORBIDDEN_BODY_KEYS.includes("password"));
  });

  it("applies teacher teaching entries and locks faculty id", () => {
    const teacher = {
      _id: "t1",
      role: "teacher",
      facultyEmployeeId: "FAC-VEH-1001",
      teachingInformation: [
        {
          department: "Department of Computer Science",
          degreeProgram: "Bachelor of Computer Science",
          semester: 3,
          subjectName: "Data Structures",
          courseCode: "CSC301",
          creditHours: 3,
          courseType: ["Theory"],
          section: "B",
          academicYear: "2024",
        },
      ],
    };

    const mismatch = buildSelfProfileUpdate(teacher, {
      name: "Dr Teacher",
      email: "teacher@example.com",
      ...validTeacherProfile({ facultyEmployeeId: "FAC-OTHER" }),
    });
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.code, "FACULTY_ID_LOCKED");

    const ok = buildSelfProfileUpdate(teacher, {
      name: "Dr Teacher",
      email: "teacher@example.com",
      ...validTeacherProfile({
        facultyEmployeeId: "FAC-VEH-1001",
        teachingInformation: [
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Computer Science",
            semester: 4,
            subjectName: "Algorithms",
            courseCode: "CSC401",
            creditHours: 3,
            courseType: ["Theory", "Lab"],
            section: "A",
            academicYear: "2024",
          },
        ],
      }),
    });
    assert.equal(ok.ok, true);
    assert.equal(ok.update.facultyEmployeeId, "FAC-VEH-1001");
    assert.equal(ok.update.teachingInformation.length, 1);
    assert.equal(ok.update.teachingInformation[0].subjectName, "Algorithms");
    assert.equal(ok.update.teachingInformation[0].academicYear, "2024");
    assert.equal(ok.update.contactNumber, "+923001234567");
  });

  it("parses teachingInformation JSON strings from multipart bodies", () => {
    const teacher = {
      _id: "t2",
      role: "teacher",
      facultyEmployeeId: "FAC-VEH-1001",
      teachingInformation: [],
    };
    const profile = validTeacherProfile({ facultyEmployeeId: "FAC-VEH-1001" });
    const result = buildSelfProfileUpdate(teacher, {
      name: "Dr Teacher",
      email: "teacher@example.com",
      campus: profile.campus,
      department: profile.department,
      designation: profile.designation,
      contactNumber: profile.contactNumber,
      facultyEmployeeId: profile.facultyEmployeeId,
      teachingInformation: JSON.stringify(profile.teachingInformation),
    });
    assert.equal(result.ok, true);
    assert.equal(result.update.teachingInformation.length, 1);
  });
});

describe("My Profile security contracts", () => {
  it("profile controller never returns password and always updates req.user._id", () => {
    assert.match(profileControllerSrc, /req\.user\._id/);
    assert.match(profileControllerSrc, /select\("-password/);
    assert.match(profileControllerSrc, /delete obj\.password/);
    assert.doesNotMatch(profileControllerSrc, /req\.params\.id/);
    assert.doesNotMatch(profileControllerSrc, /findByIdAndUpdate\(req\.body\.userId/);
  });

  it("Student/Teacher My Profile exposes print/pdf/share and keeps password in Settings", () => {
    assert.match(profilePageSrc, /printStudentRegistrationProfile/);
    assert.match(profilePageSrc, /printTeacherRegistrationProfile/);
    assert.match(profilePageSrc, /Download PDF/);
    assert.match(profilePageSrc, /shareOrDownloadStudentRegistrationProfile/);
    assert.match(profilePageSrc, /shareOrDownloadTeacherRegistrationProfile/);
    assert.doesNotMatch(profilePageSrc, /Change Password|Reset Password|forgot-password/i);
    assert.match(settingsSrc, /forgot-password/);
    assert.match(settingsSrc, /Change or reset password/);
  });
});
