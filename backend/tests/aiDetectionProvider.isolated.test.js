/**
 * Isolated AI-detection provider + Content Check wiring tests.
 * No production DB. No network. Source + in-memory facade only.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const aiDetectionProvider = require("../services/aiDetectionProvider");

describe("AI detection provider (isolated)", () => {
  it("refuses when not configured and never invents AI probability", () => {
    const state = aiDetectionProvider.getConnectionState({
      AI_DETECTION_PROVIDER: "none",
    });
    assert.equal(state.connected, false);
    assert.equal(state.status, "provider_not_connected");
    assert.doesNotMatch(state.message, /Turnitin/i);
    assert.match(state.message, /No AI detection provider is connected/i);
    assert.equal(aiDetectionProvider.isConfigured({ AI_DETECTION_PROVIDER: "" }), false);
  });

  it("treats an unknown AI_DETECTION_PROVIDER as not connected", () => {
    const state = aiDetectionProvider.getConnectionState({
      AI_DETECTION_PROVIDER: "future-vendor",
    });
    assert.equal(state.connected, false);
    assert.match(state.message, /not implemented/i);
  });

  it("toPublicCheck never fabricates completed AI probability", () => {
    const publicRow = aiDetectionProvider.toPublicCheck({
      _id: "abc",
      status: "provider_not_connected",
      aiProbability: 87,
      reportAvailable: true,
    });
    assert.equal(publicRow.aiProbability, null);
    assert.equal(publicRow.reportAvailable, false);
    assert.equal(publicRow.checkType, "ai_detection");
  });

  it("toPublicCheck never exposes hostedReport or openUrl (list/student-safe DTO)", () => {
    const publicRow = aiDetectionProvider.toPublicCheck({
      _id: "abc",
      status: "completed",
      aiProbability: 72.5,
      reportAvailable: true,
      provider: "sapling",
      providerMeta: {
        verdict: "mixed",
        aiFraction: 0.5,
        version: "20261202",
        lowConfidence: false,
        hostedReport: {
          id: "secret-rpt",
          url: "https://sapling.ai/report/secret-rpt",
        },
        reportSkipReason: null,
      },
      reportEvidence: {
        hostedReport: {
          url: "https://sapling.ai/report/secret-rpt",
        },
      },
    });
    assert.equal(publicRow.aiProbability, 72.5);
    assert.equal(publicRow.verdict, "mixed");
    assert.equal(publicRow.openUrl, undefined);
    assert.equal(publicRow.providerMeta.hostedReport, undefined);
    assert.equal(publicRow.providerMeta.reportSkipReason, undefined);
    assert.equal(publicRow.reportEvidence, undefined);
    assert.deepEqual(publicRow.providerMeta, {
      verdict: "mixed",
      aiFraction: 0.5,
      version: "20261202",
      lowConfidence: false,
    });
  });

  it("routes and model declare AI detection ownership APIs", () => {
    const routes = fs.readFileSync(
      path.join(root, "routes/aiDetectionRoutes.js"),
      "utf8"
    );
    const model = fs.readFileSync(
      path.join(root, "models/AiDetectionCheck.js"),
      "utf8"
    );
    const appFull = fs.readFileSync(path.join(root, "appFull.js"), "utf8");
    assert.match(routes, /provider-status/);
    assert.match(routes, /checks\/clear/);
    assert.match(routes, /authorize\("teacher", "admin"\)/);
    assert.match(model, /aiProbability/);
    assert.match(model, /provider_not_connected/);
    assert.doesNotMatch(model, /aiScore:\s*\{/);
    assert.match(appFull, /\/api\/ai-detection/);
  });

  it("teacher evaluation-history is mounted and ownership-scoped", () => {
    const routes = fs.readFileSync(
      path.join(root, "routes/teacherRoutes.js"),
      "utf8"
    );
    const controller = fs.readFileSync(
      path.join(root, "controllers/teacherController.js"),
      "utf8"
    );
    assert.match(routes, /evaluation-history/);
    assert.match(controller, /getEvaluationHistory/);
    assert.match(controller, /Does not re-run Gemini/);
    assert.match(controller, /teacher: req\.user\._id/);
    assert.match(controller, /AiDetectionCheck\.deleteMany/);
  });
});
