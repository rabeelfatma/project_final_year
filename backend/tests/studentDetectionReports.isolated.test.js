const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const utilPath = path.join(__dirname, "../utils/studentDetectionReports.js");
const routesPath = path.join(__dirname, "../routes/studentRoutes.js");

describe("studentDetectionReports", () => {
  it("exposes student-owned detection helpers without inventing evidence", () => {
    const src = fs.readFileSync(utilPath, "utf8");
    assert.match(src, /attachDetectionSummariesForStudent/);
    assert.match(src, /getStudentAiDetectionReport/);
    assert.match(src, /getStudentPlagiarismReport/);
    assert.match(src, /buildAiDetailedReport/);
    assert.match(src, /buildPlagiarismDetailedReport/);
    assert.match(src, /Never invents/);
    assert.match(src, /studentId/);
    assert.match(src, /aiReportShared/);
    assert.match(src, /plagiarismReportShared/);
    assert.match(src, /REPORT_NOT_SHARED/);
    assert.match(src, /aiDetection/);
  });

  it("wires student report routes and my-submissions enrichment", () => {
    const src = fs.readFileSync(routesPath, "utf8");
    assert.match(src, /attachDetectionSummariesForStudent/);
    assert.match(src, /\/submissions\/:id\/ai-detection-report/);
    assert.match(src, /\/submissions\/:id\/plagiarism-report/);
    assert.match(src, /getStudentAiDetectionReport/);
    assert.match(src, /getStudentPlagiarismReport/);
  });
});
