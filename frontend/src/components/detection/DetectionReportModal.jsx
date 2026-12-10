import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ExternalLink,
  Loader2,
  ScanSearch,
  ShieldAlert,
  X,
} from "lucide-react";
import teacherService from "../../services/teacherService";
import { getApiBaseUrl } from "../../utils/apiBase";
import {
  buildHighlightTokens,
  buildPlagiarismHighlightRanges,
  describeOverallPlagiarismResult,
  formatCheckedAt,
  formatPercentOrNA,
  formatScoreCircleValue,
  hasPlagiarismPassageEvidence,
  normalizeMatchedSources,
  passageHasNavigableOffsets,
  plagiarismMatchLevel,
  resolvePlagiarismPassages,
  resolveUnicodeOffsetRange,
  scoreCircleTone,
} from "../../utils/detectionReportEvidence";

function HighlightedDocument({
  tokens,
  emptyMessage,
  containerRef,
  selectedPassageIndex,
}) {
  useEffect(() => {
    if (
      selectedPassageIndex == null ||
      !Number.isFinite(Number(selectedPassageIndex)) ||
      !containerRef?.current
    ) {
      return;
    }
    const target = containerRef.current.querySelector(
      `[data-passage-index="${Number(selectedPassageIndex)}"]`
    );
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
  }, [selectedPassageIndex, tokens, containerRef]);

  if (!tokens.length) {
    return <p className="qc-detection-report__empty">{emptyMessage}</p>;
  }
  return (
    <div
      className="qc-detection-report__document"
      tabIndex={0}
      ref={containerRef}
    >
      {tokens.map((token, index) =>
        token.type === "mark" ? (
          <mark
            key={`m-${index}`}
            className={`qc-detection-report__mark qc-detection-report__mark--${token.level}${
              token.selected ? " qc-detection-report__mark--selected" : ""
            }`}
            title={token.title || undefined}
            data-passage-index={
              token.passageIndex != null ? String(token.passageIndex) : undefined
            }
            data-offset-start={
              token.rangeStart != null ? String(token.rangeStart) : undefined
            }
            data-offset-end={
              token.rangeEnd != null ? String(token.rangeEnd) : undefined
            }
          >
            {token.text}
          </mark>
        ) : (
          <span key={`t-${index}`}>{token.text}</span>
        )
      )}
    </div>
  );
}

function MetaRow({ label, value }) {
  return (
    <div className="qc-detection-report__meta-row">
      <span className="qc-detection-report__meta-label">{label}</span>
      <span className="qc-detection-report__meta-value">{value}</span>
    </div>
  );
}

function StatCard({ label, value }) {
  return (
    <div className="qc-detection-report__stat-card">
      <span className="qc-detection-report__stat-label">{label}</span>
      <span className="qc-detection-report__stat-value">{value}</span>
    </div>
  );
}

function ScoreCircle({ percent, label, kind }) {
  const display = formatScoreCircleValue(percent);
  const tone = scoreCircleTone(percent, kind);
  return (
    <div
      className={`qc-detection-report__circle qc-detection-report__circle--${tone}`}
      aria-label={`${label}: ${display != null ? `${display}%` : "N/A"}`}
    >
      <span className="qc-detection-report__circle-value">
        {display != null ? (
          <>
            {display}
            <span className="qc-detection-report__circle-unit">%</span>
          </>
        ) : (
          "N/A"
        )}
      </span>
      <span className="qc-detection-report__circle-label">{label}</span>
    </div>
  );
}

function hasPlagiarismProviderEvidence(report) {
  if (!report || typeof report !== "object") return false;
  const summary = report.summary && typeof report.summary === "object" ? report.summary : {};
  if (
    summary.similarityPercent != null &&
    Number.isFinite(Number(summary.similarityPercent))
  ) {
    return true;
  }
  if (report.similarityPercent != null && Number.isFinite(Number(report.similarityPercent))) {
    return true;
  }
  if (Array.isArray(report.matchedSources) && report.matchedSources.length > 0) {
    return true;
  }
  if (
    Array.isArray(report.highlightedPassages) &&
    report.highlightedPassages.length > 0
  ) {
    return true;
  }
  if (Array.isArray(report.sentences) && report.sentences.length > 0) {
    return true;
  }
  if (report.searchCoverage && typeof report.searchCoverage === "object") {
    return true;
  }
  if (summary.plagiarismDetected != null) return true;
  if (summary.matchedWords != null) return true;
  if (summary.exactSimilarity != null || summary.minorChangesSimilarity != null) {
    return true;
  }
  return false;
}

