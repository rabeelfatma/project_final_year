const mongoose = require("mongoose");

/**
 * Provider-agnostic AI-writing detection check records.
 * Never store fabricated AI probabilities. Gemini grading scores belong on
 * Submission (aiScore) — not here.
 */
const aiDetectionCheckSchema = new mongoose.Schema(
  {
    submission: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Submission",
      required: true,
      index: true,
    },
    assignment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Assignment",
      required: true,
      index: true,
    },
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Content Check selection: standalone AI detection or part of a Both run.
    checkKind: {
      type: String,
      enum: ["ai_detection", "both"],
      default: "ai_detection",
      index: true,
    },
    runId: { type: String, default: null, index: true },
    provider: {
      type: String,
      default: "none",
      trim: true,
    },
    providerSubmissionId: { type: String, default: null },
    providerReportId: { type: String, default: null },
    status: {
      type: String,
      enum: [
        "provider_not_connected",
        "queued",
        "processing",
        "completed",
        "failed",
      ],
      default: "provider_not_connected",
      index: true,
    },
    // Null until a real provider report completes — never invent a score.
    aiProbability: { type: Number, default: null },
    reportAvailable: { type: Boolean, default: false },
    reportMimeType: { type: String, default: "" },
    errorCode: { type: String, default: "" },
    errorMessage: { type: String, default: "" },
    requestedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    // Sanitized provider metadata only — never store API secrets.
    providerMeta: { type: mongoose.Schema.Types.Mixed, default: {} },
    /**
     * Durable sanitized provider evidence for Teacher report UI
     * (verdict, segments, sentence_scores, text, etc.). Never invent fields.
     */
    reportEvidence: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

aiDetectionCheckSchema.index({ teacherId: 1, createdAt: -1 });
aiDetectionCheckSchema.index({ submission: 1, createdAt: -1 });

module.exports = mongoose.model("AiDetectionCheck", aiDetectionCheckSchema);
