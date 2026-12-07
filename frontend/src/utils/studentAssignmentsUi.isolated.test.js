import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dash = fs.readFileSync(
  path.resolve(__dirname, "../pages/dashboards/StudentDashboard.jsx"),
  "utf8"
);
const css = fs.readFileSync(
  path.resolve(__dirname, "../index.css"),
  "utf8"
);

describe("Student assignment cards shared horizontal layout", () => {
  it("uses the same horizontal card for Overview and My Assignments", () => {
    expect(dash).toContain("qc-student-assignment-card--horizontal");
    expect(dash).toContain("qc-student-assignment-card__row--horizontal");
    expect(dash).toContain("qc-student-assignment-card__col--files");
    expect(dash).toContain("qc-student-assignment-card__col--actions");
    expect(dash).not.toContain('variant="overview"');
    expect(dash).not.toContain("qc-student-assignment-card--overview");
  });

  it("keeps Question File and conditional Submitted File with View File", () => {
    expect(dash).toContain("Question File");
    expect(dash).toContain("Submitted File");
    expect(dash).toContain("showSubmittedFile");
    expect(dash).toContain('openLabel="View File"');
    expect(dash).toContain("showFullName");
    expect(dash).not.toContain(
      'qc-student-assignment-file-block__empty">Not Submitted'
    );
  });

  it("keeps Submit Assignment on the far-right actions column for unsubmitted cards", () => {
    expect(dash).toContain("canUpload");
    expect(dash).toMatch(/canSubmit === true && !isSubmitted/);
    expect(dash).toContain("qc-student-assignment-card__actions--end");
    expect(dash).toContain("Submit Assignment");
  });

  it("keeps the assignment title on one line with a full-title tooltip", () => {
    expect(dash).toMatch(/className="qc-assignment-card__title" title=\{assignmentTitle\}/);
    expect(dash).toContain("qc-student-assignment-card__badges");
    expect(css).toMatch(
      /\.qc-student-assignment-card--horizontal[\s\S]*?\.qc-assignment-card__title[\s\S]*?white-space:\s*nowrap/
    );
  });

  it("keeps equal compact file boxes and full filenames for Question/Submitted files", () => {
    expect(dash).toContain("has-two-files");
    expect(dash).toContain("qc-student-assignment-file-meta");
    expect(css).toContain("has-two-files");
    expect(css).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(css).toMatch(/-webkit-line-clamp:\s*2/);
    expect(css).toMatch(
      /\.qc-student-assignment-file-meta \.qc-file-link[\s\S]*?height:\s*2\.7rem/
    );
    expect(css).toMatch(
      /\.qc-student-assignment-file-meta \.qc-file-link[\s\S]*?max-height:\s*2\.7rem/
    );
  });
});
