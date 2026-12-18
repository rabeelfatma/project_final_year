const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const Submission = require("../models/Submission");
const Assignment = require("../models/Assignment");
const SimilarityCheck = require("../models/SimilarityCheck");
const User = require("../models/User");
const plagiarismProvider = require("../services/plagiarismProvider");
const {
  evaluateSaplingDetectionSubmission,
  NO_ELIGIBLE_MESSAGE,
} = require("../utils/saplingDetectionAllowlist");
const storedFiles = require("../utils/storedFiles");
const {
  loadOwnedSubmissionContext,
  buildPlagiarismDetailedReport,
  asEvidenceObject,
  resolvePlagiarismHostedOpenUrl,
} = require("../utils/detectionReportPayload");
const {
  fetchSaplingOriginalReportHtml,
  userMessageForFetchFailure,
} = require("../utils/saplingHostedReport");

const MAX_BATCH = 40;
const ORIGINAL_FRAME_PURPOSE = "sapling_plagiarism_original_frame";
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

async function loadOwnedCompletedPlagiarismCheck(user, checkId) {
  return SimilarityCheck.findOne({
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
  const openUrl = resolvePlagiarismHostedOpenUrl(evidence, meta);
  if (!openUrl) {
    const hostedErr =
      meta.hostedReportError && typeof meta.hostedReportError === "object"
        ? meta.hostedReportError
        : null;
    return {
      ok: false,
      status: 404,
      body: {
        success: false,
        code: "ORIGINAL_REPORT_NOT_AVAILABLE",
        failureCategory: hostedErr
          ? "CREATE_REPORT_REJECTED"
          : "MISSING_STORED_URL",
        message: hostedErr?.message
          ? `No Sapling-hosted plagiarism report URL is stored. Provider response: ${String(hostedErr.message).slice(0, 200)}`
          : "No Sapling-hosted plagiarism report URL is stored for this check.",
        providerError: hostedErr
          ? {
              status: hostedErr.status ?? null,
              code: hostedErr.code ?? null,
              message: hostedErr.message
                ? String(hostedErr.message).slice(0, 200)
                : null,
            }
          : null,
      },
    };
  }

  const fetched = await fetchSaplingOriginalReportHtml(openUrl);
  if (!fetched?.ok || !fetched.html) {
    const fetchMeta = fetched?.meta || {};
    console.warn(
      JSON.stringify({
        event: "sapling_plagiarism_original_report_fetch_failed",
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

function publicProviderError(error) {
  const code = error?.code || "PROVIDER_ERROR";
  const status = Number(error?.status) || 500;
  return {
    status,
    body: {
      success: false,
      code,
      message: error?.message || "Plagiarism provider request failed.",
    },
  };
}

exports.getProviderStatus = async (req, res) => {
  try {
    const state = plagiarismProvider.getConnectionState();
    return res.json({ success: true, ...state });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to read plagiarism provider status.",
      error: error.message,
    });
  }
};

/**
 * Create Provider-agnostic similarity checks for selected submissions.
 * When the provider is not configured, persists provider_not_connected rows
 * and returns 503 PROVIDER_NOT_CONNECTED — never fabricates similarity %.
 */
exports.createChecks = async (req, res) => {
  try {
    const mode = plagiarismProvider.assertValidMode(req.body?.mode);
    const assignmentId = String(req.body?.assignmentId || "").trim();
    const checkKindRaw = String(req.body?.checkKind || "plagiarism")
      .trim()
      .toLowerCase();
    const checkKind = checkKindRaw === "both" ? "both" : "plagiarism";
    const runId = String(req.body?.runId || "").trim() || null;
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
        message: "Select a valid assignment before checking plagiarism.",
      });
    }

    if (!ids.length) {
      return res.status(400).json({
        success: false,
        code: "INVALID_SUBMISSION_IDS",
        message: "Select at least one valid submission.",
      });
    }

    if (
      mode === plagiarismProvider.MODES.STUDENT_PAPER_REPOSITORY &&
      !plagiarismProvider.readConfig().studentRepoEnabled &&
      plagiarismProvider.isConfigured()
    ) {
      return res.status(400).json({
        success: false,
        code: "STUDENT_REPO_DISABLED",
        message:
          "Student Paper Repository checking is disabled until the connected provider enables repository mode.",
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

    // Reject mixed-assignment or foreign IDs: every requested id must match the owned assignment.
    if (selected.length !== ids.length) {
      return res.status(400).json({
        success: false,
        code: "MIXED_ASSIGNMENT_SUBMISSIONS",
        message:
          "Every selected submission must belong to the chosen assignment owned by this teacher.",
      });
    }

    const mismatched = selected.filter(
      (row) => String(row.assignment?._id || row.assignment) !== String(assignment._id)
    );
    if (mismatched.length) {
      return res.status(400).json({
        success: false,
        code: "MIXED_ASSIGNMENT_SUBMISSIONS",
        message:
          "Selected submissions include files from another assignment. Reselect and try again.",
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

    const connected = plagiarismProvider.isConfigured();
    const created = [];

    for (const submission of eligible) {
      const base = {
        submission: submission._id,
        assignment: submission.assignment?._id || submission.assignment,
        teacherId: submission.teacherId,
        studentId: submission.student?._id || submission.student,
        mode,
        checkKind,
        runId,
        provider: plagiarismProvider.getActiveProviderId(),
        requestedAt: new Date(),
      };

      if (!connected) {
        const row = await SimilarityCheck.create({
          ...base,
          status: plagiarismProvider.STATUSES.PROVIDER_NOT_CONNECTED,
          similarityPercent: null,
          matchedSources: [],
          highlightedPassages: [],
          reportAvailable: false,
          errorCode: "PROVIDER_NOT_CONNECTED",
          errorMessage:
            "No plagiarism provider is connected. No similarity score was generated.",
        });
        created.push(
          plagiarismProvider.toPublicCheck({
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

      // Provider configured: attempt create; never fall back to local Jaccard.
      try {
        const providerResult = await plagiarismProvider.createSubmission({
          submission,
          mode,
          teacher: req.user,
        });
        const completed =
          providerResult?.status === plagiarismProvider.STATUSES.COMPLETED &&
          providerResult?.similarityPercent != null &&
          Number.isFinite(Number(providerResult.similarityPercent));
        const row = await SimilarityCheck.create({
          ...base,
          status: providerResult?.status || plagiarismProvider.STATUSES.QUEUED,
          providerSubmissionId: providerResult?.providerSubmissionId || null,
          providerReportId: providerResult?.providerReportId || null,
          similarityPercent: completed
            ? Number(providerResult.similarityPercent)
            : null,
          matchedSources: Array.isArray(providerResult?.matchedSources)
            ? providerResult.matchedSources
            : [],
          highlightedPassages: Array.isArray(providerResult?.highlightedPassages)
            ? providerResult.highlightedPassages
            : [],
          reportAvailable: completed
            ? Boolean(
                providerResult.reportAvailable !== false &&
                  providerResult.providerReportId
              )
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
          plagiarismProvider.toPublicCheck({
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
        const row = await SimilarityCheck.create({
          ...base,
          status:
            providerError.code === "PROVIDER_NOT_CONNECTED"
              ? plagiarismProvider.STATUSES.PROVIDER_NOT_CONNECTED
              : plagiarismProvider.STATUSES.FAILED,
          similarityPercent: null,
          matchedSources: [],
          highlightedPassages: [],
          reportAvailable: false,
          errorCode: providerError.code || "PROVIDER_ERROR",
          errorMessage: providerError.message || "Provider request failed.",
        });
        created.push(
          plagiarismProvider.toPublicCheck({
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
          "No plagiarism provider is connected. Checks were recorded as Provider Not Connected. No similarity percentages were generated.",
        provider: plagiarismProvider.getConnectionState(),
        checks: created,
      });
    }

    return res.status(201).json({
      success: true,
      provider: plagiarismProvider.getConnectionState(),
      checks: created,
    });
  } catch (error) {
    if (error.code === "INVALID_MODE") {
      return res.status(400).json({
        success: false,
        code: error.code,
        message: error.message,
      });
    }
    const mapped = publicProviderError(error);
    return res.status(mapped.status).json(mapped.body);
  }
};

/**
 * Permanently delete plagiarism check history for the authenticated teacher only.
 * Never deletes assignments, submissions, grades, or uploaded files.
 * Never deletes another teacher's SimilarityCheck rows.
 */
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

    // Always scope to the caller's teacherId — do not use an empty admin filter.
    const result = await SimilarityCheck.deleteMany({ teacherId });

    return res.json({
      success: true,
      deletedCount: Number(result?.deletedCount) || 0,
      message:
        "Plagiarism check history cleared. Assignments and student submissions were not deleted.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to clear plagiarism check history.",
      error: error.message,
    });
  }
};

exports.listChecks = async (req, res) => {
  try {
    const filter = { ...ownershipFilter(req.user) };
    if (req.query.submissionId) {
      if (!isObjectId(req.query.submissionId)) {
        return res.status(400).json({
          success: false,
          code: "INVALID_SUBMISSION_IDS",
          message: "Invalid submission id.",
        });
      }
      filter.submission = req.query.submissionId;
    }
    if (req.query.assignmentId) {
      if (!isObjectId(req.query.assignmentId)) {
        return res.status(400).json({
          success: false,
          code: "INVALID_ASSIGNMENT_ID",
          message: "Invalid assignment id.",
        });
      }
      // Ownership is already enforced via teacherId on SimilarityCheck rows.
      filter.assignment = req.query.assignmentId;
    }
    if (req.query.status) {
      filter.status = String(req.query.status);
    }

    const rows = await SimilarityCheck.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("studentId", "name email registrationNumber")
      .populate("assignment", "title points")
      .populate("submission", "originalFileName")
      .lean();

    const checks = rows.map((row) =>
      plagiarismProvider.toPublicCheck({
        ...row,
        student: row.studentId
          ? {
              _id: row.studentId._id,
              name: row.studentId.name,
              registrationNumber: row.studentId.registrationNumber || "",
            }
          : null,
        assignmentTitle: row.assignment?.title || "Assignment",
        submissionOriginalFileName: row.submission?.originalFileName || "",
        studentId: row.studentId?._id || row.studentId,
        assignment: row.assignment?._id || row.assignment,
        submission: row.submission?._id || row.submission,
      })
    );

    return res.json({
      success: true,
      provider: plagiarismProvider.getConnectionState(),
      checks,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to list similarity checks.",
      error: error.message,
    });
  }
};

exports.getCheck = async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_CHECK_ID",
        message: "Invalid check id.",
      });
    }

    const row = await SimilarityCheck.findOne({
      _id: req.params.id,
      ...ownershipFilter(req.user),
    })
      .populate("studentId", "name email registrationNumber")
      .populate("assignment", "title points")
      .populate("submission", "originalFileName")
      .lean();

    if (!row) {
      return res.status(404).json({
        success: false,
        code: "CHECK_NOT_FOUND",
        message: "Similarity check not found.",
      });
    }

    return res.json({
      success: true,
      check: plagiarismProvider.toPublicCheck({
        ...row,
        student: row.studentId
          ? {
              _id: row.studentId._id,
              name: row.studentId.name,
              registrationNumber: row.studentId.registrationNumber || "",
            }
          : null,
        assignmentTitle: row.assignment?.title || "Assignment",
        submissionOriginalFileName: row.submission?.originalFileName || "",
        studentId: row.studentId?._id || row.studentId,
        assignment: row.assignment?._id || row.assignment,
        submission: row.submission?._id || row.submission,
      }),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to load similarity check.",
      error: error.message,
    });
  }
};

exports.refreshCheck = async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_CHECK_ID",
        message: "Invalid check id.",
      });
    }

    const row = await SimilarityCheck.findOne({
      _id: req.params.id,
      ...ownershipFilter(req.user),
    });

    if (!row) {
      return res.status(404).json({
        success: false,
        code: "CHECK_NOT_FOUND",
        message: "Similarity check not found.",
      });
    }

    if (!plagiarismProvider.isConfigured()) {
      row.status = plagiarismProvider.STATUSES.PROVIDER_NOT_CONNECTED;
      row.similarityPercent = null;
      row.reportAvailable = false;
      row.errorCode = "PROVIDER_NOT_CONNECTED";
      row.errorMessage = "No plagiarism provider is connected.";
      await row.save();
      return res.status(503).json({
        success: false,
        code: "PROVIDER_NOT_CONNECTED",
        message: "No plagiarism provider is connected.",
        check: plagiarismProvider.toPublicCheck(row),
      });
    }

    if (!row.providerSubmissionId) {
      return res.status(400).json({
        success: false,
        code: "MISSING_PROVIDER_SUBMISSION",
        message: "This check has no provider submission id to refresh.",
        check: plagiarismProvider.toPublicCheck(row),
      });
    }

    try {
      const statusPayload = await plagiarismProvider.getSubmissionStatus(
        row.providerSubmissionId
      );
      if (statusPayload?.status) row.status = statusPayload.status;
      if (
        statusPayload?.similarityPercent !== undefined &&
        statusPayload?.similarityPercent !== null &&
        row.status === plagiarismProvider.STATUSES.COMPLETED
      ) {
        row.similarityPercent = Number(statusPayload.similarityPercent);
      }
      // Never wipe durable Mongo sources/passages with empty in-memory cache misses.
      if (
        Array.isArray(statusPayload?.matchedSources) &&
        statusPayload.matchedSources.length > 0
      ) {
        row.matchedSources = statusPayload.matchedSources;
      }
      if (
        Array.isArray(statusPayload?.highlightedPassages) &&
        statusPayload.highlightedPassages.length > 0
      ) {
        row.highlightedPassages = statusPayload.highlightedPassages;
      }
      if (
        statusPayload?.providerMeta &&
        typeof statusPayload.providerMeta === "object" &&
        Object.keys(statusPayload.providerMeta).length > 0
      ) {
        row.providerMeta = {
          ...(row.providerMeta && typeof row.providerMeta === "object"
            ? row.providerMeta
            : {}),
          ...statusPayload.providerMeta,
        };
      }
      if (statusPayload?.providerReportId) {
        row.providerReportId = statusPayload.providerReportId;
        row.reportAvailable = true;
      }
      if (row.status === plagiarismProvider.STATUSES.COMPLETED) {
        row.completedAt = new Date();
        row.errorCode = "";
        row.errorMessage = "";
      }
      await row.save();
      return res.json({
        success: true,
        check: plagiarismProvider.toPublicCheck(row),
      });
    } catch (providerError) {
      const mapped = publicProviderError(providerError);
      return res.status(mapped.status).json({
        ...mapped.body,
        check: plagiarismProvider.toPublicCheck(row),
      });
    }
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to refresh similarity check.",
      error: error.message,
    });
  }
};

/**
 * Detailed plagiarism report for Teacher UI.
 * Durable Mongo matchedSources / highlightedPassages / reportEvidence are the
 * source of truth. In-memory Sapling cache is optional enrichment only.
 * Never invents web matches or peer-comparison scores.
 * Never returns cache-expired errors when persisted data exists.
 */
exports.getReport = async (req, res) => {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_CHECK_ID",
        message: "Invalid check id.",
      });
    }

    // Ownership-scoped lookup — never leak another teacher's report.
    const row = await SimilarityCheck.findOne({
      _id: req.params.id,
      ...ownershipFilter(req.user),
    });

    if (!row) {
      return res.status(404).json({
        success: false,
        code: "CHECK_NOT_FOUND",
        message: "Similarity check not found.",
      });
    }

    if (row.status !== plagiarismProvider.STATUSES.COMPLETED) {
      return res.status(404).json({
        success: false,
        code: "REPORT_NOT_AVAILABLE",
        message: "No provider report is available for this check yet.",
      });
    }

    let evidence = asEvidenceObject(row.reportEvidence);
    let fromCache = false;

    if (!evidence && row.providerReportId && plagiarismProvider.isConfigured()) {
      try {
        const cached = await plagiarismProvider.getReport(row.providerReportId);
        if (cached && typeof cached === "object") {
          evidence = asEvidenceObject(cached);
          fromCache = Boolean(evidence);
          if (evidence) {
            row.reportEvidence = cached;
            await row.save();
          }
        }
      } catch (_) {
        // Never forward REPORT_EXPIRED / cache errors for durable reports.
      }
    }

    const hasDurableEvidence =
      (row.similarityPercent != null &&
        Number.isFinite(Number(row.similarityPercent))) ||
      (Array.isArray(row.matchedSources) && row.matchedSources.length > 0) ||
      (Array.isArray(row.highlightedPassages) &&
        row.highlightedPassages.length > 0) ||
      Boolean(evidence) ||
      Boolean(row.reportAvailable);

    if (!hasDurableEvidence) {
      return res.status(404).json({
        success: false,
        code: "REPORT_NOT_AVAILABLE",
        message: "No provider report is available for this check yet.",
      });
    }

    const context = await loadOwnedSubmissionContext(row, req.user);
    const detailed = buildPlagiarismDetailedReport({
      row,
      evidence: evidence || {},
      context,
      fromCache,
    });

    return res.json({
      success: true,
      checkId: row._id,
      report: detailed,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to load provider report.",
      error: error.message,
    });
  }
};

