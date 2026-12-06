/**
 * Authorized send of AI / plagiarism / combined detection reports to students.
 * Never invents percentages. Never claims email delivery when SMTP is down.
 */
const mongoose = require("mongoose");
const SimilarityCheck = require("../models/SimilarityCheck");
const AiDetectionCheck = require("../models/AiDetectionCheck");
const Submission = require("../models/Submission");
const User = require("../models/User");
const { create: createNotification } = require("./notificationController");
const { sendTransactionalEmail } = require("../services/transactionalEmail");

const MAX_BATCH = 40;

function isObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ""));
}

function normalizeReportType(value) {
  const raw = String(value || "")
    .trim()
    .toLowerCase();
  if (raw === "ai" || raw === "ai_detection") return "ai";
  if (raw === "plagiarism" || raw === "plagiarism_check") return "plagiarism";
  if (raw === "combined" || raw === "both") return "combined";
  return null;
}

function scoreLine(label, status, percent) {
  if (status === "completed" && percent != null && Number.isFinite(Number(percent))) {
    return `${label}: ${Number(percent)}%`;
  }
  if (status) {
    return `${label}: ${String(status).replace(/_/g, " ")} (no completed percentage)`;
  }
  return `${label}: not available`;
}

function buildEmailBodies({
  reportType,
  assignmentTitle,
  teacherName,
  aiRow,
  plagRow,
}) {
  const aiLine = scoreLine(
    "AI Detection",
    aiRow?.status,
    aiRow?.aiProbability
  );
  const plagLine = scoreLine(
    "Plagiarism",
    plagRow?.status,
    plagRow?.similarityPercent
  );
  const typeLabel =
    reportType === "ai"
      ? "AI Detection Report"
      : reportType === "plagiarism"
        ? "Plagiarism Report"
        : "Combined Detection Report";

  const lines = [
    `Your teacher (${teacherName || "Teacher"}) shared a QuickCheck Hub ${typeLabel}.`,
    "",
    `Assignment: ${assignmentTitle || "Assignment"}`,
  ];
  if (reportType === "ai" || reportType === "combined") lines.push(aiLine);
  if (reportType === "plagiarism" || reportType === "combined") lines.push(plagLine);
  lines.push(
    "",
    "Scores appear only when a connected provider completed the check. Sign in to QuickCheck Hub to review authorized details.",
    "",
    "— QuickCheck Hub"
  );
  const text = lines.join("\n");
  const html = `<p>${lines
    .map((line) => (line ? String(line).replace(/</g, "&lt;") : "<br/>"))
    .join("<br/>")}</p>`;
  return { subject: `QuickCheck Hub — ${typeLabel}`, text, html, typeLabel };
}

async function loadOwnedBundle(req, item) {
  const teacherId = req.user._id;
  let aiRow = null;
  let plagRow = null;

  if (item.aiDetectionCheckId && isObjectId(item.aiDetectionCheckId)) {
    aiRow = await AiDetectionCheck.findOne({
      _id: item.aiDetectionCheckId,
      teacherId,
    }).lean();
  }
  if (item.plagiarismCheckId && isObjectId(item.plagiarismCheckId)) {
    plagRow = await SimilarityCheck.findOne({
      _id: item.plagiarismCheckId,
      teacherId,
    }).lean();
  }

  // Combined by runId when ids omitted.
  if ((!aiRow || !plagRow) && item.runId) {
    const runId = String(item.runId).trim();
    if (runId) {
      if (!aiRow) {
        aiRow = await AiDetectionCheck.findOne({ teacherId, runId })
          .sort({ createdAt: -1 })
          .lean();
      }
      if (!plagRow) {
        plagRow = await SimilarityCheck.findOne({ teacherId, runId })
          .sort({ createdAt: -1 })
          .lean();
      }
    }
  }

  return { aiRow, plagRow };
}

/**
 * POST /api/teacher/detection-reports/send
 * Body: { reportType, items: [{ aiDetectionCheckId?, plagiarismCheckId?, runId? }] }
 */
