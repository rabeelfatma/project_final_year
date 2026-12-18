/**
 * Student-owned AI / plagiarism report helpers.
 * Only returns genuine completed checks for the authenticated student,
 * and only when the teacher shared that report (aiReportShared /
 * plagiarismReportShared). Never invents scores or exposes unshared data.
 */
const AiDetectionCheck = require("../models/AiDetectionCheck");
const SimilarityCheck = require("../models/SimilarityCheck");
const Submission = require("../models/Submission");
const Assignment = require("../models/Assignment");
const User = require("../models/User");
const {
  asEvidenceObject,
  buildAiDetailedReport,
  buildPlagiarismDetailedReport,
} = require("./detectionReportPayload");

function asId(value) {
  if (!value) return "";
  if (typeof value === "object" && value._id) return String(value._id);
  return String(value);
}

function finiteOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Latest completed check per submission id (already sorted newest-first). */
function latestBySubmission(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const key = asId(row.submission);
    if (!key || map.has(key)) continue;
    map.set(key, row);
  }
  return map;
}

function stripLegacyDetectionFields(row) {
  if (!row || typeof row !== "object") return row;
  const next = { ...row };
  delete next.aiDetectionCheckId;
  delete next.aiProbability;
  delete next.aiDetectionPercent;
  delete next.aiDetectionProvider;
  delete next.aiDetectionVerdict;
  delete next.aiDetectionCheckedAt;
  delete next.plagiarismCheckId;
  delete next.similarityPercent;
  delete next.plagiarismPercent;
  delete next.plagiarismProvider;
  delete next.plagiarismCheckedAt;
  return next;
}

async function loadStudentSubmissionContext(submissionId, studentId) {
  const submission = await Submission.findOne({
    _id: submissionId,
    student: studentId,
  })
    .select("answerText originalFileName student assignment")
    .lean();
  if (!submission) return null;

  const [assignment, student] = await Promise.all([
    submission.assignment
      ? Assignment.findById(submission.assignment).select("title").lean()
      : Promise.resolve(null),
    User.findById(studentId).select("name email registrationNumber").lean(),
  ]);

  return {
    submissionText: String(submission.answerText || "").trim(),
    assignmentTitle: assignment?.title || "",
    student: student
      ? {
          _id: student._id,
          name: student.name || "",
          email: student.email || "",
          registrationNumber: student.registrationNumber || "",
        }
      : null,
    originalFileName: submission.originalFileName || "",
  };
}

/**
 * Attach student-safe detection payloads onto my-submissions rows.
 * Shape: aiDetection / plagiarism are null unless the teacher shared them.
 * When shared: { percentage, report } using stored Sapling evidence only.
 */