function formatFractionAsPercent(value) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  const n = Number(value);
  // Sapling may return 0–1 fractions or already-percent values.
  const pct = n >= 0 && n <= 1 ? n * 100 : n;
  return `${pct.toFixed(1)}%`;
}

function formatSentenceSimilarity(sentence) {
  const raw =
    sentence?.similarity != null && Number.isFinite(Number(sentence.similarity))
      ? Number(sentence.similarity)
      : sentence?.score != null && Number.isFinite(Number(sentence.score))
        ? Number(sentence.score)
        : null;
  if (raw == null) return null;
  return raw <= 1 ? `${(raw * 100).toFixed(0)}%` : `${raw.toFixed(0)}%`;
}

function sentenceMatchTypeLabel(sentence) {
  const value =
    sentence?.match_type != null && String(sentence.match_type).trim()
      ? String(sentence.match_type).trim()
      : sentence?.matchType != null && String(sentence.matchType).trim()
        ? String(sentence.matchType).trim()
        : "";
  return humanizePlagiarismMatchType(value);
}

function humanizePlagiarismMatchType(value) {
  const raw = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!raw) return null;
  if (raw.includes("exact")) return "Exact Match";
  if (raw.includes("minor")) return "Minor Changes";
  return String(value).trim();
}

function describeSearchCoverageStatus(coverage) {
  const status = String(coverage?.status || "").toLowerCase();
  if (status === "partial") {
    return {
      label: "Partial",
      summary:
        "Some candidate pages could not be fully fetched. Snippet fallbacks may still support matches.",
    };
  }
  if (status === "complete") {
    return {
      label: "Complete",
      summary: "Planned web search queries finished.",
    };
  }
  if (status === "skipped") {
    return {
      label: "Skipped",
      summary:
        "Search was skipped because the text was too short or lacked distinctive phrases.",
    };
  }
  if (status === "failed") {
    return {
      label: "Failed",
      summary: "Web search could not complete for this check.",
    };
  }
  if (coverage?.status) {
    return {
      label: String(coverage.status),
      summary: "Provider search-coverage details.",
    };
  }
  return null;
}

function coverageFieldValue(value) {
  if (value == null || value === "") return null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function pickCoverageField(coverage, ...keys) {
  if (!coverage || typeof coverage !== "object") return null;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(coverage, key) && coverage[key] != null) {
      return coverageFieldValue(coverage[key]);
    }
  }
  return null;
}

