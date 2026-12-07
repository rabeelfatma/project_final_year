import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dash = fs.readFileSync(
  path.resolve(__dirname, "../pages/dashboards/StudentDashboard.jsx"),
  "utf8"
);

describe("Student My Assignments file sections", () => {
  it("shows Question File and Submitted File without Teacher Question label", () => {
    expect(dash).toContain("qc-student-assignment-file-block");
    expect(dash).toContain("Question File");
    expect(dash).toContain("Submitted File");
    expect(dash).toContain("Not Submitted");
    expect(dash).not.toContain('roleLabel="Teacher question"');
    expect(dash).not.toContain('roleLabel="Student solution"');
  });

  it("keeps View File beside file metadata via FileMetaDisplay", () => {
    expect(dash).toContain("FileMetaDisplay");
    expect(dash).toContain('openLabel="View File"');
  });

  it("does not alter Overview tab markup for assignment cards", () => {
    const overviewStart = dash.indexOf("activeTab === 'Overview'");
    const overviewEnd = dash.indexOf("activeTab === 'Assignments'");
    expect(overviewStart).toBeGreaterThan(-1);
    expect(overviewEnd).toBeGreaterThan(overviewStart);
    const overview = dash.slice(overviewStart, overviewEnd);
    expect(overview).not.toContain("qc-student-assignment-file-block");
    expect(overview).not.toContain("qc-checked-result-card");
  });
});
