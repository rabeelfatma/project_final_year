/**
 * Isolated tests for newly added Student/Teacher field validations
 * and profile-picture rules. No production DB access.
 */
const assert = require("node:assert/strict");
const { describe, it } = require("node:test");

const {
  validateRegistrationProfile,
  normalizeCourseTypes,
  normalizeContactNumber,
  MAX_REGISTRATION_NUMBER,
  MAX_CREDIT_HOURS,
  MIN_CREDIT_HOURS,
} = require("../utils/registrationProfileValidation");
const {
  COMSATS_VEHARI_UNIVERSITY,
} = require("../utils/registrationCatalog");
const {
  PROFILE_EXTENSIONS,
} = require("../utils/uploadAllowlist");
const {
  MAX_PROFILE_PICTURE_BYTES,
  PROFILE_PICTURE_EXTENSIONS,
  validateProfilePictureBytes,
  validateProfilePictureUpload,
  isAllowedProfilePictureMime,
  makeSafeProfileFilename,
} = require("../utils/profilePictureValidation");
const {
  validStudentProfile,
  validTeacherProfile,
} = require("./fixtures/registrationProfiles");

describe("Student new-field validation", () => {
  it("enforces strict Registration Number format SP23-BSE-032", () => {
    assert.equal(MAX_REGISTRATION_NUMBER, 20);

    const empty = validateRegistrationProfile("student", {
      ...validStudentProfile({ registrationNumber: "   " }),
    });
    assert.equal(empty.ok, false);
    assert.equal(empty.message, "Registration Number is required.");

    const lower = validateRegistrationProfile("student", {
      ...validStudentProfile({ registrationNumber: "sp23-BSE-032" }),
    });
    assert.equal(lower.ok, true);
    assert.equal(lower.profile.registrationNumber, "SP23-BSE-032");

    const upper = validateRegistrationProfile("student", {
      ...validStudentProfile({ registrationNumber: "SP23-BSE-032" }),
    });
    assert.equal(upper.ok, true);
    assert.equal(upper.profile.registrationNumber, "SP23-BSE-032");

    const shortProgram = validateRegistrationProfile("student", {
      ...validStudentProfile({ registrationNumber: "fa22-BS-001" }),
    });
    assert.equal(shortProgram.ok, true);
    assert.equal(shortProgram.profile.registrationNumber, "FA22-BS-001");

    for (const bad of [
      "sghg",
      "12345",
      "sp23BSE032",
      "sp23-BSE",
      "sp23-BSE-ABC",
      "sp23_BSE_032",
      "A",
      "SP23-BSE-032-EXTRA",
    ]) {
      const result = validateRegistrationProfile("student", {
        ...validStudentProfile({ registrationNumber: bad }),
      });
      assert.equal(result.ok, false, bad);
    }

    const spaced = validateRegistrationProfile("student", {
      ...validStudentProfile({ registrationNumber: "SP23 BSE 032" }),
    });
    assert.equal(spaced.ok, false);

    const tooLong = validateRegistrationProfile("student", {
      ...validStudentProfile({
        registrationNumber: "SP23-BSEEE-01234567890",
      }),
    });
    assert.equal(tooLong.ok, false);
    assert.equal(
      tooLong.message,
      "Registration Number cannot exceed 20 characters."
    );
  });

  it("rejects invalid university / department / program combinations", () => {
    const uni = validateRegistrationProfile("student", {
      ...validStudentProfile({ campus: "Other University" }),
    });
    assert.equal(uni.ok, false);
    assert.equal(uni.message, "Please select a valid University.");

    const dept = validateRegistrationProfile("student", {
      ...validStudentProfile({ department: "Not A Real Department" }),
    });
    assert.equal(dept.ok, false);
    assert.match(dept.message, /valid Department/i);

    const prog = validateRegistrationProfile("student", {
      ...validStudentProfile({
        department: "Department of Computer Science",
        degreeProgram: "Bachelor of Business Administration",
      }),
    });
    assert.equal(prog.ok, false);
    assert.equal(
      prog.message,
      "This Degree Program does not belong to the selected Department."
    );
  });

  it("validates academic session format and derives batch", () => {
    for (const bad of ["2022", "2022-20", "2026-2022", "2022-2022", "ABCD-2026"]) {
      const result = validateRegistrationProfile("student", {
        ...validStudentProfile({ academicSession: bad }),
      });
      assert.equal(result.ok, false, bad);
      assert.equal(
        result.message,
        "Enter a valid Academic Session, e.g. 2022-2026."
      );
    }

    const good = validateRegistrationProfile("student", {
      ...validStudentProfile({ academicSession: "2022-2026" }),
    });
    assert.equal(good.ok, true);
    assert.equal(good.profile.batch, "2022");
    assert.equal(good.profile.academicSession, "2022-2026");
  });

  it("validates semester and section", () => {
    const sem = validateRegistrationProfile("student", {
      ...validStudentProfile({ currentSemester: 0 }),
    });
    assert.equal(sem.ok, false);
    assert.equal(sem.message, "Please select a valid semester.");

    for (const ok of ["A", "B", "A1", "B2", "A9", "9A"]) {
      const result = validateRegistrationProfile("student", {
        ...validStudentProfile({ section: ok }),
      });
      assert.equal(result.ok, true, ok);
      assert.equal(result.profile.section, ok);
    }

    for (const bad of [
      "0",
      "9",
      "123",
      "2026",
      "",
      "   ",
      "@@@",
      "A-1",
      "A 1",
      "ABCDEFGHIJK",
    ]) {
      const result = validateRegistrationProfile("student", {
        ...validStudentProfile({ section: bad }),
      });
      assert.equal(result.ok, false, String(bad));
      assert.equal(result.message, "Enter a valid Section.");
    }
  });
});

