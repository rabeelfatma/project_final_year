/**
 * Authorized send of AI / plagiarism / combined detection reports to students.
 * Sets submission share flags (aiReportShared / plagiarismReportShared) and
 * creates in-app notifications. Never invents percentages. Never claims email
 * delivery when SMTP is down. Idempotent: already-shared reports skip a second
 * notification.
 */
const mongoose = require("mongoose");
const SimilarityCheck = require("../models/SimilarityCheck");
const AiDetectionCheck = require("../models/AiDetectionCheck");
const Submission = require("../models/Submission");
const User = require("../models/User");
const { create: createNotification } = require("./notificationController");
const { sendTransactionalEmail } = require("../services/transactionalEmail");
const { applyReportShareFlags } = require("../utils/publicationVisibility");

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

function isCompletedCheck(row) {
  return String(row?.status || "").toLowerCase() === "completed";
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
        : "AI Detection and Plagiarism Reports";

  const lines = [
    `Your teacher (${teacherName || "Teacher"}) shared a QuickCheck Hub ${typeLabel}.`,
    "",
    `Assignment: ${assignmentTitle || "Assignment"}`,
  ];
  if (reportType === "ai" || reportType === "combined") lines.push(aiLine);
  if (reportType === "plagiarism" || reportType === "combined") lines.push(plagLine);
  lines.push(
    "",
    "Open Checked Results in QuickCheck Hub to view the shared report(s).",
    "",
    "— QuickCheck Hub"
  );
  const text = lines.join("\n");
  const html = `<p>${lines
    .map((line) => (line ? String(line).replace(/</g, "&lt;") : "<br/>"))
    .join("<br/>")}</p>`;
  return { subject: `QuickCheck Hub — ${typeLabel}`, text, html, typeLabel };
}

function notificationCopy(reportType, assignmentTitle) {
  const title = "New report available";
  let message;
  if (reportType === "ai") {
    message = `Your teacher shared the AI Detection report for ${assignmentTitle}.`;
  } else if (reportType === "plagiarism") {
    message = `Your teacher shared the Plagiarism report for ${assignmentTitle}.`;
  } else {
    message = `Your teacher shared the AI Detection and Plagiarism reports for ${assignmentTitle}.`;
  }
  return { title, message };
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

  if ((!aiRow || !plagRow) && item.submissionId && isObjectId(item.submissionId)) {
    if (!aiRow) {
      aiRow = await AiDetectionCheck.findOne({
        teacherId,
        submission: item.submissionId,
      })
        .sort({ createdAt: -1 })
        .lean();
    }
    if (!plagRow) {
      plagRow = await SimilarityCheck.findOne({
        teacherId,
        submission: item.submissionId,
      })
        .sort({ createdAt: -1 })
        .lean();
    }
  }

  return { aiRow, plagRow };
}

/**
 * POST /api/teacher/detection-reports/send
 * POST /api/teacher/detection/notify-students
 * Body: { reportType: "ai"|"plagiarism"|"both"|"combined", items: [...] }
 *   or  { reportType, submissionIds: string[] }
 */
