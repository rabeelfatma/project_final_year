/**
 * Pure helpers for Teacher AI / Plagiarism detailed reports.
 * Never invents highlights, sources, verdicts, or percentages.
 *
 * Sapling offsets are Unicode code points — slice with Array.from.
 */
import {
  escapeHtml,
  safeFilePart,
  downloadBlob,
  printHtmlDocument,
} from "./profileDocumentExport";

/**
 * Extract the detailed report object from a teacherService API result.
 * Handles `{ report }`, nested `{ data: { report } }`, and already-unwrapped reports.
 * Never invents a report when the payload is only a list-row without detail fields.
 */
export function extractDetailedDetectionReport(apiResult) {
  if (!apiResult || typeof apiResult !== "object") return null;
  if (apiResult.thrown || apiResult.success === false) return null;

  const candidates = [
    apiResult.report,
    apiResult.data?.report,
    apiResult.data,
    apiResult,
  ];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      continue;
    }
    // Prefer payloads that look like the detailed report DTO.
    if (
      candidate.summary ||
      candidate.documentText != null ||
      candidate.submissionText != null ||
      candidate.evidence ||
      Array.isArray(candidate.matchedSources) ||
      Array.isArray(candidate.highlightedPassages) ||
      candidate.reportKind
    ) {
      return candidate;
    }
  }
  return null;
}

