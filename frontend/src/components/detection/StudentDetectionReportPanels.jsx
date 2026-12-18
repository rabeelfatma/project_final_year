import React, { useEffect, useMemo, useState } from "react";
import {
  Download,
  Loader2,
  Printer,
  ScanSearch,
  ShieldAlert,
} from "lucide-react";
import studentService from "../../services/studentService";
import {
  buildHighlightTokens,
  buildAiHighlightRanges,
  buildPlagiarismHighlightRanges,
  describeOverallAiResult,
  describeOverallPlagiarismResult,
  extractDetailedDetectionReport,
  formatCheckedAt,
  formatPercentOrNA,
  formatProfessionalVerdict,
  formatVerdictLabel,
  hydrateDetailedDetectionReportFromCheck,
  normalizeMatchedSources,
  resolvePlagiarismPassages,
  downloadProfessionalDetectionReportPdf,
  printProfessionalDetectionReport,
} from "../../utils/detectionReportEvidence";

function MetaRow({ label, value }) {
  if (value == null || value === "" || value === "—") return null;
  return (
    <div className="qc-student-detection__meta-row">
      <span className="qc-student-detection__meta-label">{label}</span>
      <span className="qc-student-detection__meta-value">{value}</span>
    </div>
  );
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

function ReportActions({ report, reportKind, disabled }) {
  return (
    <div className="qc-student-detection__actions">
      <button
        type="button"
        className="qc-btn qc-btn-secondary"
        disabled={disabled || !report}
        onClick={() => {
          try {
            printProfessionalDetectionReport(report, reportKind);
          } catch (err) {
            alert(err?.message || "Unable to print report.");
          }
        }}
      >
        <Printer size={14} aria-hidden="true" /> Print Report
      </button>
      <button
        type="button"
        className="qc-btn qc-btn-primary"
        disabled={disabled || !report}
        onClick={async () => {
          try {
            await downloadProfessionalDetectionReportPdf(report, reportKind);
          } catch (err) {
            alert(err?.message || "Unable to download PDF.");
          }
        }}
      >
        <Download size={14} aria-hidden="true" /> Download PDF
      </button>
    </div>
  );
}

export function useStudentDetectionReport(submissionId, kind) {
  const [state, setState] = useState({
    loading: false,
    error: "",
    report: null,
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!submissionId) {
        setState({ loading: false, error: "", report: null });
        return;
      }
      setState({ loading: true, error: "", report: null });
      try {
        const raw =
          kind === "ai"
            ? await studentService.getAiDetectionReport(submissionId)
            : await studentService.getPlagiarismReport(submissionId);
        if (cancelled) return;
        const extracted = extractDetailedDetectionReport(raw);
        const hydrated = hydrateDetailedDetectionReportFromCheck(extracted, {
          kind: kind === "ai" ? "ai" : "plagiarism",
        });
        if (!hydrated) {
          setState({
            loading: false,
            error:
              kind === "ai"
                ? "No AI detection report is available for this result."
                : "No plagiarism report is available for this result.",
            report: null,
          });
          return;
        }
        setState({ loading: false, error: "", report: hydrated });
      } catch (err) {
        if (cancelled) return;
        const message =
          err?.response?.data?.message ||
          err?.message ||
          (kind === "ai"
            ? "No AI detection report is available for this result."
            : "No plagiarism report is available for this result.");
        setState({ loading: false, error: message, report: null });
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [submissionId, kind]);

  return state;
}

export function StudentAiDetectionReportPanel({ submissionId }) {
  const { loading, error, report } = useStudentDetectionReport(submissionId, "ai");
  const documentText = report?.documentText || report?.submissionText || "";
  const tokens = useMemo(() => {
    if (!report || !documentText) return [];
    return buildHighlightTokens(documentText, buildAiHighlightRanges(report));
  }, [report, documentText]);

  const percent = formatPercentOrNA(report?.summary?.aiProbability);
  const verdict =
    formatProfessionalVerdict(report?.summary?.verdict) ||
    formatVerdictLabel(report?.summary?.verdict);
  const overview = report ? describeOverallAiResult(report) : "";
  const openUrl =
    report?.openUrl && /^https:\/\//i.test(String(report.openUrl).trim())
      ? String(report.openUrl).trim()
      : "";
  const limitations = Array.isArray(report?.limitations) ? report.limitations : [];

  return (
    <section
      className="qc-student-detail-modal__section qc-student-detection qc-student-detection--ai"
      aria-label="AI Detection Report"
    >
      <div className="qc-student-detection__header">
        <p className="qc-student-detail-modal__stat-label">
          <ScanSearch size={14} aria-hidden="true" /> AI Detection Report
        </p>
        <ReportActions report={report} reportKind="ai" disabled={loading || !report} />
      </div>

      {loading ? (
        <p className="qc-student-detection__empty">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Loading AI detection report…
        </p>
      ) : null}

      {!loading && error && !report ? (
        <p className="qc-student-detection__empty">{error}</p>
      ) : null}

      {!loading && report ? (
        <>
          <div className="qc-student-detection__stats">
            <div className="qc-student-detection__stat qc-student-detection__stat--ai">
              <span className="qc-student-detection__stat-label">AI Detection</span>
              <span className="qc-student-detection__stat-value">{percent}</span>
            </div>
            {verdict ? (
              <div className="qc-student-detection__stat">
                <span className="qc-student-detection__stat-label">Verdict</span>
                <span className="qc-student-detection__stat-value qc-student-detection__stat-value--text">
                  {verdict}
                </span>
              </div>
            ) : null}
          </div>

          <div className="qc-student-detection__meta">
            <MetaRow label="Provider" value={report.provider && report.provider !== "none" ? report.provider : null} />
            <MetaRow label="Report date" value={formatCheckedAt(report.checkedAt)} />
            {openUrl ? (
              <MetaRow
                label="Original provider report"
                value={
                  <a href={openUrl} target="_blank" rel="noreferrer">
                    Open provider link
                  </a>
                }
              />
            ) : null}
          </div>

          {overview ? <p className="qc-student-detection__overview">{overview}</p> : null}

          <p className="qc-student-detection__subhead">Checked text</p>
          <HighlightedText
            tokens={tokens}
            emptyMessage="No checked text is available from the provider for this report."
          />

          {limitations.length ? (
            <ul className="qc-student-detection__warnings">
              {limitations.map((item, idx) => (
                <li key={`ai-lim-${idx}`}>{item}</li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

export function StudentPlagiarismReportPanel({ submissionId }) {
  const { loading, error, report } = useStudentDetectionReport(
    submissionId,
    "plagiarism"
  );
  const documentText = report?.documentText || report?.submissionText || "";
  const tokens = useMemo(() => {
    if (!report || !documentText) return [];
    return buildHighlightTokens(
      documentText,
      buildPlagiarismHighlightRanges(report, { documentText })
    );
  }, [report, documentText]);
  const sources = useMemo(
    () => (report ? normalizeMatchedSources(report) : []),
    [report]
  );
  const passages = useMemo(
    () => (report ? resolvePlagiarismPassages(report) : []),
    [report]
  );

  const percent = formatPercentOrNA(report?.summary?.similarityPercent);
  const overview = report ? describeOverallPlagiarismResult(report) : "";
  const openUrl =
    report?.openUrl && /^https:\/\//i.test(String(report.openUrl).trim())
      ? String(report.openUrl).trim()
      : "";
  const limitations = Array.isArray(report?.limitations) ? report.limitations : [];

  return (
    <section
      className="qc-student-detail-modal__section qc-student-detection qc-student-detection--plagiarism"
      aria-label="Plagiarism Report"
    >
      <div className="qc-student-detection__header">
        <p className="qc-student-detail-modal__stat-label">
          <ShieldAlert size={14} aria-hidden="true" /> Plagiarism Report
        </p>
        <ReportActions
          report={report}
          reportKind="plagiarism"
          disabled={loading || !report}
        />
      </div>

      {loading ? (
        <p className="qc-student-detection__empty">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Loading plagiarism report…
        </p>
      ) : null}

      {!loading && error && !report ? (
        <p className="qc-student-detection__empty">{error}</p>
      ) : null}

      {!loading && report ? (
        <>
          <div className="qc-student-detection__stats">
            <div className="qc-student-detection__stat qc-student-detection__stat--plagiarism">
              <span className="qc-student-detection__stat-label">Plagiarism / Similarity</span>
              <span className="qc-student-detection__stat-value">{percent}</span>
            </div>
          </div>

          <div className="qc-student-detection__meta">
            <MetaRow
              label="Provider"
              value={report.provider && report.provider !== "none" ? report.provider : null}
            />
            <MetaRow label="Report date" value={formatCheckedAt(report.checkedAt)} />
            {openUrl ? (
              <MetaRow
                label="Original provider report"
                value={
                  <a href={openUrl} target="_blank" rel="noreferrer">
                    Open provider link
                  </a>
                }
              />
            ) : null}
          </div>

          {overview ? <p className="qc-student-detection__overview">{overview}</p> : null}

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

          <p className="qc-student-detection__subhead">Matched / highlighted text</p>
          <HighlightedText
            tokens={tokens}
            emptyMessage="No highlighted passages are available from the provider for this report."
          />

          {passages.length ? (
            <>
              <p className="qc-student-detection__subhead">Matched passages</p>
              <ul className="qc-student-detection__passages">
                {passages.map((passage, idx) => (
                  <li key={`pass-${idx}`}>
                    <p>{passage.text || passage.sourceExcerpt || "Passage"}</p>
                    {passage.sourceTitle || passage.url ? (
                      <span className="theme-muted text-xs">
                        {passage.sourceTitle || passage.url}
                        {passage.percent != null && Number.isFinite(Number(passage.percent))
                          ? ` · ${Number(passage.percent)}%`
                          : ""}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {limitations.length ? (
            <ul className="qc-student-detection__warnings">
              {limitations.map((item, idx) => (
                <li key={`plag-lim-${idx}`}>{item}</li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
