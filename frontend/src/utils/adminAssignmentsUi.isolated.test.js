import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const adminDash = fs.readFileSync(
  path.resolve(__dirname, "../pages/dashboards/AdminDashboard.jsx"),
  "utf8"
);
const adminService = fs.readFileSync(
  path.resolve(__dirname, "../services/adminService.js"),
  "utf8"
);
const adminCtrl = fs.readFileSync(
  path.resolve(
    __dirname,
    "../../../backend/controllers/adminController.js"
  ),
  "utf8"
);

describe("Admin Assignments compact UI", () => {
  it("shows the six requested columns and hides schedule/status by default", () => {
    expect(adminDash).toContain("Assignment Title");
    expect(adminDash).toContain("Question File");
    expect(adminDash).toContain("Department");
    expect(adminDash).toContain("Program");
    expect(adminDash).toMatch(/isAssignment \? <th>Department<\/th>/);
    expect(adminDash).not.toMatch(/isAssignment \? <th>Schedule<\/th>/);
    expect(adminDash).not.toMatch(/isAssignment \? <th>Status<\/th>/);
  });

  it("keeps bulk selection hidden until double-click selection mode", () => {
    expect(adminDash).toContain("adminAssignmentSelectMode");
    expect(adminDash).toContain("onDoubleClick");
    expect(adminDash).toContain("Exit Selection Mode");
    expect(adminDash).toContain("Double-click a row to enter selection mode");
    expect(adminDash).toMatch(
      /adminAssignmentSelectMode \? \([\s\S]*Select All[\s\S]*\) : null/
    );
  });

  it("does not show file size in the Assignments table", () => {
    const tableSlice = adminDash.slice(
      adminDash.indexOf("function DataTable"),
      adminDash.indexOf("function DataTable") + 7000
    );
    expect(tableSlice).not.toMatch(/fileSizeBytes|sizeLabel|Size unavailable/);
    expect(tableSlice).toContain("No attachment");
    expect(tableSlice).toContain("View File");
    expect(tableSlice).toContain("FileMetaDisplay");
  });

  it("wires protected View File and soft-hide menu actions", () => {
    expect(adminDash).toContain("openProtectedPreview");
    expect(adminDash).toContain("previewAssignment");
    expect(adminDash).toContain("Remove from Admin View");
    expect(adminDash).not.toContain("View Assignment Details");
    expect(adminService).toContain("previewAssignment");
    expect(adminService).toContain("/api/files/assignment/");
  });
});

describe("Admin assignment teacher program payload", () => {
  it("resolves teacher program from profile fields without inventing values", () => {
    expect(adminCtrl).toContain("resolveTeacherProgram");
    expect(adminCtrl).toContain("teachingInformation");
    expect(adminCtrl).toContain("teacherProgram");
    expect(adminCtrl).toContain("degreeProgram");
  });

  it("preserves soft-hide fields and non-destructive deletion", () => {
    expect(adminCtrl).toContain("hiddenFromAdminAt");
    expect(adminCtrl).toContain("ADMIN_ASSIGNMENT_HIDDEN");
    expect(adminCtrl).toContain("findOneAndUpdate");
  });
});
