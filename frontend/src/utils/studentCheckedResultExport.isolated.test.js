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
    expect(studentResultHasExportableReport({
      title: "Draft",
      marks: 20,
      aiScore: 20,
    })).toBe(false);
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
  it("StudentDashboard uses compact card actions and export helpers", () => {
    const dash = fs.readFileSync(
      path.resolve(__dirname, "../pages/dashboards/StudentDashboard.jsx"),
      "utf8"
    );
    expect(dash).toContain("qc-checked-result-card");
    expect(dash).toContain("View Result");
    expect(dash).toContain("Download PDF");
    expect(dash).toContain("printStudentCheckedResult");
    expect(dash).toContain("shareStudentCheckedResult");
    expect(dash).toContain("downloadStudentCheckedResultPdf");
    expect(dash).toContain("teacherMarksPublished");
    expect(dash).not.toMatch(/activeTab === 'Checked'[\s\S]{0,800}My Assignments/);
  });
});
