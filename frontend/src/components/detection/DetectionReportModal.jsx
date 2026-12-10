import React, { useMemo, useState } from "react";
import {
  Download,
  ExternalLink,
  Loader2,
  Printer,
  ScanSearch,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  buildAiHighlightRanges,
  buildFlaggedAiPassages,
  buildHighlightTokens,
  buildPlagiarismHighlightRanges,
  countCharacters,
  countWords,
  describeOverallAiResult,
  describeOverallPlagiarismResult,
  downloadProfessionalDetectionReportPdf,
  formatCheckedAt,
  formatPercentOrNA,
  formatProfessionalVerdict,
  formatScoreCircleValue,
  hasAiPassageEvidence,
  hasPlagiarismPassageEvidence,
  normalizeMatchedSources,
  printProfessionalDetectionReport,
  scoreCircleTone,
} from "../../utils/detectionReportEvidence";

function HighlightedDocument({ tokens, emptyMessage }) {
  if (!tokens.length) {
    return <p className="qc-detection-report__empty">{emptyMessage}</p>;
  }
  return (
    <div className="qc-detection-report__document" tabIndex={0}>
      {tokens.map((token, index) =>
        token.type === "mark" ? (
          <mark
            key={`m-${index}`}
            className={`qc-detection-report__mark qc-detection-report__mark--${token.level}`}
            title={token.title || undefined}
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

export default function DetectionReportModal({
  open,
  loading,
  error,
  reportKind,
  report,
  onClose,
}) {
  const isAi = reportKind === "ai" || reportKind === "ai_detection";
  const title = isAi ? "AI Detection Report" : "Plagiarism Report";
  const [exportBusy, setExportBusy] = useState(false);
  const [exportNote, setExportNote] = useState("");

  const documentText = report?.documentText || report?.submissionText || "";
  const wordCount = useMemo(() => countWords(documentText), [documentText]);
  const charCount = useMemo(() => countCharacters(documentText), [documentText]);

  const aiTokens = useMemo(() => {
    if (!isAi || !report) return [];
    return buildHighlightTokens(documentText, buildAiHighlightRanges(report));
  }, [isAi, report, documentText]);

  const plagTokens = useMemo(() => {
    if (isAi || !report) return [];
    return buildHighlightTokens(documentText, buildPlagiarismHighlightRanges(report));
  }, [isAi, report, documentText]);

  const flaggedPassages = useMemo(
    () => (isAi && report ? buildFlaggedAiPassages(report) : []),
    [isAi, report]
  );

  const sources = useMemo(
    () => (isAi || !report ? [] : normalizeMatchedSources(report)),
    [isAi, report]
  );

  const professionalVerdict = useMemo(() => {
    if (!isAi || !report) return null;
    return formatProfessionalVerdict(report.summary?.verdict, {
      flaggedCount: flaggedPassages.length,
    });
  }, [isAi, report, flaggedPassages.length]);

  const saplingOpenUrl = useMemo(() => {
    if (!isAi || !report) return "";
    const url = String(report.openUrl || "").trim();
    return /^https:\/\//i.test(url) ? url : "";
  }, [isAi, report]);

  const handlePrint = () => {
    if (!report) return;
    setExportNote("");
    printProfessionalDetectionReport(report, isAi ? "ai" : "plagiarism");
  };

  const handlePdf = async () => {
    if (!report || exportBusy) return;
    setExportBusy(true);
    setExportNote("");
    try {
      await downloadProfessionalDetectionReportPdf(report, isAi ? "ai" : "plagiarism");
      setExportNote("PDF downloaded.");
    } catch (err) {
      setExportNote(
        err?.message || "PDF export failed. You can still use Print → Save as PDF."
      );
    } finally {
      setExportBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="qc-modal-backdrop qc-modal-backdrop--elevated qc-detection-report-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) onClose?.();
      }}
    >
      <div
        className="qc-modal qc-modal--wide qc-detection-report-modal"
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
                QuickCheck Hub · Professional academic report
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
                <ExternalLink size={14} aria-hidden="true" /> Open Original Sapling Report
              </a>
            ) : null}
            <button
              type="button"
              className="qc-btn qc-btn-secondary"
              onClick={handlePrint}
              disabled={loading || !report}
            >
              <Printer size={14} aria-hidden="true" /> Print
            </button>
            <button
              type="button"
              className="qc-btn qc-btn-secondary"
              onClick={handlePdf}
              disabled={loading || !report || exportBusy}
            >
              <Download size={14} aria-hidden="true" />{" "}
              {exportBusy ? "Preparing…" : "PDF"}
            </button>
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
            <div className="qc-detection-report__paper">
              {exportNote ? (
                <p className="qc-detection-report__export-note" role="status">
                  {exportNote}
                </p>
              ) : null}

              <section className="qc-detection-report__hero" aria-label="Overall result">
                {isAi ? (
                  <ScoreCircle
                    percent={
                      report.summary?.aiProbability ?? report.aiProbability ?? null
                    }
                    label="AI score"
                    kind="ai"
                  />
                ) : (
                  <ScoreCircle
                    percent={
                      report.summary?.similarityPercent ??
                      report.similarityPercent ??
                      null
                    }
                    label="Similarity"
                    kind="plagiarism"
                  />
                )}
                <div className="qc-detection-report__hero-copy">
                  <p className="qc-detection-report__verdict">
                    {isAi
                      ? professionalVerdict || "Verdict not supplied by provider"
                      : "Web-source similarity"}
                  </p>
                  <p className="qc-detection-report__explain">
                    {isAi
                      ? describeOverallAiResult(report)
                      : describeOverallPlagiarismResult(report)}
                  </p>
                  {saplingOpenUrl ? (
                    <p className="qc-detection-report__scope">
                      Original Sapling report link is available to authorized teachers.
                      Anyone who has the link can view it on Sapling; it is not private to
                      QuickCheck Hub.
                    </p>
                  ) : null}
                  {!isAi ? (
                    <p className="qc-detection-report__scope">
                      Web sources (not peer plagiarism)
                    </p>
                  ) : null}
                </div>
              </section>

              <section className="qc-detection-report__summary" aria-label="Report metadata">
                <MetaRow
                  label="Assignment"
                  value={report.assignmentTitle || "Assignment"}
                />
                <MetaRow
                  label="Student"
                  value={
                    report.student?.name
                      ? `${report.student.name}${
                          report.student.registrationNumber
                            ? ` · ${report.student.registrationNumber}`
                            : ""
                        }`
                      : "Student"
                  }
                />
                <MetaRow label="Checked" value={formatCheckedAt(report.checkedAt)} />
                <MetaRow
                  label="Provider"
                  value={`${String(report.provider || "none")}${
                    report.summary?.version ? ` · ${report.summary.version}` : ""
                  }`}
                />
                <MetaRow label="Words" value={String(wordCount)} />
                <MetaRow label="Characters" value={String(charCount)} />
                {isAi ? (
                  <>
                    <MetaRow
                      label="AI Detection"
                      value={formatPercentOrNA(
                        report.summary?.aiProbability ?? report.aiProbability
                      )}
                    />
                    {report.summary?.aiFraction != null &&
                    Number.isFinite(Number(report.summary.aiFraction)) ? (
                      <MetaRow
                        label="AI fraction"
                        value={`${(Number(report.summary.aiFraction) * 100).toFixed(1)}%`}
                      />
                    ) : null}
                  </>
                ) : (
                  <>
                    <MetaRow
                      label="Similarity"
                      value={formatPercentOrNA(
                        report.summary?.similarityPercent ?? report.similarityPercent
                      )}
                    />
                    <MetaRow
                      label="Matched words"
                      value={
                        report.summary?.matchedWords != null
                          ? String(report.summary.matchedWords)
                          : "N/A"
                      }
                    />
                    <MetaRow
                      label="Text words"
                      value={
                        report.summary?.textWords != null
                          ? String(report.summary.textWords)
                          : String(wordCount || "N/A")
                      }
                    />
                    {report.summary?.plagiarismDetected != null ? (
                      <MetaRow
                        label="Plagiarism detected"
                        value={report.summary.plagiarismDetected ? "Yes" : "No"}
                      />
                    ) : null}
                  </>
                )}
              </section>

              {report.summary?.lowConfidence ? (
                <div className="qc-detection-report__caution" role="status">
                  Caution: the provider flagged this result as low confidence (for example
                  short or out-of-scope text). Interpret carefully.
                </div>
              ) : null}

              {Array.isArray(report.limitations) && report.limitations.length ? (
                <section
                  className="qc-detection-report__limitations"
                  aria-label="Report limitations"
                >
                  <h3>Evidence notes</h3>
                  <ul>
                    {report.limitations.map((item, index) => (
                      <li key={`lim-${index}`}>{item}</li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <div
                className={`qc-detection-report__layout ${
                  !isAi ? "qc-detection-report__layout--split" : ""
                }`}
              >
                <section className="qc-detection-report__doc-panel">
                  <div className="qc-detection-report__panel-head">
                    <h3>Checked Text</h3>
                    {isAi ? (
                      <div
                        className="qc-detection-report__legend"
                        aria-label="AI highlight legend"
                      >
                        <span>
                          <i className="qc-detection-report__swatch qc-detection-report__swatch--ai-flagged" />{" "}
                          AI-indicated passage
                        </span>
                      </div>
                    ) : (
                      <div
                        className="qc-detection-report__legend"
                        aria-label="Plagiarism highlight legend"
                      >
                        <span>
                          <i className="qc-detection-report__swatch qc-detection-report__swatch--plag-exact" />{" "}
                          Exact match
                        </span>
                        <span>
                          <i className="qc-detection-report__swatch qc-detection-report__swatch--plag-minor" />{" "}
                          Minor changes
                        </span>
                      </div>
                    )}
                  </div>
                  <HighlightedDocument
                    tokens={isAi ? aiTokens : plagTokens}
                    emptyMessage={
                      documentText
                        ? "No highlightable document text was returned."
                        : "Complete student submission text is not available for this check."
                    }
                  />
                  {isAi && !hasAiPassageEvidence(report) ? (
                    <p className="qc-detection-report__note">
                      Passage highlighting is unavailable because the provider did not return
                      segment or sentence-score offsets for this check.
                    </p>
                  ) : null}
                  {!isAi && !hasPlagiarismPassageEvidence(report) ? (
                    <p className="qc-detection-report__note">
                      Matched-passage highlighting is unavailable because the provider did not
                      return span offsets for this check.
                    </p>
                  ) : null}
                </section>

                {!isAi ? (
                  <aside
                    className="qc-detection-report__sources"
                    aria-label="Matched web sources"
                  >
                    <h3>Matched sources</h3>
                    {sources.length ? (
                      <ul className="qc-detection-report__source-list">
                        {sources.map((source) => (
                          <li key={source.id} className="qc-detection-report__source-item">
                            <div className="qc-detection-report__source-title">
                              {source.url ? (
                                <a
                                  href={source.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="qc-detection-report__source-link"
                                >
                                  {source.title}
                                  <ExternalLink size={12} aria-hidden="true" />
                                </a>
                              ) : (
                                <span>{source.title}</span>
                              )}
                            </div>
                            <div className="qc-detection-report__source-meta">
                              {source.percent != null ? (
                                <span>{formatPercentOrNA(source.percent)}</span>
                              ) : null}
                              {source.domain ? <span>{source.domain}</span> : null}
                              {source.verified ? <span>{source.verified}</span> : null}
                              {source.matchedWords != null ? (
                                <span>{source.matchedWords} matched words</span>
                              ) : null}
                            </div>
                            {source.excerpt ? (
                              <p className="qc-detection-report__source-excerpt">
                                {source.excerpt}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="qc-detection-report__empty">
                        No matched web sources were supplied by the provider.
                      </p>
                    )}
                  </aside>
                ) : null}
              </div>

              {isAi ? (
                <section
                  className="qc-detection-report__flagged"
                  aria-label="Flagged passages"
                >
                  <h3>Flagged Passages</h3>
                  {flaggedPassages.length ? (
                    <ol className="qc-detection-report__flagged-list">
                      {flaggedPassages.map((passage) => (
                        <li key={passage.id} className="qc-detection-report__flagged-item">
                          <header className="qc-detection-report__flagged-head">
                            <span>Passage {passage.number}</span>
                            <strong>
                              {passage.scorePercent != null
                                ? `${passage.scorePercent}%`
                                : "Score N/A"}
                            </strong>
                          </header>
                          <p className="qc-detection-report__flagged-text">
                            {passage.text}
                          </p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="qc-detection-report__empty">
                      No flagged passages were returned by the provider for this check.
                    </p>
                  )}
                </section>
              ) : null}

              <p className="qc-detection-report__disclaimer">
                {isAi
                  ? "AI detection indicators are not proof of misconduct. Use them with academic judgment and additional evidence."
                  : "Matches reflect public web sources returned by the provider. They are not peer comparisons against other students. Indicators are not proof of misconduct."}
              </p>
            </div>
          ) : (
            <p className="qc-detection-report__empty">No report data is available.</p>
          )}
        </div>
      </div>
    </div>
  );
}
