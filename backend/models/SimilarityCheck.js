const mongoose = require("mongoose");

/**
 * Provider-agnostic similarity / plagiarism check records.
 * Local peer-comparison scores must never be stored here as provider results.
 * Sapling plagiarism is web-source similarity — never label it as peer plagiarism.
 */
const matchedSourceSchema = new mongoose.Schema(
  {
    title: { type: String, default: "" },
    url: { type: String, default: "" },
    percent: { type: Number, default: null },
    detail: { type: String, default: "" },
    domain: { type: String, default: "" },
    verified: { type: String, default: "" },
    score: { type: Number, default: null },
    matchedWords: { type: Number, default: null },
    excerpt: { type: String, default: "" },
  },
  { _id: false }
);

const highlightedPassageSchema = new mongoose.Schema(
  {
    text: { type: String, default: "" },
    sourceTitle: { type: String, default: "" },
    percent: { type: Number, default: null },
    sourceExcerpt: { type: String, default: "" },
    matchType: { type: String, default: "" },
    similarity: { type: Number, default: null },
    start: { type: Number, default: null },
    end: { type: Number, default: null },
    url: { type: String, default: "" },
    title: { type: String, default: "" },
    verified: { type: String, default: "" },
  },
  { _id: false }
);

const similarityCheckSchema = new mongoose.Schema(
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
    mode: {
      type: String,
      enum: ["external_sources", "student_paper_repository"],
      required: true,
    },
    // Content Check selection: standalone plagiarism or part of a Both run.
    checkKind: {
      type: String,
      enum: ["plagiarism", "both"],
      default: "plagiarism",
      index: true,
    },
    runId: { type: String, default: null, index: true },
    // Provider id string (e.g. "none" or a future vendor). Not restricted to a
    // single vendor so historical rows and new adapters remain compatible.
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
    similarityPercent: { type: Number, default: null },
    matchedSources: { type: [matchedSourceSchema], default: [] },
    highlightedPassages: { type: [highlightedPassageSchema], default: [] },
    reportAvailable: { type: Boolean, default: false },
    reportMimeType: { type: String, default: "" },
    errorCode: { type: String, default: "" },
    errorMessage: { type: String, default: "" },
    requestedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    // Sanitized provider metadata only — never store API secrets.
    providerMeta: { type: mongoose.Schema.Types.Mixed, default: {} },
    /**
     * Durable sanitized provider evidence (sources, sentences, text, etc.).
     * Never invent web matches or peer-comparison results.
     */
    reportEvidence: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

similarityCheckSchema.index({ teacherId: 1, createdAt: -1 });
similarityCheckSchema.index({ submission: 1, createdAt: -1 });

module.exports = mongoose.model("SimilarityCheck", similarityCheckSchema);