describe("Teacher new-field validation", () => {
  it("requires faculty id, designation, contact, and teaching entries", () => {
    const faculty = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({ facultyEmployeeId: "  " }),
    });
    assert.equal(faculty.ok, false);
    assert.equal(faculty.message, "Faculty/Employee ID is required.");

    const designation = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({ designation: "" }),
    });
    assert.equal(designation.ok, false);
    assert.equal(designation.message, "Designation is required.");

    const contact = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({ contactNumber: "abc" }),
    });
    assert.equal(contact.ok, false);

    const missingTeaching = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({ teachingInformation: [] }),
    });
    assert.equal(missingTeaching.ok, false);
  });

  it("validates teaching entry fields independently", () => {
    const incomplete = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({
        teachingInformation: [
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Computer Science",
            semester: 3,
            subjectName: "",
            courseCode: "CSC301",
            creditHours: 3,
            courseType: "Theory",
            section: "B",
          },
        ],
      }),
    });
    assert.equal(incomplete.ok, false);
    assert.match(incomplete.message, /Subject/i);

    const badCode = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({
        teachingInformation: [
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Computer Science",
            semester: 3,
            subjectName: "Data Structures",
            courseCode: "@@@",
            creditHours: 3,
            courseType: "Theory",
            section: "B",
          },
        ],
      }),
    });
    assert.equal(badCode.ok, false);

    const badCredits = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({
        teachingInformation: [
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Computer Science",
            semester: 3,
            subjectName: "Data Structures",
            courseCode: "CSC301",
            creditHours: 0,
            courseType: "Theory",
            section: "B",
          },
        ],
      }),
    });
    assert.equal(badCredits.ok, false);
    assert.equal(MIN_CREDIT_HOURS, 0.5);
    assert.equal(MAX_CREDIT_HOURS, 6);

    const badType = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({
        teachingInformation: [
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Computer Science",
            semester: 3,
            subjectName: "Data Structures",
            courseCode: "CSC301",
            creditHours: 3,
            courseType: "Workshop",
            section: "B",
          },
        ],
      }),
    });
    assert.equal(badType.ok, false);

    const ok = validateRegistrationProfile("teacher", validTeacherProfile());
    assert.equal(ok.ok, true);
    assert.equal(ok.profile.campus, COMSATS_VEHARI_UNIVERSITY);
    assert.deepEqual(ok.profile.teachingInformation[0].courseType, ["Theory"]);
  });

  it("accepts Theory, Lab, or both and rejects empty/invalid/duplicate types", () => {
    const theoryOnly = normalizeCourseTypes(["Theory"]);
    assert.equal(theoryOnly.ok, true);
    assert.deepEqual(theoryOnly.value, ["Theory"]);

    const labOnly = normalizeCourseTypes(["Lab"]);
    assert.equal(labOnly.ok, true);
    assert.deepEqual(labOnly.value, ["Lab"]);

    const both = normalizeCourseTypes(["Lab", "Theory"]);
    assert.equal(both.ok, true);
    assert.deepEqual(both.value, ["Theory", "Lab"]);

    const empty = normalizeCourseTypes([]);
    assert.equal(empty.ok, false);

    const invalid = normalizeCourseTypes(["Seminar"]);
    assert.equal(invalid.ok, false);

    const duplicate = normalizeCourseTypes(["Theory", "Theory"]);
    assert.equal(duplicate.ok, false);

    const legacy = normalizeCourseTypes("Lab");
    assert.equal(legacy.ok, true);
    assert.deepEqual(legacy.value, ["Lab"]);

    const bothProfile = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({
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
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Software Engineering",
            semester: 4,
            subjectName: "Software Design",
            courseCode: "SWE310",
            creditHours: 3,
            courseType: ["Lab"],
            section: "A",
          },
        ],
      }),
    });
    assert.equal(bothProfile.ok, true);
    assert.deepEqual(
      bothProfile.profile.teachingInformation[0].courseType,
      ["Theory", "Lab"]
    );
    assert.deepEqual(
      bothProfile.profile.teachingInformation[1].courseType,
      ["Lab"]
    );

    const emptySelection = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({
        teachingInformation: [
          {
            department: "Department of Computer Science",
            degreeProgram: "Bachelor of Computer Science",
            semester: 3,
            subjectName: "Data Structures",
            courseCode: "CSC301",
            creditHours: 3,
            courseType: [],
            section: "B",
          },
        ],
      }),
    });
    assert.equal(emptySelection.ok, false);
  });

  it("normalizes Pakistani mobile numbers and rejects invalid ones", () => {
    for (const input of [
      "03001234567",
      "0300-1234567",
      "+923001234567",
      "+92-300-1234567",
      "0300 123 4567",
    ]) {
      const result = normalizeContactNumber(input);
      assert.equal(result.ok, true, input);
      assert.equal(result.value, "+923001234567", input);
    }

    for (const input of [
      "0300123456",
      "030012345678",
      "+92300123456",
      "12345678901",
      "0300-ABC-1234",
      "0300@1234567",
      "",
      "   ",
    ]) {
      const result = normalizeContactNumber(input);
      assert.equal(result.ok, false, String(input));
    }

    const profile = validateRegistrationProfile("teacher", {
      ...validTeacherProfile({ contactNumber: "0300-1234567" }),
    });
    assert.equal(profile.ok, true);
    assert.equal(profile.profile.contactNumber, "+923001234567");
  });
});

