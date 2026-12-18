/**
 * Authorized download of AI / plagiarism report PDFs.
 * GET /api/detection/:id/report/download?type=ai|plagiarism
 *
 * Teacher: must own the check / assignment.
 * Student: own result only, and only when the matching share flag is true.
 * Never exposes provider API keys. Streams provider PDF when a persisted
 * HTTPS pdf/export URL exists; otherwise generates a PDF from stored results.
 */
const mongoose = require("mongoose");
const https = require("https");
const http = require("http");
const { URL } = require("url");
const AiDetectionCheck = require("../models/AiDetectionCheck");
const SimilarityCheck = require("../models/SimilarityCheck");
const Submission = require("../models/Submission");
const Assignment = require("../models/Assignment");
const {
  asEvidenceObject,
  buildAiDetailedReport,
  buildPlagiarismDetailedReport,
  resolveAiHostedOpenUrl,
  resolvePlagiarismHostedOpenUrl,
} = require("../utils/detectionReportPayload");
const { buildDetectionReportPdf } = require("../utils/simpleReportPdf");

function isObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ""));
}

function normalizeType(value) {
  const raw = String(value || "")
    .trim()
    .toLowerCase();
  if (raw === "ai" || raw === "ai_detection") return "ai";
  if (raw === "plagiarism" || raw === "plagiarism_check") return "plagiarism";
  return null;
}

function roleOf(user) {
  return String(user?.role || "")
    .trim()
    .toLowerCase();
}

function pickHttpsPdfUrl(evidence, meta) {
  const candidates = [
    evidence?.pdf_url,
    evidence?.pdfUrl,
    evidence?.download_url,
    evidence?.downloadUrl,
    evidence?.export_url,
    evidence?.exportUrl,
    evidence?.report?.pdf_url,
    evidence?.report?.pdfUrl,
    evidence?.hostedReport?.pdfUrl,
    evidence?.hostedReport?.pdf_url,
    meta?.pdfUrl,
    meta?.pdf_url,
    meta?.downloadUrl,
    meta?.hostedReport?.pdfUrl,
    meta?.hostedReport?.pdf_url,
  ];
  for (const value of candidates) {
    const url = String(value || "").trim();
    if (/^https:\/\//i.test(url)) return url;
  }
  return "";
}

function fetchRemoteBuffer(remoteUrl, redirectLeft = 3) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(remoteUrl);
    } catch (err) {
      reject(err);
      return;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      reject(new Error("Unsupported URL protocol."));
      return;
    }
    const lib = parsed.protocol === "https:" ? https : http;
    const req = lib.get(
      remoteUrl,
      {
        headers: { Accept: "application/pdf,*/*" },
        timeout: 20000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (
          status >= 300 &&
          status < 400 &&
          res.headers.location &&
          redirectLeft > 0
        ) {
          const next = new URL(res.headers.location, remoteUrl).toString();
          res.resume();
          fetchRemoteBuffer(next, redirectLeft - 1).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`Upstream PDF fetch failed (${status}).`));
          return;
        }
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => resolve(Buffer.concat(chunks)));
        res.on("error", reject);
      }
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Upstream PDF fetch timed out."));
    });
  });
}

async function loadAssignmentTitle(assignmentId) {
  if (!assignmentId) return "";
  const row = await Assignment.findById(assignmentId).select("title").lean();
  return row?.title ? String(row.title) : "";
}

async function loadStudentContext(studentId) {
  if (!studentId) return null;
  const User = require("../models/User");
  const user = await User.findById(studentId)
    .select("name email registrationNumber")
    .lean();
  if (!user) return null;
  return {
    name: user.name || "",
    email: user.email || "",
    registrationNumber: user.registrationNumber || "",
  };
}

