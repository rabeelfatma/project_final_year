const EvaluationHistory = require("../models/EvaluationHistory");
const Submission = require("../models/Submission");
const Assignment = require("../models/Assignment");
const mongoose = require("mongoose");

function isObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ""));
}

function normalizePublication(submission) {
  if (!submission) return { published: false, graded: false };
  const status = String(submission.status || "");
  const upper = status.toUpperCase();
  const published =
    upper === "PUBLISHED" ||
    submission.aiPublished === true ||
    submission.teacherMarksPublished === true;
  const graded =
    !published &&
    (upper === "GRADED" ||
      status === "graded" ||
      status === "Graded" ||
      upper === "REVIEWED" ||
      (submission.marks !== null &&
        submission.marks !== undefined &&
        Number.isFinite(Number(submission.marks))));
  return { published, graded };
}

/**
 * Display status for UI pills: prefer live Graded/Published from the submission;
 * otherwise use the history run status (processing / ai_graded / failed).
 */
function displayStatus(historyStatus, submission) {
  const { published, graded } = normalizePublication(submission);
  if (published) return "published";
  if (graded) return "graded";
  const run = String(historyStatus || "").toLowerCase();
  if (run === "processing") return "ai_processing";
  if (run === "failed") return "failed";
  if (run === "ai_graded") return "ai_graded";
  return "ai_graded";
}

function toPublicRow(doc, submission) {
  const student = submission?.student || doc.studentId;
  const assignment = submission?.assignment || doc.assignmentId;
  const maxMarks =
    doc.maxMarks != null && Number.isFinite(Number(doc.maxMarks))
      ? Number(doc.maxMarks)
      : Number(assignment?.points) || null;

  return {
    _id: doc._id,
    id: String(doc._id),
    submissionId: String(doc.submissionId?._id || doc.submissionId),
    studentId: String(
      student?._id || doc.studentId?._id || doc.studentId || ""
    ),
    assignmentId: String(
      assignment?._id || doc.assignmentId?._id || doc.assignmentId || ""
    ),
    student: student
      ? {
          _id: student._id,
          name: student.name || "Student",
          registrationNumber: student.registrationNumber || "",
        }
      : { name: "Student", registrationNumber: "" },
    assignment: {
      _id: assignment?._id || doc.assignmentId,
      title: assignment?.title || "Assignment",
      points: maxMarks,
    },
    assignmentTitle: assignment?.title || "Assignment",
    solutionFileName: submission?.originalFileName || "",
    solutionFileMimeType: submission?.fileMimeType || "",
    solutionFileSize:
      submission?.fileSize != null && Number.isFinite(Number(submission.fileSize))
        ? Number(submission.fileSize)
        : null,
    aiScore:
      doc.aiScore != null && Number.isFinite(Number(doc.aiScore))
        ? Number(doc.aiScore)
        : null,
    teacherScore:
      submission?.marks != null && Number.isFinite(Number(submission.marks))
        ? Number(submission.marks)
        : null,
    maxMarks,
    strengths: Array.isArray(doc.strengths) ? doc.strengths : [],
    improvements: Array.isArray(doc.improvements) ? doc.improvements : [],
    gradingInstructions: String(doc.gradingInstructions || ""),
    evaluatedAt: doc.evaluatedAt || doc.createdAt || null,
    /** Run status stored on the history record (never mutates when teacher grades). */
    runStatus: doc.status,
    /** UI pill status (reads current submission for Graded / Published). */
    status: displayStatus(doc.status, submission),
    submissionStatus: submission?.status || null,
  };
}

