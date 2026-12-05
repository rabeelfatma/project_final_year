/**
 * Chapter 6 — Gemini assignment evaluation evidence (isolated mocks only).
 * No live Gemini provider calls. No production DB. Plagiarism/AI-detection out of scope.
 */
const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("module");
const path = require("path");
const fs = require("fs");

const geminiPath = path.resolve(__dirname, "../services/geminiService.js");
const teacherControllerPath = path.resolve(
  __dirname,
  "../controllers/teacherController.js"
);
const {
  redactSubmissionForStudent,
  canShowAiResult,
  hasAnyPublishedResult,
  applyAiPublication,
  hasValidAiScore,
} = require("../utils/publicationVisibility");

function clearGemini() {
  delete require.cache[geminiPath];
}

function loadWithMockGenerate(generateContentImpl) {
  clearGemini();
  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "@google/generative-ai") {
      return {
        GoogleGenerativeAI: class {
          getGenerativeModel() {
            return {
              generateContent: generateContentImpl,
            };
          }
        },
      };
    }
    return originalLoad(request, parent, isMain);
  };
  try {
    process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || "test-key-not-real";
    return {
      svc: require(geminiPath),
      restore() {
        Module._load = originalLoad;
        clearGemini();
      },
    };
  } catch (error) {
    Module._load = originalLoad;
    clearGemini();
    throw error;
  }
}

function loadWithFixedText(responseText) {
  return loadWithMockGenerate(async () => ({
    response: { text: async () => responseText },
  }));
}

afterEach(() => {
  clearGemini();
});

describe("CH6-GE unit: checkAssignment mocked Gemini", () => {
  it("GE-U1 valid submission text yields clamped score and feedback", async () => {
    const { svc, restore } = loadWithFixedText(
      JSON.stringify({
        score: 8,
        feedback: "Clear explanation.",
        strengths: ["Structure"],
        improvements: ["Add example"],
      })
    );
    try {
      const result = await svc.checkAssignment(
        "Unit tests verify individual units of code.",
        "Grade clarity and correctness out of 10.",
        10
      );
      assert.equal(result.score, 8);
      assert.match(result.feedback, /Clear explanation/i);
      assert.deepEqual(result.strengths, ["Structure"]);
      assert.deepEqual(result.improvements, ["Add example"]);
    } finally {
      restore();
    }
  });

  it("GE-U2 malformed / incomplete provider output is rejected", async () => {
    const { svc, restore } = loadWithFixedText("totally-not-json {{{");
    try {
      await assert.rejects(
        () => svc.checkAssignment("answer", "Grade carefully.", 10),
        /not valid JSON|AI request failed|invalid/i
      );
    } finally {
      restore();
    }
  });

  it("GE-U3 empty provider response is rejected", async () => {
    const { svc, restore } = loadWithFixedText("");
    try {
      await assert.rejects(
        () => svc.checkAssignment("answer", "Grade carefully.", 10),
        /not valid JSON|AI request failed/i
      );
    } finally {
      restore();
    }
  });

  it("GE-U4 provider failure does not invent a grade", async () => {
    // Non-transient error (no retry backoff) — still must not fabricate marks.
    const { svc, restore } = loadWithMockGenerate(async () => {
      throw new Error("Gemini upstream connection reset");
    });
    try {
      await assert.rejects(
        () => svc.checkAssignment("answer", "Grade carefully.", 10),
        /AI request failed|connection reset/i
      );
    } finally {
      restore();
    }
  });

  it("GE-U5 invalid total marks and missing instructions are rejected", async () => {
    const { svc, restore } = loadWithFixedText(
      '{"score": 5, "feedback": "x"}'
    );
    try {
      await assert.rejects(() => svc.checkAssignment("x", "ok", 0));
      await assert.rejects(() => svc.checkAssignment("x", "ok", -3));
      await assert.rejects(() => svc.checkAssignment("x", "", 10));
      await assert.rejects(() => svc.checkAssignment("x", "   ", 10));
    } finally {
      restore();
    }
  });

  it("GE-U6 score is clamped to configured assignment maximum", async () => {
    const { svc, restore } = loadWithFixedText(
      '{"score": 50, "feedback": "too high", "strengths": [], "improvements": []}'
    );
    try {
      const result = await svc.checkAssignment("body", "Grade out of 20.", 20);
      assert.equal(result.score, 20);
    } finally {
      restore();
    }
  });

  it("GE-U7 missing feedback defaults; missing score rejects", async () => {
    const ok = loadWithFixedText('{"score": 4, "strengths": ["a"], "improvements": []}');
    try {
      const result = await ok.svc.checkAssignment("body", "Grade out of 10.", 10);
      assert.equal(result.score, 4);
      assert.match(result.feedback, /AI evaluation completed/i);
    } finally {
      ok.restore();
    }

    const bad = loadWithFixedText('{"feedback": "no numeric score"}');
    try {
      await assert.rejects(
        () => bad.svc.checkAssignment("body", "Grade carefully.", 10),
        /invalid score/i
      );
    } finally {
      bad.restore();
    }
  });
});

