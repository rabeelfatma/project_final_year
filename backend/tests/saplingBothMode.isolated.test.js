/**
 * Sapling Both-mode Content Check verification (isolated).
 * - In-memory check stores (no production DB)
 * - Synthetic student solution only (no production files)
 * - Mocked Sapling HTTP (no live network in this file)
 * Secrets and personal data are never logged.
 */
const { describe, it, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const root = path.join(__dirname, "..");
const evidencePath = path.join(
  __dirname,
  "artifacts",
  "sapling-both-mode-evidence.json"
);

const TEACHER_ID = "507f1f77bcf86cd7994390aa";
const OTHER_TEACHER_ID = "507f1f77bcf86cd7994390ff";
const STUDENT_ID = "507f1f77bcf86cd7994390bb";
const ASSIGNMENT_ID = "507f1f77bcf86cd7994390cc";
const SUBMISSION_ID = "507f1f77bcf86cd799439011";
const QUESTION_FILE_SUB_ID = "507f1f77bcf86cd799439099";

const STUDENT_FILE = "uploads/submissions/synthetic-student-essay.txt";
const QUESTION_FILE = "uploads/assignments/teacher-question.pdf";

function makeStoreModel(label) {
  let store = [];
  function Model(doc) {
    Object.assign(this, doc);
    this._id = doc._id || `${label}_${store.length + 1}`;
    this.toObject = () => ({ ...this });
    this.save = async () => {
      const idx = store.findIndex((row) => String(row._id) === String(this._id));
      if (idx >= 0) store[idx] = { ...this };
      else store.push({ ...this });
      return this;
    };
  }
  Model.create = async (doc) => {
    const row = new Model(doc);
    await row.save();
    return row;
  };
  Model.find = (filter = {}) => {
    let rows = store.filter((row) => matchFilter(row, filter));
    const query = {
      sort() {
        return query;
      },
      limit() {
        return query;
      },
      populate() {
        return query;
      },
      lean: async () => rows.map((row) => ({ ...row })),
      then: (resolve, reject) =>
        Promise.resolve(rows.map((row) => ({ ...row }))).then(resolve, reject),
    };
    return query;
  };
  Model.findOne = async (filter = {}) => {
    const row = store.find((item) => matchFilter(item, filter));
    return row ? new Model({ ...row }) : null;
  };
  Model.deleteMany = async () => {
    const n = store.length;
    store = [];
    return { deletedCount: n };
  };
  Model._dump = () => store.map((row) => ({ ...row }));
  Model._reset = () => {
    store = [];
  };
  return Model;
}

function matchFilter(row, filter) {
  if (filter.teacherId && String(row.teacherId) !== String(filter.teacherId)) {
    return false;
  }
  if (filter.teacher && String(row.teacher) !== String(filter.teacher)) {
    return false;
  }
  if (filter._id) {
    if (filter._id.$in) {
      if (!filter._id.$in.map(String).includes(String(row._id))) return false;
    } else if (String(row._id) !== String(filter._id)) return false;
  }
  if (filter.submission && String(row.submission) !== String(filter.submission)) {
    return false;
  }
  if (filter.assignment && String(row.assignment) !== String(filter.assignment)) {
    return false;
  }
  return true;
}

function writeEvidence(payload) {
  fs.mkdirSync(path.dirname(evidencePath), { recursive: true });
  const sanitized = JSON.parse(
    JSON.stringify(payload, (key, value) => {
      if (/key|secret|authorization|password|token/i.test(String(key))) {
        return "[redacted]";
      }
      if (typeof value === "string" && /Bearer\s+\S+/i.test(value)) {
        return value.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
      }
      return value;
    })
  );
  fs.writeFileSync(evidencePath, JSON.stringify(sanitized, null, 2));
}

function loadFresh(rel) {
  const abs = require.resolve(path.join(root, rel));
  delete require.cache[abs];
  return require(abs);
}

describe("Sapling Both-mode Content Check (isolated integration)", () => {
  let originalFetch;
  let AiDetectionCheck;
  let SimilarityCheck;
  let fetchCalls;
  let failPlagiarismOnce;

  const env = {
    AI_DETECTION_PROVIDER: "sapling",
    PLAGIARISM_PROVIDER: "sapling",
    SAPLING_API_KEY: "test-isolated-key-not-real",
  };

  const studentSubmission = {
    _id: SUBMISSION_ID,
    teacherId: TEACHER_ID,
    student: { _id: STUDENT_ID, name: "Test Student" },
    assignment: { _id: ASSIGNMENT_ID, title: "Isolated Lab", points: 20 },
    originalFileName: "synthetic-student-essay.txt",
    file: STUDENT_FILE,
    fileMimeType: "text/plain",
    fileSize: 1800,
    isAssignmentMaterial: false,
  };

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    fetchCalls = [];
    failPlagiarismOnce = false;

    AiDetectionCheck = makeStoreModel("ai");
    SimilarityCheck = makeStoreModel("plag");

    const Assignment = {
      findOne: (filter = {}) => {
        const doc =
          filter._id &&
          String(filter._id) === ASSIGNMENT_ID &&
          (!filter.teacher || String(filter.teacher) === TEACHER_ID)
            ? {
                _id: ASSIGNMENT_ID,
                title: "Isolated Lab",
                teacher: TEACHER_ID,
                file: QUESTION_FILE,
                originalFileName: "teacher-question.pdf",
              }
            : null;
        const query = {
          select() {
            return query;
          },
          lean: async () => doc,
          then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject),
        };
        return query;
      },
    };

    const Submission = {
      find: (filter = {}) => {
        const ids = (filter._id && filter._id.$in) || [];
        const rows = [studentSubmission].filter((row) => {
          if (ids.length && !ids.map(String).includes(String(row._id))) {
            return false;
          }
          if (
            filter.teacherId &&
            String(row.teacherId) !== String(filter.teacherId)
          ) {
            return false;
          }
          if (
            filter.assignment &&
            String(row.assignment._id) !== String(filter.assignment)
          ) {
            return false;
          }
          return true;
        });
        return {
          populate() {
            return this;
          },
          then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
        };
      },
    };

    const storedFiles = {
      readBuffer: mock.fn(async (stored) => {
        assert.notEqual(stored, QUESTION_FILE);
        assert.equal(stored, STUDENT_FILE);
        return Buffer.from(
          "Photosynthesis is a system of biological processes by which photosynthetic organisms convert light energy into chemical energy for metabolism studies in coastal stations."
        );
      }),
      getByteLength: mock.fn(async (stored) => {
        assert.notEqual(stored, QUESTION_FILE);
        return 1800;
      }),
    };

    // Inject stubs into require cache.
    const stubs = {
      [require.resolve("../models/AiDetectionCheck")]: AiDetectionCheck,
      [require.resolve("../models/SimilarityCheck")]: SimilarityCheck,
      [require.resolve("../models/Assignment")]: Assignment,
      [require.resolve("../models/Submission")]: Submission,
      [require.resolve("../utils/storedFiles")]: storedFiles,
    };
    for (const [abs, exports] of Object.entries(stubs)) {
      require.cache[abs] = {
        id: abs,
        filename: abs,
        loaded: true,
        exports,
      };
    }

    for (const rel of [
      "services/sapling/client.js",
      "services/sapling/submissionFile.js",
      "services/aiDetection/saplingAdapter.js",
      "services/plagiarism/saplingAdapter.js",
      "services/aiDetectionProvider.js",
      "services/plagiarismProvider.js",
      "controllers/aiDetectionController.js",
      "controllers/plagiarismController.js",
    ]) {
      try {
        delete require.cache[require.resolve(path.join(root, rel))];
      } catch {
        /* ignore */
      }
    }

    globalThis.fetch = mock.fn(async (url) => {
      const pathName = String(url);
      fetchCalls.push({ path: pathName.replace(/^https?:\/\/[^/]+/, "") });
      if (pathName.includes("/file-plagiarism") && failPlagiarismOnce) {
        failPlagiarismOnce = false;
        return {
          ok: false,
          status: 502,
          async text() {
            return JSON.stringify({
              code: "upstream_error",
              msg: "Temporary upstream failure",
            });
          },
        };
      }
      if (pathName.includes("/file-aidetect")) {
        return {
          ok: true,
          status: 200,
          async text() {
            return JSON.stringify({
              score: 0.72,
              ai_fraction: 0.9,
              verdict: "ai",
              low_confidence: false,
              version: "20261202",
              sentence_scores: [],
              segments: [],
            });
          },
        };
      }
      if (pathName.includes("/file-plagiarism")) {
        return {
          ok: true,
          status: 200,
          async text() {
            return JSON.stringify({
              plagiarism_detected: true,
              similarity: 0.41,
              sources: [
                {
                  index: 0,
                  url: "https://example.test/photosynthesis",
                  title: "Example Source",
                  domain: "example.test",
                  verified: "page",
                  matched_words: 12,
                  matched_fraction: 0.41,
                  spans: [
                    {
                      start: 0,
                      end: 40,
                      text: "system of biological processes",
                      match_type: "exact",
                      similarity: 1,
                      source_excerpt: "system of biological processes",
                    },
                  ],
                },
              ],
              version: "1.0.0",
            });
          },
        };
      }
      return {
        ok: false,
        status: 404,
        async text() {
          return JSON.stringify({ msg: "unknown endpoint" });
        },
      };
    });

    // Ensure adapters see the test env for this process.
    process.env.AI_DETECTION_PROVIDER = env.AI_DETECTION_PROVIDER;
    process.env.PLAGIARISM_PROVIDER = env.PLAGIARISM_PROVIDER;
    process.env.SAPLING_API_KEY = env.SAPLING_API_KEY;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.AI_DETECTION_PROVIDER;
    delete process.env.PLAGIARISM_PROVIDER;
    delete process.env.SAPLING_API_KEY;
    for (const rel of [
      "models/AiDetectionCheck.js",
      "models/SimilarityCheck.js",
      "models/Assignment.js",
      "models/Submission.js",
      "utils/storedFiles.js",
      "services/sapling/client.js",
      "services/sapling/submissionFile.js",
      "services/aiDetection/saplingAdapter.js",
      "services/plagiarism/saplingAdapter.js",
      "services/aiDetectionProvider.js",
      "services/plagiarismProvider.js",
      "controllers/aiDetectionController.js",
      "controllers/plagiarismController.js",
    ]) {
      try {
        delete require.cache[require.resolve(path.join(root, rel))];
      } catch {
        /* ignore */
      }
    }
  });

  function mockRes() {
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };
    return res;
  }

  async function runBothMode({ runId = "run_both_isolated_1", failPlag = false } = {}) {
    failPlagiarismOnce = failPlag;
    const teacher = { _id: TEACHER_ID, role: "teacher" };
    const plagCtrl = loadFresh("controllers/plagiarismController.js");
    const aiCtrl = loadFresh("controllers/aiDetectionController.js");

    const plagReq = {
      user: teacher,
      body: {
        assignmentId: ASSIGNMENT_ID,
        submissionIds: [SUBMISSION_ID],
        mode: "external_sources",
        checkKind: "both",
        runId,
      },
    };
    const plagRes = mockRes();
    await plagCtrl.createChecks(plagReq, plagRes);

    const aiReq = {
      user: teacher,
      body: {
        assignmentId: ASSIGNMENT_ID,
        submissionIds: [SUBMISSION_ID],
        checkKind: "both",
        runId,
      },
    };
    const aiRes = mockRes();
    await aiCtrl.createChecks(aiReq, aiRes);

    return { plagRes, aiRes };
  }

  it("Both mode: Teacher selects Both → both providers get student solution only", async () => {
    const { plagRes, aiRes } = await runBothMode();

    assert.equal(plagRes.statusCode, 201);
    assert.equal(aiRes.statusCode, 201);
    assert.equal(plagRes.body.success, true);
    assert.equal(aiRes.body.success, true);

    const paths = fetchCalls.map((c) => c.path);
    assert.ok(paths.some((p) => p.endsWith("/file-plagiarism")));
    assert.ok(paths.some((p) => p.endsWith("/file-aidetect")));
    assert.equal(paths.length, 2);

    // Teacher question file never read / never sent.
    assert.ok(!JSON.stringify(fetchCalls).includes("teacher-question"));
    assert.ok(!JSON.stringify(fetchCalls).includes(QUESTION_FILE));

    const aiRow = aiRes.body.checks[0];
    const plagRow = plagRes.body.checks[0];
    assert.equal(aiRow.status, "completed");
    assert.equal(plagRow.status, "completed");
    assert.equal(aiRow.checkKind, "both");
    assert.equal(plagRow.checkKind, "both");
    assert.equal(aiRow.aiProbability, 72);
    assert.equal(plagRow.similarityPercent, 41);
    assert.ok(Array.isArray(plagRow.matchedSources));
    assert.equal(plagRow.matchedSources.length, 1);

    // Independent persistence
    assert.equal(AiDetectionCheck._dump().length, 1);
    assert.equal(SimilarityCheck._dump().length, 1);
    assert.notEqual(
      AiDetectionCheck._dump()[0]._id,
      SimilarityCheck._dump()[0]._id
    );

    writeEvidence({
      scenario: "both_mode_success",
      providerCalls: paths,
      ai: {
        status: aiRow.status,
        aiProbability: aiRow.aiProbability,
        checkKind: aiRow.checkKind,
        reportAvailable: aiRow.reportAvailable,
      },
      plagiarism: {
        status: plagRow.status,
        similarityPercent: plagRow.similarityPercent,
        sourceCount: plagRow.matchedSources.length,
        checkKind: plagRow.checkKind,
        reportAvailable: plagRow.reportAvailable,
      },
      questionFileSent: false,
      studentSolutionOnly: true,
    });
  });

  it("Detection History merge shows both independent results for same runId", async () => {
    const { plagRes, aiRes } = await runBothMode({ runId: "run_history_1" });
    const ai = aiRes.body.checks[0];
    const plag = plagRes.body.checks[0];

    // Mirror frontend mergeContentCheckHistory keying.
    const key = `run:${plag.runId}:${plag.submission}`;
    const merged = {
      id: key,
      runId: plag.runId,
      plagiarismCheckId: plag._id,
      aiDetectionCheckId: ai._id,
      checkType: "both",
      aiProbability: ai.aiProbability,
      similarityPercent: plag.similarityPercent,
      aiStatus: ai.status,
      plagiarismStatus: plag.status,
      status:
        ai.status === "completed" && plag.status === "completed"
          ? "completed"
          : "failed",
    };

    assert.equal(merged.checkType, "both");
    assert.equal(merged.aiProbability, 72);
    assert.equal(merged.similarityPercent, 41);
    assert.ok(merged.aiDetectionCheckId);
    assert.ok(merged.plagiarismCheckId);
    assert.notEqual(merged.aiDetectionCheckId, merged.plagiarismCheckId);
  });

  it("AI report exposes score/verdict; plagiarism report exposes similarity/sources", async () => {
    const { plagRes, aiRes } = await runBothMode({ runId: "run_reports_1" });
    // Reuse the same loaded modules so in-memory Sapling report caches remain.
    const aiProvider = require("../services/aiDetectionProvider");
    const plagProvider = require("../services/plagiarismProvider");

    const aiStored = AiDetectionCheck._dump()[0];
    const plagStored = SimilarityCheck._dump()[0];
    assert.ok(aiStored.providerReportId);
    assert.ok(plagStored.providerReportId);

    const aiReport = await aiProvider.getReport(aiStored.providerReportId);
    const plagReport = await plagProvider.getReport(plagStored.providerReportId);

    assert.equal(Number(aiReport.score), 0.72);
    assert.equal(aiReport.verdict, "ai");
    assert.equal(aiRes.body.checks[0].aiProbability, 72);
    assert.equal(Number(plagReport.similarity), 0.41);
    assert.equal(plagReport.sources.length, 1);
    assert.equal(plagReport.sources[0].url, "https://example.test/photosynthesis");
    assert.equal(plagRes.body.checks[0].similarityPercent, 41);
    assert.equal(plagRes.body.checks[0].matchedSources.length, 1);
  });

  it("partial failure: plagiarism fails, AI still persists; retry plag-only does not duplicate AI", async () => {
    const first = await runBothMode({ runId: "run_partial_1", failPlag: true });
    assert.equal(first.aiRes.statusCode, 201);
    assert.equal(first.aiRes.body.checks[0].status, "completed");
    assert.equal(first.aiRes.body.checks[0].aiProbability, 72);
    // Plagiarism create records a failed row (provider threw).
    assert.equal(first.plagRes.statusCode, 201);
    assert.equal(first.plagRes.body.checks[0].status, "failed");
    assert.equal(first.plagRes.body.checks[0].similarityPercent, null);

    const aiCountAfterPartial = AiDetectionCheck._dump().length;
    assert.equal(aiCountAfterPartial, 1);
    assert.equal(SimilarityCheck._dump().length, 1);

    // Retry plagiarism-only (Teacher selects Plagiarism Check, not Both).
    const plagCtrl = loadFresh("controllers/plagiarismController.js");
    const retryRes = mockRes();
    await plagCtrl.createChecks(
      {
        user: { _id: TEACHER_ID, role: "teacher" },
        body: {
          assignmentId: ASSIGNMENT_ID,
          submissionIds: [SUBMISSION_ID],
          mode: "external_sources",
          checkKind: "plagiarism",
          runId: "run_partial_1_retry",
        },
      },
      retryRes
    );

    assert.equal(retryRes.statusCode, 201);
    assert.equal(retryRes.body.checks[0].status, "completed");
    assert.equal(retryRes.body.checks[0].similarityPercent, 41);
    // AI rows unchanged (no duplicate successful AI result).
    assert.equal(AiDetectionCheck._dump().length, aiCountAfterPartial);
    assert.equal(SimilarityCheck._dump().length, 2);

    writeEvidence({
      scenario: "partial_failure_then_plagiarism_retry",
      aiRows: AiDetectionCheck._dump().length,
      plagiarismRows: SimilarityCheck._dump().length,
      aiUnchangedAfterRetry: true,
      successfulAiProbability: 72,
      retriedSimilarityPercent: 41,
    });
  });

  it("ownership: other teacher cannot create checks on foreign assignment/submission", async () => {
    const plagCtrl = loadFresh("controllers/plagiarismController.js");
    const res = mockRes();
    await plagCtrl.createChecks(
      {
        user: { _id: OTHER_TEACHER_ID, role: "teacher" },
        body: {
          assignmentId: ASSIGNMENT_ID,
          submissionIds: [SUBMISSION_ID],
          mode: "external_sources",
          checkKind: "both",
          runId: "run_foreign",
        },
      },
      res
    );
    assert.ok(res.statusCode === 404 || res.statusCode === 400);
    assert.equal(res.body.success, false);
    assert.equal(SimilarityCheck._dump().length, 0);
    assert.equal(fetchCalls.length, 0);
  });

  it("never treats teacher question file as a student solution", async () => {
    const adapter = loadFresh("services/aiDetection/saplingAdapter.js");
    await assert.rejects(
      () =>
        adapter.createSubmission(
          {
            submission: {
              _id: QUESTION_FILE_SUB_ID,
              file: QUESTION_FILE,
              originalFileName: "teacher-question.pdf",
              fileSize: 2048,
              isAssignmentMaterial: true,
            },
          },
          env
        ),
      (err) => err.code === "INVALID_FILE_ROLE"
    );
    assert.equal(fetchCalls.length, 0);
  });
});