exports.sendDetectionReports = async (req, res) => {
  try {
    const reportType = normalizeReportType(req.body?.reportType);
    if (!reportType) {
      return res.status(400).json({
        success: false,
        code: "INVALID_REPORT_TYPE",
        message: "reportType must be ai, plagiarism, or both.",
      });
    }

    let items = Array.isArray(req.body?.items) ? req.body.items.slice() : [];

    if (!items.length && Array.isArray(req.body?.submissionIds)) {
      items = req.body.submissionIds
        .filter((id) => isObjectId(id))
        .map((submissionId) => ({ submissionId: String(submissionId) }));
    }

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
    const details = [];
    let sent = 0;
    let skipped = 0;

    for (const raw of items.slice(0, MAX_BATCH)) {
      const { aiRow, plagRow } = await loadOwnedBundle(req, raw || {});

      const wantAi = reportType === "ai" || reportType === "combined";
      const wantPlag = reportType === "plagiarism" || reportType === "combined";

      const aiReady = wantAi && aiRow && isCompletedCheck(aiRow);
      const plagReady = wantPlag && plagRow && isCompletedCheck(plagRow);

      if (reportType === "ai" && !aiReady) {
        skipped += 1;
        details.push({
          ok: false,
          skipped: true,
          reason: aiRow ? "not_completed" : "not_checked",
          message: "AI report is missing or not completed.",
        });
        continue;
      }
      if (reportType === "plagiarism" && !plagReady) {
        skipped += 1;
        details.push({
          ok: false,
          skipped: true,
          reason: plagRow ? "not_completed" : "not_checked",
          message: "Plagiarism report is missing or not completed.",
        });
        continue;
      }
      if (reportType === "combined" && !aiReady && !plagReady) {
        skipped += 1;
        details.push({
          ok: false,
          skipped: true,
          reason: "not_checked",
          message: "No completed AI or Plagiarism report to send.",
        });
        continue;
      }

      // Effective type for this item (may be partial for combined).
      let effectiveType = reportType;
      if (reportType === "combined") {
        if (aiReady && plagReady) effectiveType = "combined";
        else if (aiReady) effectiveType = "ai";
        else effectiveType = "plagiarism";
      }

      const studentId =
        (aiReady && aiRow?.studentId) ||
        (plagReady && plagRow?.studentId) ||
        aiRow?.studentId ||
        plagRow?.studentId;
      const assignmentId =
        (aiReady && aiRow?.assignment) ||
        (plagReady && plagRow?.assignment) ||
        aiRow?.assignment ||
        plagRow?.assignment;
      const submissionId =
        raw?.submissionId ||
        (aiReady && aiRow?.submission) ||
        (plagReady && plagRow?.submission) ||
        aiRow?.submission ||
        plagRow?.submission;

      if (!studentId) {
        skipped += 1;
        details.push({
          ok: false,
          skipped: true,
          reason: "student_missing",
          message: "Report has no student recipient.",
        });
        continue;
      }

      let submission = null;
      if (submissionId && isObjectId(submissionId)) {
        submission = await Submission.findOne({
          _id: submissionId,
          teacherId: req.user._id,
        });
        if (!submission) {
          skipped += 1;
          details.push({
            ok: false,
            skipped: true,
            reason: "forbidden",
            message: "Submission is not owned by this teacher.",
          });
          continue;
        }
      } else if (assignmentId && studentId) {
        submission = await Submission.findOne({
          assignment: assignmentId,
          student: studentId,
          teacherId: req.user._id,
        }).sort({ createdAt: -1 });
      }

      if (!submission) {
        skipped += 1;
        details.push({
          ok: false,
          skipped: true,
          reason: "submission_missing",
          message: "Could not resolve the student submission for this report.",
        });
        continue;
      }

      const student = await User.findById(studentId)
        .select("name email role")
        .lean();
      if (!student || student.role !== "student") {
        skipped += 1;
        details.push({
          ok: false,
          skipped: true,
          reason: "student_not_found",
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

      const shareAi =
        effectiveType === "ai" || effectiveType === "combined";
      const sharePlag =
        effectiveType === "plagiarism" || effectiveType === "combined";

      const alreadyAi = submission.aiReportShared === true;
      const alreadyPlag = submission.plagiarismReportShared === true;
      const alreadyFullyShared =
        (shareAi ? alreadyAi : true) && (sharePlag ? alreadyPlag : true);

      // Set share flags (idempotent — setting true again is fine).
      applyReportShareFlags(submission, {
        aiReportShared: shareAi ? true : undefined,
        plagiarismReportShared: sharePlag ? true : undefined,
      });
      await submission.save();

      let notificationCreated = false;
      if (!alreadyFullyShared) {
        const copy = notificationCopy(effectiveType, assignmentTitle);
        await createNotification({
          recipient: student._id,
          title: copy.title,
          message: copy.message,
          type: "detection_report_shared",
          meta: {
            kind: "detection_report",
            reportType: effectiveType,
            aiDetectionCheckId: aiReady ? aiRow?._id || null : null,
            plagiarismCheckId: plagReady ? plagRow?._id || null : null,
            assignmentId: assignmentId || null,
            submissionId: submission._id,
            tab: "Checked",
          },
          url: "/dashboard/student?tab=Checked",
        });
        notificationCreated = true;
      }

      const mail = buildEmailBodies({
        reportType: effectiveType,
        assignmentTitle,
        teacherName,
        aiRow: aiReady ? aiRow : null,
        plagRow: plagReady ? plagRow : null,
      });

      let emailResult = {
        ok: false,
        code: "EMAIL_SKIPPED_NO_ADDRESS",
        message: "Student has no email address on file.",
      };
      if (!alreadyFullyShared && student.email) {
        emailResult = await sendTransactionalEmail({
          to: student.email,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        });
      } else if (alreadyFullyShared) {
        emailResult = {
          ok: true,
          code: "ALREADY_SENT",
          message: "Report was already shared; skipped duplicate notify.",
        };
      }

      if (alreadyFullyShared) {
        skipped += 1;
        details.push({
          ok: true,
          skipped: true,
          reason: "already_sent",
          studentId: student._id,
          studentName: student.name,
          submissionId: submission._id,
          message: "Already sent.",
          notificationCreated: false,
        });
        continue;
      }

      const emailOk =
        emailResult.ok ||
        emailResult.code === "EMAIL_NOT_CONFIGURED" ||
        emailResult.code === "EMAIL_SKIPPED_NO_ADDRESS";

      if (emailOk) {
        sent += 1;
        details.push({
          ok: true,
          studentId: student._id,
          studentName: student.name,
          submissionId: submission._id,
          emailDelivered: Boolean(emailResult.ok && emailResult.code !== "EMAIL_NOT_CONFIGURED"),
          notificationCreated,
          effectiveType,
          partialCombined:
            reportType === "combined" && effectiveType !== "combined",
          skippedParts:
            reportType === "combined" && effectiveType !== "combined"
              ? effectiveType === "ai"
                ? ["plagiarism"]
                : ["ai"]
              : [],
        });
      } else {
        // Notification created but email failed — still count as sent for in-app.
        sent += 1;
        details.push({
          ok: true,
          studentId: student._id,
          studentName: student.name,
          submissionId: submission._id,
          emailDelivered: false,
          notificationCreated,
          code: emailResult.code || "EMAIL_PROVIDER_ERROR",
          message:
            emailResult.message ||
            "Notification created but email delivery failed.",
        });
      }
    }

    const typeWord =
      reportType === "ai"
        ? "AI Report"
        : reportType === "plagiarism"
          ? "Plagiarism Report"
          : "Both Reports";

    let message = `${typeWord} sent to ${sent} student${sent === 1 ? "" : "s"}`;
    if (skipped > 0) {
      message += `. ${skipped} skipped (not checked yet or already sent)`;
    }

    return res.json({
      success: true,
      sent,
      skipped,
      failed: 0,
      reportType,
      details,
      results: details,
      message,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to send detection reports.",
      error: error.message,
    });
  }
};

/** Alias matching POST /api/teacher/detection/notify-students */
exports.notifyStudents = exports.sendDetectionReports;

/**
 * DELETE /api/teacher/detection/history
 * Body: { aiDetectionCheckId?, plagiarismCheckId?, submissionId? }
 * Deletes only the named detection check(s) owned by this teacher.
 * Clears matching share flags on the submission. Never deletes the submission,
 * grades, marks, or files. Removes related student "report shared" notifications.
 */
exports.deleteHistoryRecord = async (req, res) => {
  try {
    const teacherId = req.user?._id;
    if (!teacherId) {
      return res.status(401).json({
        success: false,
        code: "UNAUTHORIZED",
        message: "Authentication required.",
      });
    }

    const aiId = String(req.body?.aiDetectionCheckId || req.query?.aiDetectionCheckId || "").trim();
    const plagId = String(
      req.body?.plagiarismCheckId || req.query?.plagiarismCheckId || ""
    ).trim();
    let submissionId = String(
      req.body?.submissionId || req.query?.submissionId || ""
    ).trim();

    if ((!aiId || !isObjectId(aiId)) && (!plagId || !isObjectId(plagId))) {
      return res.status(400).json({
        success: false,
        code: "INVALID_IDS",
        message: "Provide a valid aiDetectionCheckId and/or plagiarismCheckId.",
      });
    }

    let aiRow = null;
    let plagRow = null;
    let deletedAi = 0;
    let deletedPlag = 0;

    if (aiId && isObjectId(aiId)) {
      aiRow = await AiDetectionCheck.findOne({ _id: aiId, teacherId });
      if (!aiRow) {
        return res.status(404).json({
          success: false,
          code: "NOT_FOUND",
          message: "AI detection record not found for this teacher.",
        });
      }
    }
    if (plagId && isObjectId(plagId)) {
      plagRow = await SimilarityCheck.findOne({ _id: plagId, teacherId });
      if (!plagRow) {
        return res.status(404).json({
          success: false,
          code: "NOT_FOUND",
          message: "Plagiarism detection record not found for this teacher.",
        });
      }
    }

    if (!submissionId) {
      submissionId = String(
        aiRow?.submission || plagRow?.submission || ""
      ).trim();
    }

    if (aiRow) {
      await AiDetectionCheck.deleteOne({ _id: aiRow._id, teacherId });
      deletedAi = 1;
    }
    if (plagRow) {
      await SimilarityCheck.deleteOne({ _id: plagRow._id, teacherId });
      deletedPlag = 1;
    }

    let shareCleared = { ai: false, plagiarism: false };
    let wasShared = false;
    if (submissionId && isObjectId(submissionId)) {
      const submission = await Submission.findOne({
        _id: submissionId,
        teacherId,
      });
      if (submission) {
        wasShared =
          (deletedAi > 0 && submission.aiReportShared === true) ||
          (deletedPlag > 0 && submission.plagiarismReportShared === true);
        if (deletedAi > 0 && submission.aiReportShared === true) {
          applyReportShareFlags(submission, { aiReportShared: false });
          shareCleared.ai = true;
        }
        if (deletedPlag > 0 && submission.plagiarismReportShared === true) {
          applyReportShareFlags(submission, { plagiarismReportShared: false });
          shareCleared.plagiarism = true;
        }
        if (shareCleared.ai || shareCleared.plagiarism) {
          await submission.save();
        }
      }

      // Remove related student notifications for this submission / checks.
      const Notification = require("../models/Notification");
      const orClauses = [
        { "meta.submissionId": submissionId },
        { "meta.submissionId": String(submissionId) },
      ];
      if (aiId) {
        orClauses.push(
          { "meta.aiDetectionCheckId": aiId },
          { "meta.aiDetectionCheckId": String(aiId) }
        );
      }
      if (plagId) {
        orClauses.push(
          { "meta.plagiarismCheckId": plagId },
          { "meta.plagiarismCheckId": String(plagId) }
        );
      }
      await Notification.deleteMany({
        type: "detection_report_shared",
        $or: orClauses,
      });
    }

    return res.json({
      success: true,
      deletedAi,
      deletedPlagiarism: deletedPlag,
      shareCleared,
      wasShared,
      submissionId: submissionId || null,
      message: "Record deleted",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to delete detection history record.",
      error: error.message,
    });
  }
};
