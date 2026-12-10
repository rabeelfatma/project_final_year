/**
 * Detection report HTML / PDF helpers for Plagiarism & AI Detection.
 * Never invents AI probabilities or plagiarism similarity percentages.
 */
import {
  displayOrNA,
  escapeHtml,
  safeFilePart,
  downloadBlob,
  printHtmlDocument,
  shareOrDownloadPdfFile,
  writeSimplePdfDocument,
} from "./profileDocumentExport";
import { contentCheckTypeLabel, CONTENT_CHECK_TYPES } from "./contentCheckSelection";

function formatWhen(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleString();
}

function scoreOrNA(value, completed) {
  if (!completed) return "N/A";
  if (value === null || value === undefined) return "N/A";
  if (!Number.isFinite(Number(value))) return "N/A";
  return `${Number(value)}%`;
}

export function buildDetectionReportModel(row, reportKind = "combined") {
  const kind = String(reportKind || "combined").toLowerCase();
  const plag = row?.plagiarismRow || null;
  const ai = row?.aiRow || null;
  const includeAi = kind === "ai" || kind === "combined" || kind === "ai_detection";
  const includePlag =
    kind === "plagiarism" || kind === "combined" || kind === "plagiarism_check";

  const aiCompleted = includeAi && ai?.status === "completed";
  const plagCompleted = includePlag && plag?.status === "completed";

  return {
    reportKind: kind,
    title:
      kind === "ai" || kind === "ai_detection"
        ? "AI Detection Report"
        : kind === "plagiarism" || kind === "plagiarism_check"
          ? "Plagiarism Report"
          : "Combined Detection Report",
    assignmentTitle: row?.assignmentTitle || "Assignment",
    studentName: row?.student?.name || "Student",
    studentEmail: row?.student?.email || "",
    checkType: contentCheckTypeLabel(row?.checkType || CONTENT_CHECK_TYPES.BOTH),
    checkedAt: formatWhen(row?.requestedAt),
    status: row?.status || "unknown",
    includeAi,
    includePlag,
    aiProbability: scoreOrNA(row?.aiProbability, aiCompleted),
    aiStatus: ai?.status || (includeAi ? row?.aiStatus || "unavailable" : "not_requested"),
    aiProvider: ai?.provider || "none",
    aiError: ai?.errorMessage || "",
    similarityPercent: scoreOrNA(row?.similarityPercent, plagCompleted),
    plagiarismStatus:
      plag?.status || (includePlag ? row?.plagiarismStatus || "unavailable" : "not_requested"),
    plagiarismProvider: plag?.provider || "none",
    plagiarismError: plag?.errorMessage || "",
    matchedSources: Array.isArray(plag?.matchedSources) ? plag.matchedSources : [],
    highlightedPassages: Array.isArray(plag?.highlightedPassages)
      ? plag.highlightedPassages
      : [],
    hasCompletedAi: Boolean(aiCompleted),
    hasCompletedPlagiarism: Boolean(plagCompleted),
    canClaimSuccess:
      kind === "combined"
        ? Boolean(aiCompleted && plagCompleted)
        : kind === "ai" || kind === "ai_detection"
          ? Boolean(aiCompleted)
          : Boolean(plagCompleted),
  };
}

