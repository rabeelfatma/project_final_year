/**
 * Isolated Sapling AI Detection + Plagiarism adapter tests.
 * Mocks fetch + file reads. No production DB. No live network.
 */
const { describe, it, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const root = path.join(__dirname, "..");

function loadFresh(relPath) {
  const abs = require.resolve(path.join(root, relPath));
  delete require.cache[abs];
  return require(abs);
}

describe("Sapling adapters (isolated mocks)", () => {
  let originalFetch;
  let storedFilesStub;
  let allowlistStub;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    storedFilesStub = {
      readBuffer: mock.fn(async () =>
        Buffer.from(
          "Photosynthesis is a system of biological processes by which photosynthetic organisms convert light energy into chemical energy for metabolism studies in coastal stations."
        )
      ),
      getByteLength: mock.fn(async () => 2048),
    };
    allowlistStub = {
      evaluateSaplingDetectionSubmission: mock.fn(async () => ({
        ok: true,
        extension: ".txt",
      })),
    };

    // Patch require cache for utils used by submissionFile.
    const storedPath = require.resolve("../utils/storedFiles");
    const allowPath = require.resolve("../utils/saplingDetectionAllowlist");
    require.cache[storedPath] = {
      id: storedPath,
      filename: storedPath,
      loaded: true,
      exports: storedFilesStub,
    };
    const realAllow = require("../utils/saplingDetectionAllowlist");
    require.cache[allowPath] = {
      id: allowPath,
      filename: allowPath,
      loaded: true,
      exports: {
        ...realAllow,
        evaluateSaplingDetectionSubmission:
          allowlistStub.evaluateSaplingDetectionSubmission,
      },
    };

    // Clear adapter modules so they pick up stubs.
    for (const rel of [
      "services/sapling/client.js",
      "services/sapling/submissionFile.js",
      "services/aiDetection/saplingAdapter.js",
      "services/plagiarism/saplingAdapter.js",
      "services/aiDetectionProvider.js",
      "services/plagiarismProvider.js",
    ]) {
      try {
        delete require.cache[require.resolve(path.join(root, rel))];
      } catch {
        /* ignore */
      }
    }
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    // Restore real modules
    for (const rel of [
      "utils/storedFiles.js",
      "utils/saplingDetectionAllowlist.js",
      "services/sapling/client.js",
      "services/sapling/submissionFile.js",
      "services/aiDetection/saplingAdapter.js",
      "services/plagiarism/saplingAdapter.js",
      "services/aiDetectionProvider.js",
      "services/plagiarismProvider.js",
    ]) {
      try {
        delete require.cache[require.resolve(path.join(root, rel))];
      } catch {
        /* ignore */
      }
    }
  });

  const sampleSubmission = {
    _id: "507f1f77bcf86cd799439011",
    file: "uploads/submissions/essay.txt",
    originalFileName: "essay.txt",
    fileMimeType: "text/plain",
    fileSize: 2048,
    isAssignmentMaterial: false,
  };

  const env = {
    AI_DETECTION_PROVIDER: "sapling",
    PLAGIARISM_PROVIDER: "sapling",
    SAPLING_API_KEY: "test-sapling-key-not-real-0001",
  };

  it("registers sapling in both provider registries", () => {
    const ai = loadFresh("services/aiDetectionProvider.js");
    const plag = loadFresh("services/plagiarismProvider.js");
    assert.equal(ai.resolveAdapter(env).id, "sapling");
    assert.equal(plag.resolveAdapter(env).id, "sapling");
    assert.equal(ai.isConfigured(env), true);
    assert.equal(plag.isConfigured(env), true);
    assert.equal(plag.readConfig(env).studentRepoEnabled, false);
  });

  it("AI createSubmission posts to /file-aidetect and maps score", async () => {
    const calls = [];
    globalThis.fetch = mock.fn(async (url, options) => {
      calls.push({ url: String(url), hasAuth: Boolean(options?.headers?.Authorization) });
      assert.match(String(url), /\/api\/v1\/file-aidetect$/);
      assert.ok(options.headers.Authorization.startsWith("Bearer "));
      // Key must not appear in the URL.
      assert.doesNotMatch(String(url), /test-sapling-key/);
      return {
        ok: true,
        status: 200,
        async text() {
          return JSON.stringify({
            score: 0.8016,
            ai_fraction: 1.0,
            verdict: "ai",
            segments: [{ start: 0, end: 40, score: 0.8 }],
            low_confidence: true,
            sentence_scores: [{ score: 0.8, sentence: "Hello.", start: 0, end: 6 }],
            version: "20261202",
          });
        },
      };
    });

    const adapter = loadFresh("services/aiDetection/saplingAdapter.js");
    adapter._clearReportCacheForTests();
    const result = await adapter.createSubmission(
      { submission: sampleSubmission },
      env
    );
    assert.equal(result.status, "completed");
    assert.equal(result.aiProbability, 80.16);
    assert.equal(result.reportAvailable, true);
    assert.ok(result.providerSubmissionId);
    assert.equal(calls.length, 1);
    assert.equal(storedFilesStub.readBuffer.mock.callCount(), 1);

    const status = await adapter.getSubmissionStatus(result.providerSubmissionId);
    assert.equal(status.aiProbability, 80.16);
  });

  it("AI request includes create_report: true and sanitizes hosted report.url", async () => {
    let capturedJsonParams = null;
    globalThis.fetch = mock.fn(async (_url, options) => {
      for (const [key, value] of options.body.entries()) {
        if (key === "jsonParams") {
          capturedJsonParams = JSON.parse(String(value));
        }
      }
      return {
        ok: true,
        status: 200,
        async text() {
          return JSON.stringify({
            score: 0.55,
            verdict: "mixed",
            report: {
              id: "rpt_mock_001",
              url: "https://sapling.ai/report/mock-hosted-001",
              shared_at: "2026-04-01T00:00:00Z",
              expires_at: "2026-05-01T00:00:00Z",
              extra_secret: "drop-me",
            },
          });
        },
      };
    });

    const adapter = loadFresh("services/aiDetection/saplingAdapter.js");
    adapter._clearReportCacheForTests();
    const result = await adapter.createSubmission(
      { submission: sampleSubmission },
      env
    );

    assert.deepEqual(capturedJsonParams, { create_report: true });
    assert.equal(capturedJsonParams.zero_retention, undefined);
    assert.deepEqual(result.report.hostedReport, {
      id: "rpt_mock_001",
      url: "https://sapling.ai/report/mock-hosted-001",
      shared_at: "2026-04-01T00:00:00Z",
      expires_at: "2026-05-01T00:00:00Z",
    });
    assert.equal(result.report.hostedReport.extra_secret, undefined);
    assert.deepEqual(result.providerMeta.hostedReport, result.report.hostedReport);
    assert.equal(result.providerMeta.reportSkipReason, null);
  });

  it("AI sanitizeHostedReport rejects non-https and null report; keeps report_skip_reason", async () => {
    const adapter = loadFresh("services/aiDetection/saplingAdapter.js");
    assert.equal(adapter.sanitizeHostedReport(null), null);
    assert.equal(
      adapter.sanitizeHostedReport({
        id: "x",
        url: "http://insecure.example/report",
      }),
      null
    );
    assert.equal(
      adapter.sanitizeHostedReport({ id: "x", url: "/relative/path" }),
      null
    );
    assert.equal(
      adapter.sanitizeHostedReport({ id: "only-id-no-url" }),
      null
    );

    const withSkip = adapter.sanitizeAiBody({
      score: 0.1,
      verdict: "human",
      report: null,
      report_skip_reason: "quota_exceeded",
    });
    assert.equal(withSkip.hostedReport, undefined);
    assert.equal(withSkip.report_skip_reason, "quota_exceeded");

    globalThis.fetch = mock.fn(async () => ({
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          score: 0.1,
          verdict: "human",
          report: null,
          report_skip_reason: "feature_disabled",
        });
      },
    }));
    adapter._clearReportCacheForTests();
    const result = await adapter.createSubmission(
      { submission: sampleSubmission },
      env
    );
    assert.equal(result.report.hostedReport, undefined);
    assert.equal(result.providerMeta.hostedReport, null);
    assert.equal(result.providerMeta.reportSkipReason, "feature_disabled");
  });

  it("Plagiarism createSubmission posts to /file-plagiarism and maps similarity/sources", async () => {
    globalThis.fetch = mock.fn(async (url) => {
      assert.match(String(url), /\/api\/v1\/file-plagiarism$/);
      return {
        ok: true,
        status: 200,
        async text() {
          return JSON.stringify({
            plagiarism_detected: true,
            similarity: 0.674,
            exact_similarity: 0.674,
            minor_changes_similarity: 0,
            sources: [
              {
                index: 0,
                url: "https://en.wikipedia.org/wiki/Photosynthesis",
                title: "Photosynthesis - Wikipedia",
                domain: "en.wikipedia.org",
                verified: "page",
                matched_words: 31,
                matched_fraction: 0.674,
                spans: [
                  {
                    start: 0,
                    end: 40,
                    text: "is a system of biological processes",
                    match_type: "exact",
                    similarity: 1.0,
                    source_excerpt: "is a system of biological processes",
                  },
                ],
              },
            ],
            version: "1.0.0",
          });
        },
      };
    });

    const adapter = loadFresh("services/plagiarism/saplingAdapter.js");
    adapter._clearReportCacheForTests();
    const result = await adapter.createSubmission(
      { submission: sampleSubmission, mode: "external_sources" },
      env
    );
    assert.equal(result.status, "completed");
    assert.equal(result.similarityPercent, 67.4);
    assert.equal(result.matchedSources.length, 1);
    assert.equal(
      result.matchedSources[0].url,
      "https://en.wikipedia.org/wiki/Photosynthesis"
    );
    assert.equal(result.matchedSources[0].domain, "en.wikipedia.org");
    assert.equal(result.matchedSources[0].percent, 67.4);
    assert.ok(result.highlightedPassages.length >= 1);
    assert.equal(
      result.highlightedPassages[0].text,
      "is a system of biological processes"
    );
    // create_report accepted (mock 200) but no report object → honest skip reason.
    assert.equal(result.report?.hostedReport, undefined);
    assert.equal(result.providerMeta?.hostedReport, null);
    assert.equal(result.providerMeta?.createReportRequested, true);
    assert.equal(result.providerMeta?.reportSkipReason, "no_hosted_report_in_response");
  });

  it("Plagiarism requests create_report:true then retries without it on 400", async () => {
    const capturedParams = [];
    globalThis.fetch = mock.fn(async (_url, options) => {
      let jsonParams = null;
      for (const [key, value] of options.body.entries()) {
        if (key === "jsonParams") {
          jsonParams = JSON.parse(String(value));
        }
      }
      capturedParams.push(jsonParams);
      if (jsonParams?.create_report === true) {
        return {
          ok: false,
          status: 400,
          async text() {
            return JSON.stringify({
              code: "INVALID_REQUEST",
              msg: 'Invalid argument: unknown jsonParams option "create_report".',
            });
          },
        };
      }
      return {
        ok: true,
        status: 200,
        async text() {
          return JSON.stringify({
            plagiarism_detected: false,
            similarity: 0.02,
            sources: [],
          });
        },
      };
    });
    const adapter = loadFresh("services/plagiarism/saplingAdapter.js");
    adapter._clearReportCacheForTests();
    const result = await adapter.createSubmission(
      { submission: sampleSubmission, mode: "external_sources" },
      env
    );
    assert.equal(capturedParams.length, 2);
    assert.equal(capturedParams[0].create_report, true);
    assert.equal(capturedParams[1].create_report, undefined);
    assert.equal(result.status, "completed");
    assert.equal(result.similarityPercent, 2);
    assert.equal(result.providerMeta.hostedReport, null);
    assert.equal(result.providerMeta.createReportAccepted, false);
    assert.match(String(result.providerMeta.reportSkipReason), /create_report_rejected/);
    assert.equal(result.providerMeta.hostedReportError.status, 400);
    assert.match(
      String(result.providerMeta.hostedReportError.message),
      /create_report/
    );
  });

  it("Plagiarism persists hostedReport when Sapling returns a genuine report URL", async () => {
    globalThis.fetch = mock.fn(async () => ({
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          plagiarism_detected: true,
          similarity: 0.5,
          sources: [],
          report: {
            id: "plag_rpt_1",
            url: "https://sapling.ai/report/plag_rpt_1",
            shared_at: "2026-04-01T00:00:00Z",
            expires_at: null,
            extra_secret: "omit-me",
          },
        });
      },
    }));
    const adapter = loadFresh("services/plagiarism/saplingAdapter.js");
    adapter._clearReportCacheForTests();
    const result = await adapter.createSubmission(
      { submission: sampleSubmission, mode: "external_sources" },
      env
    );
    assert.deepEqual(result.report.hostedReport, {
      id: "plag_rpt_1",
      url: "https://sapling.ai/report/plag_rpt_1",
      shared_at: "2026-04-01T00:00:00Z",
      expires_at: null,
    });
    assert.equal(result.report.hostedReport.extra_secret, undefined);
    assert.deepEqual(result.providerMeta.hostedReport, result.report.hostedReport);
    assert.equal(result.providerMeta.createReportAccepted, true);
  });

  it("rejects student_paper_repository for Sapling plagiarism", async () => {
    const adapter = loadFresh("services/plagiarism/saplingAdapter.js");
    await assert.rejects(
      () =>
        adapter.createSubmission(
          { submission: sampleSubmission, mode: "student_paper_repository" },
          env
        ),
      (err) => err.code === "MODE_NOT_SUPPORTED"
    );
  });

  it("never sends teacher question files", async () => {
    const adapter = loadFresh("services/aiDetection/saplingAdapter.js");
    await assert.rejects(
      () =>
        adapter.createSubmission(
          {
            submission: {
              ...sampleSubmission,
              isAssignmentMaterial: true,
            },
          },
          env
        ),
      (err) => err.code === "INVALID_FILE_ROLE"
    );
    assert.equal(globalThis.fetch?.mock?.callCount?.() ?? 0, 0);
  });

  it("maps Sapling HTTP errors without leaking the API key", async () => {
    globalThis.fetch = mock.fn(async () => ({
      ok: false,
      status: 401,
      async text() {
        return JSON.stringify({ code: "invalid_api_key", msg: "Unauthorized" });
      },
    }));
    const adapter = loadFresh("services/aiDetection/saplingAdapter.js");
    await assert.rejects(
      () => adapter.createSubmission({ submission: sampleSubmission }, env),
      (err) => {
        assert.equal(err.code, "INVALID_API_KEY");
        assert.doesNotMatch(err.message, /test-sapling-key/);
        return true;
      }
    );
  });
});
