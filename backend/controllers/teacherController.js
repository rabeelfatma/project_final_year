

const Assignment = require("../models/Assignment");

const User = require("../models/User");

const Submission = require("../models/Submission");

const SimilarityCheck = require("../models/SimilarityCheck");

const AiDetectionCheck = require("../models/AiDetectionCheck");

const evaluationHistoryController = require("./evaluationHistoryController");

const { approvedRoleFilter } = require("../utils/approvedUserQuery");

const path = require("path");

const fs = require("fs");

const { extractText } = require("../services/plagiarismService");

const { checkAssignment } = require("../services/geminiService");

const { create: createNotification } = require("./notificationController");

const {
  validateAssignmentFields,
  normalizeTitleForComparison,
} = require("../utils/assignmentFieldValidation");

const {
  findActiveDuplicateAssignment,
  findActiveDuplicateTitleForUnarchive,
  duplicateConflictPayload,
  unarchiveTitleConflictPayload,
  isMongoDuplicateKeyError,
  UNARCHIVE_TITLE_CONFLICT_MESSAGE,
} = require("../utils/assignmentDuplicate");

const {
  issueScheduleIntent,
  verifyScheduleIntent,
} = require("../utils/assignmentScheduleIntent");

const {
  hasValidAiScore,
  hasValidTeacherMarks,
  hasTeacherFeedbackContent,
  applyAiPublication,
  applyTeacherMarksPublication,
  applyTeacherFeedbackPublication,
  applyReportShareFlags,
} = require("../utils/publicationVisibility");



function extractTotalMarks(instructions) {

  const raw = String(instructions || "").trim();

  const normalized = raw.replace(/(\d)\s+(?=\d)/g, "$1");

  const match =

    normalized.match(

      /(?:out\s*of\s*|total\s*marks?\s*[:=]?\s*|max(?:imum)?\s*marks?\s*[:=]?\s*|marks?\s*[:=]?\s*)(\d+(?:\.\d+)?)/i

    ) || normalized.match(/\b(\d+(?:\.\d+)?)\s*marks?\b/i);



  return match ? Number(match[1]) : null;

}



const { resolveStoredUploadPath } = require("../utils/uploadsPath");
const storedFiles = require("../utils/storedFiles");

function normalizeFilePath(file) {
  try {
    return resolveStoredUploadPath(file);
  } catch (_) {
    return null;
  }
}

async function removeStoredAcademicFile(stored) {
  if (!stored) return;
  try {
    await storedFiles.remove(stored);
  } catch (error) {
    console.warn("Could not remove academic file:", error.message);
  }
}

async function materializeStored(stored) {
  if (!stored) return null;
  try {
    if (!(await storedFiles.exists(stored))) return null;
    return await storedFiles.materialize(stored);
  } catch (error) {
    if (error.code === "R2_NOT_CONFIGURED") throw error;
    return null;
  }
}




function getInlineMime(fileMimeType, filePath) {
  const declared = String(fileMimeType || "").toLowerCase().split(";")[0].trim();
  if (declared && declared !== "application/octet-stream") return declared;
  const extension = path.extname(filePath).toLowerCase();
  const byExtension = {
    ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
    ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
    ".aac": "audio/aac", ".flac": "audio/flac", ".m4a": "audio/mp4",
    ".mp4": "video/mp4", ".mpeg": "video/mpeg", ".mpg": "video/mpeg",
    ".mov": "video/quicktime", ".webm": "video/webm",
  };
  return byExtension[extension] || "";
}

const GEMINI_INLINE_MIMES = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "application/pdf", "audio/mpeg", "audio/wav", "audio/ogg",
  "audio/aac", "audio/flac", "audio/mp4", "video/mp4",
  "video/mpeg", "video/quicktime", "video/webm",
]);

const GRADED = ["graded", "GRADED", "AI_GRADED", "PUBLISHED", "Graded"];



exports.getOverviewStats = async (req, res) => {

  try {

    const userId = req.user._id;



    const [totalCreated, totalStudents] = await Promise.all([

      Assignment.countDocuments({ teacher: userId }),

      User.countDocuments({ role: "student" }),

    ]);



    const assignments = await Assignment.find({ teacher: userId }).select("_id");

    const ids = assignments.map((item) => item._id);



    const [pendingCount, completedCount] = await Promise.all([

      Submission.countDocuments({

        assignment: { $in: ids },

        status: { $nin: GRADED },

      }),

      Submission.countDocuments({

        assignment: { $in: ids },

        status: { $in: GRADED },

      }),

    ]);



    res.json({ totalCreated, totalStudents, pendingCount, completedCount });

  } catch (error) {

    res.status(500).json({

      message: "Failed to fetch teacher statistics",

      error: error.message,

    });

  }

};



/** POST /assignments/schedule-intent — validate schedule before slow durable upload. */
exports.createScheduleIntent = async (req, res) => {
  try {
    const issued = issueScheduleIntent({
      teacherId: req.user._id,
      startDate: req.body?.startDate,
      deadline: req.body?.deadline,
    });
    if (!issued.ok) {
      return res.status(400).json({
        message: issued.message,
        code: issued.code || "ASSIGNMENT_VALIDATION",
        errors: issued.errors,
      });
    }
    return res.status(200).json({
      success: true,
      scheduleIntentToken: issued.scheduleIntentToken,
      expiresIn: issued.expiresIn,
      startDate: issued.startDate,
      deadline: issued.deadline,
      projectTimezone: issued.projectTimezone,
    });
  } catch (error) {
    const status = error.statusCode || 500;
    return res.status(status).json({
      message:
        status >= 500
          ? "Unable to save assignment. Please try again."
          : error.message || "Schedule could not be verified.",
      code: error.code || "SCHEDULE_INTENT_FAILED",
    });
  }
};

