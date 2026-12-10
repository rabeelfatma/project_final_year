/**
 * Teacher Review Evaluation — print / PDF / share helpers.
 * Reuses the same profileDocumentExport pipeline as Student Checked Results.
 * Teachers may see unpublished marks/feedback that already exist on the submission.
 * Never invents missing marks or feedback.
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
import { buildStudentCheckedResultHtml } from "./studentCheckedResultExport";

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

function pickFiniteNumber(...candidates) {
  for (const value of candidates) {
    if (value === "" || value === null || value === undefined) continue;
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function statusLabelForReview(submission) {
  const status = String(submission?.status || "").toUpperCase();
  if (
    status === "PUBLISHED" ||
    submission?.aiPublished === true ||
    submission?.teacherMarksPublished === true ||
    submission?.teacherFeedbackPublished === true
  ) {
    return "PUBLISHED";
  }
  if (status === "AI_GRADED") return "AI GRADED";
  if (status === "AI_PROCESSING") return "AI PROCESSING";
  if (status === "GRADED" || status === "REVIEWED") return "GRADED";
  return status || "CHECKED";
}

/**
 * Build a teacher-facing result model from the Review Evaluation payload.
 * Includes available AI/teacher values even when not yet published to students.
 */
export function buildTeacherReviewResultModel(submission, extras = {}) {
  const total =
    submission?.totalMarks ??
    submission?.assignment?.points ??
    extras.totalMarks ??
    null;

  const aiScore = pickFiniteNumber(submission?.aiScore);
  const teacherMarks = pickFiniteNumber(extras.teacherMarks, submission?.marks);

  const aiFeedback = String(submission?.aiFeedback || "").trim();
  const aiStrengths = Array.isArray(extras.aiStrengths)
    ? extras.aiStrengths.filter(Boolean)
    : Array.isArray(submission?.aiStrengths)
      ? submission.aiStrengths.filter(Boolean)
      : [];
  const aiImprovements = Array.isArray(extras.aiImprovements)
    ? extras.aiImprovements.filter(Boolean)
    : Array.isArray(submission?.aiImprovements)
      ? submission.aiImprovements.filter(Boolean)
      : [];

  const teacherFeedback = String(
    extras.teacherFeedback != null ? extras.teacherFeedback : submission?.feedback || ""
  ).trim();

  const studentName =
    submission?.student?.name ||
    submission?.studentName ||
    extras.studentName ||
    "Student";
  const studentRegNo =
    submission?.student?.registrationNumber ||
    submission?.studentRegNo ||
    extras.studentRegNo ||
    "";

  const assignmentTitle =
    submission?.assignment?.title || submission?.title || extras.assignmentTitle || "Assignment";

  const submissionFile =
    submission?.originalFileName || extras.submissionFileName || "";

  const hasReportContent = Boolean(
    aiScore != null ||
      teacherMarks != null ||
      aiFeedback ||
      aiStrengths.length ||
      aiImprovements.length ||
      teacherFeedback
  );

  const publicationParts = [];
  if (submission?.aiPublished === true) publicationParts.push("AI published");
  if (submission?.teacherMarksPublished === true) publicationParts.push("Teacher marks published");
  if (submission?.teacherFeedbackPublished === true) {
    publicationParts.push("Teacher feedback published");
  }

  return {
    title: "Assignment Result Report",
    assignmentTitle,
    studentName,
    studentRegNo,
    startDate: formatWhen(
      submission?.assignment?.startDate || submission?.startDate || extras.startDate
    ),
    dueDate: formatWhen(
      submission?.assignment?.deadline || submission?.deadline || extras.dueDate
    ),
    statusLabel: statusLabelForReview(submission),
    aiMarks: marksLabel(aiScore, total),
    teacherMarks: marksLabel(teacherMarks, total),
    aiFeedback: aiFeedback || null,
    aiStrengths,
    aiImprovements,
    teacherFeedback: teacherFeedback || null,
    submissionFile: submissionFile || null,
    publicationNote: publicationParts.length ? publicationParts.join(" · ") : "Not published to student",
    hasReportContent,
    isPublished: Boolean(
      String(submission?.status || "").toUpperCase() === "PUBLISHED" ||
        submission?.aiPublished ||
        submission?.teacherMarksPublished ||
        submission?.teacherFeedbackPublished
    ),
  };
}

export function buildTeacherReviewResultHtml(model) {
  // Reuse Student Checked Results print layout/styling; adjust teacher-facing labels only.
  let html = buildStudentCheckedResultHtml(model).replace(
    /(<div class="label">Teacher Marks<\/div><div>)Not published(<\/div>)/,
    "$1Not available$2"
  );

  const extraBlocks = [];
  if (model.submissionFile) {
    extraBlocks.push(
      `<div class="label">Submission</div><div>${escapeHtml(model.submissionFile)}</div>`
    );
  }
  if (model.publicationNote) {
    extraBlocks.push(
      `<div class="label">Visibility</div><div>${escapeHtml(model.publicationNote)}</div>`
    );
  }
  if (!extraBlocks.length) return html;

  return html.replace(
    /(<div class="label">Status<\/div><div><span class="badge">[\s\S]*?<\/span><\/div>)/,
    `$1\n    ${extraBlocks.join("\n    ")}`
  );
}

function toPdfSections(model) {
  const assignmentFields = [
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
  ];
  if (model.submissionFile) {
    assignmentFields.push({ label: "Submission", value: displayOrNA(model.submissionFile) });
  }
  if (model.publicationNote) {
    assignmentFields.push({ label: "Visibility", value: displayOrNA(model.publicationNote) });
  }

  const sections = [
    { title: "Assignment", fields: assignmentFields },
    {
      title: "Marks",
      fields: [
        { label: "AI Marks", value: model.aiMarks || "Not available" },
        { label: "Teacher Marks", value: model.teacherMarks || "Not available" },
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

function assertExportable(model) {
  if (!model.hasReportContent) {
    throw new Error("No evaluation result is available to export yet.");
  }
}

export async function downloadTeacherReviewResultPdf(submission, extras = {}) {
  const model = buildTeacherReviewResultModel(submission, extras);
  assertExportable(model);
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

export function printTeacherReviewResult(submission, extras = {}) {
  const model = buildTeacherReviewResultModel(submission, extras);
  assertExportable(model);
  return printHtmlDocument(buildTeacherReviewResultHtml(model));
}

export async function shareTeacherReviewResult(submission, extras = {}) {
  const model = buildTeacherReviewResultModel(submission, extras);
  assertExportable(model);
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

export function teacherReviewHasExportableReport(submission, extras = {}) {
  return buildTeacherReviewResultModel(submission, extras).hasReportContent;
}