exports.sendDetectionReports = async (req, res) => {
  try {
    const reportType = normalizeReportType(req.body?.reportType);
    if (!reportType) {
      return res.status(400).json({
        success: false,
        code: "INVALID_REPORT_TYPE",
        message:
          "reportType must be ai, plagiarism, or combined.",
      });
    }

    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) {
      return res.status(400).json({
        success: false,
        code: "NO_ITEMS",
        message: "Select at least one detection report to send.",
      });
    }
    if (items.length > MAX_BATCH) {
      return res.status(400).json({
        success: false,
        code: "BATCH_TOO_LARGE",
        message: `Send at most ${MAX_BATCH} reports at a time.`,
      });
    }

    const teacherName = req.user?.name || "Teacher";
    const results = [];
    let sent = 0;
    let failed = 0;

    for (const raw of items.slice(0, MAX_BATCH)) {
      const { aiRow, plagRow } = await loadOwnedBundle(req, raw || {});

      if (reportType === "ai" && !aiRow) {
        failed += 1;
        results.push({
          ok: false,
          code: "REPORT_NOT_FOUND",
          message: "AI detection report not found for this teacher.",
        });
        continue;
      }
      if (reportType === "plagiarism" && !plagRow) {
        failed += 1;
        results.push({
          ok: false,
          code: "REPORT_NOT_FOUND",
          message: "Plagiarism report not found for this teacher.",
        });
        continue;
      }
      if (reportType === "combined" && !aiRow && !plagRow) {
        failed += 1;
        results.push({
          ok: false,
          code: "REPORT_NOT_FOUND",
          message: "Combined report parts not found for this teacher.",
        });
        continue;
      }
      if (reportType === "combined" && (!aiRow || !plagRow)) {
        failed += 1;
        results.push({
          ok: false,
          code: "PARTIAL_COMBINED",
          message:
            "Combined report requires both AI detection and plagiarism checks. One part is missing.",
        });
        continue;
      }

      const studentId = aiRow?.studentId || plagRow?.studentId;
      const assignmentId = aiRow?.assignment || plagRow?.assignment;
      const submissionId = aiRow?.submission || plagRow?.submission;

      if (!studentId) {
        failed += 1;
        results.push({
          ok: false,
          code: "STUDENT_MISSING",
          message: "Report has no student recipient.",
        });
        continue;
      }

      // Ownership re-check via submission when present.
      if (submissionId) {
        const submission = await Submission.findOne({
          _id: submissionId,
          teacherId: req.user._id,
        })
          .select("_id student")
          .lean();
        if (!submission) {
          failed += 1;
          results.push({
            ok: false,
            code: "FORBIDDEN",
            message: "Submission is not owned by this teacher.",
          });
          continue;
        }
      }

      const student = await User.findById(studentId)
        .select("name email role")
        .lean();
      if (!student || student.role !== "student") {
        failed += 1;
        results.push({
          ok: false,
          code: "STUDENT_NOT_FOUND",
          message: "Student recipient was not found.",
        });
        continue;
      }

      let assignmentTitle = "Assignment";
      if (assignmentId) {
        const Assignment = require("../models/Assignment");
        const asgn = await Assignment.findOne({
          _id: assignmentId,
          teacher: req.user._id,
        })
          .select("title")
          .lean();
        if (asgn?.title) assignmentTitle = asgn.title;
      }

      const mail = buildEmailBodies({
        reportType,
        assignmentTitle,
        teacherName,
        aiRow,
        plagRow,
      });

      await createNotification({
        recipient: student._id,
        title: mail.typeLabel,
        message: `${assignmentTitle}: ${mail.typeLabel} shared by your teacher.`,
        type: "system",
        meta: {
          kind: "detection_report",
          reportType,
          aiDetectionCheckId: aiRow?._id || null,
          plagiarismCheckId: plagRow?._id || null,
          assignmentId: assignmentId || null,
          submissionId: submissionId || null,
        },
        url: "/dashboard/student",
      });

      let emailResult = {
        ok: false,
        code: "EMAIL_SKIPPED_NO_ADDRESS",
        message: "Student has no email address on file.",
      };
      if (student.email) {
        emailResult = await sendTransactionalEmail({
          to: student.email,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        });
      }

      if (emailResult.ok) {
        sent += 1;
        results.push({
          ok: true,
          studentId: student._id,
          studentName: student.name,
          emailDelivered: true,
          notificationCreated: true,
        });
      } else if (emailResult.code === "EMAIL_NOT_CONFIGURED") {
        // In-app notification still delivered — report honest email status.
        sent += 1;
        results.push({
          ok: true,
          studentId: student._id,
          studentName: student.name,
          emailDelivered: false,
          notificationCreated: true,
          emailCode: emailResult.code,
          emailMessage: emailResult.message,
          message:
            "In-app notification created. Transactional email is not configured.",
        });
      } else if (emailResult.code === "EMAIL_SKIPPED_NO_ADDRESS") {
        sent += 1;
        results.push({
          ok: true,
          studentId: student._id,
          studentName: student.name,
          emailDelivered: false,
          notificationCreated: true,
          emailCode: emailResult.code,
          emailMessage: emailResult.message,
        });
      } else {
        failed += 1;
        results.push({
          ok: false,
          studentId: student._id,
          studentName: student.name,
          emailDelivered: false,
          notificationCreated: true,
          code: emailResult.code || "EMAIL_PROVIDER_ERROR",
          message:
            emailResult.message ||
            "Notification created but email delivery failed.",
        });
      }
    }

    return res.json({
      success: failed === 0,
      sent,
      failed,
      reportType,
      results,
      message:
        failed === 0
          ? `Sent ${sent} ${reportType} report(s).`
          : `Completed with ${sent} sent and ${failed} failed.`,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to send detection reports.",
      error: error.message,
    });
  }
};