exports.createAssignment = async (req, res) => {

  try {

    const { subject } = req.body;

    const intentCheck = verifyScheduleIntent(
      req.body?.scheduleIntentToken,
      {
        teacherId: req.user._id,
        startDate: req.body?.startDate,
        deadline: req.body?.deadline,
      }
    );
    if (!intentCheck.ok) {
      return res.status(400).json({
        message: intentCheck.message,
        code: intentCheck.code || "SCHEDULE_INTENT_INVALID",
        errors: {
          startDate: intentCheck.message,
        },
      });
    }

    const validated = validateAssignmentFields(req.body, {
      mode: "create",
    });
    if (!validated.ok) {
      return res.status(400).json({
        message: validated.message,
        code: validated.code,
        errors: validated.errors,
      });
    }

    const { title, description, points: totalMarks, startDate: start, deadline: end } =
      validated.values;

    // Preserve existing subject resolution / defaults (do not invent new defaults).
    const resolvedSubject = subject || req.user.subject || "General";

    // Reject missing reference file before durable resolve (avoids needless verify work).
    // Client-only filename/mime without multipart or a storedFileKey is not accepted.
    const hasMultipartFile = Boolean(req.file?.filename);
    const hasPresignedKey = Boolean(
      String(req.body?.storedFileKey || req.body?.objectKey || "").trim()
    );
    const extraFiles = Array.isArray(req.files) ? req.files.length : 0;
    if (extraFiles > 1 || (hasMultipartFile && hasPresignedKey)) {
      return res.status(400).json({
        message: "Upload one reference file.",
        code: "ASSIGNMENT_VALIDATION",
        errors: {
          file: "Upload one reference file.",
        },
      });
    }
    if (!hasMultipartFile && !hasPresignedKey) {
      return res.status(400).json({
        message: "Upload a reference file.",
        code: "ASSIGNMENT_VALIDATION",
        errors: {
          file: "Upload a reference file.",
        },
      });
    }

    // Duplicate check before durable upload / R2 side effects on this request.
    const duplicate = await findActiveDuplicateAssignment({
      AssignmentModel: Assignment,
      teacherId: req.user._id,
      subject: resolvedSubject,
      title,
    });
    if (duplicate) {
      return res.status(409).json(duplicateConflictPayload());
    }

    const { resolveDurableUpload } = require("../utils/resolveDurableUpload");
    let durable = null;
    try {
      durable = await resolveDurableUpload(req, {
        category: "assignments",
        folder: "assignments",
      });
    } catch (uploadErr) {
      const status = uploadErr.statusCode || 400;
      return res.status(status).json({
        message: uploadErr.message || "Assignment file upload is invalid.",
        code: uploadErr.code || "ASSIGNMENT_VALIDATION",
        errors: {
          file: uploadErr.message || "Assignment file upload is invalid.",
        },
      });
    }

    if (!durable?.storedPath) {
      return res.status(400).json({
        message: "Upload a valid reference file.",
        code: "ASSIGNMENT_VALIDATION",
        errors: {
          file: "Upload a valid reference file.",
        },
      });
    }

    const fileUrl = durable.storedPath;

    const assignment = await Assignment.create({

      title,

      startDate: start,

      deadline: end,

      description,

      points: totalMarks,

      subject: resolvedSubject,

      file: fileUrl,

      fileUrl,

      originalFileName: durable.originalFileName || "",

      fileMimeType: durable.fileMimeType || "",

      fileSize:
        Number.isFinite(Number(durable.size)) && Number(durable.size) > 0
          ? Number(durable.size)
          : null,

      teacher: req.user._id,

      status: "active",

      availabilityNotifiedAt: null,

    });

    // Future startDate: save only — availability notifications fire when start is reached.
    // Already-open active assignments keep immediate "New assignment posted" behavior.
    try {
      const {
        notifyAssignmentAvailable,
      } = require("../services/assignmentAvailabilityNotificationService");
      const Notification = require("../models/Notification");
      await notifyAssignmentAvailable(assignment, {
        Assignment,
        User,
        Notification,
        createNotification,
        nowMs: Date.now(),
      });
    } catch (notifyErr) {
      console.error("ASSIGNMENT AVAILABILITY NOTIFY ERROR:", notifyErr);
    }

    res.status(201).json(assignment);

  } catch (error) {

    if (isMongoDuplicateKeyError(error)) {
      return res.status(409).json(duplicateConflictPayload());
    }

    console.error("CREATE ASSIGNMENT ERROR:", error);

    res.status(500).json({
      message: "Unable to save assignment. Please try again.",
    });

  }

};



exports.updateAssignment = async (req, res) => {

  try {

    const current = await Assignment.findOne({

      _id: req.params.id,

      teacher: req.user._id,

    });



    if (!current) {

      return res.status(404).json({ message: "Assignment not found" });

    }



    const validated = validateAssignmentFields(req.body, {
      mode: "update",
      existing: {
        title: current.title,
        description: current.description,
        points: current.points,
        startDate: current.startDate,
        deadline: current.deadline,
      },
    });
    if (!validated.ok) {
      return res.status(400).json({
        message: validated.message,
        code: validated.code,
        errors: validated.errors,
      });
    }

    const updateData = {};
    if (validated.values.title !== undefined) {
      updateData.title = validated.values.title;
    }
    if (validated.values.description !== undefined) {
      updateData.description = validated.values.description;
    }
    if (validated.values.points !== undefined) {
      updateData.points = validated.values.points;
    }
    if (validated.values.startDate !== undefined) {
      updateData.startDate = validated.values.startDate;
    }
    if (validated.values.deadline !== undefined) {
      updateData.deadline = validated.values.deadline;
    }

    // Update path does not currently rewrite subject; keep existing stored subject.
    const effectiveTitle =
      updateData.title !== undefined ? updateData.title : current.title;
    const effectiveSubject = current.subject || "General";

    const duplicate = await findActiveDuplicateAssignment({
      AssignmentModel: Assignment,
      teacherId: req.user._id,
      subject: effectiveSubject,
      title: effectiveTitle,
      excludeId: current._id,
    });
    if (duplicate) {
      return res.status(409).json(duplicateConflictPayload());
    }

    {
      const { resolveDurableUpload } = require("../utils/resolveDurableUpload");
      let durable = null;
      try {
        durable = await resolveDurableUpload(req, {
          category: "assignments",
          folder: "assignments",
        });
      } catch (uploadErr) {
        const status = uploadErr.statusCode || 400;
        return res.status(status).json({
          message: uploadErr.message || "Assignment file upload is invalid.",
          code: uploadErr.code || "ASSIGNMENT_VALIDATION",
          errors: {
            file: uploadErr.message || "Assignment file upload is invalid.",
          },
        });
      }

      // Optional replacement only — keep existing file metadata when no new upload.
      if (durable?.storedPath) {
        const newPath = durable.storedPath;
        updateData.file = newPath;
        updateData.fileUrl = newPath;
        updateData.originalFileName =
          durable.originalFileName || durable.storedPath;
        updateData.fileMimeType = durable.fileMimeType || "";

        if (current.file && current.file !== newPath) {
          await removeStoredAcademicFile(current.file);
        }
      }
    }



    const updated = await Assignment.findOneAndUpdate(

      { _id: req.params.id, teacher: req.user._id },

      { $set: updateData },

      { new: true }

    );



    res.json(updated);

  } catch (error) {

    if (isMongoDuplicateKeyError(error)) {
      return res.status(409).json(duplicateConflictPayload());
    }

    res.status(500).json({
      message: "Unable to save assignment. Please try again.",
    });

  }

};



exports.deleteAssignment = async (req, res) => {

  try {

    // Ownership enforced in the filter — never delete another teacher's assignment.
    const deleted = await Assignment.findOneAndDelete({

      _id: req.params.id,

      teacher: req.user._id,

    });



    if (!deleted) {

      return res.status(404).json({ message: "Assignment not found" });

    }



    if (deleted.file) {

      await removeStoredAcademicFile(deleted.file);

    }

    // Cascade only this teacher's owned dependents for the deleted assignment.
    await Submission.deleteMany({
      assignment: deleted._id,
      teacherId: req.user._id,
    });
    await SimilarityCheck.deleteMany({
      assignment: deleted._id,
      teacherId: req.user._id,
    });
    await AiDetectionCheck.deleteMany({
      assignment: deleted._id,
      teacherId: req.user._id,
    });



    res.json({ message: "Deleted successfully" });

  } catch (error) {

    res.status(500).json({

      message: "Deletion failed",

      error: error.message,

    });

  }

};



