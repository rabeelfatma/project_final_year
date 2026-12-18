/**
 * Isolated Teacher detection-report evidence helpers + modal wiring.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractDetailedDetectionReport,
  hydrateDetailedDetectionReportFromCheck,
  buildHighlightTokens,
  buildAiHighlightRanges,
  buildPlagiarismHighlightRanges,
  passageHasNavigableOffsets,
  resolvePlagiarismPassages,
  resolveUnicodeOffsetRange,
} from "./detectionReportEvidence.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const teacherDash = fs.readFileSync(
  path.join(__dirname, "../pages/dashboards/TeacherDashboard.jsx"),
  "utf8"
);
const modalSrc = fs.readFileSync(
  path.join(__dirname, "../components/detection/DetectionReportModal.jsx"),
  "utf8"
);

describe("detectionReportEvidence (isolated)", () => {
  it("hydrates null AI percent without inventing scores", () => {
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

  it("wires detection report modal wording and header actions", () => {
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
    expect(modalSrc).toMatch(/Detailed Report/);
    expect(modalSrc).toMatch(/Open Full Report/);
    expect(modalSrc).toMatch(/Source: Sapling/);
    expect(modalSrc).toMatch(/getAiDetectionOriginalReportHtml/);
    expect(modalSrc).toMatch(/getPlagiarismOriginalReportHtml/);
    expect(modalSrc).toMatch(/embedToken/);
    expect(modalSrc).toMatch(/framePath/);
    expect(modalSrc).toMatch(/originalFrameUrl/);
    expect(modalSrc).toMatch(/getApiBaseUrl/);
    expect(modalSrc).toMatch(/failureCategory/);
    expect(modalSrc).toMatch(/missing an id, so the hosted report/);
    expect(modalSrc).toMatch(/Hosted report unavailable/);
    expect(modalSrc).toMatch(/does not invent a Sapling|QuickCheck Hub does not invent/);
    expect(modalSrc).toMatch(/Download PDF[\s\S]*control inside the report/);
    expect(modalSrc).toMatch(/qc-detection-report__action-btn/);
    expect(modalSrc).toMatch(/handleDownload/);
    expect(modalSrc).toMatch(/handlePrint/);
    expect(modalSrc).toMatch(/handleShare/);
    expect(modalSrc).toMatch(/\/detection\/\$\{encodeURIComponent\(checkId\)\}\/report\/download/);
    expect(modalSrc).toMatch(/Link copied/);
    expect(modalSrc).toMatch(/navigator\.share/);
    expect(modalSrc).not.toMatch(/Original Sapling/);
    expect(modalSrc).not.toMatch(/Original hosted report/);
    expect(modalSrc).not.toMatch(/Open Original Sapling/);
    expect(modalSrc).not.toMatch(/Provider: Sapling ·/);

    // Teacher AI: hosted embed path — student AI may use flagged helpers.
    expect(modalSrc).toMatch(/buildFlaggedAiPassages/);
    expect(modalSrc).toMatch(/buildAiHighlightRanges/);
    expect(modalSrc).toMatch(/isStudentViewer/);
    expect(modalSrc).not.toMatch(/printProfessionalDetectionReport/);
    expect(modalSrc).not.toMatch(/downloadProfessionalDetectionReportPdf/);
    expect(modalSrc).not.toMatch(/downloadDetectionReportPdf/);
    expect(modalSrc).not.toMatch(/>\s*PDF\s*</);

    // Plagiarism: professional Sapling API results report (no hosted-error clutter).
    expect(modalSrc).toMatch(/Assignment Information/);
    expect(modalSrc).toMatch(/Overall Results/);
    expect(modalSrc).toMatch(/StatCard/);
    expect(modalSrc).toMatch(/Overall Web-Source Similarity/);
    expect(modalSrc).toMatch(/Matched Sources/);
    expect(modalSrc).toMatch(/Matched Passages/);
    expect(modalSrc).toMatch(/Checked Text/);
    expect(modalSrc).toMatch(/Sentence-level Evidence/);
    // Final academic section order: Sources → Passages → Checked Text.
    expect(modalSrc).toMatch(
      /Matched Sources[\s\S]*Matched Passages[\s\S]*Checked Text/
    );
    expect(modalSrc).toMatch(/Show All Sentences/);
    expect(modalSrc).toMatch(/matchedSentences/);
    expect(modalSrc).toMatch(/formatSentenceSimilarity/);
    expect(modalSrc).toMatch(/sentence\.similarity/);
    expect(modalSrc).toMatch(/Search Coverage/);
    expect(modalSrc).toMatch(/pages_failed/);
    expect(modalSrc).toMatch(/snippet_fallbacks/);
    expect(modalSrc).toMatch(/describeSearchCoverageStatus/);
    expect(modalSrc).toMatch(/Advanced Search Details/);
    expect(modalSrc).toMatch(/Detection Status/);
    expect(modalSrc).toMatch(/Detected/);
    expect(modalSrc).toMatch(/Not Detected/);
    expect(modalSrc).toMatch(/humanizePlagiarismMatchType/);
    expect(modalSrc).toMatch(/Exact Match/);
    expect(modalSrc).toMatch(/Minor Changes/);
    expect(modalSrc).toMatch(/normalizeMatchedSources/);
    expect(modalSrc).toMatch(/buildPlagiarismHighlightRanges/);
    expect(modalSrc).toMatch(/hasPlagiarismProviderEvidence/);
    expect(modalSrc).toMatch(/No Sapling plagiarism evidence available/);
    expect(modalSrc).not.toMatch(/Provider evidence notes/);
    expect(modalSrc).not.toMatch(/QuickCheck-generated PDF/);
    expect(modalSrc).not.toMatch(/rejected create_report/);
    expect(modalSrc).not.toMatch(/HTTP \$\{plagHostedError/);
    expect(modalSrc).not.toMatch(/Advanced Provider Details/);
    expect(modalSrc).not.toMatch(/label=\"Characters\"/);
    expect(modalSrc).toMatch(/resolvePlagiarismPassages/);
    expect(modalSrc).toMatch(
      /No passage-level evidence was returned by Sapling for this/
    );
    expect(modalSrc).toMatch(/doc-panel--full/);
    expect(modalSrc).toMatch(/sources--full/);
    expect(modalSrc).toMatch(/handlePassageClick/);
    expect(modalSrc).toMatch(/selectedPassageIndex/);
    expect(modalSrc).toMatch(/scrollIntoView/);
    expect(modalSrc).toMatch(/data-passage-index/);
    expect(modalSrc).toMatch(/passageHasNavigableOffsets/);
    expect(modalSrc).toMatch(/0% web-source similarity/);
    expect(modalSrc).toMatch(/Exact Similarity/);
    expect(modalSrc).toMatch(/Minor-Changes Similarity/);
    expect(modalSrc).toMatch(/ScoreCircle/);
    expect(modalSrc).toMatch(/qc-detection-report__circle/);
    expect(modalSrc).toMatch(/getAiDetectionOriginalReportHtml/);
    expect(teacherDash).toMatch(
      /prefer plagiarism when present[\s\S]*resolveDetectionCheckId\(row, 'plagiarism'\)/
    );

    expect(teacherDash).toMatch(/extractDetailedDetectionReport/);
    expect(teacherDash).toMatch(/hydrateDetailedDetectionReportFromCheck/);
    expect(teacherDash).not.toMatch(/Download Report \(PDF\)/);
    expect(teacherDash).not.toMatch(/label: 'Download PDF'/);
    expect(teacherDash).not.toMatch(/handleDetectionPdf/);
  });

  it("resolvePlagiarismPassages keeps genuine spans and drops blank shells", () => {
    const passages = resolvePlagiarismPassages({
      highlightedPassages: [
        {
          text: "A linked list is a dynamic data structure",
          matchType: "minor_changes",
          start: 171,
          end: 293,
          percent: 73.5,
        },
        { text: "", sourceExcerpt: "", start: null, end: null },
        {
          text: "data and a reference",
          matchType: "exact",
          start: 240,
          end: 293,
          percent: 100,
        },
      ],
    });
    expect(passages).toHaveLength(2);
    expect(passages[0].matchType).toBe("minor_changes");
    expect(passages[1].matchType).toBe("exact");
    expect(resolvePlagiarismPassages({ highlightedPassages: [] })).toEqual([]);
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
          id: "s1",
          title: "Example",
          url: "https://example.com/page",
          percent: 12,
        },
      ],
      highlightedPassages: [
        { start: 0, end: 15, similarity: 1, sourceIndex: 0 },
      ],
    };
    const plagTokens = buildHighlightTokens(
      documentText,
      buildPlagiarismHighlightRanges(plagReport)
    );
    expect(plagTokens.some((t) => t.type === "mark")).toBe(true);
  });

  it("navigates overlapping Assignment-2 style offsets independently when selected", () => {
    // Synthetic document long enough for offsets 171–293 and 240–293.
    const prefix = "A".repeat(171);
    const mid = "B".repeat(240 - 171);
    const tail = "C".repeat(293 - 240);
    const rest = "D".repeat(20);
    const documentText = `${prefix}${mid}${tail}${rest}`;

    expect(resolveUnicodeOffsetRange(documentText, 171, 293)).toEqual({
      start: 171,
      end: 293,
      length: documentText.length,
    });
    expect(resolveUnicodeOffsetRange(documentText, 240, 293)).toEqual({
      start: 240,
      end: 293,
      length: documentText.length,
    });
    expect(resolveUnicodeOffsetRange(documentText, 500, 520)).toBeNull();
    expect(resolveUnicodeOffsetRange(documentText, 10, 10)).toBeNull();

    const report = {
      documentText,
      highlightedPassages: [
        {
          start: 171,
          end: 293,
          matchType: "exact",
          text: mid + tail,
          title: "Source A",
        },
        {
          start: 240,
          end: 293,
          matchType: "minor_changes",
          text: tail,
          title: "Source B",
        },
        {
          start: null,
          end: null,
          matchType: "exact",
          text: "missing offsets",
        },
      ],
    };

    expect(passageHasNavigableOffsets(report.highlightedPassages[0], documentText)).toBe(
      true
    );
    expect(passageHasNavigableOffsets(report.highlightedPassages[2], documentText)).toBe(
      false
    );

    const selectedFirst = buildHighlightTokens(
      documentText,
      buildPlagiarismHighlightRanges(report, {
        selectedIndex: 0,
        documentText,
      })
    );
    const firstMark = selectedFirst.find(
      (t) => t.type === "mark" && t.selected && t.passageIndex === 0
    );
    expect(firstMark).toBeTruthy();
    expect(firstMark.level).toBe("plag-selected-exact");
    expect(firstMark.rangeStart).toBe(171);
    expect(firstMark.rangeEnd).toBe(293);
    expect(firstMark.text).toBe(`${mid}${tail}`);

    const selectedSecond = buildHighlightTokens(
      documentText,
      buildPlagiarismHighlightRanges(report, {
        selectedIndex: 1,
        documentText,
      })
    );
    const secondMark = selectedSecond.find(
      (t) => t.type === "mark" && t.selected && t.passageIndex === 1
    );
    expect(secondMark).toBeTruthy();
    expect(secondMark.level).toBe("plag-selected-minor");
    expect(secondMark.rangeStart).toBe(240);
    expect(secondMark.rangeEnd).toBe(293);
    expect(secondMark.text).toBe(tail);

    // Overlap: selecting passage 2 still paints its range even though it overlaps passage 1.
    expect(
      selectedSecond.some(
        (t) =>
          t.type === "mark" &&
          t.passageIndex === 1 &&
          t.rangeStart === 240 &&
          t.rangeEnd === 293
      )
    ).toBe(true);
  });
});
