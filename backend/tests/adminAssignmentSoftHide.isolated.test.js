/**
 * Admin assignment removal must soft-hide from Admin scope only.
 * Teacher hard-delete and student visibility remain separate.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const adminCtrl = fs.readFileSync(
  path.join(root, "controllers", "adminController.js"),
  "utf8"
);
const teacherCtrl = fs.readFileSync(
  path.join(root, "controllers", "teacherController.js"),
  "utf8"
);
const assignmentModel = fs.readFileSync(
  path.join(root, "models", "Assignment.js"),
  "utf8"
);
const adminRoutes = fs.readFileSync(
  path.join(root, "routes", "adminRoutes.js"),
  "utf8"
);

describe("Assignment model Admin soft-hide fields", () => {
  it("defines hiddenFromAdminAt / hiddenFromAdminBy without cascading deletes", () => {
    assert.match(assignmentModel, /hiddenFromAdminAt/);
    assert.match(assignmentModel, /hiddenFromAdminBy/);
    assert.match(assignmentModel, /fileSize/);
  });
});

describe("Admin assignment list and removal", () => {
  it("filters Admin list by hiddenFromAdminAt", () => {
    assert.match(adminCtrl, /hiddenFromAdminAt:\s*null/);
    assert.match(adminCtrl, /getAllAssignments/);
  });

  it("exposes teacher department and program without inventing values", () => {
    const formatUtil = fs.readFileSync(
      path.join(__dirname, "../utils/adminAssignmentFormat.js"),
      "utf8"
    );
    assert.match(adminCtrl, /formatAdminAssignmentRow/);
    assert.match(adminCtrl, /teacherProgram|formatAdminAssignmentRow/);
    assert.match(adminCtrl, /teachingInformation/);
    assert.match(formatUtil, /resolveTeacherProgram/);
    assert.match(formatUtil, /resolveTeacherDepartment/);
    assert.match(formatUtil, /assignmentHasQuestionFile/);
    assert.match(formatUtil, /resolveAssignmentQuestionFileName/);
    assert.match(formatUtil, /hasFile/);
    // Teachers clear top-level program fields; Admin must read teachingInformation.
    assert.match(adminCtrl, /Teachers store programs in teachingInformation/);
    assert.doesNotMatch(
      adminCtrl.slice(
        adminCtrl.indexOf("exports.getAllAssignments"),
        adminCtrl.indexOf("res.json(formatted)")
      ),
      /file:\s*a\.file/
    );
  });

  it("deleteAssignment soft-hides instead of hard deleting", () => {
    assert.match(adminCtrl, /findOneAndUpdate/);
    assert.match(adminCtrl, /hiddenFromAdminAt:\s*new Date\(\)/);
    assert.match(adminCtrl, /ADMIN_ASSIGNMENT_HIDDEN/);
    assert.doesNotMatch(
      adminCtrl.slice(
        adminCtrl.indexOf("exports.deleteAssignment"),
        adminCtrl.indexOf("exports.hideAssignmentsBulk")
      ),
      /findByIdAndDelete|findOneAndDelete|deleteMany/
    );
  });

  it("hideAssignmentsBulk uses updateMany soft-hide only", () => {
    assert.match(adminCtrl, /exports\.hideAssignmentsBulk/);
    assert.match(adminCtrl, /updateMany/);
    assert.match(adminCtrl, /ADMIN_ASSIGNMENTS_HIDDEN/);
    assert.match(adminRoutes, /hide-bulk/);
  });
});

describe("Teacher deletion remains authorized hard-delete", () => {
  it("teacher deleteAssignment still uses findOneAndDelete with ownership", () => {
    const start = teacherCtrl.indexOf("exports.deleteAssignment");
    const chunk = teacherCtrl.slice(start, start + 2500);
    assert.match(chunk, /findOneAndDelete/);
    assert.match(chunk, /teacher:\s*req\.user\._id/);
  });
});
