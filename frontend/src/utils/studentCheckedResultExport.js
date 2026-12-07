/**
 * Student Checked Results — print / PDF / share helpers.
 * Never invents marks. Never includes unpublished teacher marks or feedback.
 * Share uses Web Share of a local PDF (or download fallback) — no public insecure links.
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

function formatWhen(value) {
  if (value === undefined || value === null || value === "") return "Not specified";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not specified";
  return date.toLocaleString();
}

function marksLabel(score, total) {
  if (score === null || score === undefined) return null;
  if (!Number.isFinite(Number(score))) return null;
  const s = Number(score);
  if (total != null && Number.isFinite(Number(total))) {
    return `${s}/${Number(total)}`;
  }
  return String(s);
}

/**
 * Build a student-safe result report model from already-redacted dashboard fields.
 */
export function buildStudentCheckedResultModel(result, studentMeta = {}) {
  const total = result?.totalMarks ?? result?.points ?? null;
  const aiPublished = result?.aiPublished === true;
  const teacherMarksPublished = result?.teacherMarksPublished === true;
  const teacherFeedbackPublished = result?.teacherFeedbackPublished === true;

  const aiScore =
    aiPublished && result?.aiScore != null && Number.isFinite(Number(result.aiScore))
      ? Number(result.aiScore)
      : null;
  const teacherMarks =
    teacherMarksPublished && result?.marks != null && Number.isFinite(Number(result.marks))
      ? Number(result.marks)
      : null;

  const aiFeedback = aiPublished ? String(result?.aiFeedback || "").trim() : "";
  const aiStrengths =
    aiPublished && Array.isArray(result?.aiStrengths) ? result.aiStrengths.filter(Boolean) : [];
  const aiImprovements =
    aiPublished && Array.isArray(result?.aiImprovements)
      ? result.aiImprovements.filter(Boolean)
      : [];
  const teacherFeedback = teacherFeedbackPublished
    ? String(result?.feedback || "").trim()
    : "";

  const isPublished = Boolean(
    String(result?.status || "").toLowerCase() === "published" ||
      result?.resultStatus === "PUBLISHED" ||
      aiPublished ||
      teacherMarksPublished ||
      teacherFeedbackPublished
  );

  const hasReportContent = Boolean(
    aiScore != null ||
      teacherMarks != null ||
      aiFeedback ||
      aiStrengths.length ||
      aiImprovements.length ||
      teacherFeedback
  );

  return {
    title: "Assignment Result Report",
    assignmentTitle: result?.title || "Assignment",
    studentName: studentMeta.name || "Student",
    studentRegNo: studentMeta.regNo || "",
    startDate: formatWhen(result?.startDate),
    dueDate: formatWhen(result?.deadline),
    statusLabel: isPublished ? "PUBLISHED" : "CHECKED",
    aiMarks: marksLabel(aiScore, total),
    teacherMarks: marksLabel(teacherMarks, total),
    aiFeedback: aiFeedback || null,
    aiStrengths,
    aiImprovements,
    teacherFeedback: teacherFeedback || null,
    hasReportContent,
    isPublished,
  };
}