export function buildDetectionReportHtml(model) {
  const matched = (model.matchedSources || [])
    .map(
      (source) =>
        `<li><strong>${escapeHtml(source.title || "Source")}</strong>${
          source.percent != null ? ` — ${escapeHtml(String(source.percent))}%` : ""
        }${source.url ? `<br/><span>${escapeHtml(source.url)}</span>` : ""}</li>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(model.title)} — QuickCheck Hub</title>
  <style>
    body { font-family: Segoe UI, Arial, sans-serif; color: #0f172a; margin: 32px; }
    h1 { color: #0b1b33; margin-bottom: 4px; }
    h2 { color: #1e3a5f; margin-top: 24px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
    .meta { color: #475569; font-size: 13px; margin-bottom: 18px; }
    .grid { display: grid; grid-template-columns: 180px 1fr; gap: 8px 16px; font-size: 14px; }
    .label { color: #64748b; font-weight: 600; }
    .ai { color: #7c3aed; font-weight: 700; }
    .plag { color: #0d9488; font-weight: 700; }
    .warn { color: #b45309; }
    ul { padding-left: 18px; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <h1>QuickCheck Hub</h1>
  <div class="meta">${escapeHtml(model.title)} · Generated ${escapeHtml(new Date().toLocaleString())}</div>
  <h2>Summary</h2>
  <div class="grid">
    <div class="label">Assignment</div><div>${escapeHtml(model.assignmentTitle)}</div>
    <div class="label">Student</div><div>${escapeHtml(model.studentName)}${model.studentEmail ? ` (${escapeHtml(model.studentEmail)})` : ""}</div>
    <div class="label">Check type</div><div>${escapeHtml(model.checkType)}</div>
    <div class="label">Checked</div><div>${escapeHtml(model.checkedAt)}</div>
    <div class="label">Status</div><div>${escapeHtml(String(model.status).replace(/_/g, " "))}</div>
  </div>
  ${
    model.includeAi
      ? `<h2>AI Detection</h2>
  <div class="grid">
    <div class="label">AI Detection</div><div class="ai">${escapeHtml(model.aiProbability)}</div>
    <div class="label">Status</div><div>${escapeHtml(String(model.aiStatus).replace(/_/g, " "))}</div>
    <div class="label">Provider</div><div>${escapeHtml(model.aiProvider)}</div>
  </div>
  ${model.aiError ? `<p class="warn">${escapeHtml(model.aiError)}</p>` : ""}`
      : ""
  }
  ${
    model.includePlag
      ? `<h2>Plagiarism</h2>
  <div class="grid">
    <div class="label">Plagiarism</div><div class="plag">${escapeHtml(model.similarityPercent)}</div>
    <div class="label">Status</div><div>${escapeHtml(String(model.plagiarismStatus).replace(/_/g, " "))}</div>
    <div class="label">Provider</div><div>${escapeHtml(model.plagiarismProvider)}</div>
  </div>
  ${model.plagiarismError ? `<p class="warn">${escapeHtml(model.plagiarismError)}</p>` : ""}
  <h2>Matched sources</h2>
  ${matched ? `<ul>${matched}</ul>` : "<p>No matched sources were supplied by the provider.</p>"}`
      : ""
  }
  <p class="meta">Scores appear only when a connected provider returns completed results. Local peer-comparison scores are never shown as provider results.</p>
</body>
</html>`;
}

function toPdfSections(model) {
  const sections = [
    {
      title: "Summary",
      fields: [
        { label: "Assignment", value: model.assignmentTitle },
        { label: "Student", value: model.studentName },
        { label: "Check type", value: model.checkType },
        { label: "Checked", value: model.checkedAt },
        { label: "Status", value: String(model.status).replace(/_/g, " ") },
      ],
    },
  ];
  if (model.includeAi) {
    sections.push({
      title: "AI Detection",
      fields: [
        { label: "AI Detection", value: model.aiProbability },
        { label: "Status", value: String(model.aiStatus).replace(/_/g, " ") },
        { label: "Provider", value: model.aiProvider },
        ...(model.aiError ? [{ label: "Note", value: model.aiError }] : []),
      ],
    });
  }
  if (model.includePlag) {
    sections.push({
      title: "Plagiarism",
      fields: [
        { label: "Plagiarism", value: model.similarityPercent },
        {
          label: "Status",
          value: String(model.plagiarismStatus).replace(/_/g, " "),
        },
        { label: "Provider", value: model.plagiarismProvider },
        ...(model.plagiarismError
          ? [{ label: "Note", value: model.plagiarismError }]
          : []),
        {
          label: "Matched sources",
          value: model.matchedSources.length
            ? model.matchedSources
                .map(
                  (s) =>
                    `${s.title || "Source"}${
                      s.percent != null ? ` (${s.percent}%)` : ""
                    }`
                )
                .join("; ")
            : "None supplied by provider",
        },
      ],
    });
  }
  return sections;
}

export async function downloadDetectionReportPdf(row, reportKind = "combined") {
  const model = buildDetectionReportModel(row, reportKind);
  const blob = await writeSimplePdfDocument({
    profileHeading: model.title,
    sections: toPdfSections(model),
  });
  const filename = `QuickCheck_${safeFilePart(model.title)}_${safeFilePart(model.studentName)}.pdf`;
  downloadBlob(blob, filename);
  return { ok: true, filename, model };
}

export function printDetectionReport(row, reportKind = "combined") {
  const model = buildDetectionReportModel(row, reportKind);
  return printHtmlDocument(buildDetectionReportHtml(model));
}

export async function shareDetectionReport(row, reportKind = "combined") {
  const model = buildDetectionReportModel(row, reportKind);
  const blob = await writeSimplePdfDocument({
    profileHeading: model.title,
    sections: toPdfSections(model),
  });
  const filename = `QuickCheck_${safeFilePart(model.title)}_${safeFilePart(model.studentName)}.pdf`;
  return shareOrDownloadPdfFile({
    blob,
    filename,
    title: model.title,
    text: `QuickCheck Hub ${model.title} for ${model.studentName}`,
  });
}

export function formatPercentDisplay(value, status) {
  if (!status || status === "not_checked") return "Not checked";
  if (status === "queued" || status === "processing") return "Pending";
  if (status === "failed") return "Failed";
  if (status === "provider_not_connected") return "Unavailable";
  if (status !== "completed") return "—";
  if (value === null || value === undefined) return "—";
  if (!Number.isFinite(Number(value))) return "—";
  return `${Number(value)}%`;
}

export { displayOrNA };
