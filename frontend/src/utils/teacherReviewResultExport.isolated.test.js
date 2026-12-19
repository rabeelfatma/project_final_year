import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildTeacherReviewResultModel,
  buildTeacherReviewResultHtml,
  teacherReviewHasExportableReport,
} from "./teacherReviewResultExport.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const reviewSubmission = {
  status: "AI_GRADED",
  aiScore: 14,
  aiFeedback: "Clear reasoning.",
  aiStrengths: ["Structure"],
  aiImprovements: ["Citations"],
  marks: 16,
  feedback: "Well done.",
  totalMarks: 20,
  originalFileName: "solution.pdf",
  aiPublished: false,
  teacherMarksPublished: false,
  teacherFeedbackPublished: false,
  student: { name: "Ali Khan", registrationNumber: "SP23-BSE-010" },
  assignment: {
    title: "Algorithms Lab 3",
    points: 20,
    startDate: "2026-03-01T09:00:00.000Z",
    deadline: "2026-03-10T17:30:00.000Z",
  },
};

describe("buildTeacherReviewResultModel", () => {
  it("includes available AI and teacher values even when unpublished", () => {
    const model = buildTeacherReviewResultModel(reviewSubmission);
    expect(model.aiMarks).toBe("14/20");
    expect(model.teacherMarks).toBe("16/20");
    expect(model.teacherFeedback).toBe("Well done.");
    expect(model.aiFeedback).toBe("Clear reasoning.");
    expect(model.submissionFile).toBe("solution.pdf");
    expect(model.hasReportContent).toBe(true);
    expect(model.publicationNote).toMatch(/Not published/i);
    expect(model.studentName).toBe("Ali Khan");
    expect(model.studentRegNo).toBe("SP23-BSE-010");
  });

  it("prefers in-form teacher marks/feedback extras without inventing blanks", () => {
    const model = buildTeacherReviewResultModel(
      { ...reviewSubmission, marks: null, feedback: "" },
      { teacherMarks: "18", teacherFeedback: "Updated note" }
    );
    expect(model.teacherMarks).toBe("18/20");
    expect(model.teacherFeedback).toBe("Updated note");
  });

  it("does not invent marks when nothing is available", () => {
    const model = buildTeacherReviewResultModel({
      assignment: { title: "Empty" },
      student: { name: "Student" },
    });
    expect(model.aiMarks).toBe(null);
    expect(model.teacherMarks).toBe(null);
    expect(model.hasReportContent).toBe(false);
    expect(
      teacherReviewHasExportableReport({
        assignment: { title: "Empty" },
      })
    ).toBe(false);
  });
});

describe("buildTeacherReviewResultHtml", () => {
  it("reuses student result layout classes and teacher-facing labels", () => {
    const html = buildTeacherReviewResultHtml(
      buildTeacherReviewResultModel(reviewSubmission)
    );
    expect(html).toContain("QuickCheck Hub");
    expect(html).toContain("Assignment Result Report");
    expect(html).toContain("Algorithms Lab 3");
    expect(html).toContain("Ali Khan");
    expect(html).toContain("solution.pdf");
    expect(html).toContain("Not published to student");
    expect(html).toContain("14/20");
    expect(html).toContain("16/20");
    expect(html).not.toContain(">Not published</div>");
  });
});

describe("Teacher Review Evaluation dashboard wiring", () => {
  it("wires Print, Share, and Download into the review modal header", () => {
    const dash = fs.readFileSync(
      path.resolve(__dirname, "../pages/dashboards/TeacherDashboard.jsx"),
      "utf8"
    );
    expect(dash).toContain("downloadTeacherReviewResultPdf");
    expect(dash).toContain("printTeacherReviewResult");
    expect(dash).toContain("shareTeacherReviewResult");
    expect(dash).toContain("qc-review-modal__header-actions");
    expect(dash).toContain("qc-detection-report__action-btn");
    expect(dash).toContain("handleReviewDownloadPdf");
    expect(dash).not.toContain("qc-review-modal__result-actions");
    expect(dash).toContain("qc-submissions-file-cell");
    expect(dash).toContain("Question File");
    expect(dash).toContain("Submission (Solution)");
  });
});
