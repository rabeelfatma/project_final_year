import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildFileMeta, formatFileSizeLabel } from "./fileMetaDisplay.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("formatFileSizeLabel (util retained for non-UI callers)", () => {
  it("never invents sizes for missing or invalid values", () => {
    expect(formatFileSizeLabel(null)).toBe("Size unavailable");
    expect(formatFileSizeLabel(undefined)).toBe("Size unavailable");
    expect(formatFileSizeLabel("")).toBe("Size unavailable");
  });

  it("formats actual byte lengths", () => {
    expect(formatFileSizeLabel(512)).toBe("512 B");
  });
});

describe("buildFileMeta", () => {
  it("keeps original name and type", () => {
    const meta = buildFileMeta("Assignment.pdf", 2.4 * 1024 * 1024);
    expect(meta.name).toBe("Assignment.pdf");
    expect(meta.displayType).toMatch(/PDF/i);
  });
});

describe("dashboard file chips hide size", () => {
  it("FileMetaDisplay does not render size labels", () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, "../components/files/FileMetaDisplay.jsx"),
      "utf8"
    );
    expect(src).not.toContain("formatFileSizeLabel");
    expect(src).not.toContain("Size unavailable");
    expect(src).not.toContain("subtitle=");
  });

  it("Teacher, Student, and Admin dashboards do not pass fileSizeBytes to chips", () => {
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
    expect(teacher).not.toMatch(/fileSizeBytes=/);
    expect(student).not.toMatch(/fileSizeBytes=/);
    expect(admin).not.toMatch(/fileSizeBytes=/);
    expect(teacher).toContain("FileMetaDisplay");
    expect(student).toContain("FileMetaDisplay");
    expect(teacher).not.toContain("Size unavailable");
    expect(student).not.toContain("Size unavailable");
    expect(admin).not.toContain("Size unavailable");
  });
});
