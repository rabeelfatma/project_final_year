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
    // Instruction copy removed; double-click handlers remain.
    expect(adminDash).not.toContain("Double-click a row to enter selection mode");
    expect(adminDash).not.toContain("Double-click the table header");
    expect(adminDash).toMatch(
      /adminAssignmentSelectMode \? \([\s\S]*Select All[\s\S]*\) : null/
    );
  });

  it("admin table wraps use border-only hover accent", () => {
    expect(css).toMatch(
      /\.qc-admin-dashboard \.qc-table-wrap:hover\s*\{[^}]*border-color:\s*var\(--accent\)/s
    );
    expect(css).toMatch(
      /\.qc-admin-dashboard \.qc-table-wrap:hover\s*\{[^}]*background:\s*var\(--surface\)/s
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

  it("keeps equal-height assignment rows with truncated Department/Program text", () => {
    expect(adminDash).toContain("qc-admin-col-department");
    expect(adminDash).toContain("qc-admin-col-program");
    expect(adminDash).toContain("qc-admin-cell-text--wrap");
    expect(css).toMatch(/\.qc-admin-col-department[\s\S]*?width:\s*28%/);
    expect(css).toMatch(/\.qc-admin-col-program[\s\S]*?width:\s*30%/);
    expect(css).toMatch(
      /\.qc-admin-assignments-table\s+\.qc-admin-cell-text--wrap[\s\S]*?white-space:\s*nowrap/
    );
    expect(css).toMatch(
      /\.qc-admin-assignments-table\s+\.qc-admin-cell-text--wrap[\s\S]*?text-overflow:\s*ellipsis/
    );
    expect(css).toMatch(
      /\.qc-admin-assignments-table tbody tr\.qc-admin-assignment-row\s*\{[^}]*height:\s*3\.25rem/s
    );
    expect(css).toMatch(
      /\.qc-admin-assignments-table tbody tr\.qc-admin-assignment-row:hover[\s\S]*?outline-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(/table-layout:\s*fixed/);
    expect(css).toMatch(
      /\.qc-table-wrap--assignments\s*\{\s*overflow-x:\s*hidden/
    );
    expect(css).toMatch(
      /\.qc-admin-assignments-table\s*\{[\s\S]*?min-width:\s*0;/
    );
  });

  it("registration rows stay equal height and use accent border hover only", () => {
    expect(adminDash).toContain("qc-admin-registration-row");
    expect(adminDash).toContain("qc-admin-reg-cell");
    expect(css).toMatch(
      /\.qc-table--registration tbody tr:not\(\.qc-table-empty\)\s*\{[^}]*height:\s*3\.35rem/s
    );
    expect(css).toMatch(
      /\.qc-table--registration tbody tr:hover:not\(\.qc-table-empty\)[\s\S]*?outline-color:\s*var\(--accent\)/
    );
    expect(css).toMatch(
      /\.qc-table--registration tbody tr:hover:not\(\.qc-table-empty\)[\s\S]*?background:\s*transparent/
    );
    expect(css).toMatch(
      /\.qc-table--registration tbody tr:focus-within:not\(\.qc-table-empty\):not\(:hover\)[\s\S]*?outline-color:\s*transparent/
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
