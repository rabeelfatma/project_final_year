/**
 * Teaching Information matching — mocks only, no production DB.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  studentMatchesTeachingEntry,
  studentMatchesTeacher,
  studentMatchesAssignment,
  filterStudentsForTeacher,
} = require("../utils/teachingMatch");
const { toAdminRegistrationRequest } = require("../utils/registrationApplication");

const studentCs = {
  campus: "Lahore",
  department: "Computer Science",
  degreeProgram: "BS Computer Science",
  currentSemester: 5,
  section: "A",
  academicSession: "2022-2026",
};

const studentEcon = {
  campus: "Lahore",
  department: "Economics",
  degreeProgram: "BS Economics",
  currentSemester: 5,
  section: "B",
  academicSession: "2022-2026",
};

const teacher = {
  campus: "Lahore",
  department: "Computer Science", // primary / home department
  teachingInformation: [
    {
      department: "Computer Science",
      degreeProgram: "BS Computer Science",
      semester: 5,
      subjectName: "Marketing",
      courseCode: "MKT-301",
      creditHours: 3,
      courseType: "Theory",
      section: "A",
      academicYear: "2026",
    },
    {
      department: "Economics",
      degreeProgram: "BS Economics",
      semester: 5,
      subjectName: "Marketing",
      courseCode: "MKT-301",
      creditHours: 3,
      courseType: "Theory",
      section: "B",
      academicYear: "2026",
    },
  ],
};

describe("teaching match — multi-department entries", () => {
  it("matches students by teaching entry department, not primary department alone", () => {
    assert.equal(studentMatchesTeacher(studentCs, teacher, "Marketing"), true);
    assert.equal(studentMatchesTeacher(studentEcon, teacher, "Marketing"), true);
  });

  it("does not expose Economics students to a CS-only teaching entry", () => {
    const csOnlyTeacher = {
      ...teacher,
      teachingInformation: [teacher.teachingInformation[0]],
    };
    assert.equal(studentMatchesTeacher(studentCs, csOnlyTeacher, "Marketing"), true);
    assert.equal(studentMatchesTeacher(studentEcon, csOnlyTeacher, "Marketing"), false);
  });

  it("keeps teaching entry department independent from primary department", () => {
    const entry = teacher.teachingInformation[1];
    assert.equal(entry.department, "Economics");
    assert.equal(teacher.department, "Computer Science");
    assert.equal(
      studentMatchesTeachingEntry(studentEcon, entry, teacher.campus, "Marketing"),
      true
    );
    assert.equal(
      studentMatchesTeachingEntry(studentCs, entry, teacher.campus, "Marketing"),
      false
    );
  });

  it("filters teacher student lists by teaching information", () => {
    const filtered = filterStudentsForTeacher(
      [
        { _id: "1", ...studentCs },
        { _id: "2", ...studentEcon },
        {
          _id: "3",
          campus: "Islamabad",
          department: "Computer Science",
          degreeProgram: "BS Computer Science",
          currentSemester: 5,
          section: "A",
          academicSession: "2022-2026",
        },
      ],
      teacher
    );
    assert.deepEqual(
      filtered.map((s) => s._id),
      ["1", "2"]
    );
  });

  it("matches assignments using teaching subject/course alignment", () => {
    const assignment = {
      status: "active",
      subject: "Marketing",
      teacher,
    };
    assert.equal(studentMatchesAssignment(studentCs, assignment, teacher), true);
    assert.equal(studentMatchesAssignment(studentEcon, assignment, teacher), true);
    assert.equal(
      studentMatchesAssignment(
        { ...studentCs, section: "Z" },
        assignment,
        teacher
      ),
      false
    );
  });
});

describe("admin registration projection for Application Details", () => {
  it("surfaces persisted student fields instead of empty strings that become N/A", () => {
    const projected = toAdminRegistrationRequest({
      _id: "stu-1",
      name: "Student",
      email: "stu@example.com",
      role: "student",
      approvalStatus: "pending",
      emailVerified: true,
      registrationNumber: "FA22-BSE-001",
      campus: "Islamabad",
      department: "Computer Science",
      degreeProgram: "BS SE",
      program: "BS SE",
      batch: "2022",
      academicSession: "2022-2026",
      currentSemester: 4,
      section: "A",
      applicationAttempt: 1,
      applicationHistory: [],
    });
    assert.equal(projected.registrationNumber, "FA22-BSE-001");
    assert.equal(projected.campus, "Islamabad");
    assert.equal(projected.department, "Computer Science");
    assert.equal(projected.degreeProgram, "BS SE");
    assert.equal(projected.batch, "2022");
    assert.equal(projected.academicSession, "2022-2026");
    assert.equal(projected.currentSemester, 4);
    assert.equal(projected.section, "A");
  });

  it("surfaces all teacher teaching entries including multi-department rows", () => {
    const projected = toAdminRegistrationRequest({
      _id: "tea-1",
      name: "Teacher",
      email: "tea@example.com",
      role: "teacher",
      approvalStatus: "pending",
      emailVerified: true,
      facultyEmployeeId: "FAC-1",
      campus: "Lahore",
      department: "Computer Science",
      designation: "Lecturer",
      contactNumber: "03001234567",
      teachingInformation: teacher.teachingInformation,
      applicationAttempt: 1,
      applicationHistory: [],
    });
    assert.equal(projected.facultyEmployeeId, "FAC-1");
    assert.equal(projected.department, "Computer Science");
    assert.equal(projected.teachingInformation.length, 2);
    assert.equal(projected.teachingInformation[0].department, "Computer Science");
    assert.equal(projected.teachingInformation[1].department, "Economics");
    assert.equal(projected.teachingInformation[1].section, "B");
  });
});
