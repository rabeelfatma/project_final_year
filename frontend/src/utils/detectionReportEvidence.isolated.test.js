import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildAiHighlightRanges,
  buildFlaggedAiPassages,
  buildHighlightTokens,
  buildPlagiarismHighlightRanges,
  buildProfessionalReportHtml,
  describeOverallAiResult,
  describeOverallPlagiarismResult,
  extractDetailedDetectionReport,
  formatPercentOrNA,
  formatProfessionalVerdict,
  formatScoreCircleValue,
  formatVerdictLabel,
  hasAiPassageEvidence,
  hasPlagiarismPassageEvidence,
  hydrateDetailedDetectionReportFromCheck,
  normalizeMatchedSources,
  scoreCircleTone,
  unicodeSlice,
} from "./detectionReportEvidence";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const teacherDash = fs.readFileSync(
  path.resolve(__dirname, "../pages/dashboards/TeacherDashboard.jsx"),
  "utf8"
);
const modalSrc = fs.readFileSync(
  path.resolve(__dirname, "../components/detection/DetectionReportModal.jsx"),
  "utf8"
);

describe("detectionReportEvidence", () => {
  it("slices by Unicode code points like Sapling offsets", () => {
    expect(unicodeSlice("A😀B", 1, 2)).toBe("😀");
  });

  it("builds AI highlight tokens only from provider segments", () => {
    const text = "Hello world from Sapling.";
    const report = {
      evidence: {
        segments: [{ start: 0, end: 5, score: 0.9 }],
        sentenceScores: [],
      },
    };
    const tokens = buildHighlightTokens(text, buildAiHighlightRanges(report));
    expect(tokens.some((t) => t.type === "mark" && t.text === "Hello")).toBe(true);
    expect(hasAiPassageEvidence(report)).toBe(true);
  });

  it("does not invent AI highlights when evidence is missing", () => {
    const report = { evidence: { segments: [], sentenceScores: [] } };
    expect(hasAiPassageEvidence(report)).toBe(false);
    expect(buildAiHighlightRanges(report)).toEqual([]);
    expect(formatVerdictLabel(null)).toBeNull();
    expect(formatPercentOrNA(null)).toBe("N/A");
    expect(formatProfessionalVerdict(null)).toBeNull();
    expect(formatScoreCircleValue(null)).toBeNull();
  });

  it("maps Sapling-style professional verdicts from provider evidence only", () => {
    expect(formatProfessionalVerdict("ai")).toBe("Likely AI-generated");
    expect(formatProfessionalVerdict("human")).toBe("Human-written");
    expect(formatProfessionalVerdict("mixed", { flaggedCount: 2 })).toBe(
      "Mixed: 2 passages likely AI-generated"
    );
    expect(scoreCircleTone(72, "ai")).toBe("alert");
    expect(scoreCircleTone(8, "ai")).toBe("ok");
  });

  it("builds flagged passages from segment offsets without fabricating text", () => {
    const documentText = "Alpha beta gamma delta.";
    const report = {
      documentText,
      evidence: {
        segments: [{ start: 0, end: 5, score: 0.91 }],
      },
      summary: { aiProbability: 72, verdict: "ai" },
    };
    const flagged = buildFlaggedAiPassages(report);
    expect(flagged).toHaveLength(1);
    expect(flagged[0].text).toBe("Alpha");
    expect(flagged[0].scorePercent).toBe(91);
    expect(describeOverallAiResult(report)).toMatch(/72%/);
  });

  it("maps plagiarism sources and passage ranges without fabrication", () => {
    const report = {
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
          start: 0,
          end: 10,
          matchType: "exact",
          title: "Photosynthesis - Wikipedia",
          url: "https://en.wikipedia.org/wiki/Photosynthesis",
        },
      ],
      summary: { similarityPercent: 41 },
    };
    expect(normalizeMatchedSources(report)).toHaveLength(1);
    expect(normalizeMatchedSources(report)[0].url).toMatch(/wikipedia/);
    expect(hasPlagiarismPassageEvidence(report)).toBe(true);
    expect(buildPlagiarismHighlightRanges(report)[0].level).toBe("plag-exact");
    expect(describeOverallPlagiarismResult(report)).toMatch(/Web-source similarity/);
  });

  it("builds printable professional HTML with circle score and checked text", () => {
    const documentText = "Hello flagged world.";
    const aiHtml = buildProfessionalReportHtml(
      {
        documentText,
        assignmentTitle: "Essay 1",
        student: { name: "Ada" },
        provider: "sapling",
        summary: { aiProbability: 88, verdict: "ai", version: "2024.1" },
        evidence: { segments: [{ start: 6, end: 13, score: 0.9 }] },
      },
      "ai"
    );
    expect(aiHtml).toMatch(/88%/);
    expect(aiHtml).toMatch(/Likely AI-generated/);
    expect(aiHtml).toMatch(/Checked Text/);
    expect(aiHtml).toMatch(/Flagged Passages/);
    expect(aiHtml).toMatch(/not proof/);

    const plagHtml = buildProfessionalReportHtml(
      {
        documentText,
        summary: { similarityPercent: 33, matchedWords: 12 },
        matchedSources: [
          {
            title: "Example Source",
            url: "https://example.com/page",
            percent: 33,
            excerpt: "flagged",
          },
        ],
        highlightedPassages: [{ start: 6, end: 13, matchType: "exact" }],
      },
      "plagiarism"
    );
    expect(plagHtml).toMatch(/33%/);
    expect(plagHtml).toMatch(/Matched Sources/);
    expect(plagHtml).toMatch(/example\.com/);
    expect(plagHtml).toMatch(/not peer/);
  });

  it("hydrates card scores 69.15% / 11% into detailed reports without fabricating text", () => {
    const apiAi = extractDetailedDetectionReport({
      success: true,
      report: {
        reportKind: "ai_detection",
        provider: "none",
        assignmentTitle: "",
        student: null,
        documentText: "",
        summary: { aiProbability: null, verdict: null },
        evidence: { segments: [], sentenceScores: [] },
      },
    });
    const ai = hydrateDetailedDetectionReportFromCheck(apiAi, {
      kind: "ai",
      checkRow: {
        aiProbability: 69.15,
        provider: "sapling",
        verdict: "ai",
        assignmentTitle: "Biology Essay",
        student: { name: "Ada Lovelace", registrationNumber: "REG-100" },
        completedAt: "2026-12-09T10:00:00.000Z",
      },
      cardRow: {
        aiProbability: 69.15,
        assignmentTitle: "Biology Essay",
        student: { name: "Ada Lovelace" },
      },
    });
    expect(ai.summary.aiProbability).toBe(69.15);
    expect(ai.provider).toBe("sapling");
    expect(ai.assignmentTitle).toBe("Biology Essay");
    expect(ai.student.name).toBe("Ada Lovelace");
    expect(ai.summary.verdict).toBe("ai");
    expect(ai.documentText).toBe("");

    const apiPlag = extractDetailedDetectionReport({
      success: true,
      report: {
        reportKind: "plagiarism",
        provider: "none",
        summary: { similarityPercent: null },
        matchedSources: [],
        highlightedPassages: [],
        documentText: "",
      },
    });
    const plag = hydrateDetailedDetectionReportFromCheck(apiPlag, {
      kind: "plagiarism",
      checkRow: {
        similarityPercent: 11,
        provider: "sapling",
        assignmentTitle: "Biology Essay",
        student: { name: "Ada Lovelace" },
        matchedSources: [
          {
            title: "Photosynthesis - Wikipedia",
            url: "https://en.wikipedia.org/wiki/Photosynthesis",
            percent: 11,
          },
        ],
      },
      cardRow: { similarityPercent: 11 },
    });
    expect(plag.summary.similarityPercent).toBe(11);
    expect(plag.provider).toBe("sapling");
    expect(plag.matchedSources).toHaveLength(1);
    expect(plag.matchedSources[0].url).toMatch(/wikipedia/);
  });

  it("does not invent scores when API and check row both lack them", () => {
    const report = hydrateDetailedDetectionReportFromCheck(
      {
        summary: {},
        provider: "none",
        matchedSources: [],
      },
      { kind: "ai", checkRow: { aiProbability: null, provider: "none" } }
    );
    expect(report.summary.aiProbability).toBeNull();
    expect(report.provider).toBe("none");
  });

  it("wires detailed report modal instead of browser alert for AI/Plagiarism Report", () => {
    expect(teacherDash).toMatch(/DetectionReportModal/);
    expect(teacherDash).toMatch(/getAiDetectionReport/);
    expect(teacherDash).toMatch(/getSimilarityReport/);
    expect(teacherDash).toMatch(/resolveDetectionCheckId/);
    expect(teacherDash).toMatch(/aiDetectionCheckId:/);
    expect(teacherDash).toMatch(/plagiarismCheckId:/);
    expect(teacherDash).not.toMatch(/alert\(lines\.join\('\\n'\)\)/);
    expect(teacherDash).toMatch(/no longer available in cache/i);
    expect(teacherDash).toMatch(/Re-run the check to persist a durable report/);
    expect(teacherDash).not.toMatch(
      /alert\(\s*resolvedKind === 'ai'\s*\?\s*'AI Detection report data/
    );
    expect(modalSrc).toMatch(/AI Detection Report/);
    expect(modalSrc).toMatch(/Plagiarism Report/);
    expect(modalSrc).toMatch(/Matched sources/);
    expect(modalSrc).toMatch(/Web sources \(not peer plagiarism\)/);
    expect(modalSrc).toMatch(/Passage highlighting is unavailable/);
    expect(modalSrc).toMatch(/Flagged Passages/);
    expect(modalSrc).toMatch(/Checked Text/);
    expect(modalSrc).toMatch(/printProfessionalDetectionReport/);
    expect(modalSrc).toMatch(/downloadProfessionalDetectionReportPdf/);
    expect(modalSrc).toMatch(/ScoreCircle|qc-detection-report__circle/);
    expect(teacherDash).toMatch(/extractDetailedDetectionReport/);
    expect(teacherDash).toMatch(/hydrateDetailedDetectionReportFromCheck/);
    expect(modalSrc).toMatch(/Open Original Sapling Report/);
    expect(modalSrc).toMatch(/saplingOpenUrl/);
    expect(modalSrc).toMatch(/not private to\s*\n?\s*QuickCheck Hub|not private to QuickCheck Hub/);
    expect(modalSrc).toMatch(/report\.openUrl/);
    expect(modalSrc).toMatch(/\^https:\\\/\\\/\/i/);
  });

  it("preserves Teacher openUrl through extract/hydrate and hides when absent", () => {
    const withUrl = hydrateDetailedDetectionReportFromCheck(
      extractDetailedDetectionReport({
        success: true,
        report: {
          reportKind: "ai_detection",
          summary: { aiProbability: 70, verdict: "mixed" },
          openUrl: "https://sapling.ai/report/mock-open",
          documentText: "Hello",
          evidence: { segments: [], sentenceScores: [] },
        },
      }),
      { kind: "ai", checkRow: { aiProbability: 70, provider: "sapling" } }
    );
    expect(withUrl.openUrl).toBe("https://sapling.ai/report/mock-open");

    const legacy = hydrateDetailedDetectionReportFromCheck(
      {
        reportKind: "ai_detection",
        summary: { aiProbability: 40 },
        openUrl: null,
        documentText: "Hello",
      },
      { kind: "ai", checkRow: { aiProbability: 40 } }
    );
    expect(legacy.openUrl).toBeNull();
  });

  it("highlights genuine Sapling AI segments and plagiarism spans with source URLs", () => {
    const documentText =
      "Photosynthesis is a system of biological processes by which organisms convert light.";
    const aiReport = {
      documentText,
      evidence: {
        segments: [{ start: 0, end: 15, score: 0.91 }],
        sentenceScores: [
          { sentence: "Photosynthesis is", start: 0, end: 15, score: 0.91 },
        ],
      },
      summary: { aiProbability: 72, verdict: "ai" },
    };
    const aiTokens = buildHighlightTokens(
      documentText,
      buildAiHighlightRanges(aiReport)
    );
    expect(aiTokens.some((t) => t.type === "mark" && t.level === "ai-high")).toBe(
      true
    );

    const plagReport = {
      documentText,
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
          start: 16,
          end: 48,
          matchType: "exact",
          title: "Photosynthesis - Wikipedia",
          url: "https://en.wikipedia.org/wiki/Photosynthesis",
          sourceExcerpt: "is a system of biological processes",
        },
      ],
      summary: { similarityPercent: 41 },
    };
    const plagTokens = buildHighlightTokens(
      documentText,
      buildPlagiarismHighlightRanges(plagReport)
    );
    expect(plagTokens.some((t) => t.type === "mark" && t.level === "plag-exact")).toBe(
      true
    );
    const sources = normalizeMatchedSources(plagReport);
    expect(sources[0].url).toBe(
      "https://en.wikipedia.org/wiki/Photosynthesis"
    );
    expect(sources[0].excerpt).toMatch(/biological processes/);
  });
});
