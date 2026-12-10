/**
 * Isolated detection report payload builders — no DB, no network.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const {
  reconstructTextFromSentenceScores,
  buildAiDetailedReport,
  buildPlagiarismDetailedReport,
} = require(path.join(__dirname, "../utils/detectionReportPayload"));

describe("detectionReportPayload", () => {
  it("reconstructs AI document text from sentence_scores offsets", () => {
    const text = reconstructTextFromSentenceScores([
      { sentence: "Hello.", start: 0, end: 6, score: 0.8 },
      { sentence: "World.", start: 7, end: 13, score: 0.2 },
    ]);
    assert.match(text, /Hello/);
    assert.match(text, /World/);
  });

  it("builds AI report with real verdict/segments and states missing evidence", () => {
    const report = buildAiDetailedReport({
      row: {
        _id: "a1",
        status: "completed",
        aiProbability: 80.16,
        provider: "sapling",
        providerMeta: { verdict: "ai" },
        reportEvidence: { verdict: "ai" },
      },
      evidence: {
        score: 0.8016,
        verdict: "ai",
        segments: [{ start: 0, end: 5, score: 0.9 }],
        sentence_scores: [{ sentence: "Hello", start: 0, end: 5, score: 0.9 }],
        text: "Hello world",
      },
      context: {
        submissionText: "fallback",
        assignmentTitle: "Essay",
        student: { name: "Ada" },
        originalFileName: "essay.txt",
      },
      fromCache: false,
    });
    assert.equal(report.summary.aiProbability, 80.16);
    assert.equal(report.summary.verdict, "ai");
    assert.equal(report.documentText, "Hello world");
    assert.equal(report.evidence.segments.length, 1);
    assert.equal(report.textSource, "provider");
  });

  it("recovers AI percent from evidence score when row aiProbability is null", () => {
    const report = buildAiDetailedReport({
      row: {
        _id: "a2",
        status: "completed",
        aiProbability: null,
        provider: "none",
        providerMeta: { provider: "sapling", verdict: "mixed" },
        reportEvidence: { score: 0.6915, verdict: "mixed" },
      },
      evidence: {
        score: 0.6915,
        verdict: "mixed",
        text: "Hello world",
        segments: [],
        sentence_scores: [],
      },
      context: {
        submissionText: "Hello world",
        assignmentTitle: "Essay",
        student: { name: "Ada" },
        originalFileName: "essay.txt",
      },
      fromCache: false,
    });
    assert.equal(report.summary.aiProbability, 69.15);
    assert.equal(report.summary.verdict, "mixed");
    assert.equal(report.provider, "sapling");
  });

  it("does not invent plagiarism sources and labels web-source scope", () => {
    const report = buildPlagiarismDetailedReport({
      row: {
        _id: "p1",
        status: "completed",
        similarityPercent: 41,
        provider: "sapling",
        mode: "external_sources",
        matchedSources: [],
        highlightedPassages: [],
        reportEvidence: null,
      },
      evidence: {},
      context: {
        submissionText: "",
        assignmentTitle: "Lab",
        student: { name: "Bob" },
        originalFileName: "",
      },
      fromCache: false,
    });
    assert.equal(report.summary.similarityPercent, 41);
    assert.equal(report.matchedSources.length, 0);
    assert.ok(
      report.limitations.some((line) => /web-source similarity/i.test(line))
    );
    assert.ok(
      report.limitations.some((line) => /did not return matched web sources/i.test(line))
    );
    assert.equal(report.openUrl, null);
  });

  it("returns Teacher openUrl only when Sapling hosted https URL was persisted", () => {
    const withUrl = buildAiDetailedReport({
      row: {
        _id: "a3",
        status: "completed",
        aiProbability: 70,
        provider: "sapling",
        providerMeta: {
          hostedReport: {
            id: "rpt1",
            url: "https://sapling.ai/report/abc",
            shared_at: null,
            expires_at: null,
          },
        },
      },
      evidence: {
        score: 0.7,
        verdict: "mixed",
        hostedReport: {
          id: "rpt1",
          url: "https://sapling.ai/report/abc",
        },
      },
      context: {},
      fromCache: false,
    });
    assert.equal(withUrl.openUrl, "https://sapling.ai/report/abc");
    assert.ok(
      withUrl.limitations.some((line) => /not private to QuickCheck Hub/i.test(line))
    );

    const legacy = buildAiDetailedReport({
      row: {
        _id: "a4",
        status: "completed",
        aiProbability: 40,
        provider: "sapling",
        providerMeta: { verdict: "human" },
      },
      evidence: { score: 0.4, verdict: "human" },
      context: {},
      fromCache: false,
    });
    assert.equal(legacy.openUrl, null);
    assert.equal(legacy.downloadUrl, null);

    const skipped = buildAiDetailedReport({
      row: {
        _id: "a5",
        status: "completed",
        aiProbability: 12,
        provider: "sapling",
        providerMeta: { reportSkipReason: "quota_exceeded" },
      },
      evidence: {
        score: 0.12,
        verdict: "human",
        report_skip_reason: "quota_exceeded",
      },
      context: {},
      fromCache: false,
    });
    assert.equal(skipped.openUrl, null);
    assert.equal(skipped.summary.reportSkipReason, "quota_exceeded");
    assert.ok(
      skipped.limitations.some((line) => /quota_exceeded/i.test(line))
    );

    const noInvent = buildAiDetailedReport({
      row: {
        _id: "a6",
        status: "completed",
        aiProbability: 50,
        provider: "sapling",
        providerReportId: "sapling_aidetect_deadbeef",
        providerMeta: {
          hostedReport: { id: "rpt_only", url: "javascript:alert(1)" },
        },
      },
      evidence: {
        hostedReport: { id: "rpt_only", url: "" },
      },
      context: {},
      fromCache: false,
    });
    assert.equal(noInvent.openUrl, null);
  });
});
