const mongoose = require("mongoose");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const Submission = require("../models/Submission");
const Assignment = require("../models/Assignment");
const AiDetectionCheck = require("../models/AiDetectionCheck");
const User = require("../models/User");
const aiDetectionProvider = require("../services/aiDetectionProvider");
const {
  evaluateSaplingDetectionSubmission,
  NO_ELIGIBLE_MESSAGE,
} = require("../utils/saplingDetectionAllowlist");
const storedFiles = require("../utils/storedFiles");
const {
  loadOwnedSubmissionContext,
  buildAiDetailedReport,
  asEvidenceObject,
  resolveAiHostedOpenUrl,
} = require("../utils/detectionReportPayload");
const {
  fetchSaplingOriginalReportHtml,
  userMessageForFetchFailure,
} = require("../utils/saplingHostedReport");

const MAX_BATCH = 40;
const ORIGINAL_FRAME_PURPOSE = "sapling_ai_original_frame";
const ORIGINAL_FRAME_TTL_SEC = 5 * 60;

function mintOriginalFrameEmbedToken(userId, checkId) {
  return jwt.sign(
    {
      id: String(userId),
      checkId: String(checkId),
      purpose: ORIGINAL_FRAME_PURPOSE,
    },
    process.env.JWT_SECRET,
    { expiresIn: ORIGINAL_FRAME_TTL_SEC }
  );
}

function verifyOriginalFrameEmbedToken(token, checkId) {
  if (!token || !process.env.JWT_SECRET) return null;
  try {
    const decoded = jwt.verify(String(token), process.env.JWT_SECRET);
    if (!decoded || decoded.purpose !== ORIGINAL_FRAME_PURPOSE) return null;
    if (String(decoded.checkId) !== String(checkId)) return null;
    if (!decoded.id) return null;
    return decoded;
  } catch (_) {
    return null;
  }
}

async function loadOwnedCompletedAiCheck(user, checkId) {
  return AiDetectionCheck.findOne({
    _id: checkId,
    ...ownershipFilter(user),
  }).lean();
}

async function fetchOwnedOriginalHtml(row) {
  const evidence = asEvidenceObject(row.reportEvidence) || {};
  const meta =
    row.providerMeta && typeof row.providerMeta === "object"
      ? row.providerMeta
      : {};
  const openUrl = resolveAiHostedOpenUrl(evidence, meta);
  if (!openUrl) {
    return {
      ok: false,
      status: 404,
      body: {
        success: false,
        code: "ORIGINAL_REPORT_NOT_AVAILABLE",
        failureCategory: "MISSING_STORED_URL",
        message:
          "No Sapling-hosted AI report URL is stored for this check.",
      },
    };
  }

  const fetched = await fetchSaplingOriginalReportHtml(openUrl);
  if (!fetched?.ok || !fetched.html) {
    const fetchMeta = fetched?.meta || {};
    console.warn(
      JSON.stringify({
        event: "sapling_original_report_fetch_failed",
        failureCategory:
          fetchMeta.failureCategory || "ORIGINAL_REPORT_FETCH_FAILED",
        httpStatus: fetchMeta.httpStatus,
        contentType: fetchMeta.contentType,
        redirected: fetchMeta.redirected,
        responseBytes: fetchMeta.responseBytes,
      })
    );
    return {
      ok: false,
      status: 502,
      body: {
        success: false,
        code: "ORIGINAL_REPORT_FETCH_FAILED",
        failureCategory:
          fetchMeta.failureCategory || "ORIGINAL_REPORT_FETCH_FAILED",
        message: userMessageForFetchFailure(fetchMeta),
        diagnostics: {
          httpStatus: fetchMeta.httpStatus,
          contentType: fetchMeta.contentType,
          redirected: fetchMeta.redirected,
          responseBytes: fetchMeta.responseBytes,
        },
      },
    };
  }

  return { ok: true, html: fetched.html, meta: fetched.meta || {} };
}

function isObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ""));
}

function ownershipFilter(user) {
  if (user.role === "admin") return {};
  return { teacherId: user._id };
}

function assignmentOwnershipFilter(user) {
  if (user.role === "admin") return {};
  return { teacher: user._id };
}

function normalizeCheckKind(value) {
  const kind = String(value || "ai_detection")
    .trim()
    .toLowerCase();
  return kind === "both" ? "both" : "ai_detection";
}

function publicProviderError(error) {
  const code = error?.code || "PROVIDER_ERROR";
  const status = Number(error?.status) || 500;
  return {
    status,
    body: {
      success: false,
      code,
      message: error?.message || "AI detection provider request failed.",
    },
  };
}

exports.getProviderStatus = async (req, res) => {
  try {
    const state = aiDetectionProvider.getConnectionState();
    return res.json({ success: true, ...state });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to read AI detection provider status.",
      error: error.message,
    });
  }
};

/**
 * Create AI-detection checks for selected submissions.
 * When the provider is not configured, persists provider_not_connected rows
 * and returns 503 — never fabricates AI probability %.
 */
exports.createChecks = async (req, res) => {
  try {
    const assignmentId = String(req.body?.assignmentId || "").trim();
    const checkKind = normalizeCheckKind(req.body?.checkKind);
    const runId =
      String(req.body?.runId || "").trim() ||
      crypto.randomBytes(12).toString("hex");
    const ids = Array.isArray(req.body?.submissionIds)
      ? [...new Set(req.body.submissionIds.map(String).filter(isObjectId))].slice(
          0,
          MAX_BATCH
        )
      : [];

    if (!assignmentId || !isObjectId(assignmentId)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_ASSIGNMENT_ID",
        message: "Select a valid assignment before running AI detection.",
      });
    }

    if (!ids.length) {
      return res.status(400).json({
        success: false,
        code: "INVALID_SUBMISSION_IDS",
        message: "Select at least one valid submission.",
      });
    }

    const assignment = await Assignment.findOne({
      _id: assignmentId,
      ...assignmentOwnershipFilter(req.user),
    }).select("_id title teacher");

    if (!assignment) {
      return res.status(404).json({
        success: false,
        code: "ASSIGNMENT_NOT_FOUND",
        message: "Assignment not found for this account.",
      });
    }

    const scope = {
      _id: { $in: ids },
      assignment: assignment._id,
      ...ownershipFilter(req.user),
    };

    const selected = await Submission.find(scope)
      .populate("student", "name email registrationNumber")
      .populate("assignment", "title points");

    if (!selected.length) {
      return res.status(404).json({
        success: false,
        code: "SUBMISSIONS_NOT_FOUND",
        message: "No matching submissions found for this assignment and account.",
      });
    }

    if (selected.length !== ids.length) {
      return res.status(400).json({
        success: false,
        code: "MIXED_ASSIGNMENT_SUBMISSIONS",
        message:
          "Every selected submission must belong to the chosen assignment owned by this teacher.",
      });
    }

    // Sapling-only gate: student solution files, 8 formats, ≤30 MB.
    // Never use teacher assignment/reference files as solutions.
    const eligible = [];
    for (const submission of selected) {
      const gate = await evaluateSaplingDetectionSubmission(submission, {
        getByteLength: (stored) => storedFiles.getByteLength(stored),
      });
      if (gate.ok) eligible.push(submission);
    }
    if (!eligible.length) {
      return res.status(400).json({
        success: false,
        code: "SAPLING_NO_ELIGIBLE_FILES",
        message: NO_ELIGIBLE_MESSAGE,
      });
    }

    const connected = aiDetectionProvider.isConfigured();
    const created = [];

    for (const submission of eligible) {
      const base = {
        submission: submission._id,
        assignment: submission.assignment?._id || submission.assignment,
        teacherId: submission.teacherId,
        studentId: submission.student?._id || submission.student,
        checkKind,
        runId,
        provider: aiDetectionProvider.getActiveProviderId(),
        requestedAt: new Date(),
      };

      if (!connected) {
        const row = await AiDetectionCheck.create({
          ...base,
          status: aiDetectionProvider.STATUSES.PROVIDER_NOT_CONNECTED,
          aiProbability: null,
          reportAvailable: false,
          errorCode: "PROVIDER_NOT_CONNECTED",
          errorMessage:
            "No AI detection provider is connected. No AI probability was generated.",
        });
        created.push(
          aiDetectionProvider.toPublicCheck({
            ...row.toObject(),
            student: submission.student
              ? {
                  _id: submission.student._id,
                  name: submission.student.name,
                  registrationNumber: submission.student.registrationNumber || "",
                }
              : null,
            assignmentTitle: submission.assignment?.title || "Assignment",
            submissionOriginalFileName: submission.originalFileName || "",
          })
        );
        continue;
      }

      try {
        const providerResult = await aiDetectionProvider.createSubmission({
          submission,
          teacher: req.user,
        });
        const completed =
          providerResult?.status === aiDetectionProvider.STATUSES.COMPLETED &&
          providerResult?.aiProbability != null &&
          Number.isFinite(Number(providerResult.aiProbability));
        const row = await AiDetectionCheck.create({
          ...base,
          status: providerResult?.status || aiDetectionProvider.STATUSES.QUEUED,
          providerSubmissionId: providerResult?.providerSubmissionId || null,
          providerReportId: providerResult?.providerReportId || null,
          aiProbability: completed ? Number(providerResult.aiProbability) : null,
          reportAvailable: completed
            ? Boolean(providerResult.reportAvailable !== false)
            : false,
          completedAt: completed ? new Date() : null,
          providerMeta:
            providerResult?.providerMeta && typeof providerResult.providerMeta === "object"
              ? providerResult.providerMeta
              : {},
          reportEvidence:
            providerResult?.report && typeof providerResult.report === "object"
              ? providerResult.report
              : null,
        });
        created.push(
          aiDetectionProvider.toPublicCheck({
            ...row.toObject(),
            student: submission.student
              ? {
                  _id: submission.student._id,
                  name: submission.student.name,
                  registrationNumber: submission.student.registrationNumber || "",
                }
              : null,
            assignmentTitle: submission.assignment?.title || "Assignment",
            submissionOriginalFileName: submission.originalFileName || "",
          })
        );
      } catch (providerError) {
        const row = await AiDetectionCheck.create({
          ...base,
          status:
            providerError.code === "PROVIDER_NOT_CONNECTED"
              ? aiDetectionProvider.STATUSES.PROVIDER_NOT_CONNECTED
              : aiDetectionProvider.STATUSES.FAILED,
          aiProbability: null,
          reportAvailable: false,
          errorCode: providerError.code || "PROVIDER_ERROR",
          errorMessage: providerError.message || "Provider request failed.",
        });
        created.push(
          aiDetectionProvider.toPublicCheck({
            ...row.toObject(),
            student: submission.student
              ? {
                  _id: submission.student._id,
                  name: submission.student.name,
                  registrationNumber: submission.student.registrationNumber || "",
                }
              : null,
            assignmentTitle: submission.assignment?.title || "Assignment",
            submissionOriginalFileName: submission.originalFileName || "",
          })
        );
      }
    }

    if (!connected) {
      return res.status(503).json({
        success: false,
        code: "PROVIDER_NOT_CONNECTED",
        message:
          "No AI detection provider is connected. Checks were recorded as Provider Not Connected. No AI probabilities were generated.",
        provider: aiDetectionProvider.getConnectionState(),
        runId,
        checks: created,
      });
    }

    return res.status(201).json({
      success: true,
      provider: aiDetectionProvider.getConnectionState(),
      runId,
      checks: created,
    });
  } catch (error) {
    const mapped = publicProviderError(error);
    return res.status(mapped.status).json(mapped.body);
  }
};

