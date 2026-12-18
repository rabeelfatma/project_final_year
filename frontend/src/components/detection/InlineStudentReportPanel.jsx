import React, { useMemo } from "react";
import { Loader2, Layers, Sparkles, X } from "lucide-react";
import { useStudentDetectionReport } from "./StudentDetectionReportPanels";
import {
  buildAiHighlightRanges,
  buildFlaggedAiPassages,
  buildHighlightTokens,
  buildPlagiarismHighlightRanges,
  describeOverallAiResult,
  describeOverallPlagiarismResult,
  formatCheckedAt,
  formatPercentOrNA,
  formatProfessionalVerdict,
  formatVerdictLabel,
  normalizeMatchedSources,
  resolvePlagiarismPassages,
} from "../../utils/detectionReportEvidence";

function finitePercent(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function HighlightedText({ tokens, emptyMessage }) {
  if (!tokens.length) {
    return <p className="qc-student-detection__empty">{emptyMessage}</p>;
  }
  return (
    <div className="qc-student-detection__document">
      {tokens.map((token, index) =>
        token.type === "mark" ? (
          <mark
            key={`m-${index}`}
            className={`qc-student-detection__mark qc-student-detection__mark--${token.level || "mid"}`}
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

function SummaryTile({ label, value }) {
  return (
    <div className="qc-checked-inline-report__tile">
      <span className="qc-checked-inline-report__tile-label">{label}</span>
      <span className="qc-checked-inline-report__tile-value">{value}</span>
    </div>
  );
}

export default function InlineStudentReportPanel({ submissionId, kind, onClose }) {
  const reportKind = kind === "plagiarism" ? "plagiarism" : "ai";
  const { loading, error, report } = useStudentDetectionReport(submissionId, reportKind);

  const documentText = report?.documentText || report?.submissionText || "";
  const aiTokens = useMemo(() => {
    if (!report || reportKind !== "ai" || !documentText) return [];
    return buildHighlightTokens(documentText, buildAiHighlightRanges(report));
  }, [report, documentText, reportKind]);

  const plagiarismTokens = useMemo(() => {
    if (!report || reportKind !== "plagiarism" || !documentText) return [];
    return buildHighlightTokens(
      documentText,
      buildPlagiarismHighlightRanges(report, { documentText })
    );
  }, [report, documentText, reportKind]);

  const sources = useMemo(
    () => (report && reportKind === "plagiarism" ? normalizeMatchedSources(report) : []),
    [report, reportKind]
  );
  const passages = useMemo(
    () => (report && reportKind === "plagiarism" ? resolvePlagiarismPassages(report) : []),
    [report, reportKind]
  );
  const flaggedPassages = useMemo(
    () => (report && reportKind === "ai" ? buildFlaggedAiPassages(report) : []),
    [report, reportKind]
  );

  const aiProb = finitePercent(report?.summary?.aiProbability);
  const humanPct =
    aiProb != null ? `${Math.max(0, Math.round((100 - aiProb) * 10) / 10)}%` : "—";
  const similarity = finitePercent(report?.summary?.similarityPercent);
  const originalPct =
    similarity != null ? `${Math.max(0, Math.round((100 - similarity) * 10) / 10)}%` : "—";

  const headerIcon =
    reportKind === "plagiarism" ? (
      <Layers size={14} aria-hidden="true" />
    ) : (
      <Sparkles size={14} aria-hidden="true" />
    );
  const headerLabel =
    reportKind === "plagiarism" ? "Plagiarism report" : "AI detection report";

  return (
    <div
      className={`qc-checked-inline-report qc-checked-inline-report--${reportKind}`}
      role="region"
      aria-label={headerLabel}
    >
      <div className="qc-checked-inline-report__header">
        <p className="qc-checked-inline-report__title">
          {headerIcon} {headerLabel}
        </p>
        <button
          type="button"
          className="qc-checked-inline-report__close"
          aria-label={`Close ${headerLabel}`}
          onClick={() => onClose?.()}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="qc-checked-inline-report__body">
        {loading ? (
          <p className="qc-student-detection__empty">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Loading report…
          </p>
        ) : null}

        {!loading && error && !report ? (
          <p className="qc-student-detection__empty">{error}</p>
        ) : null}

        {!loading && report && reportKind === "ai" ? (
          <>
            <div className="qc-checked-inline-report__tiles">
              <SummaryTile
                label="AI probability"
                value={formatPercentOrNA(report?.summary?.aiProbability)}
              />
              <SummaryTile label="Human written" value={humanPct} />
              <SummaryTile
                label="Flagged parts"
                value={flaggedPassages.length ? String(flaggedPassages.length) : "—"}
              />
            </div>
            {(formatProfessionalVerdict(report?.summary?.verdict) ||
              formatVerdictLabel(report?.summary?.verdict)) && (
              <p className="qc-student-detection__overview">
                {formatProfessionalVerdict(report?.summary?.verdict, {
                  flaggedCount: flaggedPassages.length,
                }) || formatVerdictLabel(report?.summary?.verdict)}
              </p>
            )}
            {describeOverallAiResult(report) ? (
              <p className="qc-student-detection__overview">{describeOverallAiResult(report)}</p>
            ) : null}
            {report.checkedAt ? (
              <p className="qc-checked-inline-report__meta">
                Report date: {formatCheckedAt(report.checkedAt)}
              </p>
            ) : null}
            {flaggedPassages.length ? (
              <>
                <p className="qc-student-detection__subhead">Flagged passages</p>
                <ul className="qc-student-detection__passages">
                  {flaggedPassages.map((passage, idx) => (
                    <li key={`ai-flag-${idx}`}>
                      <p>{passage.text || passage.sentence || "Flagged passage"}</p>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            <p className="qc-student-detection__subhead">Checked text</p>
            <HighlightedText
              tokens={aiTokens}
              emptyMessage="No checked text is available from the provider for this report."
            />
          </>
        ) : null}

        {!loading && report && reportKind === "plagiarism" ? (
          <>
            <div className="qc-checked-inline-report__tiles">
              <SummaryTile label="Similarity" value={formatPercentOrNA(similarity)} />
              <SummaryTile label="Original" value={originalPct} />
              <SummaryTile
                label="Matched sources"
                value={sources.length ? String(sources.length) : "—"}
              />
            </div>
            {describeOverallPlagiarismResult(report) ? (
              <p className="qc-student-detection__overview">
                {describeOverallPlagiarismResult(report)}
              </p>
            ) : null}
            {report.checkedAt ? (
              <p className="qc-checked-inline-report__meta">
                Report date: {formatCheckedAt(report.checkedAt)}
              </p>
            ) : null}
            <p className="qc-student-detection__subhead">Matched sources</p>
            {sources.length ? (
              <ul className="qc-student-detection__sources">
                {sources.map((source, idx) => (
                  <li key={`src-${idx}`}>
                    <div className="qc-student-detection__source-title">
                      {source.title || source.domain || "Matched source"}
                      {source.percent != null && Number.isFinite(Number(source.percent))
                        ? ` · ${Number(source.percent)}%`
                        : ""}
                    </div>
                    {source.url ? (
                      <a href={source.url} target="_blank" rel="noreferrer">
                        {source.url}
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="qc-student-detection__empty">
                No matched sources were returned by the provider for this report.
              </p>
            )}
            {passages.length ? (
              <>
                <p className="qc-student-detection__subhead">Matched passages</p>
                <ul className="qc-student-detection__passages">
                  {passages.map((passage, idx) => (
                    <li key={`pass-${idx}`}>
                      <p>{passage.text || passage.sourceExcerpt || "Passage"}</p>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            <p className="qc-student-detection__subhead">Highlighted text</p>
            <HighlightedText
              tokens={plagiarismTokens}
              emptyMessage="No highlighted passages are available from the provider for this report."
            />
          </>
        ) : null}
      </div>
    </div>
  );
}