exports.updateAssignmentStatus = async (req, res) => {

  try {

    const nextStatus = String(req.body?.status || "").trim().toLowerCase();
    const allowed = ["active", "deactive", "archived"];
    if (!allowed.includes(nextStatus)) {
      return res.status(400).json({
        message: "Status must be active, deactive, or archived.",
      });
    }

    const teacherId = req.user._id;
    const assignmentId = req.params.id;

    // Load owned row first so we can enforce Rule 2 before any status write.
    const ownedRows = await Assignment.find({
      _id: assignmentId,
      teacher: teacherId,
    })
      .select("_id title status teacher startDate deadline")
      .lean();
    const existing = Array.isArray(ownedRows) ? ownedRows[0] : null;

    if (!existing) {
      return res.status(404).json({ message: "Assignment not found" });
    }

    // Rule 2: unarchive / reactivate blocked when another Active title matches.
    if (nextStatus === "active" && existing.status !== "active") {
      const conflict = await findActiveDuplicateTitleForUnarchive({
        AssignmentModel: Assignment,
        teacherId,
        title: existing.title,
        excludeId: existing._id,
      });
      if (conflict) {
        return res.status(409).json(unarchiveTitleConflictPayload({
          conflictingAssignmentId: String(conflict._id),
        }));
      }
    }

    // Ownership enforced in the filter. Archive/unarchive only flips `status`.
    // Never mutate startDate, deadline, points, files, or submission/grade data.
    const updated = await Assignment.findOneAndUpdate(
      { _id: assignmentId, teacher: teacherId },
      { $set: { status: nextStatus } },
      { new: true, runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ message: "Assignment not found" });
    }

    // Concurrent unarchive guard: if two restores raced, roll this one back.
    if (nextStatus === "active" && existing.status !== "active") {
      const stillConflict = await findActiveDuplicateTitleForUnarchive({
        AssignmentModel: Assignment,
        teacherId,
        title: updated.title,
        excludeId: updated._id,
      });
      if (stillConflict) {
        await Assignment.updateOne(
          { _id: updated._id, teacher: teacherId, status: "active" },
          { $set: { status: existing.status } }
        );
        return res.status(409).json(unarchiveTitleConflictPayload({
          conflictingAssignmentId: String(stillConflict._id),
        }));
      }
    }

    // Idempotent: repeating archive/unarchive returns the same owned record.
    res.json(updated);

  } catch (error) {

    res.status(500).json({

      message: "Failed",

      error: error.message,

    });

  }

};

/**
 * Archive many assignments owned by the caller.
 * - body.scope === "all": archive every non-archived assignment for this teacher
 * - body.ids: archive only those IDs that are owned; report unowned IDs as failed
 * Never deletes files, submissions, grades, or R2 objects.
 */
exports.archiveAssignmentsBulk = async (req, res) => {
  try {
    const teacherId = req.user._id;
    const scopeAll = String(req.body?.scope || "").toLowerCase() === "all";
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : null;

    if (!scopeAll && (!rawIds || !rawIds.length)) {
      return res.status(400).json({
        message: "Select at least one assignment, or use scope=all.",
      });
    }

    if (scopeAll) {
      const owned = await Assignment.find({
        teacher: teacherId,
        status: { $ne: "archived" },
      }).select("_id status file originalFileName");

      if (!owned.length) {
        return res.json({
          success: true,
          archived: 0,
          archivedIds: [],
          failed: [],
          skipped: [],
          requested: 0,
        });
      }

      const ids = owned.map((row) => row._id);
      const result = await Assignment.updateMany(
        { _id: { $in: ids }, teacher: teacherId, status: { $ne: "archived" } },
        { $set: { status: "archived" } }
      );

      return res.json({
        success: true,
        archived: result.modifiedCount || 0,
        archivedIds: ids.map(String),
        failed: [],
        skipped: [],
        requested: ids.length,
      });
    }

    const requestedIds = [
      ...new Set(rawIds.map((id) => String(id || "").trim()).filter(Boolean)),
    ].slice(0, 200);

    const owned = await Assignment.find({
      _id: { $in: requestedIds },
      teacher: teacherId,
    }).select("_id status");

    const ownedById = new Map(owned.map((row) => [String(row._id), row]));
    const failed = [];
    const skipped = [];
    const toArchive = [];

    for (const id of requestedIds) {
      const row = ownedById.get(id);
      if (!row) {
        failed.push({ id, reason: "not found or not owned" });
        continue;
      }
      if (row.status === "archived") {
        skipped.push({ id, reason: "already archived" });
        continue;
      }
      toArchive.push(row._id);
    }

    let modified = 0;
    if (toArchive.length) {
      const result = await Assignment.updateMany(
        {
          _id: { $in: toArchive },
          teacher: teacherId,
          status: { $ne: "archived" },
        },
        { $set: { status: "archived" } }
      );
      modified = result.modifiedCount || 0;
    }

    return res.json({
      success: failed.length === 0,
      archived: modified,
      archivedIds: toArchive.map(String),
      failed,
      skipped,
      requested: requestedIds.length,
      message:
        failed.length > 0
          ? `Archived ${modified} of ${requestedIds.length}. ${failed.length} could not be archived.`
          : undefined,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to archive assignments",
      error: error.message,
    });
  }
};

/**
 * Unarchive many assignments owned by the caller.
 * - body.scope === "all": unarchive every archived assignment for this teacher
 * - body.ids: unarchive only those owned archived IDs
 * Restores status to "active" only — never changes startDate/deadline or academic records.
 * Rule 2: skip/fail rows whose normalized title already exists on another Active assignment.
 */
exports.unarchiveAssignmentsBulk = async (req, res) => {
  try {
    const teacherId = req.user._id;
    const scopeAll = String(req.body?.scope || "").toLowerCase() === "all";
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : null;

    if (!scopeAll && (!rawIds || !rawIds.length)) {
      return res.status(400).json({
        message: "Select at least one assignment, or use scope=all.",
      });
    }

    let candidates = [];
    const failed = [];
    const skipped = [];

    if (scopeAll) {
      candidates = await Assignment.find({
        teacher: teacherId,
        status: "archived",
      }).select("_id title status startDate deadline");
    } else {
      const requestedIds = [
        ...new Set(rawIds.map((id) => String(id || "").trim()).filter(Boolean)),
      ].slice(0, 200);

      const owned = await Assignment.find({
        _id: { $in: requestedIds },
        teacher: teacherId,
      }).select("_id title status startDate deadline");

      const ownedById = new Map(owned.map((row) => [String(row._id), row]));
      for (const id of requestedIds) {
        const row = ownedById.get(id);
        if (!row) {
          failed.push({ id, reason: "not found or not owned" });
          continue;
        }
        if (row.status !== "archived") {
          skipped.push({ id, reason: "not archived" });
          continue;
        }
        candidates.push(row);
      }
    }

    if (!candidates.length && failed.length === 0 && skipped.length === 0) {
      return res.json({
        success: true,
        unarchived: 0,
        unarchivedIds: [],
        failed: [],
        skipped: [],
        requested: 0,
      });
    }

    // Titles accepted in this request — prevents two archived clones both becoming Active.
    const acceptedTitleKeys = new Set();
    const unarchivedIds = [];

    for (const row of candidates) {
      const id = String(row._id);
      const titleKey = normalizeTitleForComparison(row.title);

      if (titleKey && acceptedTitleKeys.has(titleKey)) {
        failed.push({
          id,
          reason: "title conflict",
          message: UNARCHIVE_TITLE_CONFLICT_MESSAGE,
        });
        continue;
      }

      const conflict = await findActiveDuplicateTitleForUnarchive({
        AssignmentModel: Assignment,
        teacherId,
        title: row.title,
        excludeId: row._id,
      });
      if (conflict) {
        failed.push({
          id,
          reason: "title conflict",
          message: UNARCHIVE_TITLE_CONFLICT_MESSAGE,
        });
        continue;
      }

      const updated = await Assignment.findOneAndUpdate(
        { _id: row._id, teacher: teacherId, status: "archived" },
        { $set: { status: "active" } },
        { new: true }
      );

      if (!updated) {
        skipped.push({ id, reason: "not archived" });
        continue;
      }

      // Concurrent guard: roll back if another Active title appeared mid-flight.
      const stillConflict = await findActiveDuplicateTitleForUnarchive({
        AssignmentModel: Assignment,
        teacherId,
        title: updated.title,
        excludeId: updated._id,
      });
      if (stillConflict) {
        await Assignment.updateOne(
          { _id: updated._id, teacher: teacherId, status: "active" },
          { $set: { status: "archived" } }
        );
        failed.push({
          id,
          reason: "title conflict",
          message: UNARCHIVE_TITLE_CONFLICT_MESSAGE,
        });
        continue;
      }

      if (titleKey) acceptedTitleKeys.add(titleKey);
      unarchivedIds.push(id);
    }

    const requested = scopeAll
      ? candidates.length
      : [
          ...new Set(
            (rawIds || []).map((id) => String(id || "").trim()).filter(Boolean)
          ),
        ].length;

    return res.json({
      success: failed.length === 0,
      unarchived: unarchivedIds.length,
      unarchivedIds,
      failed,
      skipped,
      requested,
      message:
        failed.length > 0
          ? `Unarchived ${unarchivedIds.length} of ${requested}. ${failed.length} could not be unarchived.`
          : undefined,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to unarchive assignments",
      error: error.message,
    });
  }
};