describe("CH6-GE visibility: unpublished vs published AI grades", () => {
  it("GE-V1 AI_GRADED without publish hides score from students", () => {
    const submission = {
      status: "AI_GRADED",
      aiScore: 16,
      aiFeedback: "Solid answer",
      aiStrengths: ["Clear"],
      aiImprovements: ["Example"],
      aiPublished: false,
      teacherMarksPublished: false,
      teacherFeedbackPublished: false,
      marks: null,
      feedback: "",
      totalMarks: 20,
    };
    assert.equal(canShowAiResult(submission), false);
    assert.equal(hasAnyPublishedResult(submission), false);
    const redacted = redactSubmissionForStudent(submission);
    assert.equal(redacted.aiScore, null);
    assert.equal(redacted.aiFeedback, "");
    assert.deepEqual(redacted.aiStrengths, []);
    assert.equal(redacted.resultStatus, "PENDING");
  });

  it("GE-V2 after AI publication student can see own AI result", () => {
    const submission = {
      status: "AI_GRADED",
      aiScore: 16,
      aiFeedback: "Solid answer",
      aiStrengths: ["Clear"],
      aiImprovements: ["Example"],
      aiPublished: false,
      teacherMarksPublished: false,
      teacherFeedbackPublished: false,
      marks: null,
      feedback: "",
      totalMarks: 20,
    };
    applyAiPublication(submission);
    assert.equal(submission.status, "PUBLISHED");
    assert.equal(submission.aiPublished, true);
    assert.equal(canShowAiResult(submission), true);
    assert.equal(hasValidAiScore(submission), true);
    const redacted = redactSubmissionForStudent(submission);
    assert.equal(redacted.aiScore, 16);
    assert.match(redacted.aiFeedback, /Solid/i);
    assert.deepEqual(redacted.aiStrengths, ["Clear"]);
    assert.equal(redacted.resultStatus, "PUBLISHED");
    // Teacher marks remain unpublished / null
    assert.equal(redacted.marks, null);
  });

  it("GE-V3 failed evaluation without aiScore cannot be treated as publishable", () => {
    const failed = {
      status: "submitted",
      aiScore: null,
      aiFeedback: "No AI feedback available yet",
      aiPublished: false,
      marks: null,
      feedback: "",
    };
    assert.equal(hasValidAiScore(failed), false);
    assert.equal(canShowAiResult(failed), false);
    assert.equal(hasAnyPublishedResult(failed), false);
  });
});

