/**
 * Isolated detection-report send wiring tests (no production DB).
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

describe("Detection report send API (isolated)", () => {
  it("mounts teacher detection-reports send route with ownership controller", () => {
    const routes = fs.readFileSync(
      path.join(root, "routes/teacherRoutes.js"),
      "utf8"
    );
    const controller = fs.readFileSync(
      path.join(root, "controllers/detectionReportController.js"),
      "utf8"
    );
    assert.match(routes, /detection-reports\/send/);
    assert.match(routes, /sendDetectionReports/);
    assert.match(controller, /sendTransactionalEmail/);
    assert.match(controller, /createNotification/);
    assert.match(controller, /teacherId/);
    assert.match(controller, /Never invents percentages/);
    assert.doesNotMatch(controller, /Math\.random\(\).*percent/i);
  });

  it("frontend wires Plagiarism & AI Detection naming and report actions", () => {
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
    assert.match(dash, /Send AI Reports/);
    assert.match(dash, /Send Plagiarism Reports/);
    assert.match(dash, /Send Combined Reports/);
    assert.match(dash, /downloadDetectionReportPdf/);
    assert.match(dash, /printDetectionReport/);
    assert.match(dash, /shareDetectionReport/);
    assert.match(service, /detection-reports\/send/);
  });
});
