/**
 * Isolated detection-report send wiring tests (no production DB).
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

describe("Detection report send API (isolated)", () => {
  it("mounts teacher detection notify routes with ownership controller", () => {
    const routes = fs.readFileSync(
      path.join(root, "routes/teacherRoutes.js"),
      "utf8"
    );
    const controller = fs.readFileSync(
      path.join(root, "controllers/detectionReportController.js"),
      "utf8"
    );
    assert.match(routes, /detection-reports\/send/);
    assert.match(routes, /detection\/notify-students/);
    assert.match(routes, /detection\/history/);
    assert.match(routes, /sendDetectionReports|notifyStudents/);
    assert.match(routes, /deleteHistoryRecord/);
    assert.match(controller, /sendTransactionalEmail/);
    assert.match(controller, /createNotification/);
    assert.match(controller, /teacherId/);
    assert.match(controller, /aiReportShared/);
    assert.match(controller, /detection_report_shared/);
    assert.match(controller, /Never invents percentages/);
    assert.doesNotMatch(controller, /Math\.random\(\).*percent/i);
  });

  it("frontend wires Plagiarism notify labels without the word scores", () => {
    const dash = fs.readFileSync(
      path.join(root, "../frontend/src/pages/dashboards/TeacherDashboard.jsx"),
      "utf8"
    );
    const service = fs.readFileSync(
      path.join(root, "../frontend/src/services/teacherService.js"),
      "utf8"
    );
    assert.match(dash, /Plagiarism & AI Detection/);
    assert.match(dash, /Detection History/);
    assert.doesNotMatch(dash, /label=["']Content Check["']/);
    assert.doesNotMatch(dash, /AI Evaluation History/);
    assert.match(dash, /confirmAndSendDetectionReports/);
    assert.match(dash, /Notify AI Report/);
    assert.match(dash, /Notify Plagiarism Report/);
    assert.match(dash, /Notify Both Reports/);
    assert.match(dash, /View AI Report/);
    assert.match(dash, /View Plagiarism Report/);
    assert.match(dash, /handleDeleteDetectionHistoryRow/);
    assert.doesNotMatch(dash, /contentHistorySelectedIds/);
    assert.doesNotMatch(dash, /Notify AI scores/);
    assert.doesNotMatch(dash, /Notify Plagiarism scores/);
    assert.doesNotMatch(dash, /Notify Combined scores/);
    // History page no longer hosts Notify Students.
    assert.doesNotMatch(
      dash,
      /contentCheckHistory[\s\S]{0,1200}?Notify Students/
    );
    // Dashboard no longer hosts local detection PDF helpers (modal uses /api/detection download).
    assert.doesNotMatch(dash, /downloadDetectionReportPdf/);
    assert.doesNotMatch(dash, /printDetectionReport/);
    assert.doesNotMatch(dash, /shareDetectionReport/);
    assert.match(service, /detection\/notify-students/);
    assert.match(service, /deleteDetectionHistoryRecord/);
    assert.match(service, /getAiDetectionOriginalReportHtml/);
    assert.match(service, /original-report/);
  });

  it("mounts authorized detection report download route", () => {
    const routes = fs.readFileSync(
      path.join(root, "routes/detectionRoutes.js"),
      "utf8"
    );
    const controller = fs.readFileSync(
      path.join(root, "controllers/detectionDownloadController.js"),
      "utf8"
    );
    const appFull = fs.readFileSync(path.join(root, "appFull.js"), "utf8");
    assert.match(appFull, /\/api\/detection/);
    assert.match(routes, /:id\/report\/download/);
    assert.match(routes, /authorize\("teacher", "admin", "student"\)/);
    assert.match(controller, /aiReportShared/);
    assert.match(controller, /plagiarismReportShared/);
    assert.match(controller, /buildDetectionReportPdf/);
    assert.match(controller, /You do not have permission to download this report/);
  });
});
