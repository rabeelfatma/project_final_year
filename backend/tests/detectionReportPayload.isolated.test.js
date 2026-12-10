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

  it("explains genuine 0% similarity and partial Sapling search coverage", () => {
    const report = buildPlagiarismDetailedReport({
      row: {
        _id: "p3",
        status: "completed",
        similarityPercent: 0,
        provider: "sapling",
        matchedSources: [],
        highlightedPassages: [],
      },
      evidence: {
        plagiarism_detected: false,
        similarity: 0,
        exact_similarity: 0,
        minor_changes_similarity: 0,
        matched_words: 0,
        text_words: 100,
        sources: [],
        sentences: [{ text: "Hello.", start: 0, end: 6, matched: false, similarity: 0 }],
        search_coverage: {
          status: "partial",
          provider: "serper",
          candidate_urls: 15,
          pages_fetched: 4,
          pages_failed: 11,
          snippet_fallbacks: 11,
        },
      },
      context: {
        submissionText: "Hello.",
        assignmentTitle: "Lab",
        student: { name: "Ada" },
        originalFileName: "a.txt",
      },
      fromCache: false,
    });
    assert.equal(report.summary.similarityPercent, 0);
    assert.equal(report.openUrl, null);
    assert.ok(
      report.limitations.some((line) => /Provider overall web-source similarity is 0%/i.test(line))
    );
    assert.ok(
      report.limitations.some((line) =>
        /search coverage is partial/i.test(line) &&
        /page fetches failed/i.test(line)
      )
    );
    assert.equal(report.searchCoverage?.pages_failed, 11);
  });

  it("rebuilds highlightedPassages from evidence sources[].spans when row passages are empty", () => {
    const report = buildPlagiarismDetailedReport({
      row: {
        _id: "p-spans",
        status: "completed",
        similarityPercent: 14.8,
        provider: "sapling",
        matchedSources: [
          {
            title: "Application of Linked List in Data Structure",
            url: "https://www.almabetter.com/bytes/articles/application-of-linked-list",
            percent: 13.5,
            domain: "almabetter.com",
            matchedWords: 41,
            excerpt: "A linked list is a fundamental data structure",
          },
        ],
        highlightedPassages: [],
      },
      evidence: {
        plagiarism_detected: true,
        similarity: 0.148,
        exact_similarity: 0.076,
        minor_changes_similarity: 0.072,
        matched_words: 45,
        text_words: 304,
        sources: [
          {
            title: "Application of Linked List in Data Structure",
            url: "https://www.almabetter.com/bytes/articles/application-of-linked-list",
            domain: "almabetter.com",
            matched_words: 41,
            spans: [
              {
                start: 171,
                end: 293,
                text: "A linked list is a dynamic data structure in which every node stores data and a reference to the next node in the sequence",
                match_type: "minor_changes",
                similarity: 0.735,
                source_excerpt:
                  "A linked list is a fundamental data structure used in computer science",
                verified: "page",
              },
              {
                start: 240,
                end: 293,
                text: "data and a reference to the next node in the sequence",
                match_type: "exact",
                similarity: 1,
                source_excerpt: "data and a reference to the next node in the sequence",
                verified: "page",
              },
            ],
          },
          {
            title: "Linked List Data Structure",
            url: "https://www.geeksforgeeks.org/linked-list-data-structure/",
            domain: "geeksforgeeks.org",
            matched_words: 4,
            spans: [
              {
                start: 10,
                end: 40,
                text: "linked list is a dynamic",
                match_type: "exact",
                similarity: 1,
                source_excerpt: "linked list is a dynamic",
              },
            ],
          },
        ],
        sentences: [{ text: "Hello.", start: 0, end: 6, matched: true, similarity: 0.9 }],
      },
      context: {
        submissionText: "x".repeat(300),
        assignmentTitle: "assignment no 2",
        student: { name: "rabeel fatima" },
        originalFileName: "a.txt",
      },
      fromCache: false,
    });
    assert.equal(report.highlightedPassages.length, 3);
    assert.equal(report.highlightedPassages[0].matchType, "minor_changes");
    assert.equal(report.highlightedPassages[0].start, 171);
    assert.equal(report.highlightedPassages[0].end, 293);
    assert.match(report.highlightedPassages[0].text, /linked list is a dynamic/i);
    assert.equal(report.highlightedPassages[1].matchType, "exact");
    assert.equal(report.matchedSources.length, 1);
  });

  it("ignores blank row passage shells and rebuilds from sources[].spans", () => {
    const report = buildPlagiarismDetailedReport({
      row: {
        _id: "p-blank",
        status: "completed",
        similarityPercent: 10,
        provider: "sapling",
        matchedSources: [],
        highlightedPassages: [{ text: "", sourceExcerpt: "", start: null, end: null }],
      },
      evidence: {
        similarity: 0.1,
        sources: [
          {
            title: "Source A",
            url: "https://example.com/a",
            spans: [
              {
                start: 0,
                end: 12,
                text: "Hello world.",
                match_type: "exact",
                similarity: 1,
              },
            ],
          },
        ],
      },
      context: {
        submissionText: "Hello world.",
        assignmentTitle: "Lab",
        student: { name: "Ada" },
        originalFileName: "a.txt",
      },
      fromCache: false,
    });
    assert.equal(report.highlightedPassages.length, 1);
    assert.equal(report.highlightedPassages[0].text, "Hello world.");
    assert.equal(report.highlightedPassages[0].matchType, "exact");
  });

  it("normalizes exact/minor fractions and rebuilds document text from sentences", () => {
    const report = buildPlagiarismDetailedReport({
      row: {
        _id: "p2",
        status: "completed",
        similarityPercent: 67.4,
        provider: "sapling",
        matchedSources: [],
        highlightedPassages: [
          {
            text: "biological processes",
            start: 15,
            end: 35,
            matchType: "exact",
            percent: 100,
            title: "Photosynthesis - Wikipedia",
            url: "https://en.wikipedia.org/wiki/Photosynthesis",
          },
        ],
      },
      evidence: {
        plagiarism_detected: true,
        similarity: 0.674,
        exact_similarity: 0.5,
        minor_changes_similarity: 0.174,
        matched_words: 20,
        text_words: 40,
        sentences: [
          { text: "Photosynthesis is cool.", start: 0, end: 23 },
          { text: "Plants convert light.", start: 24, end: 45 },
        ],
        sources: [],
      },
      context: {
        submissionText: "",
        assignmentTitle: "Lab",
        student: { name: "Ada" },
        originalFileName: "a.txt",
      },
      fromCache: false,
    });
    assert.equal(report.summary.exactSimilarity, 50);
    assert.equal(report.summary.minorChangesSimilarity, 17.4);
    assert.equal(report.summary.matchedWords, 20);
    assert.equal(report.summary.textWords, 40);
    assert.match(report.documentText, /Photosynthesis is cool/);
    assert.ok(
      report.textSource === "provider" ||
        report.textSource === "provider_sentences"
    );
    assert.equal(report.highlightedPassages.length, 1);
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