exports.listChecks = async (req, res) => {
  try {
    const filter = { ...ownershipFilter(req.user) };
    const assignmentId = String(req.query?.assignmentId || "").trim();
    const submissionId = String(req.query?.submissionId || "").trim();
    const status = String(req.query?.status || "").trim();
    const checkKind = String(req.query?.checkKind || "").trim();

    if (assignmentId) {
      if (!isObjectId(assignmentId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid assignmentId.",
        });
      }
      filter.assignment = assignmentId;
    }
    if (submissionId) {
      if (!isObjectId(submissionId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid submissionId.",
        });
      }
      filter.submission = submissionId;
    }
    if (status) filter.status = status;
    if (checkKind === "ai_detection" || checkKind === "both") {
      filter.checkKind = checkKind;
    }

    const rows = await AiDetectionCheck.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const submissionIds = [
      ...new Set(rows.map((row) => String(row.submission)).filter(Boolean)),
    ];
    const submissions = submissionIds.length
      ? await Submission.find({ _id: { $in: submissionIds } })
          .select("_id originalFileName student assignment")
          .populate("student", "name email registrationNumber")
          .populate("assignment", "title")
          .lean()
      : [];
    const byId = new Map(submissions.map((row) => [String(row._id), row]));

    const checks = rows.map((row) => {
      const sub = byId.get(String(row.submission));
      return aiDetectionProvider.toPublicCheck({
        ...row,
        student: sub?.student
          ? {
              _id: sub.student._id,
              name: sub.student.name,
              registrationNumber: sub.student.registrationNumber || "",
            }
          : null,
        assignmentTitle: sub?.assignment?.title || "",
        submissionOriginalFileName: sub?.originalFileName || "",
      });
    });

    return res.json({
      success: true,
      provider: aiDetectionProvider.getConnectionState(),
      checks,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to load AI detection history.",
      error: error.message,
    });
  }
};