async function attachDetectionSummariesForStudent(submissions, studentId) {
  const list = Array.isArray(submissions) ? submissions : [];
  if (!list.length || !studentId) return list;

  const submissionIds = list
    .map((row) => asId(row._id))
    .filter(Boolean);

  // Share flags live on the Submission document (default false for legacy rows).
  const shareRows = await Submission.find({
    _id: { $in: submissionIds },
    student: studentId,
  })
    .select("_id aiReportShared plagiarismReportShared")
    .lean();
  const shareMap = new Map(
    shareRows.map((row) => [
      asId(row._id),
      {
        aiReportShared: row.aiReportShared === true,
        plagiarismReportShared: row.plagiarismReportShared === true,
      },
    ])
  );

  const needAiIds = submissionIds.filter(
    (id) => shareMap.get(id)?.aiReportShared === true
  );
  const needPlagIds = submissionIds.filter(
    (id) => shareMap.get(id)?.plagiarismReportShared === true
  );

  const [aiRows, plagRows] = await Promise.all([
    needAiIds.length
      ? AiDetectionCheck.find({
          studentId,
          submission: { $in: needAiIds },
          status: "completed",
        })
          .sort({ completedAt: -1, createdAt: -1 })
          .select(
            "submission aiProbability provider completedAt requestedAt providerMeta status reportEvidence"
          )
          .lean()
      : Promise.resolve([]),
    needPlagIds.length
      ? SimilarityCheck.find({
          studentId,
          submission: { $in: needPlagIds },
          status: "completed",
        })
          .sort({ completedAt: -1, createdAt: -1 })
          .select(
            "submission similarityPercent provider completedAt requestedAt providerMeta status reportEvidence"
          )
          .lean()
      : Promise.resolve([]),
  ]);

  const aiMap = latestBySubmission(aiRows);
  const plagMap = latestBySubmission(plagRows);

  return list.map((row) => {
    const sid = asId(row._id);
    const share = shareMap.get(sid) || {
      aiReportShared: false,
      plagiarismReportShared: false,
    };
    const base = stripLegacyDetectionFields(row);

    let aiDetection = null;
    if (share.aiReportShared) {
      const ai = aiMap.get(sid) || null;
      const percentage = finiteOrNull(ai?.aiProbability);
      const evidence = asEvidenceObject(ai?.reportEvidence) || {};
      aiDetection = {
        percentage,
        report: ai
          ? {
              verdict:
                (ai.providerMeta && typeof ai.providerMeta === "object"
                  ? ai.providerMeta.verdict
                  : null) || null,
              provider: ai.provider || null,
              checkedAt: ai.completedAt || ai.requestedAt || null,
              // Defensive subset of stored evidence — never invent fields.
              sentences: Array.isArray(evidence.sentences)
                ? evidence.sentences
                : Array.isArray(evidence.results)
                  ? evidence.results
                  : undefined,
              flaggedParts: Array.isArray(evidence.flaggedParts)
                ? evidence.flaggedParts
                : undefined,
              highlights: Array.isArray(evidence.highlights)
                ? evidence.highlights
                : undefined,
              score: evidence.score != null ? evidence.score : undefined,
              summary:
                evidence.summary && typeof evidence.summary === "object"
                  ? evidence.summary
                  : undefined,
            }
          : null,
      };
    }

    let plagiarism = null;
    if (share.plagiarismReportShared) {
      const plag = plagMap.get(sid) || null;
      const percentage = finiteOrNull(plag?.similarityPercent);
      const evidence = asEvidenceObject(plag?.reportEvidence) || {};
      plagiarism = {
        percentage,
        report: plag
          ? {
              provider: plag.provider || null,
              checkedAt: plag.completedAt || plag.requestedAt || null,
              matchedSources: Array.isArray(evidence.matchedSources)
                ? evidence.matchedSources
                : Array.isArray(evidence.sources)
                  ? evidence.sources
                  : undefined,
              passages: Array.isArray(evidence.passages)
                ? evidence.passages
                : undefined,
              highlights: Array.isArray(evidence.highlights)
                ? evidence.highlights
                : undefined,
              summary:
                evidence.summary && typeof evidence.summary === "object"
                  ? evidence.summary
                  : undefined,
            }
          : null,
      };
    }

    return {
      ...base,
      aiReportShared: share.aiReportShared,
      plagiarismReportShared: share.plagiarismReportShared,
      aiDetection,
      plagiarism,
    };
  });
}

async function getStudentAiDetectionReport(submissionId, studentId) {
  const submission = await Submission.findOne({
    _id: submissionId,
    student: studentId,
  })
    .select("_id aiReportShared")
    .lean();
  if (!submission) {
    return { ok: false, status: 404, code: "SUBMISSION_NOT_FOUND", message: "Submission not found." };
  }
  if (submission.aiReportShared !== true) {
    return {
      ok: false,
      status: 403,
      code: "REPORT_NOT_SHARED",
      message: "The AI detection report has not been shared with you.",
    };
  }

  const row = await AiDetectionCheck.findOne({
    submission: submissionId,
    studentId,
    status: "completed",
  })
    .sort({ completedAt: -1, createdAt: -1 });

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "REPORT_NOT_AVAILABLE",
      message: "No AI detection report is available for this submission.",
    };
  }

  const context = await loadStudentSubmissionContext(submissionId, studentId);
  const evidence = asEvidenceObject(row.reportEvidence) || {};
  const report = buildAiDetailedReport({
    row,
    evidence,
    context: context || {},
    fromCache: false,
  });

  return { ok: true, report };
}

async function getStudentPlagiarismReport(submissionId, studentId) {
  const submission = await Submission.findOne({
    _id: submissionId,
    student: studentId,
  })
    .select("_id plagiarismReportShared")
    .lean();
  if (!submission) {
    return { ok: false, status: 404, code: "SUBMISSION_NOT_FOUND", message: "Submission not found." };
  }
  if (submission.plagiarismReportShared !== true) {
    return {
      ok: false,
      status: 403,
      code: "REPORT_NOT_SHARED",
      message: "The plagiarism report has not been shared with you.",
    };
  }

  const row = await SimilarityCheck.findOne({
    submission: submissionId,
    studentId,
    status: "completed",
  })
    .sort({ completedAt: -1, createdAt: -1 });

  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "REPORT_NOT_AVAILABLE",
      message: "No plagiarism report is available for this submission.",
    };
  }

  const context = await loadStudentSubmissionContext(submissionId, studentId);
  const evidence = asEvidenceObject(row.reportEvidence) || {};
  const report = buildPlagiarismDetailedReport({
    row,
    evidence,
    context: context || {},
    fromCache: false,
  });

  return { ok: true, report };
}

module.exports = {
  attachDetectionSummariesForStudent,
  getStudentAiDetectionReport,
  getStudentPlagiarismReport,
};
