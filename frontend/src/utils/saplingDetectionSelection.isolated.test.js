/**
 * @vitest-environment node
 */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  SAPLING_DETECTION_EXTENSIONS,
  SAPLING_MAX_FILE_BYTES,
  SAPLING_NO_ELIGIBLE_MESSAGE,
  isSaplingDetectionExtension,
  filterSaplingEligibleSubmissions,
  filterAssignmentsWithEligibleSubmissions,
  buildEligibleDetectionSubmissionRows,
  saplingSupportedExtensionsLabel,
  describeSaplingEligibilityForAssignment,
} from "./saplingDetectionSelection.js";
import { ACADEMIC_EXTENSIONS, MAX_DURABLE_FILE_BYTES } from "../services/r2UploadService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const teacherDash = fs.readFileSync(
  path.resolve(__dirname, "../pages/dashboards/TeacherDashboard.jsx"),
  "utf8"
);

describe("normal academic allowlist stays broad", () => {
  it("has exactly 78 extensions including odt and keeps 200 MiB durable limit", () => {
    expect(ACADEMIC_EXTENSIONS).toHaveLength(78);
    expect(ACADEMIC_EXTENSIONS).toContain("odt");
    expect(MAX_DURABLE_FILE_BYTES).toBe(200 * 1024 * 1024);
  });
});

describe("Sapling detection selection filters", () => {
  it("exposes the 8 Sapling formats and 30 MB cap", () => {
    expect([...SAPLING_DETECTION_EXTENSIONS]).toEqual([
      "pdf",
      "docx",
      "pptx",
      "odt",
      "txt",
      "md",
      "html",
      "htm",
    ]);
    expect(SAPLING_MAX_FILE_BYTES).toBe(30 * 1024 * 1024);
    expect(isSaplingDetectionExtension("report.PPTX")).toBe(true);
    expect(isSaplingDetectionExtension("lab.py")).toBe(false);
  });

  it("hides unsupported and oversized student files from detection lists", () => {
    const rows = [
      {
        _id: "a",
        assignment: "as1",
        student: { name: "Ada" },
        originalFileName: "sol.pdf",
        fileSize: 1024,
      },
      {
        _id: "b",
        assignment: "as1",
        student: { name: "Bob" },
        originalFileName: "sol.py",
        fileSize: 1024,
      },
      {
        _id: "c",
        assignment: "as1",
        student: { name: "Cara" },
        originalFileName: "sol.docx",
        fileSize: SAPLING_MAX_FILE_BYTES + 1,
      },
      {
        _id: "d",
        assignment: "as1",
        originalFileName: "ref.pdf",
        fileSize: 1024,
        isTeacherReference: true,
      },
      {
        _id: "e",
        assignment: "as1",
        originalFileName: "orphan.pdf",
        fileSize: 1024,
      },
    ];
    expect(filterSaplingEligibleSubmissions(rows).map((r) => r._id)).toEqual(["a"]);
    const meta = describeSaplingEligibilityForAssignment({
      submissions: rows,
      assignmentId: "as1",
    });
    expect(meta.eligibleCount).toBe(1);
    expect(meta.message).toBeNull();
    expect(
      describeSaplingEligibilityForAssignment({
        submissions: rows.filter((r) => r._id !== "a"),
        assignmentId: "as1",
      }).message
    ).toBe(SAPLING_NO_ELIGIBLE_MESSAGE);
  });

  it("Teacher Content Check wires Sapling filters; Gemini path stays separate", () => {
    expect(teacherDash).toMatch(/filterSaplingEligibleSubmissions/);
    expect(teacherDash).toMatch(/filterAssignmentsWithEligibleSubmissions/);
    expect(teacherDash).toMatch(/buildEligibleDetectionSubmissionRows/);
    expect(teacherDash).toMatch(/SAPLING_NO_ELIGIBLE_MESSAGE/);
    expect(teacherDash).toMatch(/SAPLING_DETECTION_EXTENSIONS/);
    // Gemini evaluate still uses selectedSubmissions, not Sapling filter.
    expect(teacherDash).toMatch(/submissionIds:\s*selectedSubmissions/);
    expect(teacherDash).not.toMatch(
      /evaluateWithGemini[\s\S]{0,200}filterSaplingEligibleSubmissions/
    );
  });

  it("hides assignments with no eligible student solutions from detection lists", () => {
    const assignments = [
      { _id: "as1", title: "Has solution" },
      { _id: "as2", title: "No solution" },
    ];
    const submissions = [
      {
        _id: "s1",
        assignment: "as1",
        student: { name: "Ada", registrationNumber: "SP23-001" },
        originalFileName: "sol.pdf",
        fileSize: 2048,
      },
      {
        _id: "s2",
        assignment: "as2",
        originalFileName: "question.pdf",
        fileSize: 2048,
        isTeacherReference: true,
      },
      {
        _id: "s3",
        assignment: "as2",
        originalFileName: "no-student.pdf",
        fileSize: 2048,
      },
    ];
    expect(filterAssignmentsWithEligibleSubmissions(assignments, submissions).map((a) => a._id)).toEqual([
      "as1",
    ]);
    const rows = buildEligibleDetectionSubmissionRows(assignments, submissions);
    expect(rows).toHaveLength(1);
    expect(rows[0].assignmentId).toBe("as1");
    expect(rows[0].submission._id).toBe("s1");
    expect(saplingSupportedExtensionsLabel()).toContain("PDF");
    expect(saplingSupportedExtensionsLabel()).toContain("DOCX");
  });
});