export function buildStudentCheckedResultHtml(model) {
  const strengths = (model.aiStrengths || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
  const improvements = (model.aiImprovements || [])
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(model.title)} — QuickCheck Hub</title>
  <style>
    body { font-family: Segoe UI, Arial, sans-serif; color: #0f172a; margin: 32px; }
    h1 { color: #0b1b33; margin-bottom: 4px; }
    h2 { color: #1e3a5f; margin-top: 22px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
    .meta { color: #475569; font-size: 13px; margin-bottom: 18px; }
    .grid { display: grid; grid-template-columns: 160px 1fr; gap: 8px 16px; font-size: 14px; }
    .label { color: #64748b; font-weight: 600; }
    .badge { display: inline-block; background: #16a34a; color: #fff; font-size: 11px; font-weight: 700;
      letter-spacing: 0.04em; padding: 3px 8px; border-radius: 999px; }
    ul { padding-left: 18px; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <h1>QuickCheck Hub</h1>
  <div class="meta">${escapeHtml(model.title)} · Generated ${escapeHtml(new Date().toLocaleString())}</div>
  <h2>Assignment</h2>
  <div class="grid">
    <div class="label">Title</div><div>${escapeHtml(model.assignmentTitle)}</div>
    <div class="label">Student</div><div>${escapeHtml(model.studentName)}${
      model.studentRegNo ? ` (${escapeHtml(model.studentRegNo)})` : ""
    }</div>
    <div class="label">Start</div><div>${escapeHtml(model.startDate)}</div>
    <div class="label">Due</div><div>${escapeHtml(model.dueDate)}</div>
    <div class="label">Status</div><div><span class="badge">${escapeHtml(model.statusLabel)}</span></div>
  </div>
  <h2>Marks</h2>
  <div class="grid">
    <div class="label">AI Marks</div><div>${escapeHtml(model.aiMarks || "Not available")}</div>
    <div class="label">Teacher Marks</div><div>${escapeHtml(
      model.teacherMarks || "Not published"
    )}</div>
  </div>
  ${
    model.aiFeedback || strengths || improvements
      ? `<h2>AI Feedback</h2>
  ${model.aiFeedback ? `<p>${escapeHtml(model.aiFeedback)}</p>` : "<p>Not available</p>"}
  ${strengths ? `<h3>Strengths</h3><ul>${strengths}</ul>` : ""}
  ${improvements ? `<h3>Areas for Improvement</h3><ul>${improvements}</ul>` : ""}`
      : ""
  }
  ${
    model.teacherFeedback
      ? `<h2>Teacher Feedback</h2><p>${escapeHtml(model.teacherFeedback)}</p>`
      : ""
  }
</body>
</html>`;
}

function toPdfSections(model) {
  const sections = [
    {
      title: "Assignment",
      fields: [
        { label: "Title", value: displayOrNA(model.assignmentTitle) },
        {
          label: "Student",
          value: displayOrNA(
            model.studentRegNo
              ? `${model.studentName} (${model.studentRegNo})`
              : model.studentName
          ),
        },
        { label: "Start", value: displayOrNA(model.startDate) },
        { label: "Due", value: displayOrNA(model.dueDate) },
        { label: "Status", value: displayOrNA(model.statusLabel) },
      ],
    },
    {
      title: "Marks",
      fields: [
        { label: "AI Marks", value: model.aiMarks || "Not available" },
        { label: "Teacher Marks", value: model.teacherMarks || "Not published" },
      ],
    },
  ];

  if (model.aiFeedback || model.aiStrengths?.length || model.aiImprovements?.length) {
    sections.push({
      title: "AI Feedback",
      fields: [
        { label: "Feedback", value: model.aiFeedback || "Not available" },
        {
          label: "Strengths",
          value: model.aiStrengths?.length ? model.aiStrengths.join("; ") : "N/A",
        },
        {
          label: "Improvements",
          value: model.aiImprovements?.length ? model.aiImprovements.join("; ") : "N/A",
        },
      ],
    });
  }

  if (model.teacherFeedback) {
    sections.push({
      title: "Teacher Feedback",
      fields: [{ label: "Feedback", value: model.teacherFeedback }],
    });
  }

  return sections;
}

export async function downloadStudentCheckedResultPdf(result, studentMeta = {}) {
  const model = buildStudentCheckedResultModel(result, studentMeta);
  if (!model.hasReportContent) {
    throw new Error("No published result report is available to download.");
  }
  const blob = await writeSimplePdfDocument({
    profileHeading: model.title,
    sections: toPdfSections(model),
  });
  const filename = `QuickCheck_Result_${safeFilePart(model.assignmentTitle)}_${safeFilePart(
    model.studentName
  )}.pdf`;
  downloadBlob(blob, filename);
  return { ok: true, filename, model };
}

export function printStudentCheckedResult(result, studentMeta = {}) {
  const model = buildStudentCheckedResultModel(result, studentMeta);
  if (!model.hasReportContent) {
    throw new Error("No published result report is available to print.");
  }
  return printHtmlDocument(buildStudentCheckedResultHtml(model));
}

export async function shareStudentCheckedResult(result, studentMeta = {}) {
  const model = buildStudentCheckedResultModel(result, studentMeta);
  if (!model.hasReportContent) {
    throw new Error("No published result report is available to share.");
  }
  const blob = await writeSimplePdfDocument({
    profileHeading: model.title,
    sections: toPdfSections(model),
  });
  const filename = `QuickCheck_Result_${safeFilePart(model.assignmentTitle)}_${safeFilePart(
    model.studentName
  )}.pdf`;
  return shareOrDownloadPdfFile({
    blob,
    filename,
    title: model.title,
    text: `QuickCheck Hub result for ${model.assignmentTitle}`,
  });
}

/** Card helpers — never invent dates/marks. */
export function formatResultDatePart(value) {
  if (value === undefined || value === null || value === "") return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString();
}

export function formatResultTimePart(value) {
  if (value === undefined || value === null || value === "") return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatPublishedMarks(score, total) {
  return marksLabel(score, total) || "—";
}

export function studentResultHasExportableReport(result) {
  return buildStudentCheckedResultModel(result).hasReportContent;
}
