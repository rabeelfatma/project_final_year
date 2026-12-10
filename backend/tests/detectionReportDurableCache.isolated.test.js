/**
 * Durable detection reports after Sapling in-memory cache loss.
 * Isolated mocks only — no production MongoDB, no network.
 */
const { describe, it, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const http = require("node:http");
const express = require("express");

const root = path.join(__dirname, "..");

function loadFresh(relPath) {
  const abs = require.resolve(path.join(root, relPath));
  delete require.cache[abs];
  return require(abs);
}

describe("durable AI/plagiarism reports after cache expiry", () => {
  let originalFetch;
  let aiAdapter;
  let plagAdapter;
  let payload;

  const env = {
    AI_DETECTION_PROVIDER: "sapling",
    PLAGIARISM_PROVIDER: "sapling",
    SAPLING_API_KEY: "test-sapling-key-not-real-0001",
  };

  const sampleSubmission = {
    _id: "507f1f77bcf86cd799439011",
    file: "uploads/submissions/essay.txt",
    originalFileName: "essay.txt",
    fileMimeType: "text/plain",
    fileSize: 2048,
    isAssignmentMaterial: false,
  };

  beforeEach(() => {
    originalFetch = globalThis.fetch;

    const storedPath = require.resolve("../utils/storedFiles");
    const allowPath = require.resolve("../utils/saplingDetectionAllowlist");
    require.cache[storedPath] = {
      id: storedPath,
      filename: storedPath,
      loaded: true,
      exports: {
        readBuffer: mock.fn(async () =>
          Buffer.from("Hello world from Sapling detector for durable reports.")
        ),
        getByteLength: mock.fn(async () => 64),
      },
    };
    const realAllow = require("../utils/saplingDetectionAllowlist");
    require.cache[allowPath] = {
      id: allowPath,
      filename: allowPath,
      loaded: true,
      exports: {
        ...realAllow,
        evaluateSaplingDetectionSubmission: mock.fn(async () => ({
          ok: true,
          extension: ".txt",
        })),
      },
    };

    for (const rel of [
      "services/sapling/client.js",
      "services/sapling/submissionFile.js",
      "services/aiDetection/saplingAdapter.js",
      "services/plagiarism/saplingAdapter.js",
      "utils/detectionReportPayload.js",
    ]) {
      try {
        delete require.cache[require.resolve(path.join(root, rel))];
      } catch {
        /* ignore */
      }
    }

    aiAdapter = loadFresh("services/aiDetection/saplingAdapter.js");
    plagAdapter = loadFresh("services/plagiarism/saplingAdapter.js");
    payload = loadFresh("utils/detectionReportPayload.js");
    aiAdapter._clearReportCacheForTests();
    plagAdapter._clearReportCacheForTests();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    aiAdapter?._clearReportCacheForTests?.();
    plagAdapter?._clearReportCacheForTests?.();
    for (const rel of [
      "utils/storedFiles.js",
      "utils/saplingDetectionAllowlist.js",
      "services/sapling/client.js",
      "services/sapling/submissionFile.js",
      "services/aiDetection/saplingAdapter.js",
      "services/plagiarism/saplingAdapter.js",
      "utils/detectionReportPayload.js",
    ]) {
      try {
        delete require.cache[require.resolve(path.join(root, rel))];
      } catch {
        /* ignore */
      }
    }
  });

  it("builds AI report from persisted evidence after cache clear (restart simulation)", async () => {
    globalThis.fetch = mock.fn(async () => ({
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          score: 0.8016,
          ai_fraction: 1,
          verdict: "ai",
          text: "Hello world from Sapling detector for durable reports.",
          segments: [{ start: 0, end: 5, score: 0.91 }],
          sentence_scores: [
            { sentence: "Hello", start: 0, end: 5, score: 0.91 },
          ],
          version: "20261202",
        });
      },
    }));

    const created = await aiAdapter.createSubmission(
      { submission: sampleSubmission },
      env
    );
    assert.ok(created.report);
    assert.equal(created.report.verdict, "ai");

    // Simulate backend restart / TTL expiry.
    aiAdapter._clearReportCacheForTests();
    const cached = await aiAdapter.getReport(created.providerReportId);
    assert.equal(cached, null);

    const detailed = payload.buildAiDetailedReport({
      row: {
        _id: "507f1f77bcf86cd7994390aa",
        status: "completed",
        aiProbability: created.aiProbability,
        provider: "sapling",
        providerReportId: created.providerReportId,
        reportEvidence: created.report,
        providerMeta: created.providerMeta,
      },
      evidence: created.report,
      context: {
        submissionText: "",
        assignmentTitle: "Essay",
        student: { name: "Ada" },
        originalFileName: "essay.txt",
      },
      fromCache: false,
    });

    assert.equal(detailed.summary.verdict, "ai");
    assert.equal(detailed.evidence.segments.length, 1);
    assert.equal(detailed.evidence.sentenceScores.length, 1);
    assert.match(detailed.documentText, /Hello world/);
    assert.equal(detailed.evidencePersisted, true);
    assert.doesNotMatch(
      JSON.stringify(detailed),
      /no longer available in cache/i
    );
  });

  it("builds plagiarism report from persisted sources/spans after cache clear", async () => {
    globalThis.fetch = mock.fn(async () => ({
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          plagiarism_detected: true,
          similarity: 0.41,
          text: "Photosynthesis is a system of biological processes.",
          sources: [
            {
              url: "https://en.wikipedia.org/wiki/Photosynthesis",
              title: "Photosynthesis - Wikipedia",
              domain: "en.wikipedia.org",
              matched_fraction: 0.41,
              spans: [
                {
                  start: 0,
                  end: 14,
                  text: "Photosynthesis",
                  match_type: "exact",
                  similarity: 1,
                  source_excerpt: "Photosynthesis",
                },
              ],
            },
          ],
          version: "1.0.0",
        });
      },
    }));

    const created = await plagAdapter.createSubmission(
      { submission: sampleSubmission, mode: "external_sources" },
      env
    );
    plagAdapter._clearReportCacheForTests();
    assert.equal(await plagAdapter.getReport(created.providerReportId), null);

    const detailed = payload.buildPlagiarismDetailedReport({
      row: {
        _id: "507f1f77bcf86cd7994390bb",
        status: "completed",
        similarityPercent: created.similarityPercent,
        provider: "sapling",
        mode: "external_sources",
        matchedSources: created.matchedSources,
        highlightedPassages: created.highlightedPassages,
        reportEvidence: created.report,
        providerMeta: created.providerMeta,
      },
      evidence: created.report,
      context: {
        submissionText: "",
        assignmentTitle: "Lab",
        student: { name: "Bob" },
        originalFileName: "lab.txt",
      },
      fromCache: false,
    });

    assert.equal(detailed.matchedSources[0].url, "https://en.wikipedia.org/wiki/Photosynthesis");
    assert.ok(detailed.highlightedPassages[0].start != null);
    assert.ok(detailed.limitations.some((line) => /web-source similarity/i.test(line)));
    assert.doesNotMatch(JSON.stringify(detailed), /no longer available in cache/i);
  });

  it("legacy rows without reportEvidence show clear limitation, not cache errors", () => {
    const detailed = payload.buildAiDetailedReport({
      row: {
        _id: "507f1f77bcf86cd7994390cc",
        status: "completed",
        aiProbability: 72,
        provider: "sapling",
        reportEvidence: null,
        providerMeta: {},
      },
      evidence: {},
      context: {
        submissionText: "Only answer text remains.",
        assignmentTitle: "Legacy Essay",
        student: { name: "Cara" },
        originalFileName: "",
      },
      fromCache: false,
    });
    assert.equal(detailed.summary.aiProbability, 72);
    assert.equal(detailed.evidence.segments.length, 0);
    assert.ok(
      detailed.limitations.some((line) => /Re-run AI Detection/i.test(line))
    );
    assert.doesNotMatch(JSON.stringify(detailed), /no longer available in cache/i);
  });
});

