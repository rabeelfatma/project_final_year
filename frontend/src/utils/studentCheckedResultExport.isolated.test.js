import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildStudentCheckedResultModel,
  formatPublishedMarks,
  formatResultDatePart,
  formatResultTimePart,
  studentResultHasExportableReport,
} from "./studentCheckedResultExport.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const publishedResult = {
  title: "Algorithms Lab 2",
  startDate: "2026-03-01T09:00:00.000Z",
  deadline: "2026-03-10T17:30:00.000Z",
  totalMarks: 20,
  aiPublished: true,
  aiScore: 16,
  aiFeedback: "Solid structure.",
  aiStrengths: ["Clarity"],
  aiImprovements: ["Cite sources"],
  teacherMarksPublished: true,
  teacherFeedbackPublished: true,
  marks: 18,
  feedback: "Good work.",
  resultStatus: "PUBLISHED",
  status: "PUBLISHED",
};

describe("buildStudentCheckedResultModel publication rules", () => {
  it("includes published AI and teacher marks only", () => {
    const model = buildStudentCheckedResultModel(publishedResult, {
      name: "Student A",
      regNo: "SP23-BSE-001",
    });
    expect(model.aiMarks).toBe("16/20");
    expect(model.teacherMarks).toBe("18/20");
    expect(model.teacherFeedback).toBe("Good work.");
    expect(model.hasReportContent).toBe(true);
    expect(model.statusLabel).toBe("PUBLISHED");
  });

  it("never exposes unpublished teacher marks or feedback", () => {
    const model = buildStudentCheckedResultModel({
      ...publishedResult,
      teacherMarksPublished: false,
      teacherFeedbackPublished: false,
      marks: 19,
      feedback: "Secret notes",
    });
    expect(model.teacherMarks).toBe(null);
    expect(model.teacherFeedback).toBe(null);
    expect(model.aiMarks).toBe("16/20");
    expect(model.hasReportContent).toBe(true);
  });

  it("does not invent marks when nothing is published", () => {
    const model = buildStudentCheckedResultModel({
      title: "Draft",
      marks: 20,
      aiScore: 20,
      feedback: "hidden",
      aiFeedback: "hidden",
    });
    expect(model.aiMarks).toBe(null);
    expect(model.teacherMarks).toBe(null);
    expect(model.hasReportContent).toBe(false);
    expect(studentResultHasExportableReport(model)).toBe(false);
    expect(
      studentResultHasExportableReport({
        title: "Draft",
        marks: 20,
        aiScore: 20,
      })
    ).toBe(false);
  });
});

describe("date/time helpers", () => {
  it("never invents missing dates or times", () => {
    expect(formatResultDatePart(null)).toBe("—");
    expect(formatResultTimePart(undefined)).toBe("—");
    expect(formatResultDatePart("not-a-date")).toBe("—");
  });

  it("formats real timestamps", () => {
    const iso = "2026-03-01T09:00:00.000Z";
    expect(formatResultDatePart(iso)).not.toBe("—");
    expect(formatResultTimePart(iso)).not.toBe("—");
    expect(formatPublishedMarks(16, 20)).toBe("16/20");
    expect(formatPublishedMarks(null, 20)).toBe("—");
  });
});

describe("Checked Results dashboard wiring", () => {
  it("keeps English Checked Results heading and separate AI/plagiarism metrics", () => {
    const dash = fs.readFileSync(
      path.resolve(__dirname, "../pages/dashboards/StudentDashboard.jsx"),
      "utf8"
    );
    const checkedStart = dash.indexOf("{activeTab === 'Checked' && (");
    const analyticsStart = dash.indexOf("{activeTab === 'Analytics' && (");
    const checkedSlice = dash.slice(checkedStart, analyticsStart);
    expect(checkedSlice).toContain("Checked Results");
    expect(checkedSlice).toContain(
      "Published AI and teacher-reviewed results for your submissions."
    );
    expect(checkedSlice).not.toMatch(/نتائج|چیکڈ|نتائجِ/);
    expect(checkedSlice).toContain("CheckedResultCard");
    expect(dash).toContain("AI Detection");
    expect(dash).toContain("Plagiarism");
    expect(dash).toContain('status="published"');
    expect(dash).toContain("qc-checked-result-card__badge");
    expect(dash).toContain("View Result");
    expect(dash).toContain("aiDetection: s.aiDetection ?? null");
    expect(dash).toContain("InlineStudentReportPanel");
    expect(dash).toContain("View AI Report");
  });

  it("removes assignment files from View Result but keeps them for My Assignments", () => {
    const dash = fs.readFileSync(
      path.resolve(__dirname, "../pages/dashboards/StudentDashboard.jsx"),
      "utf8"
    );
    expect(dash).toContain("!isCheckedResultView");
    expect(dash).not.toContain("StudentAiDetectionReportPanel");
    expect(dash).not.toContain("StudentPlagiarismReportPanel");
    expect(dash).toContain("Question File");
    expect(dash).toContain("Submitted File");
    expect(dash).toContain("qc-asgn-box__file-label");
    expect(dash).toContain("downloadStudentCheckedResultPdf");
    expect(dash).toContain("printStudentCheckedResult");
    expect(dash).toContain("InlineStudentReportPanel");
    expect(dash).toContain("qc-student-detail-modal--view-result");

    // File sections must only render when NOT viewing a checked result.
    const viewGuardIdx = dash.indexOf("{!isCheckedResultView ? (");
    const questionInGuard = dash.indexOf('aria-label="Question File"', viewGuardIdx);
    const submittedInGuard = dash.indexOf('aria-label="Submitted File"', viewGuardIdx);
    expect(viewGuardIdx).toBeGreaterThan(-1);
    expect(questionInGuard).toBeGreaterThan(viewGuardIdx);
    expect(submittedInGuard).toBeGreaterThan(viewGuardIdx);

    const panels = fs.readFileSync(
      path.resolve(
        __dirname,
        "../components/detection/StudentDetectionReportPanels.jsx"
      ),
      "utf8"
    );
    expect(panels).toContain("AI Detection Report");
    expect(panels).toContain("Plagiarism Report");
    expect(panels).toContain("printProfessionalDetectionReport");
    expect(panels).toContain("downloadProfessionalDetectionReportPdf");
    expect(panels).toContain("Print Report");
    expect(panels).toContain("Download PDF");
  });
});