exports.getRecentSubmissions = async (req, res) => {

  try {

    const assignments = await Assignment.find({

      teacher: req.user._id,

    }).select("_id");



    const ids = assignments.map((item) => item._id);



    const submissions = await Submission.find({

      assignment: { $in: ids },

    })

      .populate("student", "name email registrationNumber")

      .populate("assignment", "title points file originalFileName fileMimeType fileSize")

      .sort({ createdAt: -1 });

    // Attach measured fileSize when missing so Sapling selection can hide >30 MB
    // without changing Gemini or normal upload rules.
    const storedFiles = require("../utils/storedFiles");
    const rows = [];
    for (const row of submissions || []) {
      const plain = typeof row.toObject === "function" ? row.toObject() : { ...row };
      if (
        (plain.fileSize == null || !Number.isFinite(Number(plain.fileSize))) &&
        plain.file
      ) {
        try {
          const measured = await storedFiles.getByteLength(plain.file);
          if (measured != null && Number.isFinite(measured) && measured > 0) {
            plain.fileSize = measured;
          }
        } catch {
          /* leave unset */
        }
      }
      if (
        plain.assignment &&
        typeof plain.assignment === "object" &&
        (plain.assignment.fileSize == null ||
          !Number.isFinite(Number(plain.assignment.fileSize))) &&
        plain.assignment.file
      ) {
        try {
          const measured = await storedFiles.getByteLength(plain.assignment.file);
          if (measured != null && Number.isFinite(measured) && measured > 0) {
            plain.assignment.fileSize = measured;
          }
        } catch {
          /* leave unset — UI shows Size unavailable */
        }
      }
      rows.push(plain);
    }

    res.json(rows);

  } catch (error) {

    res.status(500).json({

      message: "Error fetching submissions",

      error: error.message,

    });

  }

};

/**
 * AI Evaluation History — existing Gemini grading records on owned submissions.
 * Does not re-run Gemini. Does not invent scores. Excludes submissions that
 * never received an AI evaluation. Teacher ownership via assignment.teacher.
 */
exports.getEvaluationHistory = async (req, res) => {
  try {
    const assignments = await Assignment.find({
      teacher: req.user._id,
    }).select("_id title points");

    const assignmentIds = assignments.map((item) => item._id);
    if (!assignmentIds.length) {
      return res.json({ success: true, evaluations: [] });
    }

    const assignmentId = String(req.query?.assignmentId || "").trim();
    const status = String(req.query?.status || "").trim().toLowerCase();
    const q = String(req.query?.q || "").trim().toLowerCase();

    const filter = {
      assignment: { $in: assignmentIds },
      teacherId: req.user._id,
      $or: [
        { aiScore: { $ne: null } },
        { status: { $in: ["AI_GRADED", "AI_PROCESSING", "PUBLISHED", "graded", "GRADED"] } },
        { aiPublished: true },
      ],
    };

    if (assignmentId) {
      if (!assignmentIds.some((id) => String(id) === assignmentId)) {
        return res.status(404).json({
          success: false,
          message: "Assignment not found for this account.",
        });
      }
      filter.assignment = assignmentId;
    }

    const rows = await Submission.find(filter)
      .populate("student", "name email registrationNumber")
      .populate("assignment", "title points")
      .sort({ gradedAt: -1, updatedAt: -1, createdAt: -1 })
      .limit(200)
      .lean();

    const evaluations = rows
      .filter((row) => {
        const hasAi =
          row.aiScore !== null &&
          row.aiScore !== undefined &&
          Number.isFinite(Number(row.aiScore));
        // History is Gemini evaluation history — require a real AI score or AI status.
        const aiStatus = String(row.status || "").toUpperCase();
        return (
          hasAi ||
          aiStatus === "AI_GRADED" ||
          aiStatus === "AI_PROCESSING" ||
          row.aiPublished === true
        );
      })
      .filter((row) => {
        if (!q) return true;
        const title = String(row.assignment?.title || "").toLowerCase();
        const student = String(row.student?.name || "").toLowerCase();
        return title.includes(q) || student.includes(q);
      })
      .filter((row) => {
        if (!status || status === "all") return true;
        if (status === "published") return row.aiPublished === true;
        if (status === "unpublished") {
          return (
            row.aiScore !== null &&
            row.aiScore !== undefined &&
            row.aiPublished !== true
          );
        }
        if (status === "ai_graded") {
          return String(row.status || "").toUpperCase() === "AI_GRADED";
        }
        return String(row.status || "").toLowerCase() === status;
      })
      .map((row) => {
        const maxScore =
          row.totalMarks != null && Number.isFinite(Number(row.totalMarks))
            ? Number(row.totalMarks)
            : row.assignment?.points != null
              ? Number(row.assignment.points)
              : null;
        return {
          _id: row._id,
          submissionId: row._id,
          assignmentId: row.assignment?._id || row.assignment,
          assignmentTitle: row.assignment?.title || "Assignment",
          student: row.student
            ? {
                _id: row.student._id,
                name: row.student.name,
                email: row.student.email,
                registrationNumber: row.student.registrationNumber,
              }
            : null,
          evaluationType: "Gemini AI Evaluation",
          aiModel: "Gemini",
          aiScore:
            row.aiScore !== null &&
            row.aiScore !== undefined &&
            Number.isFinite(Number(row.aiScore))
              ? Number(row.aiScore)
              : null,
          maxScore: Number.isFinite(Number(maxScore)) ? Number(maxScore) : null,
          status: row.status || "",
          publicationStatus: row.aiPublished === true ? "published" : "unpublished",
          aiPublished: row.aiPublished === true,
          aiPublishedAt: row.aiPublishedAt || null,
          evaluatedAt: row.gradedAt || row.updatedAt || row.createdAt || null,
          createdAt: row.createdAt || null,
        };
      });

    return res.json({ success: true, evaluations });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to load AI evaluation history.",
      error: error.message,
    });
  }
};



