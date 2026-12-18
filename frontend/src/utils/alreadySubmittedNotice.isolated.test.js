/**
 * Student submission status UI — source inspection only.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const studentDash = fs.readFileSync(
  path.join(__dirname, "../pages/dashboards/StudentDashboard.jsx"),
  "utf8"
);
const studentRoutes = fs.readFileSync(
  path.resolve(__dirname, "../../../backend/routes/studentRoutes.js"),
  "utf8"
);
const css = fs.readFileSync(
  path.join(__dirname, "../index.css"),
  "utf8"
);

describe("Student assignment submission status", () => {
  it("hides Submit Assignment when a backend submission already exists", () => {
    expect(studentDash).toMatch(/canUpload = asgn\.canSubmit === true && !isSubmitted/);
    expect(studentDash).toMatch(/asgn\.isSubmitted === true/);
    expect(studentDash).toMatch(/asgn\.submissionId/);
    expect(studentDash).toMatch(/["']qc-assignment-submitted-badge["']/);
    expect(studentDash).toMatch(/label:\s*["']SUBMITTED["']/);
    // Submit file input only appears in the canUpload branch — never for already-submitted cards.
    expect(studentDash).toMatch(
      /canUpload \? \([\s\S]*?type=["']file["'][\s\S]*?\) : /
    );
    expect(studentDash).toMatch(/canUpload = asgn\.canSubmit === true && !isSubmitted/);
  });

  it("shows Submit Assignment only when canUpload is true", () => {
    expect(studentDash).toMatch(/if \(canUpload\) return ["']Submit Assignment["']/);
    expect(studentDash).toMatch(
      /canUpload \? \([\s\S]*?\{actionLabel\}[\s\S]*?type=["']file["']/
    );
  });

  it("blocks duplicate uploads on the client and server", () => {
    expect(studentDash).toMatch(/alreadySubmitted && current\?\.canSubmit !== true/);
    expect(studentDash).toMatch(/ALREADY_SUBMITTED/);
    expect(studentDash).toMatch(
      /Already Submitted — You don(?:&apos;|')t need to submit again\./
    );
    expect(studentRoutes).toMatch(/isSubmitted:\s*Boolean\(submission\)/);
    expect(studentRoutes).toMatch(/canSubmit/);
    expect(studentRoutes).toMatch(/code:\s*["']ALREADY_SUBMITTED["']/);
    expect(studentRoutes).toMatch(/You have already submitted this assignment\./);
    expect(studentRoutes).toMatch(/Resubmission is not supported/);
    expect(css).toMatch(/\.qc-status-badge\.is-submitted/);
  });
});
