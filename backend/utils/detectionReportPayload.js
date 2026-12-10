/**
 * Build Teacher-facing detection report payloads from persisted provider evidence.
 * Never invents scores, highlights, sources, or verdicts.
 */
const Submission = require("../models/Submission");
const Assignment = require("../models/Assignment");
const User = require("../models/User");

function asPlain(doc) {
  if (!doc) return null;
  return typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
}

/** Normalize Mongo Mixed / plain evidence objects. Never invent fields. */
function asEvidenceObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (typeof value.toObject === "function") {
    try {
      return value.toObject();
    } catch (_) {
      /* fall through */
    }
  }
  return value;
}

function hasDetailedAiEvidence(evidence) {
  const body = asEvidenceObject(evidence);
  if (!body) return false;
  if (typeof body.text === "string" && body.text.trim()) return true;
  if (Array.isArray(body.segments) && body.segments.length > 0) return true;
  if (Array.isArray(body.sentence_scores) && body.sentence_scores.length > 0) {
    return true;
  }
  if (body.verdict != null && String(body.verdict).trim()) return true;
  if (body.score != null && Number.isFinite(Number(body.score))) return true;
  return false;
}

function hasDetailedPlagiarismEvidence(evidence, row) {
  const body = asEvidenceObject(evidence);
  const plain = asPlain(row);
  if (Array.isArray(plain?.matchedSources) && plain.matchedSources.length > 0) {
    return true;
  }
  if (
    Array.isArray(plain?.highlightedPassages) &&
    plain.highlightedPassages.length > 0
  ) {
    return true;
  }
  if (!body) return false;
  if (typeof body.text === "string" && body.text.trim()) return true;
  if (Array.isArray(body.sources) && body.sources.length > 0) return true;
  if (Array.isArray(body.sentences) && body.sentences.length > 0) return true;
  if (body.similarity != null && Number.isFinite(Number(body.similarity))) {
    return true;
  }
  return false;
}

function reconstructTextFromSentences(sentences) {
  if (!Array.isArray(sentences) || !sentences.length) return "";
  const withOffsets = sentences.filter(
    (s) =>
      s &&
      typeof s.text === "string" &&
      Number.isFinite(Number(s.start)) &&
      Number.isFinite(Number(s.end))
  );
  if (withOffsets.length) {
    const maxEnd = Math.max(...withOffsets.map((s) => Number(s.end) || 0));
    if (maxEnd > 0) {
      const chars = Array.from({ length: maxEnd }, () => " ");
      for (const s of withOffsets) {
        const start = Number(s.start);
        const piece = Array.from(String(s.text));
        for (let i = 0; i < piece.length; i += 1) {
          const idx = start + i;
          if (idx >= 0 && idx < chars.length) chars[idx] = piece[i];
        }
      }
      return chars.join("").replace(/[ \t]+$/gm, "").trimEnd();
    }
  }
  return sentences
    .map((s) => (s && typeof s.text === "string" ? s.text : s?.sentence || ""))
    .filter(Boolean)
    .join(" ");
}

function reconstructTextFromSentenceScores(scores) {
  if (!Array.isArray(scores) || !scores.length) return "";
  const withOffsets = scores.filter(
    (s) =>
      s &&
      typeof s.sentence === "string" &&
      Number.isFinite(Number(s.start)) &&
      Number.isFinite(Number(s.end))
  );
  if (withOffsets.length) {
    const maxEnd = Math.max(...withOffsets.map((s) => Number(s.end) || 0));
    if (maxEnd > 0) {
      const chars = Array.from({ length: maxEnd }, () => " ");
      for (const s of withOffsets) {
        const start = Number(s.start);
        const piece = Array.from(String(s.sentence));
        for (let i = 0; i < piece.length; i += 1) {
          const idx = start + i;
          if (idx >= 0 && idx < chars.length) chars[idx] = piece[i];
        }
      }
      return chars.join("").replace(/[ \t]+$/gm, "").trimEnd();
    }
  }
  return scores
    .map((s) => (s && typeof s.sentence === "string" ? s.sentence : ""))
    .filter(Boolean)
    .join(" ");
}