async function backfillTeacherHistory(teacherId) {
  const submissions = await Submission.find({
    teacherId,
    aiScore: { $ne: null },
  })
    .select(
      "_id student assignment teacherId aiScore totalMarks aiStrengths aiImprovements gradedAt updatedAt status"
    )
    .lean();

  if (!submissions.length) return 0;

  let created = 0;
  for (const sub of submissions) {
    if (sub.aiScore === null || sub.aiScore === undefined) continue;
    if (!Number.isFinite(Number(sub.aiScore))) continue;

    const evaluatedAt = sub.gradedAt || sub.updatedAt || new Date();
    try {
      const result = await EvaluationHistory.updateOne(
        {
          teacherId,
          submissionId: sub._id,
          source: "backfill",
        },
        {
          $setOnInsert: {
            teacherId,
            submissionId: sub._id,
            studentId: sub.student,
            assignmentId: sub.assignment,
            status: "ai_graded",
            aiScore: Number(sub.aiScore),
            maxMarks:
              sub.totalMarks != null && Number.isFinite(Number(sub.totalMarks))
                ? Number(sub.totalMarks)
                : null,
            strengths: Array.isArray(sub.aiStrengths) ? sub.aiStrengths : [],
            improvements: Array.isArray(sub.aiImprovements)
              ? sub.aiImprovements
              : [],
            gradingInstructions: "",
            evaluatedAt,
            errorReason: "",
            source: "backfill",
          },
        },
        { upsert: true }
      );
      if (result.upsertedCount) created += 1;
    } catch (err) {
      // Duplicate race — ignore.
      if (err && err.code !== 11000) {
        console.error("Evaluation history backfill error:", err.message);
      }
    }
  }
  return created;
}

/** Create a processing row when an AI run starts. */
exports.createProcessingRecord = async function createProcessingRecord({
  teacherId,
  submission,
  instructions,
  maxMarks,
}) {
  const assignmentId =
    submission.assignment?._id || submission.assignment || null;
  const studentId = submission.student?._id || submission.student || null;
  if (!teacherId || !submission?._id || !assignmentId || !studentId) {
    return null;
  }
  return EvaluationHistory.create({
    teacherId,
    submissionId: submission._id,
    studentId,
    assignmentId,
    status: "processing",
    aiScore: null,
    maxMarks:
      maxMarks != null && Number.isFinite(Number(maxMarks))
        ? Number(maxMarks)
        : null,
    strengths: [],
    improvements: [],
    gradingInstructions: String(instructions || ""),
    evaluatedAt: new Date(),
    errorReason: "",
    source: "live",
  });
};

/** Update a run to ai_graded or failed. */
exports.finishRecord = async function finishRecord(
  historyId,
  {
    status,
    aiScore = null,
    maxMarks = null,
    strengths = [],
    improvements = [],
    errorReason = "",
  } = {}
) {
  if (!historyId) return null;
  const update = {
    status: status === "failed" ? "failed" : "ai_graded",
    evaluatedAt: new Date(),
  };
  if (status === "failed") {
    update.errorReason = String(errorReason || "").slice(0, 4000);
    update.aiScore = null;
  } else {
    update.aiScore =
      aiScore != null && Number.isFinite(Number(aiScore))
        ? Number(aiScore)
        : null;
    update.strengths = Array.isArray(strengths) ? strengths : [];
    update.improvements = Array.isArray(improvements) ? improvements : [];
    update.errorReason = "";
  }
  if (maxMarks != null && Number.isFinite(Number(maxMarks))) {
    update.maxMarks = Number(maxMarks);
  }
  return EvaluationHistory.findByIdAndUpdate(historyId, update, { new: true });
};

/** Create a failed row when the run never reached processing (or history id missing). */
exports.createFailedRecord = async function createFailedRecord({
  teacherId,
  submission,
  instructions,
  maxMarks,
  errorReason,
}) {
  const assignmentId =
    submission?.assignment?._id || submission?.assignment || null;
  const studentId = submission?.student?._id || submission?.student || null;
  if (!teacherId || !submission?._id || !assignmentId || !studentId) {
    return null;
  }
  return EvaluationHistory.create({
    teacherId,
    submissionId: submission._id,
    studentId,
    assignmentId,
    status: "failed",
    aiScore: null,
    maxMarks:
      maxMarks != null && Number.isFinite(Number(maxMarks))
        ? Number(maxMarks)
        : null,
    strengths: [],
    improvements: [],
    gradingInstructions: String(instructions || ""),
    evaluatedAt: new Date(),
    errorReason: String(errorReason || "").slice(0, 4000),
    source: "live",
  });
};