describe("Profile picture validation", () => {
  it("allows only JPG/JPEG/PNG/WEBP and rejects GIF/HEIC", () => {
    assert.deepEqual([...PROFILE_EXTENSIONS].sort(), [".jpeg", ".jpg", ".png", ".webp"].sort());
    assert.deepEqual(
      [...PROFILE_PICTURE_EXTENSIONS].sort(),
      [".jpeg", ".jpg", ".png", ".webp"].sort()
    );
    assert.equal(MAX_PROFILE_PICTURE_BYTES, 5 * 1024 * 1024);
  });

  it("validates magic bytes and MIME", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const ok = validateProfilePictureBytes(jpeg, {
      originalname: "avatar.jpg",
      mimetype: "image/jpeg",
    });
    assert.equal(ok.ok, true);

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(
      validateProfilePictureBytes(png, {
        originalname: "a.png",
        mimetype: "image/png",
      }).ok,
      true
    );

    const gif = Buffer.from("GIF89a......");
    const gifReject = validateProfilePictureBytes(gif, {
      originalname: "a.gif",
      mimetype: "image/gif",
    });
    assert.equal(gifReject.ok, false);
    assert.match(gifReject.message, /JPG, JPEG, PNG and WEBP/i);

    const spoof = validateProfilePictureBytes(Buffer.from("not-an-image"), {
      originalname: "a.jpg",
      mimetype: "image/jpeg",
    });
    assert.equal(spoof.ok, false);
    assert.match(spoof.message, /invalid or corrupted/i);

    const mismatch = validateProfilePictureBytes(jpeg, {
      originalname: "a.png",
      mimetype: "image/png",
    });
    assert.equal(mismatch.ok, false);

    const empty = validateProfilePictureBytes(Buffer.alloc(0), {
      originalname: "a.jpg",
      mimetype: "image/jpeg",
    });
    assert.equal(empty.ok, false);

    const oversized = validateProfilePictureBytes(
      Buffer.concat([jpeg, Buffer.alloc(MAX_PROFILE_PICTURE_BYTES)]),
      { originalname: "big.jpg", mimetype: "image/jpeg" }
    );
    assert.equal(oversized.ok, false);
    assert.equal(oversized.message, "Profile picture must not exceed 5 MB.");
  });

  it("accepts image/jpg MIME alias and in-memory multer buffers after R2 persist", async () => {
    assert.equal(isAllowedProfilePictureMime("image/jpg"), true);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const alias = validateProfilePictureBytes(jpeg, {
      originalname: "avatar.jpg",
      mimetype: "image/jpg",
    });
    assert.equal(alias.ok, true);

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const webp = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    for (const sample of [
      {
        buffer: jpeg,
        originalname: "a.jpeg",
        mimetype: "image/jpeg",
      },
      {
        buffer: png,
        originalname: "a.png",
        mimetype: "image/png",
      },
      {
        buffer: webp,
        originalname: "a.webp",
        mimetype: "image/webp",
      },
    ]) {
      const ok = await validateProfilePictureUpload({
        ...sample,
        size: sample.buffer.length,
        // Simulate R2 multer settle: relative key path, bytes retained on file.
        path: `uploads/profilePictures/${sample.originalname}`,
        storage: "r2",
      });
      assert.equal(ok.ok, true, sample.originalname);
    }

    const spoof = await validateProfilePictureUpload({
      buffer: Buffer.from("not-an-image"),
      size: 12,
      originalname: "fake.jpg",
      mimetype: "image/jpeg",
      path: "uploads/profilePictures/fake.jpg",
      storage: "r2",
    });
    assert.equal(spoof.ok, false);
    assert.match(spoof.message, /invalid or corrupted/i);
  });

  it("generates safe unique filenames without trusting original path", () => {
    const name = makeSafeProfileFilename("../../evil.exe.jpg");
    assert.match(name, /\.jpg$/i);
    assert.doesNotMatch(name, /\.\./);
    assert.doesNotMatch(name, /evil\.exe$/i);
  });
});
