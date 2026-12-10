/**
 * Regression: assignment-card scores must appear in detailed reports
 * for the same persisted AI / plagiarism check records.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const {
  buildAiDetailedReport,
  buildPlagiarismDetailedReport,
  asEvidenceObject,
} = require(path.join(__dirname, "../utils/detectionReportPayload"));

const teacherDash = fs.readFileSync(
  path.join(
    __dirname,
    "../../frontend/src/pages/dashboards/TeacherDashboard.jsx"
  ),
  "utf8"
);

describe("card scores → detailed report continuity (69.15% / 11%)", () => {
  const documentText =
    "Photosynthesis is a system of biological processes by which organisms convert light energy.";

  const aiRow = {
    _id: "507f1f77bcf86cd7994390a1",
    status: "completed",
    provider: "sapling",
    aiProbability: 69.15,
    completedAt: "2026-12-09T10:00:00.000Z",
    assignment: "507f1f77bcf86cd7994390b1",
    studentId: "507f1f77bcf86cd7994390c1",
    providerMeta: { verdict: "ai", version: "2024.10", provider: "sapling" },
    reportEvidence: {
      score: 0.6915,
      verdict: "ai",
      text: documentText,
      segments: [{ start: 0, end: 15, score: 0.91 }],
      sentence_scores: [
        { sentence: "Photosynthesis is", start: 0, end: 15, score: 0.91 },
      ],
      version: "2024.10",
      low_confidence: false,
    },
  };

  const plagRow = {
    _id: "507f1f77bcf86cd7994390a2",
    status: "completed",
    provider: "sapling",
    similarityPercent: 11,
    completedAt: "2026-12-09T10:05:00.000Z",
    assignment: "507f1f77bcf86cd7994390b1",
    studentId: "507f1f77bcf86cd7994390c1",
    matchedSources: [
      {
        title: "Photosynthesis - Wikipedia",
        url: "https://en.wikipedia.org/wiki/Photosynthesis",
        domain: "en.wikipedia.org",
        percent: 11,
        excerpt: "system of biological processes",
      },
    ],
    highlightedPassages: [
      {
        start: 16,
        end: 48,
        matchType: "exact",
        text: "a system of biological processes",
        url: "https://en.wikipedia.org/wiki/Photosynthesis",
        title: "Photosynthesis - Wikipedia",
      },
    ],
    providerMeta: { provider: "sapling", plagiarismDetected: true },
    reportEvidence: {
      similarity: 0.11,
      text: documentText,
      plagiarism_detected: true,
      matched_words: 12,
      text_words: 120,
      sources: [
        {
          title: "Photosynthesis - Wikipedia",
          url: "https://en.wikipedia.org/wiki/Photosynthesis",
          domain: "en.wikipedia.org",
          matched_fraction: 0.11,
          spans: [
            {
              start: 16,
              end: 48,
              text: "a system of biological processes",
              match_type: "exact",
              similarity: 0.11,
            },
          ],
        },
      ],
    },
  };

  const context = {
    submissionText: documentText,
    assignmentTitle: "Biology Essay",
    student: {
      name: "Ada Lovelace",
      registrationNumber: "REG-100",
    },
    originalFileName: "essay.docx",
  };

  it("AI detailed report keeps the card AI score, verdict, text and metadata", () => {
    const report = buildAiDetailedReport({
      row: aiRow,
      evidence: asEvidenceObject(aiRow.reportEvidence),
      context,
      fromCache: false,
    });

    assert.equal(report.summary.aiProbability, 69.15);
    assert.equal(report.summary.verdict, "ai");
    assert.equal(report.provider, "sapling");
    assert.equal(report.assignmentTitle, "Biology Essay");
    assert.equal(report.student.name, "Ada Lovelace");
    assert.match(report.documentText, /Photosynthesis/);
    assert.equal(report.evidence.segments.length, 1);
    assert.equal(report.summary.version, "2024.10");
  });

  it("Plagiarism detailed report keeps the card similarity, sources and passages", () => {
    const report = buildPlagiarismDetailedReport({
      row: plagRow,
      evidence: asEvidenceObject(plagRow.reportEvidence),
      context,
      fromCache: false,
    });

    assert.equal(report.summary.similarityPercent, 11);
    assert.equal(report.provider, "sapling");
    assert.equal(report.assignmentTitle, "Biology Essay");
    assert.equal(report.student.name, "Ada Lovelace");
    assert.match(report.documentText, /Photosynthesis/);
    assert.equal(report.matchedSources.length, 1);
    assert.match(report.matchedSources[0].url, /wikipedia/);
    assert.equal(report.highlightedPassages.length, 1);
    assert.equal(report.summary.matchedWords, 12);
    assert.equal(report.summary.textWords, 120);
  });

  it("does not fabricate scores when evidence and row scores are absent", () => {
    const ai = buildAiDetailedReport({
      row: {
        _id: "x",
        status: "completed",
        provider: "sapling",
        aiProbability: null,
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
    assert.equal(ai.summary.aiProbability, null);
    assert.equal(ai.summary.verdict, null);
    assert.ok(ai.limitations.some((line) => /Re-run AI Detection/i.test(line)));

    const plag = buildPlagiarismDetailedReport({
      row: {
        _id: "y",
        status: "completed",
        provider: "sapling",
        similarityPercent: null,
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
    assert.equal(plag.summary.similarityPercent, null);
    assert.equal(plag.matchedSources.length, 0);
  });

  it("recovers score from persisted evidence when row percent was not denormalized", () => {
    const ai = buildAiDetailedReport({
      row: {
        ...aiRow,
        aiProbability: null,
      },
      evidence: asEvidenceObject(aiRow.reportEvidence),
      context,
      fromCache: false,
    });
    assert.equal(ai.summary.aiProbability, 69.15);

    const plag = buildPlagiarismDetailedReport({
      row: {
        ...plagRow,
        similarityPercent: null,
        matchedSources: [],
        highlightedPassages: [],
      },
      evidence: asEvidenceObject(plagRow.reportEvidence),
      context,
      fromCache: false,
    });
    assert.equal(plag.summary.similarityPercent, 11);
    assert.equal(plag.matchedSources.length, 1);
    assert.equal(plag.highlightedPassages.length, 1);
  });

  it("keeps AI and plagiarism checks separate in the Teacher dashboard wiring", () => {
    assert.match(teacherDash, /extractDetailedDetectionReport/);
    assert.match(teacherDash, /hydrateDetailedDetectionReportFromCheck/);
    assert.match(teacherDash, /resolveDetectionCheckId\(row, resolvedKind\)/);
    assert.match(teacherDash, /getAiDetectionReport\(checkId\)/);
    assert.match(teacherDash, /getSimilarityReport\(checkId\)/);
    assert.match(
      teacherDash,
      /resolvedKind === 'ai' \? row\?\.aiRow \|\| null : row\?\.plagiarismRow \|\| null/
    );
  });
});