describe("CH6-GE integration contracts: teacher evaluate + review (mocked)", () => {
  it("GE-I1 evaluateWithGemini reverts AI_PROCESSING and does not AI_GRADE on Gemini failure", async () => {
    const teacherId = "teacher-ge-1";
    const submission = {
      _id: "sub-ge-1",
      teacherId,
      student: "student-ge-1",
      file: "uploads/submissions/ge1.txt",
      answerText: "Synthetic short answer for evaluation.",
      status: "submitted",
      aiScore: null,
      aiFeedback: "",
      aiStrengths: [],
      aiImprovements: [],
      totalMarks: null,
      save: async function save() {
        return this;
      },
      assignment: {
        _id: "asg-ge-1",
        title: "Synthetic GE Assignment",
        description: "Explain unit testing briefly.",
        points: 10,
      },
    };

    delete require.cache[teacherControllerPath];
    const originalLoad = Module._load;
    // answerText alone is enough; storedFiles.exists → false so materialize is skipped.
    Module._load = function (request, parent, isMain) {
      const normalized = String(request).replace(/\\/g, "/");
      if (
        normalized.endsWith("services/geminiService") ||
        normalized === "../services/geminiService"
      ) {
        return {
          checkAssignment: async () => {
            throw new Error("Gemini upstream connection reset");
          },
        };
      }
      if (
        normalized.endsWith("models/Submission") ||
        normalized === "../models/Submission"
      ) {
        return {
          findOne: (query) => {
            const match =
              String(query._id) === String(submission._id) &&
              String(query.teacherId) === String(teacherId);
            const doc = match ? submission : null;
            const chain = {
              populate: async () => doc,
            };
            // Support await Submission.findOne(...) without populate in catch block
            chain.then = (resolve, reject) =>
              Promise.resolve(doc).then(resolve, reject);
            return chain;
          },
        };
      }
      if (
        normalized.endsWith("services/plagiarismService") ||
        normalized === "../services/plagiarismService"
      ) {
        return { extractText: async () => "" };
      }
      if (
        normalized.endsWith("utils/storedFiles") ||
        normalized === "../utils/storedFiles"
      ) {
        return {
          exists: async () => false,
          materialize: async () => null,
        };
      }
      if (
        normalized.endsWith("controllers/notificationController") ||
        normalized === "./notificationController" ||
        normalized.endsWith("/notificationController")
      ) {
        return { create: async () => ({}) };
      }
      return originalLoad(request, parent, isMain);
    };

    try {
      const controller = require(teacherControllerPath);
      const req = {
        user: { _id: teacherId },
        body: {
          submissionIds: [submission._id],
          teacherInstructions: "Grade clarity out of maximum marks.",
        },
        files: [],
      };
      let body = null;
      const res = {
        status() {
          return this;
        },
        json(payload) {
          body = payload;
          return this;
        },
      };

      await controller.evaluateWithGemini(req, res);

      assert.equal(body?.success, true);
      assert.equal(body?.results?.[0]?.status, "Failed");
      // Failure must not leave a publishable AI grade.
      assert.notEqual(submission.status, "AI_GRADED");
      assert.notEqual(submission.status, "PUBLISHED");
      assert.equal(submission.aiScore, null);
      assert.equal(
        ["submitted", "AI_PROCESSING"].includes(submission.status) ||
          submission.status === "submitted",
        true
      );
      assert.equal(submission.status, "submitted");
    } finally {
      Module._load = originalLoad;
      delete require.cache[teacherControllerPath];
    }
  });

  it("GE-I2 missing submission and missing max marks are rejected without grading", async () => {
    const teacherId = "teacher-ge-2";
    const noMarks = {
      _id: "sub-ge-nomarks",
      teacherId,
      student: "student-ge-2",
      file: "uploads/submissions/x.txt",
      answerText: "text",
      status: "submitted",
      aiScore: null,
      save: async function save() {
        return this;
      },
      assignment: { title: "No points", points: 0 },
    };

    delete require.cache[teacherControllerPath];
    const originalLoad = Module._load;
    let geminiCalled = false;
    Module._load = function (request, parent, isMain) {
      const normalized = String(request).replace(/\\/g, "/");
      if (
        normalized.endsWith("services/geminiService") ||
        normalized === "../services/geminiService"
      ) {
        return {
          checkAssignment: async () => {
            geminiCalled = true;
            return { score: 1, feedback: "should not run" };
          },
        };
      }
      if (
        normalized.endsWith("models/Submission") ||
        normalized === "../models/Submission"
      ) {
        return {
          findOne: (query) => {
            let doc = null;
            if (String(query._id) === "missing-id") doc = null;
            else if (String(query._id) === noMarks._id) doc = noMarks;
            const chain = {
              populate: async () => doc,
            };
            chain.then = (resolve, reject) =>
              Promise.resolve(doc).then(resolve, reject);
            return chain;
          },
        };
      }
      if (
        normalized.endsWith("utils/storedFiles") ||
        normalized === "../utils/storedFiles"
      ) {
        return { exists: async () => true, materialize: async () => null };
      }
      if (
        normalized.endsWith("services/plagiarismService") ||
        normalized === "../services/plagiarismService"
      ) {
        return { extractText: async () => "x" };
      }
      if (
        normalized.endsWith("controllers/notificationController") ||
        normalized === "./notificationController" ||
        normalized.endsWith("/notificationController")
      ) {
        return { create: async () => ({}) };
      }
      return originalLoad(request, parent, isMain);
    };

    try {
      const controller = require(teacherControllerPath);
      const resOf = () => {
        let body = null;
        return {
          body: () => body,
          status() {
            return this;
          },
          json(payload) {
            body = payload;
            return this;
          },
        };
      };

      const missingRes = resOf();
      await controller.evaluateWithGemini(
        {
          user: { _id: teacherId },
          body: {
            submissionIds: ["missing-id"],
            teacherInstructions: "Grade carefully.",
          },
          files: [],
        },
        missingRes
      );
      assert.equal(missingRes.body()?.results?.[0]?.status, "Failed");
      assert.match(
        String(missingRes.body()?.results?.[0]?.error || ""),
        /not found/i
      );

      const marksRes = resOf();
      await controller.evaluateWithGemini(
        {
          user: { _id: teacherId },
          body: {
            submissionIds: [noMarks._id],
            teacherInstructions: "Grade carefully.",
          },
          files: [],
        },
        marksRes
      );
      assert.equal(marksRes.body()?.results?.[0]?.status, "Failed");
      assert.match(
        String(marksRes.body()?.results?.[0]?.error || ""),
        /maximum marks|no valid maximum/i
      );
      assert.equal(geminiCalled, false);
      assert.equal(noMarks.aiScore, null);
      assert.notEqual(noMarks.status, "AI_GRADED");
    } finally {
      Module._load = originalLoad;
      delete require.cache[teacherControllerPath];
    }
  });

  it("GE-I3 teacher review payload retains AI evaluation fields after success", async () => {
    const teacherId = "teacher-ge-3";
    const submission = {
      _id: "sub-ge-review",
      teacherId,
      student: "student-ge-3",
      file: "uploads/submissions/review.txt",
      originalFileName: "answer.txt",
      answerText: "Synthetic reviewed answer.",
      status: "AI_GRADED",
      aiScore: 7,
      aiFeedback: "Good coverage.",
      aiStrengths: ["Coverage"],
      aiImprovements: ["Cite sources"],
      marks: null,
      feedback: "",
      totalMarks: 10,
      assignment: { title: "Review GE", points: 10 },
    };

    delete require.cache[teacherControllerPath];
    const originalLoad = Module._load;
    Module._load = function (request, parent, isMain) {
      const normalized = String(request).replace(/\\/g, "/");
      if (
        normalized.endsWith("models/Submission") ||
        normalized === "../models/Submission"
      ) {
        return {
          findOne: (query) => {
            const match =
              String(query._id) === submission._id &&
              String(query.teacherId) === teacherId;
            const doc = match ? submission : null;
            return {
              populate: async () => doc,
            };
          },
        };
      }
      if (
        normalized.endsWith("utils/storedFiles") ||
        normalized === "../utils/storedFiles"
      ) {
        return {
          materialize: async () => ({
            path: null,
            cleanup: async () => {},
          }),
        };
      }
      if (
        normalized.endsWith("services/plagiarismService") ||
        normalized === "../services/plagiarismService"
      ) {
        return { extractText: async () => "" };
      }
      return originalLoad(request, parent, isMain);
    };

    try {
      const controller = require(teacherControllerPath);
      let body = null;
      const res = {
        status() {
          return this;
        },
        json(payload) {
          body = payload;
          return this;
        },
      };
      await controller.getSubmissionContent(
        { user: { _id: teacherId }, params: { id: submission._id } },
        res
      );
      assert.equal(body.success, true);
      assert.equal(body.aiScore, 7);
      assert.match(String(body.aiFeedback), /Good coverage/i);
      assert.deepEqual(body.aiStrengths, ["Coverage"]);
      assert.equal(body.status, "AI_GRADED");
      assert.equal(body.totalMarks, 10);
    } finally {
      Module._load = originalLoad;
      delete require.cache[teacherControllerPath];
    }
  });

  it("GE-I4 evaluateWithGemini source never auto-publishes grades", () => {
    const src = fs.readFileSync(teacherControllerPath, "utf8");
    const start = src.indexOf("exports.evaluateWithGemini");
    const end = src.indexOf("exports.evaluateAssignment", start);
    const body = src.slice(start, end > start ? end : start + 20000);
    assert.match(body, /status\s*=\s*"AI_GRADED"/);
    assert.doesNotMatch(body, /status\s*=\s*"PUBLISHED"/);
    assert.match(body, /Feedback will appear after your teacher publishes/);
  });
});