describe("AI getReport ownership + durable Mongo preference (HTTP mock)", () => {
  let server;
  let port;
  const teacherA = { _id: "507f1f77bcf86cd7994390a1", role: "teacher" };
  const teacherB = { _id: "507f1f77bcf86cd7994390a2", role: "teacher" };

  const ownedCheck = {
    _id: "507f1f77bcf86cd7994390d1",
    teacherId: teacherA._id,
    status: "completed",
    aiProbability: 80.16,
    reportAvailable: true,
    providerReportId: "sapling_aidetect_dead",
    providerMeta: {
      verdict: "ai",
      hostedReport: {
        id: "rpt_owned",
        url: "https://sapling.ai/report/owned-mock",
        shared_at: null,
        expires_at: null,
      },
    },
    reportEvidence: {
      score: 0.8016,
      verdict: "ai",
      text: "Hello durable world.",
      segments: [{ start: 0, end: 5, score: 0.9 }],
      sentence_scores: [{ sentence: "Hello", start: 0, end: 5, score: 0.9 }],
      hostedReport: {
        id: "rpt_owned",
        url: "https://sapling.ai/report/owned-mock",
        shared_at: null,
        expires_at: null,
      },
    },
    toObject() {
      return { ...this };
    },
  };

  beforeEach(async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = req.headers["x-user-id"]
        ? {
            _id: req.headers["x-user-id"],
            role: req.headers["x-user-role"] || "teacher",
          }
        : null;
      next();
    });

    const {
      buildAiDetailedReport,
      asEvidenceObject,
    } = require("../utils/detectionReportPayload");

    // Mirror the durable Mongo-first controller contract (no live adapter cache).
    app.get("/api/ai-detection/checks/:id/report", async (req, res) => {
      const id = String(req.params.id || "");
      if (id !== String(ownedCheck._id)) {
        return res.status(404).json({
          success: false,
          code: "CHECK_NOT_FOUND",
          message: "AI detection check not found.",
        });
      }
      if (
        req.user?.role !== "admin" &&
        String(req.user?._id) !== String(ownedCheck.teacherId)
      ) {
        return res.status(404).json({
          success: false,
          code: "CHECK_NOT_FOUND",
          message: "AI detection check not found.",
        });
      }

      // Simulate expired cache by never reading an in-memory store.
      const evidence = asEvidenceObject(ownedCheck.reportEvidence);
      const detailed = buildAiDetailedReport({
        row: ownedCheck,
        evidence: evidence || {},
        context: {
          submissionText: "",
          assignmentTitle: "Owned Essay",
          student: { name: "Ada" },
          originalFileName: "essay.txt",
        },
        fromCache: false,
      });
      return res.json({ success: true, checkId: ownedCheck._id, report: detailed });
    });

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = server.address().port;
  });

  afterEach(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  function request(user) {
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port,
          path: `/api/ai-detection/checks/${ownedCheck._id}/report`,
          method: "GET",
          headers: {
            "x-user-id": user._id,
            "x-user-role": user.role,
          },
        },
        (res) => {
          let raw = "";
          res.on("data", (chunk) => {
            raw += chunk;
          });
          res.on("end", () => {
            resolve({
              status: res.statusCode,
              body: raw ? JSON.parse(raw) : null,
            });
          });
        }
      );
      req.on("error", reject);
      req.end();
    });
  }

  it("owner receives persisted AI highlights without cache", async () => {
    const res = await request(teacherA);
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.report.summary.verdict, "ai");
    assert.equal(res.body.report.evidence.segments.length, 1);
    assert.equal(
      res.body.report.openUrl,
      "https://sapling.ai/report/owned-mock"
    );
    assert.doesNotMatch(JSON.stringify(res.body), /no longer available in cache/i);
  });

  it("other teacher cannot access the report", async () => {
    const res = await request(teacherB);
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.code, "CHECK_NOT_FOUND");
    assert.equal(res.body.report?.openUrl, undefined);
  });
});