exports.clearHistory = async (req, res) => {
  try {
    const teacherId = req.user?._id;
    if (!teacherId) {
      return res.status(401).json({
        success: false,
        code: "UNAUTHORIZED",
        message: "Authentication required.",
      });
    }
    const result = await AiDetectionCheck.deleteMany({ teacherId });
    return res.json({
      success: true,
      deletedCount: result.deletedCount || 0,
      message: `Cleared ${result.deletedCount || 0} AI detection check(s). Assignments and submissions were not deleted.`,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to clear AI detection history.",
      error: error.message,
    });
  }
};

exports.getCheck = async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!isObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid check id." });
    }
    const row = await AiDetectionCheck.findOne({
      _id: id,
      ...ownershipFilter(req.user),
    }).lean();
    if (!row) {
      return res.status(404).json({
        success: false,
        message: "AI detection check not found.",
      });
    }
    const submission = await Submission.findById(row.submission)
      .select("originalFileName student assignment")
      .populate("student", "name")
      .populate("assignment", "title")
      .lean();
    return res.json({
      success: true,
      check: aiDetectionProvider.toPublicCheck({
        ...row,
        student: submission?.student
          ? {
                  _id: submission.student._id,
                  name: submission.student.name,
                  registrationNumber: submission.student.registrationNumber || "",
                }
          : null,
        assignmentTitle: submission?.assignment?.title || "",
        submissionOriginalFileName: submission?.originalFileName || "",
      }),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to load AI detection check.",
      error: error.message,
    });
  }
};