exports.evaluateWithGemini = async (req, res) => {

  try {

    const rawIds = req.body.submissionIds;

    const ids = (

      Array.isArray(rawIds) ? rawIds : rawIds ? [rawIds] : []

    ).slice(0, 40);



    const instructions = String(req.body.teacherInstructions || "").trim();



    if (!ids.length) {

      return res.status(400).json({

        message: "Select at least one submission.",

      });

    }



    if (!instructions) {

      return res.status(400).json({

        message: "Enter teacher grading instructions.",

      });

    }



    const referenceFiles = Array.isArray(req.files)

      ? req.files.slice(0, 20)

      : [];



    // FIX: Define referenceMedia before it is used.

    // Only supported image types are sent as Gemini image media.

    const referenceMedia = [];

    const supportedImageMimes = [

      "image/jpeg",

      "image/png",

      "image/webp",

      "image/gif",

    ];



    function readRefBytes(file) {
      if (file?.buffer && Buffer.isBuffer(file.buffer)) return file.buffer;
      if (file?.path && fs.existsSync(file.path)) return fs.readFileSync(file.path);
      return null;
    }

    for (const file of referenceFiles) {

      const mime = String(

        file?.mimetype || file?.mimeType || ""

      ).toLowerCase();



      const bytes = readRefBytes(file);
      let size = bytes ? bytes.length : 0;



      if (

        supportedImageMimes.includes(mime) &&

        size > 0 &&

        size <= 15 * 1024 * 1024

      ) {

        referenceMedia.push({

          mimeType: mime,

          data: bytes.toString("base64"),

        });

      }

    }



    // Extract text from documents and other reference files.

    const referenceTexts = [];



    for (const file of referenceFiles) {

      try {
        let text = "";
        if (file?.path && fs.existsSync(file.path)) {
          text = await extractText(file.path);
        } else if (file?.buffer && Buffer.isBuffer(file.buffer)) {
          const ext = path.extname(file.originalname || "");
          const tmp = path.join(require("os").tmpdir(), `qc-ref-${Date.now()}-${Math.random().toString(16).slice(2)}${ext}`);
          fs.writeFileSync(tmp, file.buffer);
          try { text = await extractText(tmp); }
          finally { try { fs.unlinkSync(tmp); } catch (_) {} }
        }



        if (text && text.trim()) {

          referenceTexts.push(

            `REFERENCE FILE: ${file.originalname}\n${text.slice(0, 50000)}`

          );

        }

      } catch (_) {}

    }



    const includeQuestionIds = new Set(

      String(req.body.includeQuestionAssignmentIds || "")

        .split(",")

        .map((x) => x.trim())

        .filter(Boolean)

    );



    const results = [];



    // Process submissions sequentially to reduce Gemini rate-limit errors.

    for (const id of ids) {

      let evaluationHistoryId = null;

      try {

        const submission = await Submission.findOne({

          _id: id,

          teacherId: req.user._id,

        }).populate(

          "assignment",

          "title description points file originalFileName fileMimeType"

        );



        if (!submission) {

          results.push({

            id,

            status: "Failed",

            error: "Submission not found",

          });

          continue;

        }



        // Use the assignment's configured maximum marks.

        const totalMarks = Number(submission.assignment?.points);



        if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
          const marksError =
            "This assignment has no valid maximum marks configured.";
          try {
            await evaluationHistoryController.createFailedRecord({
              teacherId: req.user._id,
              submission,
              instructions,
              maxMarks: null,
              errorReason: marksError,
            });
          } catch (_) {}

          results.push({

            id,

            status: "Failed",

            error: marksError,

          });

          continue;

        }

        // Mark in-progress so Teacher UI can show AI grading state.
        submission.status = "AI_PROCESSING";
        await submission.save();

        try {
          const historyRow =
            await evaluationHistoryController.createProcessingRecord({
              teacherId: req.user._id,
              submission,
              instructions,
              maxMarks: totalMarks,
            });
          evaluationHistoryId = historyRow?._id || null;
        } catch (historyStartErr) {
          console.error(
            "Evaluation history start failed:",
            historyStartErr.message
          );
        }

        const inlineAnswer = String(submission.answerText || "").trim();
        let materialized = null;
        let filePath = null;
        try {
          materialized = await materializeStored(submission.file);
          filePath = materialized?.path || null;
        } catch (matErr) {
          if (matErr.code === "R2_NOT_CONFIGURED") {
            submission.status = "submitted";
            await submission.save();
            if (evaluationHistoryId) {
              try {
                await evaluationHistoryController.finishRecord(
                  evaluationHistoryId,
                  {
                    status: "failed",
                    errorReason: matErr.message || "R2_NOT_CONFIGURED",
                  }
                );
              } catch (_) {}
            }
            throw matErr;
          }
        }

        if (!filePath && !inlineAnswer) {
          submission.status = "submitted";
          await submission.save();
          if (evaluationHistoryId) {
            try {
              await evaluationHistoryController.finishRecord(
                evaluationHistoryId,
                {
                  status: "failed",
                  errorReason: "Submitted file was not found on the server.",
                }
              );
            } catch (_) {}
          }
          results.push({
            id,
            status: "Failed",
            error: "Submitted file was not found on the server.",
          });
          continue;
        }



        let text = inlineAnswer;
        const gradingMedia = [...referenceMedia];
        const stat = filePath && fs.existsSync(filePath) ? fs.statSync(filePath) : null;
        const submissionMime = filePath
          ? getInlineMime(submission.fileMimeType, filePath)
          : "";

        // Prefer persisted text answer; otherwise extract from the uploaded file.
        if (!text && filePath && fs.existsSync(filePath)) {
          text = await extractText(filePath);
        }
        if (
          filePath &&
          stat &&
          submissionMime &&
          GEMINI_INLINE_MIMES.has(submissionMime) &&
          stat.size > 0 &&
          stat.size <= 15 * 1024 * 1024
        ) {
          gradingMedia.unshift({
            mimeType: submissionMime,
            data: fs.readFileSync(filePath).toString("base64"),
          });
          if (!text.trim()) {
            text = `[Student submission attached as ${submissionMime}. Review the actual attached file content. File name: ${
              submission.originalFileName || path.basename(filePath)
            }.]`;
          }
        }

        if (!text.trim()) {
          if (materialized) await materialized.cleanup();
          submission.status = "submitted";
          await submission.save();
          const unreadError =
            `The uploaded ${path.extname(filePath || "") || "file"} format could not be read by the AI checker. Use a supported text/code, DOCX, PDF, spreadsheet, presentation, ZIP, or supported image/audio/video file, or review it manually.`;
          if (evaluationHistoryId) {
            try {
              await evaluationHistoryController.finishRecord(
                evaluationHistoryId,
                { status: "failed", errorReason: unreadError }
              );
            } catch (_) {}
          }
          results.push({
            id,
            status: "Failed",
            error: unreadError,
          });
          continue;
        }



        let gradingContext = instructions;
        if (submission.assignment?.title) {
          gradingContext += `\n\nASSIGNMENT TITLE: ${submission.assignment.title}`;
        }
        if (submission.assignment?.description) {
          gradingContext += `\n\nASSIGNMENT QUESTION / INSTRUCTIONS:\n${String(
            submission.assignment.description
          ).slice(0, 20000)}`;
        }



        if (referenceTexts.length) {

          gradingContext +=

            `\n\nTEACHER REFERENCE MATERIAL:\n${referenceTexts.join("\n\n")}`;

        }



        // Optionally include the original assignment/question file.

        if (

          includeQuestionIds.has(String(submission.assignment?._id)) &&

          submission.assignment?.file

        ) {

          let questionMat = null;
          try {

            questionMat = await materializeStored(

              submission.assignment.file

            );
            const questionPath = questionMat?.path || null;



            const questionMime = String(

              submission.assignment.fileMimeType || ""

            ).toLowerCase();



            const supportedQuestionImage =

              supportedImageMimes.includes(questionMime);



            if (

              supportedQuestionImage &&

              questionPath &&

              fs.existsSync(questionPath) &&

              fs.statSync(questionPath).size > 0 &&

              fs.statSync(questionPath).size <= 15 * 1024 * 1024

            ) {

              gradingMedia.push({

                mimeType: questionMime,

                data: fs.readFileSync(questionPath).toString("base64"),

              });



              gradingContext +=

                `\n\nThe attached image is the ORIGINAL ASSIGNMENT / QUESTION FILE (${

                  submission.assignment.originalFileName || "question"

                }).`;

            } else if (questionPath && fs.existsSync(questionPath)) {

              const questionText = await extractText(questionPath);



              if (questionText && questionText.trim()) {

                gradingContext +=

                  `\n\nORIGINAL ASSIGNMENT / QUESTION FILE (${

                    submission.assignment.originalFileName || "question"

                  }):\n${questionText.slice(0, 60000)}`;

              }

            }

          } catch (questionError) {

            console.error(

              `Could not process question file for submission ${id}:`,

              questionError.message

            );

          } finally {
            if (questionMat) await questionMat.cleanup();
          }

        }



        // Send student solution, grading instructions, context, and media to AI.

        const ai = await checkAssignment(

          text,

          gradingContext,

          totalMarks,

          gradingMedia

        );



        submission.aiScore = ai.score;

        submission.aiFeedback = ai.feedback;

        submission.aiStrengths = Array.isArray(ai.strengths) ? ai.strengths : [];

        submission.aiImprovements = Array.isArray(ai.improvements)
          ? ai.improvements
          : [];

        submission.totalMarks = totalMarks;

        submission.status = "AI_GRADED";

        submission.gradedAt = new Date();



        await submission.save();

        if (evaluationHistoryId) {
          try {
            await evaluationHistoryController.finishRecord(evaluationHistoryId, {
              status: "ai_graded",
              aiScore: ai.score,
              maxMarks: totalMarks,
              strengths: Array.isArray(ai.strengths) ? ai.strengths : [],
              improvements: Array.isArray(ai.improvements) ? ai.improvements : [],
            });
          } catch (historyDoneErr) {
            console.error(
              "Evaluation history complete failed:",
              historyDoneErr.message
            );
          }
        }



        // Scores stay teacher-only until publish — do not leak marks in notifications.
        await createNotification({

          recipient: submission.student,

          title: "AI evaluation completed",

          message: `${

            submission.assignment?.title || "Your assignment"

          } was evaluated. Feedback will appear after your teacher publishes the result.`,

          type: "grade",

          meta: { submissionId: submission._id },

          url: "/dashboard/student",

        });



        results.push({

          id,

          status: "Success",

          aiScore: ai.score,

          totalMarks,

        });

        if (materialized) await materialized.cleanup();

      } catch (error) {

        if (typeof materialized !== "undefined" && materialized) { try { await materialized.cleanup(); } catch (_) {} }

        console.error(`AI evaluation failed for ${id}:`, error.message);

        try {
          const failed = await Submission.findOne({
            _id: id,
            teacherId: req.user._id,
          });
          if (failed && failed.status === "AI_PROCESSING") {
            failed.status = "submitted";
            await failed.save();
          }
        } catch (_) {}

        try {
          if (evaluationHistoryId) {
            await evaluationHistoryController.finishRecord(evaluationHistoryId, {
              status: "failed",
              errorReason: error.message || "AI evaluation failed",
            });
          }
        } catch (_) {}

        results.push({

          id,

          status: "Failed",

          error: error.message,

        });

      }

    }



    // Remove uploaded reference files after evaluation.

    for (const file of req.files || []) {

      try {

        if (file?.path && fs.existsSync(file.path)) {

          fs.unlinkSync(file.path);

        }

      } catch (_) {}

    }



    res.json({ success: true, results });

  } catch (error) {

    for (const file of req.files || []) {

      try {

        if (file?.path && fs.existsSync(file.path)) {

          fs.unlinkSync(file.path);

        }

      } catch (_) {}

    }



    if (error && error.code === "R2_NOT_CONFIGURED") {

      return res.status(503).json({ message: error.message });

    }



    res.status(500).json({

      message: "AI Grading Failed",

      error: error.message,

    });

  }

};



