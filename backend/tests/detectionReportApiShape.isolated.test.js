/**
 * Isolated verification of detailed GET-report shaped payloads.
 * No production DB. No network. Uses fixture Sapling-shaped evidence only.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const {
  buildAiDetailedReport,
  buildPlagiarismDetailedReport,
} = require(path.join(__dirname, "../utils/detectionReportPayload"));

const aiController = fs.readFileSync(
  path.join(__dirname, "../controllers/aiDetectionController.js"),
  "utf8"
);
const plagController = fs.readFileSync(
  path.join(__dirname, "../controllers/plagiarismController.js"),
  "utf8"
);

describe("detailed detection report API shape (isolated)", () => {
  it("controllers persist reportEvidence and build detailed report responses", () => {
    assert.match(aiController, /reportEvidence/);
    assert.match(aiController, /buildAiDetailedReport/);
    assert.match(aiController, /Durable Mongo evidence is the source of truth/);
    assert.match(aiController, /Never return "no longer available in cache"/);
    assert.match(aiController, /hostedReport: cached\.hostedReport/);
    assert.match(aiController, /ownershipFilter\(req\.user\)/);
    assert.match(plagController, /reportEvidence/);
    assert.match(plagController, /buildPlagiarismDetailedReport/);
    assert.match(plagController, /matchedSources/);
    assert.match(plagController, /highlightedPassages/);
    assert.match(plagController, /Never returns cache-expired errors/);
  });

  it("AI Teacher report route stays teacher/admin-only with ownership filter", () => {
    const routes = fs.readFileSync(
      path.join(__dirname, "../routes/aiDetectionRoutes.js"),
      "utf8"
    );
    assert.match(routes, /authorize\("teacher", "admin"\)/);
    assert.match(routes, /checks\/:id\/report/);
    assert.match(aiController, /never leak another teacher's report/i);
    assert.match(aiController, /Ownership-scoped lookup/);
    const studentRoutes = fs.readFileSync(
      path.join(__dirname, "../routes/studentRoutes.js"),
      "utf8"
    );
    // Student has submission-scoped *-report routes; not the teacher /api/ai-detection mount.
    assert.doesNotMatch(studentRoutes, /\/ai-detection\//);
    assert.match(studentRoutes, /ai-detection-report/);
    assert.doesNotMatch(studentRoutes, /openUrl/);
    assert.doesNotMatch(studentRoutes, /hostedReport/);
  });

  it("AI detailed report exposes verdict, segments and document text for highlighting", () => {
    const report = buildAiDetailedReport({
      row: {
        _id: "507f1f77bcf86cd799439011",
        status: "completed",
        aiProbability: 80.16,
        provider: "sapling",
        providerReportId: "sapling_aidetect_test",
        reportEvidence: { verdict: "ai" },
        providerMeta: { verdict: "ai", lowConfidence: true },
      },
      evidence: {
        score: 0.8016,
        ai_fraction: 1,
        verdict: "ai",
        text: "Hello world from Sapling detector.",
        segments: [{ start: 0, end: 5, score: 0.9 }],
        sentence_scores: [
          { sentence: "Hello", start: 0, end: 5, score: 0.9 },
        ],
        low_confidence: true,
        version: "20261202",
      },
      context: {
        submissionText: "",
        assignmentTitle: "Essay One",
        student: { name: "Ada", email: "ada@example.com" },
        originalFileName: "essay.txt",
      },
      fromCache: false,
    });

    assert.equal(report.reportKind, "ai_detection");
    assert.equal(report.summary.aiProbability, 80.16);
    assert.equal(report.summary.verdict, "ai");
    assert.equal(report.documentText, "Hello world from Sapling detector.");
    assert.equal(report.evidence.segments.length, 1);
    assert.equal(report.evidence.sentenceScores.length, 1);
    assert.ok(report.limitations.some((line) => /low confidence/i.test(line)));
    assert.equal(report.openUrl, null);
  });

  it("AI detailed report returns real openUrl from persisted hostedReport only", () => {
    const report = buildAiDetailedReport({
      row: {
        _id: "507f1f77bcf86cd799439099",
        status: "completed",
        aiProbability: 88,
        provider: "sapling",
        providerReportId: "sapling_aidetect_abc",
        providerMeta: {
          hostedReport: {
            id: "hosted1",
            url: "https://sapling.ai/report/hosted1",
          },
        },
        reportEvidence: {
          hostedReport: {
            id: "hosted1",
            url: "https://sapling.ai/report/hosted1",
          },
        },
      },
      evidence: {
        score: 0.88,
        verdict: "ai",
        hostedReport: {
          id: "hosted1",
          url: "https://sapling.ai/report/hosted1",
          shared_at: "2026-04-01T00:00:00Z",
          expires_at: null,
        },
      },
      context: {
        submissionText: "Sample",
        assignmentTitle: "Essay",
        student: { name: "Ada" },
        originalFileName: "essay.txt",
      },
      fromCache: false,
    });
    assert.equal(report.openUrl, "https://sapling.ai/report/hosted1");
    assert.doesNotMatch(String(report.openUrl), /sapling_aidetect_abc/);
  });

  it("Plagiarism detailed report exposes sources, spans and web-source limitation", () => {
    const report = buildPlagiarismDetailedReport({
      row: {
        _id: "507f1f77bcf86cd799439012",
        status: "completed",
        similarityPercent: 67.4,
        provider: "sapling",
        mode: "external_sources",
        matchedSources: [
          {
            title: "Photosynthesis - Wikipedia",
            url: "https://en.wikipedia.org/wiki/Photosynthesis",
            percent: 67.4,
            excerpt: "is a system of biological processes",
          },
        ],
        highlightedPassages: [
          {
            text: "is a system of biological processes",
            start: 15,
            end: 50,
            url: "https://en.wikipedia.org/wiki/Photosynthesis",
            title: "Photosynthesis - Wikipedia",
            matchType: "exact",
            sourceExcerpt: "is a system of biological processes",
            percent: 100,
          },
        ],
        reportEvidence: { plagiarism_detected: true },
      },
      evidence: {
        plagiarism_detected: true,
        similarity: 0.674,
        text: "Photosynthesis is a system of biological processes by which plants convert light.",
        sources: [
          {
            url: "https://en.wikipedia.org/wiki/Photosynthesis",
            title: "Photosynthesis - Wikipedia",
            spans: [
              {
                start: 15,
                end: 50,
                text: "is a system of biological processes",
                source_excerpt: "is a system of biological processes",
              },
            ],
          },
        ],
      },
      context: {
        submissionText: "",
        assignmentTitle: "Lab Report",
        student: { name: "Bob" },
        originalFileName: "lab.txt",
      },
      fromCache: true,
    });

    assert.equal(report.reportKind, "plagiarism");
    assert.equal(report.summary.similarityPercent, 67.4);
    assert.equal(report.matchedSources.length, 1);
    assert.equal(
      report.matchedSources[0].url,
      "https://en.wikipedia.org/wiki/Photosynthesis"
    );
    assert.equal(report.highlightedPassages[0].start, 15);
    assert.equal(report.openUrl, null);
    assert.ok(
      report.limitations.some((line) => /web-source similarity/i.test(line))
    );
    assert.ok(
      report.limitations.some((line) => /hosted plagiarism report/i.test(line))
    );
  });

  it("Plagiarism detailed report returns openUrl only from persisted hostedReport", () => {
    const report = buildPlagiarismDetailedReport({
      row: {
        _id: "507f1f77bcf86cd799439077",
        status: "completed",
        similarityPercent: 40,
        provider: "sapling",
        providerMeta: {
          hostedReport: {
            id: "plag_hosted",
            url: "https://sapling.ai/report/plag_hosted",
          },
          createReportAccepted: true,
        },
      },
      evidence: {
        plagiarism_detected: true,
        similarity: 0.4,
        hostedReport: {
          id: "plag_hosted",
          url: "https://sapling.ai/report/plag_hosted",
        },
      },
      context: {
        submissionText: "Sample",
        assignmentTitle: "Essay",
        student: { name: "Ada" },
        originalFileName: "essay.txt",
      },
      fromCache: false,
    });
    assert.equal(report.openUrl, "https://sapling.ai/report/plag_hosted");
    assert.ok(
      report.limitations.some((line) => /Sapling-hosted plagiarism/i.test(line))
    );
  });
});