exports.refreshCheck = async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!isObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid check id." });
    }
    const row = await AiDetectionCheck.findOne({
      _id: id,
      ...ownershipFilter(req.user),
    });
    if (!row) {
      return res.status(404).json({
        success: false,
        message: "AI detection check not found.",
      });
    }
    if (!aiDetectionProvider.isConfigured()) {
      row.status = aiDetectionProvider.STATUSES.PROVIDER_NOT_CONNECTED;
      row.aiProbability = null;
      row.reportAvailable = false;
      row.errorCode = "PROVIDER_NOT_CONNECTED";
      row.errorMessage = "No AI detection provider is connected.";
      await row.save();
      return res.status(503).json({
        success: false,
        code: "PROVIDER_NOT_CONNECTED",
        message: "No AI detection provider is connected.",
        check: aiDetectionProvider.toPublicCheck(row.toObject()),
      });
    }
    if (!row.providerSubmissionId) {
      return res.status(400).json({
        success: false,
        message: "This check has no provider submission id to refresh.",
      });
    }
    try {
      const statusPayload = await aiDetectionProvider.getSubmissionStatus(
        row.providerSubmissionId
      );
      if (statusPayload?.status) row.status = statusPayload.status;
      if (statusPayload?.providerReportId) {
        row.providerReportId = statusPayload.providerReportId;
      }
      if (
        statusPayload?.aiProbability != null &&
        Number.isFinite(Number(statusPayload.aiProbability)) &&
        row.status === aiDetectionProvider.STATUSES.COMPLETED
      ) {
        row.aiProbability = Number(statusPayload.aiProbability);
        row.reportAvailable = true;
        row.completedAt = new Date();
        row.errorCode = "";
        row.errorMessage = "";
      }
      await row.save();
      return res.json({
        success: true,
        check: aiDetectionProvider.toPublicCheck(row.toObject()),
      });
    } catch (providerError) {
      const mapped = publicProviderError(providerError);
      return res.status(mapped.status).json(mapped.body);
    }
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to refresh AI detection check.",
      error: error.message,
    });
  }
};

exports.getReport = async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!isObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid check id." });
    }
    // Ownership-scoped lookup — never leak another teacher's report.
    const row = await AiDetectionCheck.findOne({
      _id: id,
      ...ownershipFilter(req.user),
    });
    if (!row) {
      return res.status(404).json({
        success: false,
        code: "CHECK_NOT_FOUND",
        message: "AI detection check not found.",
      });
    }
    if (row.status !== aiDetectionProvider.STATUSES.COMPLETED) {
      return res.status(404).json({
        success: false,
        code: "REPORT_NOT_AVAILABLE",
        message: "No provider report is available for this check yet.",
      });
    }

    // Durable Mongo evidence is the source of truth (survives cache expiry / restart).
    let evidence = asEvidenceObject(row.reportEvidence);
    let fromCache = false;

    // In-memory Sapling cache is optional legacy enrichment only when nothing persisted.
    if (!evidence && row.providerReportId && aiDetectionProvider.isConfigured()) {
      try {
        const cached = await aiDetectionProvider.getReport(row.providerReportId);
        if (cached && typeof cached === "object") {
          evidence = asEvidenceObject(cached);
          fromCache = Boolean(evidence);
          if (evidence) {
            row.reportEvidence = cached;
            row.providerMeta = {
              ...(row.providerMeta && typeof row.providerMeta === "object"
                ? row.providerMeta
                : {}),
              verdict: cached.verdict ?? null,
              aiFraction: cached.ai_fraction ?? null,
              version: cached.version ?? null,
              lowConfidence: Boolean(cached.low_confidence),
              hostedReport: cached.hostedReport || null,
              reportSkipReason: cached.report_skip_reason || null,
            };
            await row.save();
          }
        }
      } catch (_) {
        // Never forward REPORT_EXPIRED / cache errors when building durable reports.
      }
    }

    const hasScore =
      row.aiProbability != null && Number.isFinite(Number(row.aiProbability));
    if (!evidence && !row.reportAvailable && !hasScore) {
      return res.status(404).json({
        success: false,
        code: "REPORT_NOT_AVAILABLE",
        message: "No provider report is available for this check yet.",
      });
    }

    const context = await loadOwnedSubmissionContext(row, req.user);
    const detailed = buildAiDetailedReport({
      row,
      evidence: evidence || {},
      context,
      fromCache,
    });

    // Always return the detailed report payload for completed checks.
    // Never return "no longer available in cache" to the Teacher UI.
    return res.json({
      success: true,
      checkId: row._id,
      report: detailed,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to load AI detection report.",
      error: error.message,
    });
  }
};

