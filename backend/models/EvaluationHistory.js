const mongoose = require("mongoose");

/**
 * One row per AI evaluation run from Submissions (AI Evaluate / Re-evaluate).
 * Deleting rows never touches Submission scores, files, or marks.
 */
const evaluationHistorySchema = new mongoose.Schema(
  {
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    submissionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Submission",
      required: true,
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Assignment",
      required: true,
      index: true,
    },
    /** Run status only — not overwritten when the submission later becomes graded/published. */
    status: {
      type: String,
      enum: ["processing", "ai_graded", "failed"],
      default: "processing",
      index: true,
    },
    aiScore: { type: Number, default: null },
    maxMarks: { type: Number, default: null },
    strengths: { type: [String], default: [] },
    improvements: { type: [String], default: [] },
    gradingInstructions: { type: String, default: "" },
    evaluatedAt: { type: Date, default: Date.now, index: true },
    /** Internal only — never returned to the client UI. */
    errorReason: { type: String, default: "" },
    /**
     * 'live' = created during an AI run.
     * 'backfill' = one idempotent row per submission that already had an AI score.
     */
    source: {
      type: String,
      enum: ["live", "backfill"],
      default: "live",
      index: true,
    },
  },
  { timestamps: true }
);

// At most one backfill row per teacher+submission (idempotent first-load backfill).
evaluationHistorySchema.index(
  { teacherId: 1, submissionId: 1, source: 1 },
  {
    unique: true,
    partialFilterExpression: { source: "backfill" },
  }
);

evaluationHistorySchema.index({ teacherId: 1, evaluatedAt: -1 });

module.exports = mongoose.model("EvaluationHistory", evaluationHistorySchema);
