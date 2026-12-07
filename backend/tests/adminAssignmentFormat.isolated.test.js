const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveTeacherDepartment,
  resolveTeacherProgram,
  assignmentHasQuestionFile,
  resolveAssignmentQuestionFileName,
  formatAdminAssignmentRow,
} = require("../utils/adminAssignmentFormat");

describe("adminAssignmentFormat", () => {
  it("reads department from teachingInformation when top-level is empty", () => {
    assert.equal(
      resolveTeacherDepartment({
        department: "",
        teachingInformation: [{ department: "Computer Science", degreeProgram: "BS SE" }],
      }),
      "Computer Science"
    );
  });

  it("reads program from teachingInformation and never invents values", () => {
    assert.equal(resolveTeacherProgram(null), null);
    assert.equal(resolveTeacherProgram({ teachingInformation: [] }), null);
    assert.equal(
      resolveTeacherProgram({
        program: "",
        degreeProgram: null,
        teachingInformation: [
          { degreeProgram: "BS Software Engineering" },
          { degreeProgram: "BS Software Engineering" },
          { degreeProgram: "MS CS" },
        ],
      }),
      "BS Software Engineering, MS CS"
    );
  });

  it("detects question files from file, fileUrl, or originalFileName", () => {
    assert.equal(assignmentHasQuestionFile({}), false);
    assert.equal(assignmentHasQuestionFile({ file: "assignments/a.pdf" }), true);
    assert.equal(assignmentHasQuestionFile({ fileUrl: "assignments/b.docx" }), true);
    assert.equal(
      assignmentHasQuestionFile({ originalFileName: "quiz.pdf" }),
      true
    );
  });

  it("returns a public filename without exposing storage keys", () => {
    assert.equal(
      resolveAssignmentQuestionFileName({
        file: "private/key/path.pdf",
        originalFileName: "Week1.pdf",
      }),
      "Week1.pdf"
    );
    assert.equal(
      resolveAssignmentQuestionFileName({
        file: "private/key/path.pdf",
        fileMimeType: "application/pdf",
      }),
      "assignment.pdf"
    );
    const row = formatAdminAssignmentRow({
      _id: "a1",
      title: "Lab 1",
      file: "secret/path.pdf",
      originalFileName: "lab1.pdf",
      fileMimeType: "application/pdf",
      teacher: {
        name: "Dr. Ali",
        email: "ali@example.com",
        department: "CS",
        teachingInformation: [{ degreeProgram: "BS CS" }],
      },
    });
    assert.equal(row.hasFile, true);
    assert.equal(row.originalFileName, "lab1.pdf");
    assert.equal(row.fileType, "PDF");
    assert.equal(row.teacherName, "Dr. Ali");
    assert.equal(row.department, "CS");
    assert.equal(row.teacherProgram, "BS CS");
    assert.equal(row.program, "BS CS");
    assert.equal(Object.prototype.hasOwnProperty.call(row, "file"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(row, "fileUrl"), false);
  });
});