/**
 * GET /api/plagiarism/checks/:id/original-report
 * Teacher-owned bootstrap for the in-app Sapling plagiarism frame (when URL exists).
 * Never invents URLs; never logs report URL, HTML, tokens, or student text.
 */
exports.getOriginalReportHtml = async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!isObjectId(id)) {
      return res.status(400).json({ success: false, message: "Invalid check id." });
    }

    const row = await loadOwnedCompletedPlagiarismCheck(req.user, id);
    if (!row) {
      return res.status(404).json({
        success: false,
        code: "CHECK_NOT_FOUND",
        message: "Similarity check not found.",
      });
    }

    if (row.status !== plagiarismProvider.STATUSES.COMPLETED) {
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
      framePath: `/plagiarism/checks/${row._id}/original-report/frame`,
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
      message: "Unable to load the hosted plagiarism report.",
    });
  }
};

/**
 * GET /api/plagiarism/checks/:id/original-report/frame?embed=...
 * Returns genuine Sapling report HTML as a document for iframe src.
 * Auth via short-lived embed token (iframe cannot send Bearer).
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

    const row = await loadOwnedCompletedPlagiarismCheck(user, id);
    if (!row || row.status !== plagiarismProvider.STATUSES.COMPLETED) {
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
    return res.status(200).send(fetched.html);
  } catch (_error) {
    return res
      .status(500)
      .type("text/plain")
      .send("Unable to load the hosted plagiarism report.");
  }
};

/**
 * Legacy POST /check — redirected to provider architecture.
 * Does NOT run local Jaccard or return fabricated similarity percentages.
 */
exports.check = async (req, res) => {
  req.body = {
    submissionIds: req.body?.submissionIds,
    assignmentId: req.body?.assignmentId,
    mode: req.body?.mode || plagiarismProvider.MODES.EXTERNAL_SOURCES,
  };
  return exports.createChecks(req, res);
};