exports.evaluateAssignment = async (req, res) => {

  try {

    const submission = await Submission.findOne({

      _id: req.params.id,

      teacherId: req.user._id,

    }).populate("assignment", "title points");



    if (!submission) {

      return res.status(404).json({ message: "Submission not found" });

    }



    const marksProvided =
      req.body.marks !== undefined &&
      req.body.marks !== null &&
      String(req.body.marks).trim() !== "";
    const feedbackProvided = Object.prototype.hasOwnProperty.call(req.body, "feedback");
    const feedbackValue = feedbackProvided ? String(req.body.feedback || "") : undefined;

    if (!marksProvided && !feedbackProvided) {
      return res.status(400).json({
        message: "Enter Teacher Marks or Teacher Feedback before saving. AI Marks are stored separately.",
      });
    }

    const totalMarks = Number(
      submission.totalMarks || submission.assignment?.points
    );

    if (marksProvided) {
      if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
        return res.status(400).json({
          message: "Total marks are not set for this assignment.",
        });
      }

      const marks = Number(req.body.marks);
      if (!Number.isFinite(marks) || marks < 0 || marks > totalMarks) {
        return res.status(400).json({
          message: `Marks must be between 0 and ${totalMarks}.`,
        });
      }

      submission.marks = marks;
      submission.totalMarks = totalMarks;
    }

    if (feedbackProvided) {
      submission.feedback = feedbackValue;
    }

    const wantPublish = req.body.status === "PUBLISHED";
    const now = new Date();
    const publishedParts = [];

    if (wantPublish) {
      // Legacy single-call publish: publish each available component independently.
      if (hasValidAiScore(submission) && submission.aiPublished !== true) {
        applyAiPublication(submission, now);
        publishedParts.push("AI Result");
      }
      if (hasValidTeacherMarks(submission) && submission.teacherMarksPublished !== true) {
        applyTeacherMarksPublication(submission, now);
        publishedParts.push("Teacher Marks");
      }
      if (
        hasTeacherFeedbackContent(submission.feedback) &&
        submission.teacherFeedbackPublished !== true
      ) {
        applyTeacherFeedbackPublication(submission, now);
        publishedParts.push("Teacher Feedback");
      }
      if (!publishedParts.length && !hasValidAiScore(submission) && !hasValidTeacherMarks(submission) && !hasTeacherFeedbackContent(submission.feedback)) {
        return res.status(400).json({
          message: "Nothing to publish. Add an AI evaluation or Teacher marks/feedback first.",
        });
      }
    } else if (submission.status !== "PUBLISHED") {
      submission.status = "graded";
    }

    await submission.save();

    const published = wantPublish && publishedParts.length > 0;
    await createNotification({
      recipient: submission.student,
      title: published ? "Result published" : "Assignment evaluated",
      message: published
        ? `Your ${
            submission.assignment?.title || "assignment"
          } result was published (${publishedParts.join(", ")}).`
        : `Your ${
            submission.assignment?.title || "assignment"
          } was evaluated. Scores appear after your teacher publishes the result.`,
      type: "grade",
      meta: { submissionId: submission._id },
      url: "/dashboard/student",
    });

    res.json({ success: true, data: submission, publishedParts });
  } catch (error) {
    res.status(500).json({
      message: "Grading failed",
      error: error.message,
    });
  }
};