exports.listEvaluationHistory = async (req, res) => {
  try {
    const teacherId = req.user._id;
    await backfillTeacherHistory(teacherId);

    const search = String(req.query.search || req.query.q || "").trim();
    const assignmentId = String(req.query.assignmentId || "").trim();
    const statusFilter = String(req.query.status || "")
      .trim()
      .toLowerCase();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(req.query.limit, 10) || 10)
    );

    const teacherAssignments = await Assignment.find({ teacher: teacherId })
      .select("_id")
      .lean();
    const assignmentIds = teacherAssignments.map((a) => a._id);

    if (!assignmentIds.length) {
      return res.json({
        success: true,
        items: [],
        page: 1,
        limit,
        total: 0,
        totalPages: 0,
      });
    }

    const filter = {
      teacherId,
      assignmentId: { $in: assignmentIds },
    };

    if (assignmentId) {
      if (!isObjectId(assignmentId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid assignment id.",
        });
      }
      if (!assignmentIds.some((id) => String(id) === assignmentId)) {
        return res.status(404).json({
          success: false,
          message: "Assignment not found for this account.",
        });
      }
      filter.assignmentId = assignmentId;
    }

    // Fetch a bounded newest-first window, then apply search/status that need submission joins.
    const rawRows = await EvaluationHistory.find(filter)
      .sort({ evaluatedAt: -1, createdAt: -1 })
      .limit(500)
      .lean();

    const submissionIds = [
      ...new Set(rawRows.map((r) => String(r.submissionId)).filter(Boolean)),
    ];
    const submissions = submissionIds.length
      ? await Submission.find({
          _id: { $in: submissionIds },
          teacherId,
        })
          .select(
            "originalFileName fileMimeType fileSize marks status aiPublished teacherMarksPublished student assignment"
          )
          .populate("student", "name email registrationNumber")
          .populate("assignment", "title points")
          .lean()
      : [];
    const subById = new Map(submissions.map((s) => [String(s._id), s]));

    let items = rawRows.map((row) =>
      toPublicRow(row, subById.get(String(row.submissionId)))
    );

    if (search) {
      const q = search.toLowerCase();
      items = items.filter((row) => {
        const name = String(row.student?.name || "").toLowerCase();
        const reg = String(row.student?.registrationNumber || "").toLowerCase();
        const title = String(row.assignmentTitle || "").toLowerCase();
        return name.includes(q) || reg.includes(q) || title.includes(q);
      });
    }

    if (statusFilter && statusFilter !== "all" && statusFilter !== "all_statuses") {
      items = items.filter((row) => String(row.status) === statusFilter);
    }

    const total = items.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    const safePage =
      totalPages === 0 ? 1 : Math.min(Math.max(1, page), totalPages);
    const start = (safePage - 1) * limit;
    const pageItems = items.slice(start, start + limit);

    return res.json({
      success: true,
      items: pageItems,
      page: safePage,
      limit,
      total,
      totalPages,
    });
  } catch (error) {
    console.error("listEvaluationHistory:", error.message);
    return res.status(500).json({
      success: false,
      message: "Unable to load evaluation history.",
    });
  }
};

exports.deleteEvaluationHistoryOne = async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!isObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid evaluation history id.",
      });
    }
    const deleted = await EvaluationHistory.findOneAndDelete({
      _id: id,
      teacherId: req.user._id,
    });
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Evaluation history record not found.",
      });
    }
    return res.json({
      success: true,
      message:
        "Evaluation history record deleted. Submissions and marks were not changed.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to delete evaluation history record.",
    });
  }
};

exports.clearEvaluationHistory = async (req, res) => {
  try {
    const result = await EvaluationHistory.deleteMany({
      teacherId: req.user._id,
    });
    return res.json({
      success: true,
      deletedCount: result.deletedCount || 0,
      message: `Cleared ${result.deletedCount || 0} evaluation history record(s). Submissions and marks were not deleted.`,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to clear evaluation history.",
    });
  }
};
