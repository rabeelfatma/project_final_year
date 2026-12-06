/**
 * Isolated Personal Details self-update validation — no live DB.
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
const topBarSrc = fs.readFileSync(
  path.resolve(
    __dirname,
    "../../frontend/src/components/common/DashboardTopBar.jsx"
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

  it("rejects student registration field edits and name/email changes", () => {
    const student = {
      _id: "s1",
      role: "student",
      name: "Ada Student",
      email: "ada@example.com",
      registrationNumber: "FA22-BSE-001",
    };

    const withFields = buildSelfProfileUpdate(student, {
      name: "Ada Student",
      email: "ada@example.com",
      ...validStudentProfile({ currentSemester: 6 }),
    });
    assert.equal(withFields.ok, false);
    assert.equal(withFields.code, "PROFILE_FIELDS_READONLY");

    const rename = buildSelfProfileUpdate(student, {
      name: "Someone Else",
      email: "ada@example.com",
    });
    assert.equal(rename.ok, false);
    assert.equal(rename.code, "PROFILE_FIELDS_READONLY");

    const pictureOnly = buildSelfProfileUpdate(student, {
      name: "Ada Student",
      email: "ada@example.com",
    });
    assert.equal(pictureOnly.ok, true);
    assert.equal(pictureOnly.pictureOnly, true);
    assert.deepEqual(pictureOnly.update, {
      name: "Ada Student",
      email: "ada@example.com",
    });
    assert.ok(FORBIDDEN_BODY_KEYS.includes("password"));
  });

  it("rejects teacher employment/teaching edits and preserves identity on picture-only", () => {
    const teacher = {
      _id: "t1",
      role: "teacher",
      name: "Dr Teacher",
      email: "teacher@example.com",
      facultyEmployeeId: "FAC-VEH-1001",
    };

    const withFields = buildSelfProfileUpdate(teacher, {
      name: "Dr Teacher",
      email: "teacher@example.com",
      ...validTeacherProfile({ facultyEmployeeId: "FAC-VEH-1001" }),
    });
    assert.equal(withFields.ok, false);
    assert.equal(withFields.code, "PROFILE_FIELDS_READONLY");

    const pictureOnly = buildSelfProfileUpdate(teacher, {
      name: "Dr Teacher",
      email: "teacher@example.com",
    });
    assert.equal(pictureOnly.ok, true);
    assert.equal(pictureOnly.pictureOnly, true);
    assert.equal(pictureOnly.update.name, "Dr Teacher");
    assert.equal(pictureOnly.update.email, "teacher@example.com");
    assert.equal(pictureOnly.update.teachingInformation, undefined);
  });
});

describe("Personal Details security contracts", () => {
  it("profile controller never returns password and always updates req.user._id", () => {
    assert.match(profileControllerSrc, /req\.user\._id/);
    assert.match(profileControllerSrc, /select\("-password/);
    assert.match(profileControllerSrc, /delete obj\.password/);
    assert.match(profileControllerSrc, /pictureOnly/);
    assert.doesNotMatch(profileControllerSrc, /req\.params\.id/);
    assert.doesNotMatch(profileControllerSrc, /findByIdAndUpdate\(req\.body\.userId/);
  });

  it("Personal Details is read-only for student/teacher fields; password stays in Settings", () => {
    assert.match(profilePageSrc, /Personal Details/);
    assert.match(profilePageSrc, /printStudentRegistrationProfile/);
    assert.match(profilePageSrc, /printTeacherRegistrationProfile/);
    assert.match(profilePageSrc, /Download PDF/);
    assert.match(profilePageSrc, /shareOrDownloadStudentRegistrationProfile/);
    assert.match(profilePageSrc, /shareOrDownloadTeacherRegistrationProfile/);
    assert.match(profilePageSrc, /Save Picture/);
    assert.match(profilePageSrc, /read-only|Only the profile picture can be changed/i);
    assert.doesNotMatch(profilePageSrc, /Change Password|Reset Password|forgot-password/i);
    assert.doesNotMatch(profilePageSrc, /buildStudentPayload|buildTeacherPayload|validateStudentProfileFields/);
    assert.match(settingsSrc, /forgot-password/);
    assert.match(settingsSrc, /Change or reset password/);
    assert.match(topBarSrc, /Personal Details/);
    assert.doesNotMatch(topBarSrc, /My Profile/);
  });
});