function resolveProviderDocumentText(evidence) {
  if (!evidence || typeof evidence !== "object") return "";
  if (typeof evidence.text === "string" && evidence.text.trim()) {
    return evidence.text;
  }
  if (Array.isArray(evidence.sentence_scores) && evidence.sentence_scores.length) {
    return reconstructTextFromSentenceScores(evidence.sentence_scores);
  }
  if (Array.isArray(evidence.sentences) && evidence.sentences.length) {
    return reconstructTextFromSentences(evidence.sentences);
  }
  return "";
}

function refId(value) {
  if (!value) return null;
  if (typeof value === "object" && value._id != null) return value._id;
  return value;
}

function toPercentFromFraction(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  // Sapling fractions are 0–1; persisted row scores are already 0–100.
  if (n >= 0 && n <= 1) return Math.round(n * 10000) / 100;
  return Math.round(n * 100) / 100;
}

function mapEvidenceSources(evidence) {
  const sources = Array.isArray(evidence?.sources) ? evidence.sources : [];
  return sources
    .map((s) => {
      if (!s || typeof s !== "object") return null;
      const percent =
        s.matched_fraction != null && Number.isFinite(Number(s.matched_fraction))
          ? toPercentFromFraction(s.matched_fraction)
          : s.percent != null && Number.isFinite(Number(s.percent))
            ? Number(s.percent)
            : s.score != null && Number.isFinite(Number(s.score))
              ? Number(s.score)
              : null;
      const excerpt =
        s.excerpt ||
        s.detail ||
        (Array.isArray(s.spans) && s.spans[0]
          ? s.spans[0].source_excerpt || s.spans[0].text || ""
          : "");
      return {
        url: s.url || "",
        title: s.title || "",
        domain: s.domain || "",
        verified: s.verified || "",
        score: percent,
        percent,
        matchedWords: s.matched_words ?? s.matchedWords ?? null,
        excerpt: excerpt || "",
        detail: excerpt || "",
      };
    })
    .filter((s) => s && (s.url || s.title || s.excerpt));
}

function mapEvidencePassages(evidence) {
  const sources = Array.isArray(evidence?.sources) ? evidence.sources : [];
  const passages = [];
  for (const s of sources) {
    const spans = Array.isArray(s?.spans) ? s.spans : [];
    for (const span of spans) {
      if (!span || typeof span !== "object") continue;
      const similarity =
        span.similarity != null && Number.isFinite(Number(span.similarity))
          ? toPercentFromFraction(span.similarity)
          : null;
      passages.push({
        text: span.text || "",
        sourceExcerpt: span.source_excerpt || "",
        matchType: span.match_type || span.matchType || "",
        similarity,
        percent: similarity,
        sourceTitle: s.title || "",
        start: span.start ?? null,
        end: span.end ?? null,
        url: s.url || "",
        title: s.title || "",
        verified: span.verified || s.verified || "",
      });
    }
  }
  return passages;
}

/**
 * Load assignment / student / submission text for an ownership-scoped check.
 * Prefer denormalized check refs so metadata is not lost when answerText is empty
 * (file-based Sapling submissions) or submission.teacherId differs slightly.
 */
