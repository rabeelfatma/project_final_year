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
const css = fs.readFileSync(
  path.resolve(__dirname, "../index.css"),
  "utf8"
);

describe("Admin Assignments compact UI", () => {
  it("shows title/teacher/department/program/actions and omits the Question File column", () => {
    expect(adminDash).toContain("Assignment Title");
    expect(adminDash).toContain("Department");
    expect(adminDash).toContain("Program");
    expect(adminDash).toMatch(
      /isAssignment \? <th className="qc-admin-col-department">Department<\/th>/
    );
    expect(adminDash).not.toMatch(/isAssignment \? <th>Schedule<\/th>/);
    expect(adminDash).not.toMatch(/isAssignment \? <th>Status<\/th>/);
    expect(adminDash).not.toMatch(/isAssignment \? <th>Question File<\/th>/);
    expect(adminDash).not.toContain("qc-admin-assignment-file");
    expect(adminDash).not.toContain("FileMetaDisplay");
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

  it("keeps View File in the three-dots menu with protected file access", () => {
    const tableSlice = adminDash.slice(
      adminDash.indexOf("function DataTable"),
      adminDash.indexOf("function DataTable") + 9000
    );
    expect(tableSlice).toContain("OverflowMenu");
    expect(tableSlice).toContain("View File");
    expect(tableSlice).toContain("adminAssignmentHasQuestionFile");
    expect(tableSlice).toContain("onViewAssignmentFile");
    expect(tableSlice).not.toMatch(/fileSizeBytes|sizeLabel|Size unavailable/);
    expect(adminDash).toContain("openProtectedPreview");
    expect(adminDash).toContain("previewAssignment");
    expect(adminDash).toContain("Remove from Admin View");
    expect(adminDash).not.toContain("View Assignment Details");
    expect(adminService).toContain("previewAssignment");
    expect(adminService).toContain("/api/files/assignment/");
  });

  it("removes the Assignments table horizontal scrollbar on desktop", () => {
    expect(css).toContain("qc-table-wrap--assignments");
    expect(css).toMatch(
      /\.qc-table-wrap--assignments[\s\S]*?overflow-x:\s*hidden/
    );
    expect(adminDash).toContain("qc-table-wrap--assignments");
  });

  it("shows full Department and Program names with wrap (no ellipsis)", () => {
    expect(adminDash).toContain("qc-admin-col-department");
    expect(adminDash).toContain("qc-admin-col-program");
    expect(adminDash).toContain("qc-admin-cell-text--wrap");
    expect(css).toMatch(/\.qc-admin-col-department[\s\S]*?width:\s*28%/);
    expect(css).toMatch(/\.qc-admin-col-program[\s\S]*?width:\s*30%/);
    expect(css).toMatch(
      /\.qc-admin-cell-text--wrap[\s\S]*?white-space:\s*normal/
    );
    expect(css).toMatch(
      /\.qc-admin-cell-text--wrap[\s\S]*?text-overflow:\s*clip/
    );
    expect(css).toMatch(/table-layout:\s*fixed/);
    expect(css).toMatch(
      /\.qc-table-wrap--assignments\s*\{\s*overflow-x:\s*hidden/
    );
    expect(css).toMatch(
      /\.qc-admin-assignments-table\s*\{[\s\S]*?min-width:\s*0;/
    );
  });
});

describe("Admin assignment teacher program payload", () => {
  it("resolves teacher program from profile fields without inventing values", () => {
    expect(adminCtrl).toContain("formatAdminAssignmentRow");
    expect(adminCtrl).toContain("teachingInformation");
    expect(adminCtrl).toContain("adminAssignmentFormat");
    expect(adminDash).toContain("adminAssignmentHasQuestionFile");
    expect(adminDash).toContain("teacherProgram");
  });

  it("preserves soft-hide fields and non-destructive deletion", () => {
    expect(adminCtrl).toContain("hiddenFromAdminAt");
    expect(adminCtrl).toContain("ADMIN_ASSIGNMENT_HIDDEN");
    expect(adminCtrl).toContain("findOneAndUpdate");
  });
});