function finiteOrNull(value) {
  if (value === null || value === undefined) return null;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

/**
 * Fill gaps in an API detailed report from the same persisted check row shown
 * on the assignment card. Never invents scores, providers, text, or sources.
 */
export function hydrateDetailedDetectionReportFromCheck(
  report,
  { kind = "ai", checkRow = null, cardRow = null } = {}
) {
  if (!report || typeof report !== "object") return null;
  const isAi = kind === "ai" || kind === "ai_detection";
  const check = checkRow && typeof checkRow === "object" ? checkRow : null;
  const card = cardRow && typeof cardRow === "object" ? cardRow : null;
  const summary =
    report.summary && typeof report.summary === "object" ? { ...report.summary } : {};

  if (isAi) {
    if (finiteOrNull(summary.aiProbability) == null) {
      const fromReport = finiteOrNull(report.aiProbability);
      const fromCheck = finiteOrNull(check?.aiProbability);
      const fromCard = finiteOrNull(card?.aiProbability);
      summary.aiProbability = fromReport ?? fromCheck ?? fromCard;
    }
    if (summary.verdict == null || summary.verdict === "") {
      summary.verdict =
        report.verdict ??
        check?.verdict ??
        check?.providerMeta?.verdict ??
        null;
    }
  } else if (finiteOrNull(summary.similarityPercent) == null) {
    const fromReport = finiteOrNull(report.similarityPercent);
    const fromCheck = finiteOrNull(check?.similarityPercent);
    const fromCard = finiteOrNull(card?.similarityPercent);
    summary.similarityPercent = fromReport ?? fromCheck ?? fromCard;
  }

  const providerCandidates = [
    report.provider,
    check?.provider,
    check?.providerMeta?.provider,
  ]
    .map((value) => (value != null ? String(value).trim() : ""))
    .filter(Boolean);
  const provider =
    providerCandidates.find((value) => value !== "none") ||
    providerCandidates[0] ||
    "none";

  const assignmentTitle =
    (report.assignmentTitle && String(report.assignmentTitle).trim()) ||
    (check?.assignmentTitle && String(check.assignmentTitle).trim()) ||
    (card?.assignmentTitle && String(card.assignmentTitle).trim()) ||
    "";

  const student =
    report.student && (report.student.name || report.student.email)
      ? report.student
      : check?.student && (check.student.name || check.student.email)
        ? check.student
        : card?.student && (card.student.name || card.student.email)
          ? card.student
          : report.student || check?.student || card?.student || null;

  const documentText =
    String(report.documentText || "").trim() ||
    String(report.submissionText || "").trim() ||
    "";

  const matchedSources =
    Array.isArray(report.matchedSources) && report.matchedSources.length
      ? report.matchedSources
      : Array.isArray(check?.matchedSources) && check.matchedSources.length
        ? check.matchedSources
        : Array.isArray(report.matchedSources)
          ? report.matchedSources
          : [];
  const highlightedPassages =
    Array.isArray(report.highlightedPassages) && report.highlightedPassages.length
      ? report.highlightedPassages
      : Array.isArray(check?.highlightedPassages) && check.highlightedPassages.length
        ? check.highlightedPassages
        : Array.isArray(report.highlightedPassages)
          ? report.highlightedPassages
          : [];

  const checkedAt =
    report.checkedAt ||
    check?.completedAt ||
    check?.requestedAt ||
    card?.requestedAt ||
    null;

  const checkId =
    report.checkId ||
    check?._id ||
    check?.id ||
    null;

  return {
    ...report,
    reportKind: report.reportKind || (isAi ? "ai_detection" : "plagiarism"),
    checkId,
    provider: provider || report.provider || "none",
    assignmentTitle,
    student,
    checkedAt,
    documentText: report.documentText || documentText,
    submissionText: report.submissionText || documentText,
    summary,
    matchedSources,
    highlightedPassages,
    evidence: report.evidence || {
      segments: [],
      sentenceScores: [],
      lowConfidenceReasons: [],
    },
  };
}

export function unicodeSlice(text, start, end) {
  const chars = Array.from(String(text || ""));
  const from = Math.max(0, Number(start) || 0);
  const to = Math.min(chars.length, Number(end) || 0);
  if (to <= from) return "";
  return chars.slice(from, to).join("");
}

/** Compact label used in meta grids. */
export function formatVerdictLabel(verdict) {
  const value = String(verdict || "").trim().toLowerCase();
  if (!value) return null;
  if (value === "ai") return "AI";
  if (value === "human") return "Human";
  if (value === "mixed") return "Mixed";
  if (value === "insufficient_text") return "Insufficient text";
  return value;
}

/**
 * Sapling-style professional verdict phrasing — only from provider verdict.
 * Never invents a verdict from a percentage alone.
 */
export function formatProfessionalVerdict(verdict, { flaggedCount = 0 } = {}) {
  const value = String(verdict || "").trim().toLowerCase();
  if (!value) return null;
  if (value === "ai") return "Likely AI-generated";
  if (value === "human") return "Human-written";
  if (value === "mixed") {
    if (flaggedCount > 0) {
      return `Mixed: ${flaggedCount} passage${flaggedCount === 1 ? "" : "s"} likely AI-generated`;
    }
    return "Mixed: some passages are likely AI-generated";
  }
  if (value === "insufficient_text") return "Insufficient text to score reliably";
  return value;
}

export function formatCheckedAt(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleString();
}

export function formatPercentOrNA(value) {
  if (value === null || value === undefined) return "N/A";
  if (!Number.isFinite(Number(value))) return "N/A";
  const n = Number(value);
  // Keep one decimal when not integer (Sapling-style), else whole number.
  return Number.isInteger(n) ? `${n}%` : `${Math.round(n * 10) / 10}%`;
}

export function formatScoreCircleValue(value) {
  if (value === null || value === undefined) return null;
  if (!Number.isFinite(Number(value))) return null;
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

export function countWords(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function countCharacters(text) {
  return Array.from(String(text || "")).length;
}

export function describeOverallAiResult(report) {
  const verdict = formatProfessionalVerdict(report?.summary?.verdict, {
    flaggedCount: buildFlaggedAiPassages(report).length,
  });
  const pct = formatPercentOrNA(report?.summary?.aiProbability);
  if (!verdict && pct === "N/A") {
    return "No completed AI detection score or verdict is available for this check.";
  }
  if (verdict && pct !== "N/A") {
    return `Overall AI likelihood ${pct}. Provider verdict: ${verdict}.`;
  }
  if (verdict) return `Provider verdict: ${verdict}.`;
  return `Overall AI likelihood ${pct}.`;
}

export function describeOverallPlagiarismResult(report) {
  const pct = formatPercentOrNA(report?.summary?.similarityPercent);
  if (pct === "N/A") {
    return "No completed web-source similarity score is available for this check.";
  }
  const matched = Array.isArray(report?.matchedSources)
    ? report.matchedSources.length
    : 0;
  const zeroNote =
    Number(report?.summary?.similarityPercent) === 0
      ? " A 0% web-source score is not proof that no plagiarism exists."
      : "";
  return `Web-source similarity ${pct}${
    matched ? ` across ${matched} matched source${matched === 1 ? "" : "s"}` : ""
  }. This is not peer/student-repository plagiarism.${zeroNote}`;
}

/**
 * Resolve a Unicode code-point offset range against the exact document text
 * used for highlighting. Returns null for missing/invalid/out-of-range offsets.
 */
export function resolveUnicodeOffsetRange(documentText, start, end) {
  const chars = Array.from(String(documentText || ""));
  const s = Number(start);
  const e = Number(end);
  if (!chars.length) return null;
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null;
  if (s < 0 || s >= chars.length) return null;
  const startIdx = Math.max(0, Math.floor(s));
  const endIdx = Math.min(chars.length, Math.ceil(e));
  if (endIdx <= startIdx) return null;
  return { start: startIdx, end: endIdx, length: chars.length };
}

/**
 * Build highlight tokens from provider ranges using Unicode code-point offsets.
 * ranges: [{ start, end, level, title, meta, selected, passageIndex }]
 * Selected ranges paint on top so overlapping passages remain clickable.
 * Does not invent offsets; invalid ranges are skipped.
 */
export function buildHighlightTokens(documentText, ranges) {
  const text = String(documentText || "");
  const chars = Array.from(text);
  if (!chars.length) return [];

  const valid = (Array.isArray(ranges) ? ranges : [])
    .map((range) => {
      const resolved = resolveUnicodeOffsetRange(text, range?.start, range?.end);
      if (!resolved) return null;
      return {
        start: resolved.start,
        end: resolved.end,
        level: range.level || "match",
        title: range.title || "",
        meta: range.meta || null,
        selected: Boolean(range.selected),
        passageIndex:
          range.passageIndex != null && Number.isFinite(Number(range.passageIndex))
            ? Number(range.passageIndex)
            : null,
      };
    })
    .filter(Boolean);

  if (!valid.length) {
    return [{ type: "text", text }];
  }

  // Paint non-selected first, then selected on top (supports overlapping spans).
  const ordered = [...valid].sort((a, b) => {
    if (a.selected !== b.selected) return a.selected ? 1 : -1;
    return a.start - b.start || b.end - a.end;
  });

  const paint = Array.from({ length: chars.length }, () => null);
  for (const range of ordered) {
    for (let i = range.start; i < range.end; i += 1) {
      paint[i] = {
        level: range.level,
        title: range.title,
        meta: range.meta,
        selected: range.selected,
        passageIndex: range.passageIndex,
        rangeStart: range.start,
        rangeEnd: range.end,
      };
    }
  }

  const tokens = [];
  let i = 0;
  while (i < chars.length) {
    const cell = paint[i];
    if (!cell) {
      let j = i + 1;
      while (j < chars.length && !paint[j]) j += 1;
      tokens.push({
        type: "text",
        text: chars.slice(i, j).join(""),
      });
      i = j;
      continue;
    }
    let j = i + 1;
    while (
      j < chars.length &&
      paint[j] &&
      paint[j].level === cell.level &&
      paint[j].selected === cell.selected &&
      paint[j].passageIndex === cell.passageIndex &&
      paint[j].rangeStart === cell.rangeStart &&
      paint[j].rangeEnd === cell.rangeEnd
    ) {
      j += 1;
    }
    tokens.push({
      type: "mark",
      text: chars.slice(i, j).join(""),
      level: cell.level,
      title: cell.title,
      meta: cell.meta,
      selected: cell.selected,
      passageIndex: cell.passageIndex,
      rangeStart: cell.rangeStart,
      rangeEnd: cell.rangeEnd,
    });
    i = j;
  }
  return tokens.filter((token) => token.text);
}

export function aiScoreToLevel(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return "ai-flagged";
  if (n >= 0.8) return "ai-high";
  if (n >= 0.5) return "ai-mid";
  return "ai-low";
}

export function scoreCircleTone(percent, kind = "ai") {
  if (percent === null || percent === undefined || !Number.isFinite(Number(percent))) {
    return "neutral";
  }
  const n = Number(percent);
  if (kind === "plagiarism") {
    if (n >= 40) return "alert";
    if (n >= 15) return "warn";
    return "ok";
  }
  // AI: higher = more AI-like → alert/red like Sapling
  if (n >= 50) return "alert";
  if (n >= 20) return "warn";
  return "ok";
}

export function buildAiHighlightRanges(report) {
  const segments = Array.isArray(report?.evidence?.segments)
    ? report.evidence.segments
    : [];
  if (segments.length) {
    return segments
      .map((segment) => ({
        start: segment.start,
        end: segment.end,
        // Level retained for tooling; UI paints all AI marks light red/pink (Sapling-style).
        level: aiScoreToLevel(segment.score),
        title:
          segment.score != null && Number.isFinite(Number(segment.score))
            ? `AI passage score ${Number(segment.score).toFixed(2)}`
            : "AI-flagged passage",
        meta: { kind: "segment", score: segment.score },
      }))
      .filter((r) => Number.isFinite(Number(r.start)) && Number.isFinite(Number(r.end)));
  }

  const sentences = Array.isArray(report?.evidence?.sentenceScores)
    ? report.evidence.sentenceScores
    : [];
  return sentences
    .filter((s) => Number(s?.score) >= 0.5)
    .map((s) => ({
      start: s.start,
      end: s.end,
      level: aiScoreToLevel(s.score),
      title:
        s.score != null && Number.isFinite(Number(s.score))
          ? `AI sentence score ${Number(s.score).toFixed(2)}`
          : "AI-flagged sentence",
      meta: { kind: "sentence", score: s.score, sentence: s.sentence },
    }))
    .filter((r) => Number.isFinite(Number(r.start)) && Number.isFinite(Number(r.end)));
}

export function buildFlaggedAiPassages(report) {
  const documentText = String(report?.documentText || report?.submissionText || "");
  const segments = Array.isArray(report?.evidence?.segments)
    ? report.evidence.segments
    : [];
  if (segments.length) {
    return segments
      .map((segment, index) => {
        const start = Number(segment.start);
        const end = Number(segment.end);
        const text =
          Number.isFinite(start) && Number.isFinite(end) && documentText
            ? unicodeSlice(documentText, start, end)
            : "";
        const score =
          segment.score != null && Number.isFinite(Number(segment.score))
            ? Number(segment.score)
            : null;
        return {
          id: `flag-${index + 1}`,
          number: index + 1,
          score,
          scorePercent:
            score != null ? Math.round(score * 1000) / 10 : null,
          text: text || "(Passage text unavailable for the stored offsets.)",
          start: Number.isFinite(start) ? start : null,
          end: Number.isFinite(end) ? end : null,
        };
      })
      .filter((p) => p.start != null && p.end != null);
  }

  const sentences = Array.isArray(report?.evidence?.sentenceScores)
    ? report.evidence.sentenceScores
    : [];
  return sentences
    .filter((s) => Number(s?.score) >= 0.5)
    .map((s, index) => {
      const start = Number(s.start);
      const end = Number(s.end);
      const fromDoc =
        Number.isFinite(start) && Number.isFinite(end) && documentText
          ? unicodeSlice(documentText, start, end)
          : "";
      const score =
        s.score != null && Number.isFinite(Number(s.score)) ? Number(s.score) : null;
      return {
        id: `flag-${index + 1}`,
        number: index + 1,
        score,
        scorePercent: score != null ? Math.round(score * 1000) / 10 : null,
        text:
          fromDoc ||
          String(s.sentence || "").trim() ||
          "(Passage text unavailable for the stored offsets.)",
        start: Number.isFinite(start) ? start : null,
        end: Number.isFinite(end) ? end : null,
      };
    });
}

export function plagiarismMatchLevel(matchType, { selected = false } = {}) {
  const minor = String(matchType || "").toLowerCase() === "minor_changes";
  if (selected) return minor ? "plag-selected-minor" : "plag-selected-exact";
  return minor ? "plag-minor" : "plag-exact";
}

/**
 * Build plagiarism highlight ranges from genuine provider offsets only.
 * @param {object} report
 * @param {{ selectedIndex?: number|null, documentText?: string }} [options]
 */
export function buildPlagiarismHighlightRanges(
  report,
  { selectedIndex = null, documentText = "" } = {}
) {
  const passages = resolvePlagiarismPassages(report);
  const text =
    documentText ||
    report?.documentText ||
    report?.submissionText ||
    "";
  return passages
    .map((passage, index) => {
      const resolved = resolveUnicodeOffsetRange(text, passage?.start, passage?.end);
      if (!resolved) return null;
      const selected =
        selectedIndex != null &&
        Number.isFinite(Number(selectedIndex)) &&
        Number(selectedIndex) === index;
      return {
        start: resolved.start,
        end: resolved.end,
        selected,
        passageIndex: index,
        level: plagiarismMatchLevel(passage.matchType, { selected }),
        title:
          passage.title ||
          passage.sourceTitle ||
          passage.url ||
          `Matched source ${index + 1}`,
        meta: {
          kind: "passage",
          url: passage.url || "",
          matchType: passage.matchType || "",
          sourceExcerpt: passage.sourceExcerpt || "",
          text: passage.text || "",
          passageIndex: index,
          selected,
        },
      };
    })
    .filter(Boolean);
}

/** Whether a passage has usable offsets inside the report document text. */
export function passageHasNavigableOffsets(passage, documentText) {
  return Boolean(
    resolveUnicodeOffsetRange(documentText, passage?.start, passage?.end)
  );
}

export function normalizeMatchedSources(report) {
  const sources = Array.isArray(report?.matchedSources) ? report.matchedSources : [];
  return sources
    .map((source, index) => {
      const percent =
        source.percent != null && Number.isFinite(Number(source.percent))
          ? Number(source.percent)
          : source.score != null && Number.isFinite(Number(source.score))
            ? Number(source.score)
            : null;
      return {
        id: `source-${index}`,
        title: source.title || source.domain || `Source ${index + 1}`,
        url: source.url || "",
        domain: source.domain || "",
        percent,
        excerpt: source.excerpt || source.detail || "",
        verified: source.verified || "",
        matchedWords: source.matchedWords ?? null,
      };
    })
    .filter((source) => source.url || source.title || source.excerpt);
}

export function hasAiPassageEvidence(report) {
  return (
    (Array.isArray(report?.evidence?.segments) && report.evidence.segments.length > 0) ||
    (Array.isArray(report?.evidence?.sentenceScores) &&
      report.evidence.sentenceScores.some((s) => Number(s?.score) >= 0.5))
  );
}

export function hasPlagiarismPassageEvidence(report) {
  const passages = resolvePlagiarismPassages(report);
  return passages.some(
    (p) => Number.isFinite(Number(p?.start)) && Number.isFinite(Number(p?.end))
  );
}

/**
 * Genuine Sapling passage-level matches only.
 * Uses report.highlightedPassages (mapped from sources[].spans on the server).
 * Never fabricates passages from sentences or source blurbs.
 */
export function resolvePlagiarismPassages(report) {
  const rows = Array.isArray(report?.highlightedPassages)
    ? report.highlightedPassages
    : [];
  return rows.filter((passage) => {
    if (!passage || typeof passage !== "object") return false;
    const hasText =
      (typeof passage.text === "string" && passage.text.trim()) ||
      (typeof passage.sourceExcerpt === "string" &&
        passage.sourceExcerpt.trim());
    const hasOffsets =
      Number.isFinite(Number(passage.start)) &&
      Number.isFinite(Number(passage.end)) &&
      Number(passage.end) > Number(passage.start);
    return Boolean(hasText || hasOffsets);
  });
}

function tokensToHtml(tokens) {
  return (tokens || [])
    .map((token) => {
      if (token.type === "mark") {
        return `<mark class="mark mark--${escapeHtml(token.level)}">${escapeHtml(
          token.text
        )}</mark>`;
      }
      return escapeHtml(token.text);
    })
    .join("");
}

export function buildProfessionalReportHtml(report, reportKind = "ai") {
  const isAi = reportKind === "ai" || reportKind === "ai_detection";
  const documentText = report?.documentText || report?.submissionText || "";
  const words = countWords(documentText);
  const chars = countCharacters(documentText);
  const studentName = report?.student?.name || "Student";
  const studentExtra = report?.student?.registrationNumber
    ? ` · ${report.student.registrationNumber}`
    : "";

  if (isAi) {
    const pct = report?.summary?.aiProbability;
    const circle = formatScoreCircleValue(pct);
    const flagged = buildFlaggedAiPassages(report);
    const verdict =
      formatProfessionalVerdict(report?.summary?.verdict, {
        flaggedCount: flagged.length,
      }) || "Verdict not supplied by provider";
    const tokens = buildHighlightTokens(documentText, buildAiHighlightRanges(report));
    const tone = scoreCircleTone(pct, "ai");
    const flaggedHtml = flagged.length
      ? flagged
          .map(
            (p) => `<article class="flag">
  <header><span>Passage ${p.number}</span><strong>${
              p.scorePercent != null ? `${p.scorePercent}%` : "Score N/A"
            }</strong></header>
  <p>${escapeHtml(p.text)}</p>
</article>`
          )
          .join("")
      : `<p class="muted">No flagged passages were returned by the provider for this check.</p>`;

    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/>
<title>AI Detection Report — QuickCheck Hub</title>
<style>
  body{font-family:Georgia,"Times New Roman",serif;color:#111827;margin:28px;background:#fff}
  h1{font-size:22px;margin:0 0 4px;font-family:Segoe UI,Arial,sans-serif}
  .sub{color:#6b7280;font-size:12px;margin-bottom:18px;font-family:Segoe UI,Arial,sans-serif}
  .hero{display:flex;gap:24px;align-items:center;margin:18px 0 22px;padding:18px;border:1px solid #e5e7eb;border-radius:16px;background:#fafafa}
  .circle{width:132px;height:132px;border-radius:999px;display:flex;align-items:center;justify-content:center;flex-direction:column;border:10px solid #e5e7eb;background:#fff;font-family:Segoe UI,Arial,sans-serif}
  .circle.alert{border-color:#ef4444;color:#b91c1c}
  .circle.warn{border-color:#f59e0b;color:#b45309}
  .circle.ok{border-color:#10b981;color:#047857}
  .circle.neutral{border-color:#9ca3af;color:#6b7280}
  .circle .pct{font-size:34px;font-weight:800;line-height:1}
  .circle .lbl{font-size:11px;margin-top:4px;text-transform:uppercase;letter-spacing:.04em}
  .verdict{font-size:22px;font-weight:700;margin:0 0 8px;font-family:Segoe UI,Arial,sans-serif}
  .explain{color:#374151;font-size:14px;line-height:1.5;max-width:36rem}
  .meta{display:grid;grid-template-columns:160px 1fr;gap:6px 12px;font-size:13px;font-family:Segoe UI,Arial,sans-serif;margin:16px 0}
  .meta span{color:#6b7280}
  h2{font-size:16px;margin:22px 0 8px;font-family:Segoe UI,Arial,sans-serif;border-bottom:1px solid #e5e7eb;padding-bottom:6px}
  .doc{white-space:pre-wrap;line-height:1.7;font-size:14px;padding:14px;border:1px solid #e5e7eb;border-radius:12px;background:#fff}
  mark.mark--ai-flagged,mark.mark--ai-high,mark.mark--ai-mid,mark.mark--ai-low{background:#fecaca;color:inherit;padding:0 .05em;border-radius:2px}
  .flag{border:1px solid #fecaca;background:#fff1f2;border-radius:10px;padding:10px 12px;margin:8px 0}
  .flag header{display:flex;justify-content:space-between;font-family:Segoe UI,Arial,sans-serif;font-size:12px;margin-bottom:6px}
  .note,.disclaimer{font-size:12px;color:#6b7280;font-family:Segoe UI,Arial,sans-serif;margin-top:14px}
  .caution{background:#fffbeb;border:1px solid #fcd34d;color:#92400e;padding:10px 12px;border-radius:10px;font-size:13px;font-family:Segoe UI,Arial,sans-serif}
  ul.limits{font-size:12px;color:#92400e}
  @media print{body{margin:12px}}
</style></head><body>
  <h1>AI Detection Report</h1>
  <div class="sub">QuickCheck Hub · Generated ${escapeHtml(new Date().toLocaleString())}</div>
  <section class="hero">
    <div class="circle ${tone}"><div class="pct">${
      circle != null ? escapeHtml(circle) + "%" : "N/A"
    }</div><div class="lbl">AI score</div></div>
    <div>
      <p class="verdict">${escapeHtml(verdict)}</p>
      <p class="explain">${escapeHtml(describeOverallAiResult(report))}</p>
    </div>
  </section>
  <div class="meta">
    <span>Assignment</span><div>${escapeHtml(report?.assignmentTitle || "Assignment")}</div>
    <span>Student</span><div>${escapeHtml(studentName + studentExtra)}</div>
    <span>Checked</span><div>${escapeHtml(formatCheckedAt(report?.checkedAt))}</div>
    <span>Provider</span><div>${escapeHtml(String(report?.provider || "none"))}${
      report?.summary?.version ? ` · ${escapeHtml(String(report.summary.version))}` : ""
    }</div>
    <span>Words</span><div>${words}</div>
    <span>Characters</span><div>${chars}</div>
  </div>
  ${
    report?.summary?.lowConfidence
      ? `<div class="caution">Caution: the provider flagged this result as low confidence (for example short or out-of-scope text). Interpret carefully.</div>`
      : ""
  }
  ${
    Array.isArray(report?.limitations) && report.limitations.length
      ? `<ul class="limits">${report.limitations
          .map((l) => `<li>${escapeHtml(l)}</li>`)
          .join("")}</ul>`
      : ""
  }
  <h2>Checked Text</h2>
  <div class="doc">${
    tokens.length
      ? tokensToHtml(tokens)
      : escapeHtml(documentText || "Complete student submission text is not available.")
  }</div>
  <h2>Flagged Passages</h2>
  ${flaggedHtml}
  <p class="disclaimer">AI detection indicators are not proof of misconduct. Use them with academic judgment and additional evidence.</p>
</body></html>`;
  }

  const pct = report?.summary?.similarityPercent;
  const circle = formatScoreCircleValue(pct);
  const tone = scoreCircleTone(pct, "plagiarism");
  const sources = normalizeMatchedSources(report);
  const tokens = buildHighlightTokens(
    documentText,
    buildPlagiarismHighlightRanges(report)
  );
  const sourcesHtml = sources.length
    ? sources
        .map((s) => {
          const title = s.url
            ? `<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(
                s.title
              )}</a>`
            : escapeHtml(s.title);
          return `<article class="source">
  <header>${title}${
            s.percent != null ? ` <strong>${escapeHtml(formatPercentOrNA(s.percent))}</strong>` : ""
          }</header>
  <div class="smeta">${escapeHtml(
    [s.domain, s.verified, s.matchedWords != null ? `${s.matchedWords} matched words` : ""]
      .filter(Boolean)
      .join(" · ")
  )}</div>
  ${s.excerpt ? `<p>${escapeHtml(s.excerpt)}</p>` : ""}
  ${s.url ? `<div class="url">${escapeHtml(s.url)}</div>` : ""}
</article>`;
        })
        .join("")
    : `<p class="muted">No matched web sources were supplied by the provider.</p>`;

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/>
<title>Plagiarism Report — QuickCheck Hub</title>
<style>
  body{font-family:Georgia,"Times New Roman",serif;color:#111827;margin:28px;background:#fff}
  h1{font-size:22px;margin:0 0 4px;font-family:Segoe UI,Arial,sans-serif}
  .sub{color:#6b7280;font-size:12px;margin-bottom:18px;font-family:Segoe UI,Arial,sans-serif}
  .hero{display:flex;gap:24px;align-items:center;margin:18px 0 22px;padding:18px;border:1px solid #e5e7eb;border-radius:16px;background:#fafafa}
  .circle{width:132px;height:132px;border-radius:999px;display:flex;align-items:center;justify-content:center;flex-direction:column;border:10px solid #e5e7eb;background:#fff;font-family:Segoe UI,Arial,sans-serif}
  .circle.alert{border-color:#f59e0b;color:#b45309}
  .circle.warn{border-color:#38bdf8;color:#0369a1}
  .circle.ok{border-color:#10b981;color:#047857}
  .circle.neutral{border-color:#9ca3af;color:#6b7280}
  .circle .pct{font-size:34px;font-weight:800;line-height:1}
  .circle .lbl{font-size:11px;margin-top:4px;text-transform:uppercase;letter-spacing:.04em}
  .verdict{font-size:20px;font-weight:700;margin:0 0 8px;font-family:Segoe UI,Arial,sans-serif}
  .explain{color:#374151;font-size:14px;line-height:1.5;max-width:36rem}
  .meta{display:grid;grid-template-columns:160px 1fr;gap:6px 12px;font-size:13px;font-family:Segoe UI,Arial,sans-serif;margin:16px 0}
  .meta span{color:#6b7280}
  h2{font-size:16px;margin:22px 0 8px;font-family:Segoe UI,Arial,sans-serif;border-bottom:1px solid #e5e7eb;padding-bottom:6px}
  .doc{white-space:pre-wrap;line-height:1.7;font-size:14px;padding:14px;border:1px solid #e5e7eb;border-radius:12px}
  mark.mark--plag-exact{background:#fde68a;padding:0 .05em;border-radius:2px}
  mark.mark--plag-minor{background:#bae6fd;padding:0 .05em;border-radius:2px}
  .source{border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;margin:8px 0;font-family:Segoe UI,Arial,sans-serif;font-size:13px}
  .source header{display:flex;justify-content:space-between;gap:8px;font-weight:700}
  .smeta,.url{color:#6b7280;font-size:12px;margin-top:4px;word-break:break-all}
  .disclaimer{font-size:12px;color:#6b7280;font-family:Segoe UI,Arial,sans-serif;margin-top:14px}
  ul.limits{font-size:12px;color:#92400e}
  @media print{body{margin:12px}}
</style></head><body>
  <h1>Plagiarism Report</h1>
  <div class="sub">QuickCheck Hub · Web-source similarity · Generated ${escapeHtml(
    new Date().toLocaleString()
  )}</div>
  <section class="hero">
    <div class="circle ${tone}"><div class="pct">${
      circle != null ? escapeHtml(circle) + "%" : "N/A"
    }</div><div class="lbl">Similarity</div></div>
    <div>
      <p class="verdict">Web-source similarity</p>
      <p class="explain">${escapeHtml(describeOverallPlagiarismResult(report))}</p>
    </div>
  </section>
  <div class="meta">
    <span>Assignment</span><div>${escapeHtml(report?.assignmentTitle || "Assignment")}</div>
    <span>Student</span><div>${escapeHtml(studentName + studentExtra)}</div>
    <span>Checked</span><div>${escapeHtml(formatCheckedAt(report?.checkedAt))}</div>
    <span>Provider</span><div>${escapeHtml(String(report?.provider || "none"))}${
      report?.summary?.version ? ` · ${escapeHtml(String(report.summary.version))}` : ""
    }</div>
    <span>Matched words</span><div>${
      report?.summary?.matchedWords != null
        ? escapeHtml(String(report.summary.matchedWords))
        : "N/A"
    }</div>
    <span>Text words</span><div>${
      report?.summary?.textWords != null
        ? escapeHtml(String(report.summary.textWords))
        : words || "N/A"
    }</div>
  </div>
  ${
    Array.isArray(report?.limitations) && report.limitations.length
      ? `<ul class="limits">${report.limitations
          .map((l) => `<li>${escapeHtml(l)}</li>`)
          .join("")}</ul>`
      : ""
  }
  <h2>Checked Text</h2>
  <div class="doc">${
    tokens.length
      ? tokensToHtml(tokens)
      : escapeHtml(documentText || "Complete student submission text is not available.")
  }</div>
  <h2>Matched Sources</h2>
  ${sourcesHtml}
  <p class="disclaimer">Matches reflect public web sources returned by the provider. They are not peer comparisons against other students. Indicators are not proof of misconduct.</p>
</body></html>`;
}

export function printProfessionalDetectionReport(report, reportKind = "ai") {
  return printHtmlDocument(buildProfessionalReportHtml(report, reportKind));
}

export async function downloadProfessionalDetectionReportPdf(report, reportKind = "ai") {
  const isAi = reportKind === "ai" || reportKind === "ai_detection";
  const title = isAi ? "AI Detection Report" : "Plagiarism Report";
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 48;
  let y = margin;
  const pageWidth = doc.internal.pageSize.getWidth();
  const maxWidth = pageWidth - margin * 2;

  const line = (text, opts = {}) => {
    const size = opts.size || 11;
    doc.setFontSize(size);
    doc.setFont("helvetica", opts.bold ? "bold" : "normal");
    const lines = doc.splitTextToSize(String(text || ""), maxWidth);
    for (const row of lines) {
      if (y > doc.internal.pageSize.getHeight() - margin) {
        doc.addPage();
        y = margin;
      }
      doc.text(row, margin, y);
      y += size + 4;
    }
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(`QuickCheck Hub — ${title}`, margin, y);
  y += 28;

  if (isAi) {
    const pct = formatPercentOrNA(report?.summary?.aiProbability);
    const flagged = buildFlaggedAiPassages(report);
    const verdict =
      formatProfessionalVerdict(report?.summary?.verdict, {
        flaggedCount: flagged.length,
      }) || "Verdict not supplied by provider";
    line(`AI score: ${pct}`, { bold: true, size: 16 });
    line(verdict, { bold: true, size: 14 });
    line(describeOverallAiResult(report));
  } else {
    line(
      `Similarity: ${formatPercentOrNA(report?.summary?.similarityPercent)}`,
      { bold: true, size: 16 }
    );
    line(describeOverallPlagiarismResult(report));
  }

  y += 6;
  line(`Assignment: ${report?.assignmentTitle || "Assignment"}`);
  line(
    `Student: ${report?.student?.name || "Student"}${
      report?.student?.registrationNumber
        ? ` (${report.student.registrationNumber})`
        : ""
    }`
  );
  line(`Checked: ${formatCheckedAt(report?.checkedAt)}`);
  line(
    `Provider: ${report?.provider || "none"}${
      report?.summary?.version ? ` · ${report.summary.version}` : ""
    }`
  );

  const documentText = report?.documentText || report?.submissionText || "";
  line(`Words: ${countWords(documentText)} · Characters: ${countCharacters(documentText)}`);

  if (Array.isArray(report?.limitations) && report.limitations.length) {
    y += 8;
    line("Evidence notes", { bold: true, size: 13 });
    report.limitations.forEach((item) => line(`• ${item}`));
  }

  y += 8;
  line("Checked Text", { bold: true, size: 13 });
  line(documentText || "Complete student submission text is not available.");

  if (isAi) {
    y += 8;
    line("Flagged Passages", { bold: true, size: 13 });
    const flagged = buildFlaggedAiPassages(report);
    if (!flagged.length) {
      line("No flagged passages were returned by the provider for this check.");
    } else {
      flagged.forEach((p) => {
        line(
          `Passage ${p.number} — ${
            p.scorePercent != null ? `${p.scorePercent}%` : "Score N/A"
          }`,
          { bold: true }
        );
        line(p.text);
        y += 4;
      });
    }
    y += 8;
    line(
      "AI detection indicators are not proof of misconduct. Use them with academic judgment."
    );
  } else {
    y += 8;
    line("Matched Sources", { bold: true, size: 13 });
    const sources = normalizeMatchedSources(report);
    if (!sources.length) {
      line("No matched web sources were supplied by the provider.");
    } else {
      sources.forEach((s) => {
        line(
          `${s.title}${s.percent != null ? ` — ${formatPercentOrNA(s.percent)}` : ""}`,
          { bold: true }
        );
        if (s.url) line(s.url);
        if (s.excerpt) line(s.excerpt);
        y += 4;
      });
    }
    y += 8;
    line(
      "Matches reflect public web sources. They are not peer comparisons against other students."
    );
  }

  const filename = `QuickCheck_${safeFilePart(title)}_${safeFilePart(
    report?.student?.name || "Student"
  )}.pdf`;
  const blob = doc.output("blob");
  downloadBlob(blob, filename);
  return { ok: true, filename };
}