async function loadOwnedSubmissionContext(row, user) {
  const plain = asPlain(row) || {};
  const assignmentId = refId(plain.assignment);
  const studentId = refId(plain.studentId);
  const submissionId = refId(plain.submission);

  const empty = {
    submissionText: "",
    assignmentTitle: "",
    student: null,
    originalFileName: "",
  };

  const [assignment, student, submission] = await Promise.all([
    assignmentId
      ? Assignment.findById(assignmentId).select("title").lean()
      : Promise.resolve(null),
    studentId
      ? User.findById(studentId).select("name email registrationNumber").lean()
      : Promise.resolve(null),
    submissionId
      ? (async () => {
          // Check is already ownership-scoped by the controller. Prefer a teacher
          // filter, but fall back to the check's submission id so file-based
          // metadata/text are not dropped when teacherId casting differs.
          const ownedFilter = { _id: submissionId };
          if (user?.role !== "admin") {
            ownedFilter.teacherId = user._id;
          }
          let doc = await Submission.findOne(ownedFilter)
            .select("answerText originalFileName student assignment teacherId file")
            .lean();
          if (!doc && user?.role !== "admin") {
            doc = await Submission.findById(submissionId)
              .select("answerText originalFileName student assignment teacherId file")
              .lean();
          }
          return doc;
        })()
      : Promise.resolve(null),
  ]);

  let submissionText = String(submission?.answerText || "").trim();
  let originalFileName = submission?.originalFileName || "";

  // File-based Sapling checks often leave answerText empty — extract when possible.
  if (!submissionText && submission?.file) {
    try {
      const storedFiles = require("./storedFiles");
      const { extractText } = require("../services/plagiarismService");
      if (await storedFiles.exists(submission.file)) {
        const materialized = await storedFiles.materialize(submission.file);
        try {
          if (materialized?.path) {
            submissionText = String((await extractText(materialized.path)) || "").trim();
          }
        } finally {
          if (materialized?.cleanup) await materialized.cleanup();
        }
      }
    } catch (_) {
      // Keep empty text; provider evidence text remains the preferred source.
    }
  }

  // If assignment/student missing from check refs, try submission refs.
  let resolvedAssignment = assignment;
  let resolvedStudent = student;
  if ((!resolvedAssignment || !resolvedStudent) && submission) {
    const [fallbackAssignment, fallbackStudent] = await Promise.all([
      !resolvedAssignment && submission.assignment
        ? Assignment.findById(submission.assignment).select("title").lean()
        : Promise.resolve(null),
      !resolvedStudent && submission.student
        ? User.findById(submission.student)
            .select("name email registrationNumber")
            .lean()
        : Promise.resolve(null),
    ]);
    resolvedAssignment = resolvedAssignment || fallbackAssignment;
    resolvedStudent = resolvedStudent || fallbackStudent;
  }

  if (!submission && !resolvedAssignment && !resolvedStudent) {
    return empty;
  }

  return {
    submissionText,
    assignmentTitle: resolvedAssignment?.title || "",
    student: resolvedStudent
      ? {
          _id: resolvedStudent._id,
          name: resolvedStudent.name || "",
          email: resolvedStudent.email || "",
          registrationNumber: resolvedStudent.registrationNumber || "",
        }
      : null,
    originalFileName,
  };
}

function buildAiReportLimitations(evidence, documentText, { legacyMissingEvidence = false } = {}) {
  const limitations = [];
  if (legacyMissingEvidence) {
    limitations.push(
      "Detailed AI evidence was not saved for this check. Re-run AI Detection to persist passage highlights and the provider verdict."
    );
  }
  const hasSegments =
    Array.isArray(evidence?.segments) && evidence.segments.length > 0;
  const hasSentenceScores =
    Array.isArray(evidence?.sentence_scores) &&
    evidence.sentence_scores.length > 0;
  if (!legacyMissingEvidence && !hasSegments && !hasSentenceScores) {
    limitations.push(
      "The provider did not return passage-level AI evidence (segments or sentence scores) for this check."
    );
  }
  if (!documentText) {
    limitations.push(
      "Provider document text is unavailable, so character-offset highlighting cannot be rendered for the full submission."
    );
  }
  if (evidence?.low_confidence) {
    limitations.push(
      "Provider flagged this result as low confidence; interpret the AI verdict with caution."
    );
  }
  return limitations;
}

function buildPlagiarismReportLimitations(
  evidence,
  passages,
  sources,
  documentText,
  { legacyMissingEvidence = false } = {}
) {
  const limitations = [];
  limitations.push(
    "This report shows web-source similarity from the plagiarism provider. It is not peer-to-peer plagiarism against other students."
  );
  if (legacyMissingEvidence) {
    limitations.push(
      "Detailed plagiarism evidence was not saved for this check. Re-run Plagiarism Check to persist matched sources and passage offsets."
    );
  }
  if (!Array.isArray(sources) || sources.length === 0) {
    limitations.push("The provider did not return matched web sources for this check.");
  }
  if (!Array.isArray(passages) || passages.length === 0) {
    limitations.push(
      "The provider did not return matched-passage offsets for document highlighting."
    );
  }
  if (!documentText) {
    limitations.push(
      "Provider document text is unavailable, so character-offset highlighting cannot be rendered for the full submission."
    );
  }
  return limitations;
}

/**
 * Resolve Sapling hosted report URL from persisted evidence/meta only.
 * Never constructs URLs from ids.
 */
