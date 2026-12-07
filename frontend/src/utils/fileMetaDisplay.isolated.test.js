import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildFileMeta, formatFileSizeLabel } from "./fileMetaDisplay.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("formatFileSizeLabel", () => {
  it("never invents sizes for missing or invalid values", () => {
    expect(formatFileSizeLabel(null)).toBe("Size unavailable");
    expect(formatFileSizeLabel(undefined)).toBe("Size unavailable");
    expect(formatFileSizeLabel("")).toBe("Size unavailable");
    expect(formatFileSizeLabel(NaN)).toBe("Size unavailable");
    expect(formatFileSizeLabel(-1)).toBe("Size unavailable");
  });

  it("formats actual byte lengths", () => {
    expect(formatFileSizeLabel(512)).toBe("512 B");
    expect(formatFileSizeLabel(850 * 1024)).toMatch(/KB/);
    expect(formatFileSizeLabel(2.4 * 1024 * 1024)).toMatch(/MB/);
  });
});

describe("buildFileMeta", () => {
  it("keeps original name, type, and size label", () => {
    const meta = buildFileMeta("Assignment.pdf", 2.4 * 1024 * 1024);
    expect(meta.name).toBe("Assignment.pdf");
    expect(meta.displayType).toMatch(/PDF/i);
    expect(meta.summary).toContain("Assignment.pdf");
    expect(meta.summary).not.toContain("Size unavailable");
    expect(meta.sizeKnown).toBe(true);
  });

  it("shows Size unavailable when bytes are unknown", () => {
    const meta = buildFileMeta("Solution.docx", null);
    expect(meta.sizeLabel).toBe("Size unavailable");
    expect(meta.summary).toContain("Size unavailable");
  });
});

describe("dashboard wiring source checks", () => {
  it("Teacher, Student, and Admin dashboards use FileMetaDisplay / buildFileMeta", () => {
    const teacher = fs.readFileSync(
      path.resolve(__dirname, "../pages/dashboards/TeacherDashboard.jsx"),
      "utf8"
    );
    const student = fs.readFileSync(
      path.resolve(__dirname, "../pages/dashboards/StudentDashboard.jsx"),
      "utf8"
    );
    const admin = fs.readFileSync(
      path.resolve(__dirname, "../pages/dashboards/AdminDashboard.jsx"),
      "utf8"
    );
    expect(teacher).toContain("FileMetaDisplay");
    expect(teacher).toContain("qc-detection-card");
    expect(student).toContain("FileMetaDisplay");
    expect(admin).toContain("buildFileMeta");
    expect(admin).toContain("hideAssignmentsBulk");
    expect(admin).toContain("Delete Selected");
    expect(admin).toContain("Delete All");
  });
});