export default function DetectionReportModal({
  open,
  loading,
  error,
  reportKind,
  report,
  onClose,
}) {
  const isAi = reportKind === "ai" || reportKind === "ai_detection";
  const title = isAi ? "Sapling AI Detection" : "Sapling Plagiarism Results";

  // Only a genuine Sapling HTTPS URL from the Teacher API — never invent.
  const saplingOpenUrl = useMemo(() => {
    if (!report) return "";
    const url = String(report.openUrl || "").trim();
    return /^https:\/\//i.test(url) ? url : "";
  }, [report]);

  const openOriginalLabel = isAi
    ? "Open Original Sapling AI Report"
    : "Open Original Sapling Plagiarism Report";

  const checkId = report?.checkId ? String(report.checkId) : "";

  const [originalFrameUrl, setOriginalFrameUrl] = useState("");
  const [originalLoading, setOriginalLoading] = useState(false);
  const [originalError, setOriginalError] = useState("");
  const [originalFrameReady, setOriginalFrameReady] = useState(false);
  const [selectedPassageIndex, setSelectedPassageIndex] = useState(null);
  const [passageNavMessage, setPassageNavMessage] = useState("");
  const [showAllSentences, setShowAllSentences] = useState(false);
  const [showAdvancedDetails, setShowAdvancedDetails] = useState(false);
  const checkedTextRef = useRef(null);

  const documentText = !isAi
    ? report?.documentText || report?.submissionText || ""
    : "";

  const plagTokens = useMemo(() => {
    if (isAi || !report) return [];
    return buildHighlightTokens(
      documentText,
      buildPlagiarismHighlightRanges(report, {
        selectedIndex: selectedPassageIndex,
        documentText,
      })
    );
  }, [isAi, report, documentText, selectedPassageIndex]);

  const sources = useMemo(
    () => (isAi || !report ? [] : normalizeMatchedSources(report)),
    [isAi, report]
  );

  const passages = useMemo(() => {
    if (isAi || !report) return [];
    return resolvePlagiarismPassages(report);
  }, [isAi, report]);

  useEffect(() => {
    setSelectedPassageIndex(null);
    setPassageNavMessage("");
    setShowAllSentences(false);
    setShowAdvancedDetails(false);
  }, [open, checkId, isAi]);

  const handlePassageClick = (index, passage) => {
    const resolved = resolveUnicodeOffsetRange(
      documentText,
      passage?.start,
      passage?.end
    );
    if (!resolved) {
      setSelectedPassageIndex(null);
      setPassageNavMessage(
        "This passage cannot be highlighted — offsets are missing or out of range for the checked text."
      );
      return;
    }
    setPassageNavMessage("");
    setSelectedPassageIndex(index);
  };

  const sentences = useMemo(() => {
    if (isAi || !report || !Array.isArray(report.sentences)) return [];
    return report.sentences.filter((row) => row && typeof row === "object");
  }, [isAi, report]);

  const matchedSentences = useMemo(
    () => sentences.filter((row) => row.matched === true),
    [sentences]
  );
  const unmatchedSentences = useMemo(
    () => sentences.filter((row) => row.matched !== true),
    [sentences]
  );
  const visibleSentences = showAllSentences
    ? [...matchedSentences, ...unmatchedSentences]
    : matchedSentences;

  const searchCoverage =
    !isAi && report?.searchCoverage && typeof report.searchCoverage === "object"
      ? report.searchCoverage
      : null;
  const coverageStatus = searchCoverage
    ? describeSearchCoverageStatus(searchCoverage)
    : null;
  const coverageMainFields = searchCoverage
    ? [
        [
          "Candidate URLs",
          pickCoverageField(searchCoverage, "candidate_urls", "candidateUrls"),
        ],
        [
          "Pages fetched",
          pickCoverageField(searchCoverage, "pages_fetched", "pagesFetched"),
        ],
        [
          "Pages failed",
          pickCoverageField(searchCoverage, "pages_failed", "pagesFailed"),
        ],
        [
          "Snippet fallbacks",
          pickCoverageField(
            searchCoverage,
            "snippet_fallbacks",
            "snippetFallbacks"
          ),
        ],
      ].filter(([, value]) => value != null)
    : [];
  const advancedSearchFields = searchCoverage
    ? [
        [
          "Queries planned",
          pickCoverageField(searchCoverage, "queries_planned", "queriesPlanned"),
        ],
        [
          "Queries run",
          pickCoverageField(searchCoverage, "queries_run", "queriesRun"),
        ],
        [
          "Queries failed",
          pickCoverageField(searchCoverage, "queries_failed", "queriesFailed"),
        ],
        [
          "Fallback queries",
          pickCoverageField(
            searchCoverage,
            "fallback_queries_run",
            "fallbackQueriesRun"
          ),
        ],
        ["Sampled", pickCoverageField(searchCoverage, "sampled")],
        [
          "Elapsed (ms)",
          pickCoverageField(searchCoverage, "elapsed_ms", "elapsedMs"),
        ],
        [
          "Search provider",
          pickCoverageField(searchCoverage, "provider"),
        ],
      ].filter(([, value]) => value != null)
    : [];

  const plagHasEvidence = !isAi && hasPlagiarismProviderEvidence(report);
  const matchedSourceCount =
    report?.summary?.matchCount != null &&
    Number.isFinite(Number(report.summary.matchCount))
      ? Number(report.summary.matchCount)
      : sources.length
        ? sources.length
        : null;

  useEffect(() => {
    let cancelled = false;

    async function loadOriginal() {
      if (!open || !saplingOpenUrl) {
        setOriginalFrameUrl("");
        setOriginalLoading(false);
        setOriginalError("");
        setOriginalFrameReady(false);
        return;
      }
      if (!checkId) {
        setOriginalFrameUrl("");
        setOriginalLoading(false);
        setOriginalFrameReady(false);
        setOriginalError(
          `This check is missing an id, so the original Sapling report cannot be loaded in-app. Use ${openOriginalLabel}.`
        );
        return;
      }

      setOriginalLoading(true);
      setOriginalError("");
      setOriginalFrameUrl("");
      setOriginalFrameReady(false);
      try {
        const result = isAi
          ? await teacherService.getAiDetectionOriginalReportHtml(checkId)
          : await teacherService.getPlagiarismOriginalReportHtml(checkId);
        if (cancelled) return;
        if (result?.thrown || result?.success === false) {
          setOriginalFrameUrl("");
          const category = result?.failureCategory
            ? ` (${result.failureCategory})`
            : "";
          setOriginalError(
            `${
              result?.message ||
              "Original Sapling report HTML could not be loaded in-app."
            }${category} Use ${openOriginalLabel} as a fallback.`
          );
          return;
        }

        const embedToken = String(result?.embedToken || "").trim();
        const framePath = String(result?.framePath || "").trim();
        if (embedToken && framePath) {
          const apiBase = getApiBaseUrl().replace(/\/+$/, "");
          const path = framePath.startsWith("/") ? framePath : `/${framePath}`;
          setOriginalFrameUrl(
            `${apiBase}${path}?embed=${encodeURIComponent(embedToken)}`
          );
          return;
        }

        if (result?.html) {
          const blob = new Blob([String(result.html)], { type: "text/html" });
          setOriginalFrameUrl(URL.createObjectURL(blob));
          return;
        }

        setOriginalError(
          `Original Sapling report frame token was missing. Use ${openOriginalLabel} as a fallback.`
        );
      } catch (err) {
        if (cancelled) return;
        setOriginalFrameUrl("");
        setOriginalError(
          `${
            err?.response?.data?.message ||
            err?.message ||
            "Original Sapling report HTML could not be loaded in-app."
          } Use ${openOriginalLabel} as a fallback.`
        );
      } finally {
        if (!cancelled) setOriginalLoading(false);
      }
    }

    loadOriginal();
    return () => {
      cancelled = true;
    };
  }, [open, isAi, saplingOpenUrl, checkId, openOriginalLabel]);

  if (!open) return null;

  const showAiOriginalAttempt = Boolean(isAi && saplingOpenUrl);
  const showAiOriginalFrame = Boolean(showAiOriginalAttempt && originalFrameUrl);
  const showPlagOriginalAttempt = Boolean(!isAi && saplingOpenUrl);

  return (
    <div
      className="qc-modal-backdrop qc-modal-backdrop--elevated qc-detection-report-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) onClose?.();
      }}
    >
      <div
        className={`qc-modal qc-modal--wide qc-detection-report-modal${
          showAiOriginalAttempt || showPlagOriginalAttempt
            ? " qc-detection-report-modal--original"
            : ""
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="qc-detection-report-title"
      >
        <header className="qc-detection-report__header">
          <div className="qc-detection-report__heading">
            {isAi ? (
              <ShieldAlert size={20} aria-hidden="true" />
            ) : (
              <ScanSearch size={20} aria-hidden="true" />
            )}
            <div>
              <h2 id="qc-detection-report-title" className="qc-detection-report__title">
                {title}
              </h2>
              <p className="qc-detection-report__subtitle">
                {isAi
                  ? showAiOriginalFrame
                    ? "Provider: Sapling · Original hosted report only"
                    : saplingOpenUrl
                      ? "Provider: Sapling · Original hosted report"
                      : "Provider: Sapling · No original hosted report"
                  : "Provider: Sapling · Web-source similarity report"}
              </p>
            </div>
          </div>
          <div className="qc-detection-report__actions">
            {saplingOpenUrl ? (
              <a
                className="qc-btn qc-btn-secondary"
                href={saplingOpenUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={14} aria-hidden="true" /> {openOriginalLabel}
              </a>
            ) : null}
            <button
              type="button"
              className="qc-btn qc-btn-ghost"
              onClick={onClose}
              aria-label="Close report"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="qc-detection-report__body">
          {loading ? (
            <div className="qc-detection-report__loading">
              <Loader2 className="animate-spin" size={22} aria-hidden="true" />
              <p>Loading provider report…</p>
            </div>
          ) : error ? (
            <div className="qc-detection-report__error" role="alert">
              {error}
            </div>
          ) : report ? (
            <div
              className={`qc-detection-report__paper${
                isAi ? " qc-detection-report__paper--original-only" : ""
              }`}
            >
              {/* ── AI Detection: original hosted Sapling report only ── */}
              {isAi && showAiOriginalAttempt ? (
                <section
                  className="qc-detection-report__original"
                  aria-label="Original Sapling AI report"
                >
                  <div className="qc-detection-report__panel-head">
                    <h3>Original Sapling AI Report</h3>
                  </div>
                  {originalLoading ? (
                    <div className="qc-detection-report__loading">
                      <Loader2 className="animate-spin" size={22} aria-hidden="true" />
                      <p>Loading original Sapling report…</p>
                    </div>
                  ) : originalFrameUrl ? (
                    <>
                      <iframe
                        className="qc-detection-report__original-frame"
                        title="Original Sapling AI Detection report"
                        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms"
                        referrerPolicy="no-referrer"
                        src={originalFrameUrl}
                        onLoad={() => setOriginalFrameReady(true)}
                      />
                      {!originalFrameReady ? (
                        <p className="qc-detection-report__note">
                          Rendering original Sapling report…
                        </p>
                      ) : null}
                      <p className="qc-detection-report__scope">
                        This is Sapling’s original hosted report. Use Sapling’s own Download PDF
                        control inside the report when available. The external link remains a
                        fallback. Anyone with that link can view it; it is not private to
                        QuickCheck Hub. QuickCheck Hub does not generate Sapling PDF reports.
                      </p>
                    </>
                  ) : (
                    <div className="qc-detection-report__unavailable" role="status">
                      <h3>Original Sapling hosted report unavailable in-app</h3>
                      <p>
                        {originalError ||
                          "The original Sapling AI report could not be embedded."}
                      </p>
                      <p>
                        Use Open Original Sapling AI Report if the provider link is still valid.
                        QuickCheck Hub does not invent a Sapling report or substitute a
                        QuickCheck-generated report.
                      </p>
                    </div>
                  )}
                </section>
              ) : null}

              {isAi && !showAiOriginalAttempt ? (
                <section
                  className="qc-detection-report__unavailable"
                  aria-label="Original Sapling AI report unavailable"
                >
                  <h3>Original Sapling hosted report unavailable</h3>
                  <p>
                    No original Sapling-hosted AI report URL is stored for this check. Re-run AI
                    Detection when Sapling create_report succeeds to obtain one.
                  </p>
                  <p>
                    QuickCheck Hub does not invent a Sapling report URL or show a
                    QuickCheck-generated report in place of Sapling’s original.
                  </p>
                </section>
              ) : null}

              {/* ── Plagiarism: optional hosted frame when URL exists; primary = API results ── */}
              {!isAi && showPlagOriginalAttempt ? (
                <section
                  className="qc-detection-report__original"
                  aria-label="Original Sapling plagiarism report"
                >
                  {originalLoading ? (
                    <div className="qc-detection-report__original-status">
                      <Loader2 className="qc-spin" size={18} aria-hidden="true" />
                      <p>Loading original Sapling plagiarism report…</p>
                    </div>
                  ) : originalFrameUrl ? (
                    <iframe
                      className="qc-detection-report__original-frame"
                      title="Original Sapling plagiarism report"
                      sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                      referrerPolicy="no-referrer"
                      src={originalFrameUrl}
                      onLoad={() => setOriginalFrameReady(true)}
                    />
                  ) : null}
                </section>
              ) : null}

              {!isAi ? (
                plagHasEvidence ? (
                  <>
                    {/* A. Assignment Information */}
                    <section
                      className="qc-detection-report__assignment"
                      aria-label="Assignment Information"
                    >
                      <div className="qc-detection-report__panel-head">
                        <h3>Assignment Information</h3>
                      </div>
                      <div className="qc-detection-report__assignment-grid">
                        <MetaRow
                          label="Assignment"
                          value={report.assignmentTitle || "N/A"}
                        />
                        <MetaRow
                          label="Student"
                          value={report.student?.name || "N/A"}
                        />
                        <MetaRow
                          label="Roll number"
                          value={report.student?.registrationNumber || "N/A"}
                        />
                        <MetaRow
                          label="Checked"
                          value={formatCheckedAt(report.checkedAt)}
                        />
                        <MetaRow label="Provider" value="Sapling" />
                      </div>
                    </section>

                    {/* B. Overall Results */}
                    <section
                      className="qc-detection-report__overall"
                      aria-label="Overall Results"
                    >
                      <div className="qc-detection-report__hero">
                        <ScoreCircle
                          percent={
                            report.summary?.similarityPercent ??
                            report.similarityPercent ??
                            null
                          }
                          label="Web-source"
                          kind="plagiarism"
                        />
                        <div className="qc-detection-report__hero-copy">
                          <p className="qc-detection-report__verdict">
                            Overall Results
                          </p>
                          <p className="qc-detection-report__explain">
                            {describeOverallPlagiarismResult(report)}
                          </p>
                        </div>
                      </div>
                      <div
                        className="qc-detection-report__stats"
                        aria-label="Overall plagiarism metrics"
                      >
                        <StatCard
                          label="Overall Web-Source Similarity"
                          value={formatPercentOrNA(
                            report.summary?.similarityPercent ??
                              report.similarityPercent
                          )}
                        />
                        <StatCard
                          label="Exact Similarity"
                          value={
                            formatFractionAsPercent(
                              report.summary?.exactSimilarity
                            ) || "N/A"
                          }
                        />
                        <StatCard
                          label="Minor-Changes Similarity"
                          value={
                            formatFractionAsPercent(
                              report.summary?.minorChangesSimilarity
                            ) || "N/A"
                          }
                        />
                        <StatCard
                          label="Matched Words"
                          value={
                            report.summary?.matchedWords != null
                              ? String(report.summary.matchedWords)
                              : "N/A"
                          }
                        />
                        <StatCard
                          label="Total Checked Words"
                          value={
                            report.summary?.textWords != null
                              ? String(report.summary.textWords)
                              : "N/A"
                          }
                        />
                        <StatCard
                          label="Detection Status"
                          value={
                            report.summary?.plagiarismDetected == null
                              ? "N/A"
                              : report.summary.plagiarismDetected
                                ? "Detected"
                                : "Not Detected"
                          }
                        />
                        <StatCard
                          label="Matched Sources"
                          value={
                            matchedSourceCount != null
                              ? String(matchedSourceCount)
                              : "N/A"
                          }
                        />
                      </div>
                    </section>

                    {/* C. Matched Sources */}
                    <section
                      className="qc-detection-report__section qc-detection-report__sources qc-detection-report__sources--full"
                      aria-label="Matched Sources"
                    >
                      <div className="qc-detection-report__panel-head">
                        <h3>Matched Sources</h3>
                      </div>
                      {sources.length ? (
                        <ul className="qc-detection-report__source-list qc-detection-report__source-list--full">
                          {sources.map((source) => {
                            const similarity =
                              source.percent != null
                                ? formatPercentOrNA(source.percent)
                                : null;
                            return (
                              <li
                                key={source.id}
                                className="qc-detection-report__source-item"
                              >
                                <div className="qc-detection-report__source-title">
                                  {source.url ? (
                                    <a
                                      href={source.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="qc-detection-report__source-link"
                                    >
                                      {source.title || "Untitled source"}
                                      <ExternalLink size={12} aria-hidden="true" />
                                    </a>
                                  ) : (
                                    <span>{source.title || "Untitled source"}</span>
                                  )}
                                </div>
                                <div className="qc-detection-report__source-meta">
                                  {source.domain ? (
                                    <span>{source.domain}</span>
                                  ) : null}
                                  {similarity ? (
                                    <span>Similarity: {similarity}</span>
                                  ) : null}
                                  {source.matchedWords != null ? (
                                    <span>
                                      Matched words: {String(source.matchedWords)}
                                    </span>
                                  ) : null}
                                </div>
                                {source.url ? (
                                  <p className="qc-detection-report__source-url">
                                    <a
                                      href={source.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      {source.url}
                                    </a>
                                  </p>
                                ) : null}
                                {source.excerpt ? (
                                  <p className="qc-detection-report__source-excerpt">
                                    {source.excerpt}
                                  </p>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="qc-detection-report__empty">
                          No matched web sources were returned.
                        </p>
                      )}
                    </section>

                    {/* D. Matched Passages */}
                    <section
                      className="qc-detection-report__section"
                      aria-label="Matched Passages"
                    >
                      <div className="qc-detection-report__panel-head">
                        <h3>Matched Passages</h3>
                        <div
                          className="qc-detection-report__legend"
                          aria-label="Plagiarism match legend"
                        >
                          <span>
                            <i className="qc-detection-report__swatch qc-detection-report__swatch--plag-exact" />{" "}
                            Exact Match
                          </span>
                          <span>
                            <i className="qc-detection-report__swatch qc-detection-report__swatch--plag-minor" />{" "}
                            Minor Changes
                          </span>
                        </div>
                      </div>
                      {passages.length ? (
                        <ol className="qc-detection-report__flagged-list">
                          {passages.map((passage, index) => {
                            const text =
                              typeof passage.text === "string" && passage.text.trim()
                                ? passage.text
                                : typeof passage.sourceExcerpt === "string" &&
                                    passage.sourceExcerpt.trim()
                                  ? passage.sourceExcerpt
                                  : "";
                            const rawPassageSimilarity =
                              passage.percent ?? passage.similarity;
                            const similarityLabel =
                              rawPassageSimilarity != null &&
                              Number.isFinite(Number(rawPassageSimilarity))
                                ? formatPercentOrNA(rawPassageSimilarity)
                                : null;
                            const navigable = passageHasNavigableOffsets(
                              passage,
                              documentText
                            );
                            const selected = selectedPassageIndex === index;
                            const matchLevel = plagiarismMatchLevel(passage.matchType, {
                              selected,
                            });
                            const matchTypeLabel = humanizePlagiarismMatchType(
                              passage.matchType
                            );
                            return (
                              <li key={`pass-${index}`}>
                                <button
                                  type="button"
                                  className={`qc-detection-report__passage-card qc-detection-report__passage-card--${matchLevel}${
                                    selected
                                      ? " qc-detection-report__passage-card--selected"
                                      : ""
                                  }${
                                    navigable
                                      ? ""
                                      : " qc-detection-report__passage-card--disabled"
                                  }`}
                                  onClick={() => handlePassageClick(index, passage)}
                                  aria-pressed={selected}
                                  aria-disabled={!navigable}
                                  title={
                                    navigable
                                      ? "Jump to this passage in Checked Text"
                                      : "Offsets unavailable for Checked Text navigation"
                                  }
                                >
                                  <header className="qc-detection-report__flagged-head">
                                    <span>
                                      Passage {index + 1}
                                      {matchTypeLabel ? ` · ${matchTypeLabel}` : ""}
                                      {selected ? " · Selected" : ""}
                                    </span>
                                    {similarityLabel ? (
                                      <strong>{similarityLabel}</strong>
                                    ) : null}
                                  </header>
                                  <p className="qc-detection-report__flagged-text">
                                    {text || "N/A"}
                                  </p>
                                  <p className="qc-detection-report__note">
                                    Source:{" "}
                                    {passage.title ||
                                      passage.sourceTitle ||
                                      passage.url ||
                                      "N/A"}
                                  </p>
                                </button>
                              </li>
                            );
                          })}
                        </ol>
                      ) : (
                        <p className="qc-detection-report__empty">
                          No passage-level evidence was returned by Sapling for this
                          check.
                        </p>
                      )}
                    </section>

                    {/* E. Checked Text */}
                    <section
                      className="qc-detection-report__section qc-detection-report__doc-panel qc-detection-report__doc-panel--full"
                      aria-label="Checked Text"
                    >
                      <div className="qc-detection-report__panel-head">
                        <h3>Checked Text</h3>
                        <div
                          className="qc-detection-report__legend"
                          aria-label="Plagiarism highlight legend"
                        >
                          <span>
                            <i className="qc-detection-report__swatch qc-detection-report__swatch--plag-exact" />{" "}
                            Exact Match
                          </span>
                          <span>
                            <i className="qc-detection-report__swatch qc-detection-report__swatch--plag-minor" />{" "}
                            Minor Changes
                          </span>
                        </div>
                      </div>
                      <HighlightedDocument
                        tokens={plagTokens}
                        containerRef={checkedTextRef}
                        selectedPassageIndex={selectedPassageIndex}
                        emptyMessage={
                          documentText
                            ? "No highlightable document text was returned."
                            : passages.length
                              ? "Full checked text is unavailable for offset highlighting. Matched passages are listed above."
                              : "Checked submission text is not available for this report."
                        }
                      />
                      {passageNavMessage ? (
                        <p className="qc-detection-report__note" role="status">
                          {passageNavMessage}
                        </p>
                      ) : hasPlagiarismPassageEvidence(report) ? (
                        <p className="qc-detection-report__note">
                          Click a matched passage above to scroll and highlight it in
                          Checked Text.
                        </p>
                      ) : null}
                    </section>

                    {/* F. Sentence-level Evidence */}
                    {sentences.length ? (
                      <section
                        className="qc-detection-report__section"
                        aria-label="Sentence-level Evidence"
                      >
                        <div className="qc-detection-report__panel-head">
                          <h3>Sentence-level Evidence</h3>
                          {unmatchedSentences.length ? (
                            <button
                              type="button"
                              className="qc-btn qc-btn-ghost qc-detection-report__toggle"
                              onClick={() => setShowAllSentences((prev) => !prev)}
                              aria-pressed={showAllSentences}
                            >
                              {showAllSentences
                                ? "Hide Unmatched Sentences"
                                : "Show All Sentences"}
                            </button>
                          ) : null}
                        </div>
                        <p className="qc-detection-report__section-lead">
                          {`${matchedSentences.length} matched of ${sentences.length} sentences`}
                          {showAllSentences
                            ? " · showing all sentences"
                            : unmatchedSentences.length
                              ? " · unmatched collapsed"
                              : ""}
                          .
                        </p>
                        {visibleSentences.length ? (
                          <ol className="qc-detection-report__flagged-list">
                            {visibleSentences.map((sentence, index) => {
                              const text =
                                typeof sentence.sentence === "string"
                                  ? sentence.sentence
                                  : typeof sentence.text === "string"
                                    ? sentence.text
                                    : "";
                              // Sapling docs: sentences.similarity (not score).
                              const scoreLabel = formatSentenceSimilarity(sentence);
                              const matchType = sentenceMatchTypeLabel(sentence);
                              const isMatched = sentence.matched === true;
                              const statusParts = [];
                              if (sentence.matched === true) statusParts.push("Matched");
                              else if (sentence.matched === false)
                                statusParts.push("Not matched");
                              if (matchType) statusParts.push(matchType);
                              return (
                                <li
                                  key={`sent-${index}-${statusParts.join("-")}`}
                                  className={`qc-detection-report__sentence-item${
                                    isMatched
                                      ? " qc-detection-report__sentence-item--matched"
                                      : " qc-detection-report__sentence-item--unmatched"
                                  }`}
                                >
                                  <header className="qc-detection-report__flagged-head">
                                    <span>
                                      {statusParts.length
                                        ? statusParts.join(" · ")
                                        : "Sentence"}
                                    </span>
                                    {scoreLabel ? <strong>{scoreLabel}</strong> : null}
                                  </header>
                                  <p className="qc-detection-report__flagged-text">
                                    {text || "N/A"}
                                  </p>
                                </li>
                              );
                            })}
                          </ol>
                        ) : (
                          <p className="qc-detection-report__empty">
                            No matched sentences to display.
                          </p>
                        )}
                      </section>
                    ) : null}

                    {searchCoverage &&
                    (coverageStatus || coverageMainFields.length) ? (
                      <section
                        className="qc-detection-report__section qc-detection-report__coverage"
                        aria-label="Search Coverage"
                      >
                        <div className="qc-detection-report__panel-head">
                          <h3>Search Coverage</h3>
                          {coverageStatus ? (
                            <span
                              className={`qc-detection-report__coverage-badge qc-detection-report__coverage-badge--${String(
                                coverageStatus.label
                              )
                                .toLowerCase()
                                .replace(/[^a-z0-9]+/g, "-")}`}
                            >
                              {coverageStatus.label}
                            </span>
                          ) : null}
                        </div>
                        {coverageStatus?.summary ? (
                          <p className="qc-detection-report__section-lead">
                            {coverageStatus.summary}
                          </p>
                        ) : null}
                        {coverageMainFields.length ? (
                          <div className="qc-detection-report__coverage-grid">
                            {coverageMainFields.map(([label, value]) => (
                              <MetaRow key={`cov-${label}`} label={label} value={value} />
                            ))}
                          </div>
                        ) : null}
                      </section>
                    ) : null}

                    {advancedSearchFields.length ? (
                      <section
                        className="qc-detection-report__advanced"
                        aria-label="Advanced Search Details"
                      >
                        <button
                          type="button"
                          className="qc-detection-report__advanced-toggle"
                          onClick={() => setShowAdvancedDetails((prev) => !prev)}
                          aria-expanded={showAdvancedDetails}
                        >
                          {showAdvancedDetails
                            ? "Hide Advanced Search Details"
                            : "Show Advanced Search Details"}
                        </button>
                        {showAdvancedDetails ? (
                          <div className="qc-detection-report__advanced-body">
                            <div className="qc-detection-report__summary qc-detection-report__summary--compact">
                              {advancedSearchFields.map(([label, value]) => (
                                <MetaRow
                                  key={`adv-${label}`}
                                  label={label}
                                  value={value}
                                />
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </section>
                    ) : null}

                    <p className="qc-detection-report__disclaimer">
                      Matches reflect public web sources returned by Sapling. They are not
                      peer comparisons against other students. A 0% web-source similarity
                      score is not proof that no plagiarism exists.
                    </p>
                  </>
                ) : (
                  <section
                    className="qc-detection-report__unavailable"
                    aria-label="No Sapling plagiarism evidence"
                  >
                    <h3>No Sapling plagiarism evidence available</h3>
                    <p>
                      This check has no persisted plagiarism similarity, sources, or
                      passage evidence. Re-run Plagiarism Check to capture provider
                      results.
                    </p>
                  </section>
                )
              ) : null}
            </div>
          ) : (
            <p className="qc-detection-report__empty">No report data is available.</p>
          )}
        </div>
      </div>
    </div>
  );
}