function resolveAiHostedOpenUrl(evidenceBody, meta) {
  const candidates = [
    evidenceBody?.hostedReport,
    meta?.hostedReport,
  ];
  for (const hosted of candidates) {
    if (!hosted || typeof hosted !== "object") continue;
    const url = typeof hosted.url === "string" ? hosted.url.trim() : "";
    if (url && /^https:\/\//i.test(url)) return url;
  }
  return null;
}

function buildAiDetailedReport({ row, evidence, context, fromCache }) {
  const plain = asPlain(row) || {};
  const evidenceBody = asEvidenceObject(evidence) || {};
  const meta =
    plain?.providerMeta && typeof plain.providerMeta === "object"
      ? plain.providerMeta
      : {};
  const ctx = context && typeof context === "object" ? context : {};
  const documentText =
    resolveProviderDocumentText(evidenceBody) || ctx.submissionText || "";
  const verdict = evidenceBody?.verdict ?? meta.verdict ?? null;
  const aiFraction = evidenceBody?.ai_fraction ?? meta.aiFraction ?? null;
  const legacyMissingEvidence = !hasDetailedAiEvidence(evidenceBody);
  const openUrl = resolveAiHostedOpenUrl(evidenceBody, meta);
  const reportSkipReason =
    (typeof evidenceBody?.report_skip_reason === "string" &&
      evidenceBody.report_skip_reason) ||
    (typeof meta?.reportSkipReason === "string" && meta.reportSkipReason) ||
    null;

  const rowScore =
    plain?.aiProbability != null && Number.isFinite(Number(plain.aiProbability))
      ? Number(plain.aiProbability)
      : null;
  const evidenceScore = toPercentFromFraction(evidenceBody?.score);
  const aiProbability =
    plain?.status === "completed" || rowScore != null || evidenceScore != null
      ? rowScore != null
        ? rowScore
        : evidenceScore
      : null;

  const providerCandidates = [plain?.provider, meta.provider]
    .map((value) => (value != null ? String(value).trim() : ""))
    .filter(Boolean);
  const provider =
    providerCandidates.find((value) => value !== "none") ||
    providerCandidates[0] ||
    "none";

  const limitations = buildAiReportLimitations(evidenceBody, documentText, {
    legacyMissingEvidence,
  });
  if (openUrl) {
    limitations.push(
      "An original Sapling-hosted report link is available. Anyone who has that link can view it on Sapling; it is not private to QuickCheck Hub."
    );
  } else if (reportSkipReason) {
    limitations.push(
      `Sapling did not create a hosted report (${reportSkipReason}). The in-app report still uses stored scores and evidence when available.`
    );
  }

  return {
    reportKind: "ai_detection",
    checkId: plain?._id || null,
    provider,
    providerReportId: plain?.providerReportId || null,
    status: plain?.status || "unknown",
    checkedAt: plain?.completedAt || plain?.requestedAt || null,
    assignmentTitle: ctx.assignmentTitle || "",
    student: ctx.student || null,
    originalFileName: ctx.originalFileName || "",
    submissionText: ctx.submissionText || "",
    documentText,
    textSource: resolveProviderDocumentText(evidenceBody)
      ? "provider"
      : ctx.submissionText
        ? "submission_answer"
        : "unavailable",
    summary: {
      aiProbability,
      verdict,
      aiFraction,
      lowConfidence: Boolean(evidenceBody?.low_confidence ?? meta.lowConfidence),
      version: evidenceBody?.version ?? meta.version ?? null,
      scoreString:
        typeof evidenceBody?.score_string === "string"
          ? evidenceBody.score_string
          : null,
      reportSkipReason,
    },
    evidence: {
      segments: Array.isArray(evidenceBody?.segments) ? evidenceBody.segments : [],
      sentenceScores: Array.isArray(evidenceBody?.sentence_scores)
        ? evidenceBody.sentence_scores
        : [],
      lowConfidenceReasons: Array.isArray(evidenceBody?.low_confidence_reasons)
        ? evidenceBody.low_confidence_reasons
        : [],
    },
    // Only a real Sapling https URL — never constructed from report id.
    openUrl,
    downloadUrl: null,
    limitations,
    evidenceFromCache: Boolean(fromCache),
    evidencePersisted: Boolean(asEvidenceObject(plain?.reportEvidence)),
  };
}

function buildPlagiarismDetailedReport({ row, evidence, context, fromCache }) {
  const plain = asPlain(row) || {};
  const evidenceBody = asEvidenceObject(evidence) || {};
  const meta =
    plain?.providerMeta && typeof plain.providerMeta === "object"
      ? plain.providerMeta
      : {};
  const ctx = context && typeof context === "object" ? context : {};
  const rowSources = Array.isArray(plain?.matchedSources) ? plain.matchedSources : [];
  const rowPassages = Array.isArray(plain?.highlightedPassages)
    ? plain.highlightedPassages
    : [];
  const matchedSources =
    rowSources.length > 0 ? rowSources : mapEvidenceSources(evidenceBody);
  const highlightedPassages =
    rowPassages.length > 0 ? rowPassages : mapEvidencePassages(evidenceBody);
  const documentText =
    resolveProviderDocumentText(evidenceBody) ||
    reconstructTextFromSentences(evidenceBody?.sentences) ||
    ctx.submissionText ||
    "";
  const legacyMissingEvidence = !hasDetailedPlagiarismEvidence(evidenceBody, {
    ...plain,
    matchedSources,
    highlightedPassages,
  });

  const rowScore =
    plain?.similarityPercent != null &&
    Number.isFinite(Number(plain.similarityPercent))
      ? Number(plain.similarityPercent)
      : null;
  const evidenceScore = toPercentFromFraction(evidenceBody?.similarity);
  const similarityPercent =
    plain?.status === "completed" || rowScore != null || evidenceScore != null
      ? rowScore != null
        ? rowScore
        : evidenceScore
      : null;

  const providerCandidates = [plain?.provider, meta.provider]
    .map((value) => (value != null ? String(value).trim() : ""))
    .filter(Boolean);
  const provider =
    providerCandidates.find((value) => value !== "none") ||
    providerCandidates[0] ||
    "none";

  return {
    reportKind: "plagiarism",
    checkId: plain?._id || null,
    provider,
    providerReportId: plain?.providerReportId || null,
    status: plain?.status || "unknown",
    mode: plain?.mode || "external_sources",
    checkedAt: plain?.completedAt || plain?.requestedAt || null,
    assignmentTitle: ctx.assignmentTitle || "",
    student: ctx.student || null,
    originalFileName: ctx.originalFileName || "",
    submissionText: ctx.submissionText || "",
    documentText,
    textSource: (() => {
      if (typeof evidenceBody?.text === "string" && evidenceBody.text.trim()) {
        return "provider";
      }
      if (Array.isArray(evidenceBody?.sentences) && evidenceBody.sentences.length) {
        return "provider_sentences";
      }
      if (ctx.submissionText) return "submission_answer";
      return "unavailable";
    })(),
    summary: {
      similarityPercent,
      plagiarismDetected:
        evidenceBody?.plagiarism_detected ?? meta.plagiarismDetected ?? null,
      exactSimilarity:
        evidenceBody?.exact_similarity != null
          ? Number(evidenceBody.exact_similarity)
          : null,
      minorChangesSimilarity:
        evidenceBody?.minor_changes_similarity != null
          ? Number(evidenceBody.minor_changes_similarity)
          : null,
      matchedWords: evidenceBody?.matched_words ?? null,
      textWords: evidenceBody?.text_words ?? null,
      version: evidenceBody?.version ?? meta.version ?? null,
      matchCount: matchedSources.length || meta.matchCount || 0,
    },
    matchedSources,
    highlightedPassages,
    sentences: Array.isArray(evidenceBody?.sentences) ? evidenceBody.sentences : [],
    searchCoverage:
      evidenceBody?.search_coverage && typeof evidenceBody.search_coverage === "object"
        ? evidenceBody.search_coverage
        : null,
    limitations: buildPlagiarismReportLimitations(
      evidenceBody,
      highlightedPassages,
      matchedSources,
      documentText,
      { legacyMissingEvidence }
    ),
    evidenceFromCache: Boolean(fromCache),
    evidencePersisted: Boolean(asEvidenceObject(plain?.reportEvidence)),
    openUrl: null,
    downloadUrl: null,
  };
}

module.exports = {
  loadOwnedSubmissionContext,
  resolveProviderDocumentText,
  reconstructTextFromSentenceScores,
  reconstructTextFromSentences,
  asEvidenceObject,
  hasDetailedAiEvidence,
  hasDetailedPlagiarismEvidence,
  buildAiDetailedReport,
  buildPlagiarismDetailedReport,
  toPercentFromFraction,
  mapEvidenceSources,
  mapEvidencePassages,
  resolveAiHostedOpenUrl,
};