exports.publishResults = async (req, res) => {
  try {
    const ids = Array.isArray(req.body.submissionIds)
      ? req.body.submissionIds
      : [];
    const scope = String(req.body.scope || "full").toLowerCase() === "ai" ? "ai" : "full";
    // Default both shared when teacher omits the flags (publish UI defaults to checked).
    const aiReportShared =
      typeof req.body.aiReportShared === "boolean" ? req.body.aiReportShared : true;
    const plagiarismReportShared =
      typeof req.body.plagiarismReportShared === "boolean"
        ? req.body.plagiarismReportShared
        : true;

    if (!ids.length) {
      return res.status(400).json({
        message: "No submissions selected.",
      });
    }

    const submissions = await Submission.find({
      _id: { $in: ids },
      teacherId: req.user._id,
    }).populate("assignment", "title points");

    let publishedCount = 0;
    const details = [];

    for (const submission of submissions) {
      const now = new Date();
      const publishedParts = [];

      if (!submission.totalMarks) {
        submission.totalMarks = submission.assignment?.points || null;
      }

      if (scope === "ai") {
        // Publish AI only — never copy into or require Teacher fields.
        if (!hasValidAiScore(submission)) {
          details.push({
            id: String(submission._id),
            skipped: true,
            reason: "No AI marks available",
          });
          continue;
        }
        if (submission.aiPublished === true) {
          // Already published — still allow updating report-share flags.
          applyReportShareFlags(submission, { aiReportShared, plagiarismReportShared });
          await submission.save();
          details.push({
            id: String(submission._id),
            skipped: true,
            reason: "AI result already published",
            components: ["AI Result"],
            aiReportShared: submission.aiReportShared === true,
            plagiarismReportShared: submission.plagiarismReportShared === true,
          });
          continue;
        }
        applyAiPublication(submission, now);
        publishedParts.push("AI Result");
      } else {
        const hasAi = hasValidAiScore(submission);
        const hasMarks = hasValidTeacherMarks(submission);
        const hasFeedback = hasTeacherFeedbackContent(submission.feedback);

        if (!hasAi && !hasMarks && !hasFeedback) {
          details.push({
            id: String(submission._id),
            skipped: true,
            reason: "No publishable AI or Teacher result",
          });
          continue;
        }

        if (hasAi && submission.aiPublished !== true) {
          applyAiPublication(submission, now);
          publishedParts.push("AI Result");
        }
        if (hasMarks && submission.teacherMarksPublished !== true) {
          applyTeacherMarksPublication(submission, now);
          publishedParts.push("Teacher Marks");
        }
        if (hasFeedback && submission.teacherFeedbackPublished !== true) {
          applyTeacherFeedbackPublication(submission, now);
          publishedParts.push("Teacher Feedback");
        }

        if (!publishedParts.length) {
          // Already published — still allow updating report-share flags.
          applyReportShareFlags(submission, { aiReportShared, plagiarismReportShared });
          await submission.save();
          details.push({
            id: String(submission._id),
            skipped: true,
            reason: "All available results already published",
            aiReportShared: submission.aiReportShared === true,
            plagiarismReportShared: submission.plagiarismReportShared === true,
          });
          continue;
        }
      }

      applyReportShareFlags(submission, { aiReportShared, plagiarismReportShared });
      await submission.save();
      publishedCount += 1;
      details.push({
        id: String(submission._id),
        components: publishedParts,
        aiReportShared: submission.aiReportShared === true,
        plagiarismReportShared: submission.plagiarismReportShared === true,
      });

      const scoreLabel = hasValidTeacherMarks(submission) && submission.teacherMarksPublished
        ? `Teacher Marks ${submission.marks}`
        : hasValidAiScore(submission) && submission.aiPublished
          ? `AI Marks ${submission.aiScore}`
          : publishedParts.join(", ");

      await createNotification({
        recipient: submission.student,
        title: "Result published",
        message: `Your ${
          submission.assignment?.title || "assignment"
        } result is ${scoreLabel}${
          submission.totalMarks != null ? `/${submission.totalMarks}` : ""
        } (${publishedParts.join(", ")}).`,
        type: "grade",
        meta: { submissionId: submission._id },
        url: "/dashboard/student",
      });
    }

    res.json({
      success: true,
      published: publishedCount,
      scope,
      details,
    });
  } catch (error) {
    res.status(500).json({
      message: "Publishing failed",
      error: error.message,
    });
  }
};

/** Update student-facing detection report share flags on an already-published result. */
exports.updateReportShareFlags = async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!id) {
      return res.status(400).json({ message: "Submission id required." });
    }
    const submission = await Submission.findOne({
      _id: id,
      teacherId: req.user._id,
    });
    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }
    applyReportShareFlags(submission, {
      aiReportShared:
        typeof req.body?.aiReportShared === "boolean"
          ? req.body.aiReportShared
          : undefined,
      plagiarismReportShared:
        typeof req.body?.plagiarismReportShared === "boolean"
          ? req.body.plagiarismReportShared
          : undefined,
    });
    await submission.save();
    return res.json({
      success: true,
      aiReportShared: submission.aiReportShared === true,
      plagiarismReportShared: submission.plagiarismReportShared === true,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Unable to update report share flags.",
      error: error.message,
    });
  }
};



exports.deleteAssignmentsBulk = async (req, res) => {

  try {

    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];



    if (!ids.length) {

      return res.status(400).json({

        message: "No assignments selected.",

      });

    }



    const rows = await Assignment.find({

      _id: { $in: ids },

      teacher: req.user._id,

    });



    for (const row of rows) {

      if (row.file) {

        await removeStoredAcademicFile(row.file);
      }

    }



    const ownedIds = rows.map((r) => r._id);

    await Submission.deleteMany({

      assignment: { $in: ownedIds },

      teacherId: req.user._id,

    });

    await SimilarityCheck.deleteMany({
      assignment: { $in: ownedIds },
      teacherId: req.user._id,
    });
    await AiDetectionCheck.deleteMany({
      assignment: { $in: ownedIds },
      teacherId: req.user._id,
    });



    const result = await Assignment.deleteMany({

      _id: { $in: ownedIds },

      teacher: req.user._id,

    });



    res.json({

      success: true,

      deleted: result.deletedCount || 0,

    });

  } catch (error) {

    res.status(500).json({

      message: "Bulk assignment deletion failed",

      error: error.message,

    });

  }

};



