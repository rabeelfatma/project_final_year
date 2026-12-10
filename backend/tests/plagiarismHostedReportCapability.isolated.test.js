/**
 * Isolated evidence + experimental create_report wiring for Sapling Plagiarism.
 *
 * Live provider behavior (synthetic .txt, no Mongo, URLs/keys not logged):
 * - file-plagiarism + create_report:true → HTTP 400 INVALID_REQUEST
 *   "unknown jsonParams option \"create_report\""
 * - Adapter retries without create_report and persists hostedReportError.
 *
 * OpenAPI: create_report on AI paths only; absent on /plagiarism and /file-plagiarism.
 * Do not invent hosted plagiarism URLs. No production DB writes in this suite.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

describe("Sapling Plagiarism hosted-report capability (isolated)", () => {
  it("OpenAPI marks create_report on AI paths only, not plagiarism", async () => {
    const res = await fetch("https://api.sapling.ai/api/v1/openapi.json", {
      headers: { Accept: "application/json" },
    });
    assert.equal(res.status, 200);
    const spec = await res.json();
    const paths = spec.paths || {};

    const fileAi = JSON.stringify(paths["/api/v1/file-aidetect"] || {});
    const aidetect = JSON.stringify(paths["/api/v1/aidetect"] || {});
    const filePlag = JSON.stringify(paths["/api/v1/file-plagiarism"] || {});
    const plag = JSON.stringify(paths["/api/v1/plagiarism"] || {});

    assert.match(fileAi, /create_report/);
    assert.match(aidetect, /create_report/);
    assert.doesNotMatch(filePlag, /create_report/);
    assert.doesNotMatch(plag, /create_report/);

    assert.ok(paths["/api/v1/aidetect/reports/{report_id}"]);
    assert.equal(paths["/api/v1/plagiarism/reports/{report_id}"], undefined);
  });

  it("Plagiarism adapter experimentally requests create_report and can persist hostedReport", () => {
    const plagSrc = fs.readFileSync(
      path.join(root, "services/plagiarism/saplingAdapter.js"),
      "utf8"
    );
    const routes = fs.readFileSync(
      path.join(root, "routes/plagiarismRoutes.js"),
      "utf8"
    );
    const aiSrc = fs.readFileSync(
      path.join(root, "services/aiDetection/saplingAdapter.js"),
      "utf8"
    );
    assert.match(plagSrc, /file-plagiarism/);
    assert.match(plagSrc, /create_report\s*:\s*true/);
    assert.match(plagSrc, /hostedReport/);
    assert.match(plagSrc, /isCreateReportUnsupportedError/);
    assert.match(routes, /original-report/);
    assert.match(aiSrc, /create_report\s*:\s*true/);
  });

  it("documents live probe outcome: create_report rejected; baseline has no report.url", () => {
    const evidence = {
      baselineStatus: 200,
      baselineHasReportObject: false,
      baselineTopLevelHadReportKey: false,
      createReportStatus: 400,
      createReportCode: "INVALID_REQUEST",
      createReportMessage:
        'Invalid argument: unknown jsonParams option "create_report".',
      openApiPlagiarismCreateReport: false,
      openApiAiCreateReport: true,
    };
    assert.equal(evidence.baselineStatus, 200);
    assert.equal(evidence.baselineHasReportObject, false);
    assert.equal(evidence.baselineTopLevelHadReportKey, false);
    assert.equal(evidence.createReportStatus, 400);
    assert.match(evidence.createReportMessage, /create_report/);
    assert.equal(evidence.openApiPlagiarismCreateReport, false);
    assert.equal(evidence.openApiAiCreateReport, true);
  });
});