async function authorizeAndLoad(req, type) {
  const id = String(req.params.id || "").trim();
  if (!isObjectId(id)) {
    return { ok: false, status: 400, message: "Invalid report id." };
  }

  const role = roleOf(req.user);
  const Model = type === "ai" ? AiDetectionCheck : SimilarityCheck;
  const row = await Model.findById(id).lean();
  if (!row || String(row.status || "").toLowerCase() !== "completed") {
    return {
      ok: false,
      status: 404,
      message: "No completed report is available for this id.",
    };
  }

  if (role === "teacher" || role === "admin") {
    const teacherId = String(req.user._id);
    const ownsCheck =
      String(row.teacherId || "") === teacherId ||
      String(row.createdBy || "") === teacherId;
    if (!ownsCheck && role === "teacher") {
      // Fallback: assignment ownership.
      if (row.assignment) {
        const assignment = await Assignment.findById(row.assignment)
          .select("teacher")
          .lean();
        if (
          !assignment ||
          String(assignment.teacher || "") !== teacherId
        ) {
          return {
            ok: false,
            status: 403,
            message: "You do not have permission to download this report.",
          };
        }
      } else {
        return {
          ok: false,
          status: 403,
          message: "You do not have permission to download this report.",
        };
      }
    }
    return { ok: true, row, role };
  }

  if (role === "student") {
    const studentId = String(req.user._id);
    if (String(row.studentId || "") !== studentId) {
      return {
        ok: false,
        status: 403,
        message: "You do not have permission to download this report.",
      };
    }
    const submissionId = row.submission;
    if (!submissionId) {
      return {
        ok: false,
        status: 403,
        message: "You do not have permission to download this report.",
      };
    }
    const submission = await Submission.findOne({
      _id: submissionId,
      student: studentId,
    })
      .select("aiReportShared plagiarismReportShared")
      .lean();
    if (!submission) {
      return {
        ok: false,
        status: 403,
        message: "You do not have permission to download this report.",
      };
    }
    const shared =
      type === "ai"
        ? submission.aiReportShared === true
        : submission.plagiarismReportShared === true;
    if (!shared) {
      return {
        ok: false,
        status: 403,
        message: "This report has not been shared with you.",
      };
    }
    return { ok: true, row, role };
  }

  return {
    ok: false,
    status: 403,
    message: "You do not have permission to download this report.",
  };
}

async function buildReportDto(row, type) {
  const evidence = asEvidenceObject(row.reportEvidence) || {};
  const meta =
    row.providerMeta && typeof row.providerMeta === "object"
      ? row.providerMeta
      : {};
  const assignmentTitle = await loadAssignmentTitle(row.assignment);
  const student = await loadStudentContext(row.studentId);
  const context = {
    assignmentTitle,
    student,
    submissionText: "",
    originalFileName: "",
  };
  if (type === "ai") {
    return {
      report: buildAiDetailedReport({
        row,
        evidence,
        context,
        fromCache: false,
      }),
      evidence,
      meta,
      openUrl: resolveAiHostedOpenUrl(evidence, meta),
    };
  }
  return {
    report: buildPlagiarismDetailedReport({
      row,
      evidence,
      context,
      fromCache: false,
    }),
    evidence,
    meta,
    openUrl: resolvePlagiarismHostedOpenUrl(evidence, meta),
  };
}

exports.downloadReport = async (req, res) => {
  try {
    const type = normalizeType(req.query.type);
    if (!type) {
      return res.status(400).json({
        success: false,
        message: "Query type must be ai or plagiarism.",
      });
    }

    const access = await authorizeAndLoad(req, type);
    if (!access.ok) {
      return res.status(access.status).json({
        success: false,
        message: access.message,
      });
    }

    const { report, evidence, meta } = await buildReportDto(access.row, type);
    const pdfUrl = pickHttpsPdfUrl(evidence, meta);

    if (pdfUrl) {
      try {
        const remote = await fetchRemoteBuffer(pdfUrl);
        const built = buildDetectionReportPdf(report, type);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${built.filename}"`
        );
        res.setHeader("Cache-Control", "no-store");
        return res.status(200).send(remote);
      } catch (_err) {
        // Fall through to generated PDF.
      }
    }

    const built = buildDetectionReportPdf(report, type);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${built.filename}"`
    );
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(built.buffer);
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error?.message || "Unable to download report.",
    });
  }
};