exports.deleteSubmission = async (req, res) => {

  try {

    const row = await Submission.findOneAndDelete({

      _id: req.params.id,

      teacherId: req.user._id,

    });



    if (!row) {

      return res.status(404).json({

        message: "Submission not found.",

      });

    }



    try {

      await removeStoredAcademicFile(row.file);

    } catch (_) {}



    res.json({ success: true });

  } catch (error) {

    res.status(500).json({

      message: "Submission deletion failed",

      error: error.message,

    });

  }

};



exports.deleteSubmissionsBulk = async (req, res) => {

  try {

    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];



    if (!ids.length) {

      return res.status(400).json({

        message: "No submissions selected.",

      });

    }



    const rows = await Submission.find({

      _id: { $in: ids },

      teacherId: req.user._id,

    });



    for (const row of rows) {

      try {

        await removeStoredAcademicFile(row.file);

      } catch (_) {}

    }



    const result = await Submission.deleteMany({

      _id: { $in: ids },

      teacherId: req.user._id,

    });



    res.json({

      success: true,

      deleted: result.deletedCount || 0,

    });

  } catch (error) {

    res.status(500).json({

      message: "Bulk submission deletion failed",

      error: error.message,

    });

  }

};




// Reset an existing submission's grade without deleting/recreating the assignment or submission.
exports.resetSubmissionGrade = async (req, res) => {
  try {
    const submission = await Submission.findOne({
      _id: req.params.id,
      teacherId: req.user._id,
    }).populate("assignment", "title points");

    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    submission.marks = null;
    submission.feedback = "";
    submission.aiScore = null;
    submission.aiFeedback = "";
    submission.aiStrengths = [];
    submission.aiImprovements = [];
    submission.totalMarks = Number(submission.assignment?.points) > 0
      ? Number(submission.assignment.points)
      : null;
    submission.status = "submitted";
    submission.checkedAt = undefined;
    submission.gradedAt = undefined;
    await submission.save();

    res.json({
      success: true,
      message: "Grade reset. The original submission is ready to be graded again.",
      submission,
    });
  } catch (error) {
    console.error("RESET GRADE ERROR:", error);
    res.status(500).json({ message: "Could not reset submission grade.", error: error.message });
  }
};

exports.getStudents = async (req, res) => {

  try {

    // Approved Students only — pending/rejected stay in Registration Requests.
    // Match by Teaching Information (not primary department alone).
    const { filterStudentsForTeacher } = require("../utils/teachingMatch");

    const teacher = await User.findById(req.user._id)
      .select("campus department teachingInformation role")
      .lean();

    const students = await User.find(approvedRoleFilter("student")).select(
      "name email registrationNumber campus department degreeProgram program currentSemester section academicSession"
    );

    res.json(filterStudentsForTeacher(students || [], teacher));

  } catch (error) {

    res.status(500).json({

      message: "Unable to load students",

    });

  }

};



exports.getTeachers = async (_req, res) => {

  try {

    // Approved Teachers only — email verification alone is not Admin approval.

    const teachers = await User.find(approvedRoleFilter("teacher")).select(

      "name email subject"

    );



    res.json(teachers || []);

  } catch (error) {

    res.status(500).json({

      message: "Unable to load teachers",

    });

  }

};



exports.getMyAssignments = async (req, res) => {

  try {

    const assignments = await Assignment.find({

      teacher: req.user._id,

    }).sort({ createdAt: -1 });

    const storedFiles = require("../utils/storedFiles");
    const rows = [];
    for (const row of assignments || []) {
      const plain = typeof row.toObject === "function" ? row.toObject() : { ...row };
      if (
        (plain.fileSize == null || !Number.isFinite(Number(plain.fileSize))) &&
        plain.file
      ) {
        try {
          const measured = await storedFiles.getByteLength(plain.file);
          if (measured != null && Number.isFinite(measured) && measured > 0) {
            plain.fileSize = measured;
          }
        } catch {
          /* leave unset — UI shows Size unavailable */
        }
      }
      rows.push(plain);
    }

    res.json(rows);

  } catch (error) {

    res.status(500).json({

      message: "Unable to load assignments",

    });

  }

};

// Reset grades for selected submissions while keeping the original submissions/files.
exports.resetSubmissionGradesBulk = async (req, res) => {
  try {
    const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(String))].slice(0, 200);
    if (!ids.length) return res.status(400).json({ message: "Select at least one submission." });
    const submissions = await Submission.find({ _id: { $in: ids }, teacherId: req.user._id })
      .populate("assignment", "title points");
    if (!submissions.length) return res.status(404).json({ message: "No matching submissions found." });
    for (const submission of submissions) {
      submission.marks = null;
      submission.feedback = "";
      submission.aiScore = null;
      submission.aiFeedback = "";
      submission.aiStrengths = [];
      submission.aiImprovements = [];
      submission.totalMarks = Number(submission.assignment?.points) > 0 ? Number(submission.assignment.points) : null;
      submission.status = "submitted";
      submission.checkedAt = undefined;
      submission.gradedAt = undefined;
      await submission.save();
    }
    return res.json({ success: true, reset: submissions.length, message: `Reset ${submissions.length} grade(s).` });
  } catch (error) {
    console.error("BULK RESET GRADE ERROR:", error);
    return res.status(500).json({ message: "Could not reset selected grades.", error: error.message });
  }
};

// Read submission text for Teacher review (inline answerText and/or extracted file text).
exports.getSubmissionContent = async (req, res) => {
  try {
    const submission = await Submission.findOne({
      _id: req.params.id,
      teacherId: req.user._id,
    }).populate("assignment", "title points");

    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    let extractedText = String(submission.answerText || "").trim();
    let contentMat = null;
    try {
      contentMat = await materializeStored(submission.file);
      if (!extractedText && contentMat?.path) {
        extractedText = String((await extractText(contentMat.path)) || "").trim();
      }
    } catch (contentErr) {
      if (contentErr && contentErr.code === "R2_NOT_CONFIGURED") {
        throw contentErr;
      }
      /* keep answerText only for other read/extract failures */
    } finally {
      if (contentMat) await contentMat.cleanup();
    }

    return res.json({
      success: true,
      submissionId: submission._id,
      originalFileName: submission.originalFileName || "",
      status: submission.status,
      answerText: String(submission.answerText || ""),
      extractedText: extractedText.slice(0, 120000),
      aiScore: submission.aiScore,
      aiFeedback: submission.aiFeedback,
      aiStrengths: submission.aiStrengths || [],
      aiImprovements: submission.aiImprovements || [],
      marks: submission.marks,
      feedback: submission.feedback,
      totalMarks: submission.totalMarks || submission.assignment?.points || null,
      aiPublished: submission.aiPublished === true,
      teacherMarksPublished: submission.teacherMarksPublished === true,
      teacherFeedbackPublished: submission.teacherFeedbackPublished === true,
      aiReportShared: submission.aiReportShared === true,
      plagiarismReportShared: submission.plagiarismReportShared === true,
    });
  } catch (error) {
    if (error && error.code === "R2_NOT_CONFIGURED") {
      return res.status(503).json({ message: error.message });
    }
    return res.status(500).json({ message: "Could not load submission content." });
  }
};