/**
 * GET /api/ai-detection/checks/:id/original-report
 * Teacher-owned bootstrap for the in-app Sapling frame.
 * Returns a short-lived embed token + diagnostics (and html for compatibility).
 * Never invents URLs; never logs report URL, HTML, tokens, or student text.
 */
exports.getOriginalReportHtml = async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!isObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid check id." });
    }

    const row = await loadOwnedCompletedAiCheck(req.user, id);
    if (!row) {
      return res.status(404).json({
        success: false,
        code: "CHECK_NOT_FOUND",
        message: "AI detection check not found.",
      });
    }

    if (row.status !== aiDetectionProvider.STATUSES.COMPLETED) {
      return res.status(404).json({
        success: false,
        code: "REPORT_NOT_AVAILABLE",
        message: "No provider report is available for this check yet.",
      });
    }

    const fetched = await fetchOwnedOriginalHtml(row);
    if (!fetched.ok) {
      return res.status(fetched.status).json(fetched.body);
    }

    const embedToken = mintOriginalFrameEmbedToken(req.user._id, row._id);
    return res.json({
      success: true,
      checkId: row._id,
      embedToken,
      framePath: `/ai-detection/checks/${row._id}/original-report/frame`,
      // Kept for compatibility/tests; Teacher UI prefers the frame document URL.
      html: fetched.html,
      diagnostics: {
        httpStatus: fetched.meta?.httpStatus ?? null,
        contentType: fetched.meta?.contentType ?? null,
        redirected: Boolean(fetched.meta?.redirected),
        responseBytes: fetched.meta?.responseBytes ?? null,
      },
    });
  } catch (_error) {
    return res.status(500).json({
      success: false,
      code: "ORIGINAL_REPORT_INTERNAL_ERROR",
      failureCategory: "INTERNAL_ERROR",
      message: "Unable to load the hosted AI report.",
    });
  }
};

/**
 * GET /api/ai-detection/checks/:id/original-report/frame?embed=...
 * Returns genuine Sapling report HTML as a document for iframe src.
 * Auth via short-lived embed token minted by getOriginalReportHtml (iframe cannot send Bearer).
 */
exports.getOriginalReportFrame = async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!isObjectId(id)) {
      return res.status(400).type("text/plain").send("Invalid check id.");
    }

    const embed = String(req.query.embed || "").trim();
    const decoded = verifyOriginalFrameEmbedToken(embed, id);
    if (!decoded) {
      return res
        .status(401)
        .type("text/plain")
        .send("Original report frame token missing or expired.");
    }

    const user = await User.findById(decoded.id).select("_id role");
    if (!user || (user.role !== "teacher" && user.role !== "admin")) {
      return res.status(401).type("text/plain").send("Unauthorized.");
    }

    const row = await loadOwnedCompletedAiCheck(user, id);
    if (!row || row.status !== aiDetectionProvider.STATUSES.COMPLETED) {
      return res.status(404).type("text/plain").send("Report not found.");
    }

    const fetched = await fetchOwnedOriginalHtml(row);
    if (!fetched.ok) {
      return res
        .status(fetched.status)
        .type("text/plain")
        .send(fetched.body?.message || "Unable to load original report.");
    }

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    // Do not send X-Frame-Options / frame-ancestors denial: Teacher UI embeds this
    // same-API document in a sandboxed iframe. Access is gated by embed token.
    return res.status(200).send(fetched.html);
  } catch (_error) {
    return res
      .status(500)
      .type("text/plain")
      .send("Unable to load the hosted AI report.");
  }
};
