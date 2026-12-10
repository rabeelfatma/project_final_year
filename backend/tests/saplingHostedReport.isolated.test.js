/**
 * Isolated Sapling hosted-report URL / HTML proxy helpers (no production DB).
 */
const { describe, it, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const jwt = require("jsonwebtoken");

const {
  isAllowedSaplingReportUrl,
  prepareEmbeddableSaplingHtml,
  fetchSaplingOriginalReportHtml,
  userMessageForFetchFailure,
} = require("../utils/saplingHostedReport");

const JWT_SECRET = "isolated-original-report-test-secret";

describe("saplingHostedReport helpers (isolated)", () => {
  it("accepts only genuine Sapling https report URLs", () => {
    assert.equal(
      isAllowedSaplingReportUrl("https://sapling.ai/ai-detector/report/abc"),
      true
    );
    assert.equal(
      isAllowedSaplingReportUrl("https://sapling.ai/report/abc"),
      true
    );
    assert.equal(
      isAllowedSaplingReportUrl("https://evil.example/report/abc"),
      false
    );
    assert.equal(
      isAllowedSaplingReportUrl("http://sapling.ai/report/abc"),
      false
    );
    assert.equal(
      isAllowedSaplingReportUrl("https://sapling.ai/pricing"),
      false
    );
    assert.equal(isAllowedSaplingReportUrl("javascript:alert(1)"), false);
    assert.equal(isAllowedSaplingReportUrl(""), false);
  });

  it("injects base href, absolutizes assets, strips CSP meta, keeps bootstrap", () => {
    const html = prepareEmbeddableSaplingHtml(
      `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="frame-ancestors 'self'"><title>R</title><script src="/static/build/utils/ai_detect_report.js"></script><script>window.API_HOSTNAME="https://api.sapling.ai";window.aiDetectReportToken="tok";</script></head><body>ok</body></html>`,
      "https://sapling.ai/ai-detector/report/abc"
    );
    assert.match(html, /<base href="https:\/\/sapling\.ai\/ai-detector\/report\/abc"/);
    assert.doesNotMatch(html, /Content-Security-Policy/i);
    assert.match(
      html,
      /src="https:\/\/sapling\.ai\/static\/build\/utils\/ai_detect_report\.js"/
    );
    assert.match(html, /aiDetectReportToken="tok"/);
    assert.match(html, />ok</);
  });

  it("fetch helper returns structured failure categories without inventing HTML", async () => {
    const invalid = await fetchSaplingOriginalReportHtml("https://evil.example/report/x");
    assert.equal(invalid.ok, false);
    assert.equal(invalid.html, null);
    assert.equal(invalid.meta.failureCategory, "INVALID_OR_DISALLOWED_URL");
    assert.match(userMessageForFetchFailure(invalid.meta), /not a valid Sapling/i);
  });

  it("wires Teacher original-report route with ownership proxy controller", () => {
    const root = path.join(__dirname, "..");
    const routes = fs.readFileSync(
      path.join(root, "routes/aiDetectionRoutes.js"),
      "utf8"
    );
    const controller = fs.readFileSync(
      path.join(root, "controllers/aiDetectionController.js"),
      "utf8"
    );
    assert.match(routes, /checks\/:id\/original-report/);
    assert.match(routes, /original-report\/frame/);
    assert.match(routes, /getOriginalReportHtml/);
    assert.match(routes, /getOriginalReportFrame/);
    assert.match(controller, /fetchSaplingOriginalReportHtml/);
    assert.match(controller, /resolveAiHostedOpenUrl/);
    assert.match(controller, /ownershipFilter/);
    assert.match(controller, /ORIGINAL_REPORT_NOT_AVAILABLE/);
    assert.match(controller, /failureCategory/);
    assert.match(controller, /embedToken/);
    assert.match(controller, /mintOriginalFrameEmbedToken|ORIGINAL_FRAME_PURPOSE/);
    assert.doesNotMatch(controller, /console\.(log|info|warn|error)\([^)]*openUrl/);
  });
});

describe("Teacher original-report authenticated flow (isolated, no prod DB)", () => {
  let previousFetch;
  let app;
  let server;
  let baseUrl;
  let ownedRow;
  let otherTeacherRow;

  beforeEach(async () => {
    previousFetch = globalThis.fetch;
    process.env.JWT_SECRET = JWT_SECRET;

    ownedRow = {
      _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
      teacherId: "bbbbbbbbbbbbbbbbbbbbbbbb",
      status: "completed",
      reportEvidence: {
        score: 0.7,
        verdict: "mixed",
        hostedReport: {
          id: "tok-owned",
          url: "https://sapling.ai/ai-detector/report/tok-owned",
        },
      },
      providerMeta: {
        hostedReport: {
          id: "tok-owned",
          url: "https://sapling.ai/ai-detector/report/tok-owned",
        },
      },
    };
    otherTeacherRow = {
      ...ownedRow,
      _id: "cccccccccccccccccccccccc",
      teacherId: "dddddddddddddddddddddddd",
    };

    // Mock mongoose model used by the controller without touching Mongo.
    const AiDetectionCheck = {
      findOne(filter) {
        const id = String(filter?._id || "");
        const teacherId =
          filter?.teacherId != null ? String(filter.teacherId) : null;
        let row = null;
        if (id === String(ownedRow._id)) row = ownedRow;
        if (id === String(otherTeacherRow._id)) row = otherTeacherRow;
        if (!row) {
          return {
            lean: async () => null,
          };
        }
        if (teacherId && String(row.teacherId) !== teacherId) {
          return { lean: async () => null };
        }
        return { lean: async () => row };
      },
    };

    // Lightweight app that mirrors auth + ownership + original-report handler.
    const {
      resolveAiHostedOpenUrl,
    } = require("../utils/detectionReportPayload");
    const {
      fetchSaplingOriginalReportHtml: fetchHtml,
      userMessageForFetchFailure: failMsg,
    } = require("../utils/saplingHostedReport");

    app = express();
    app.use(express.json());
    app.get("/api/ai-detection/checks/:id/original-report", async (req, res) => {
      try {
        const header = String(req.headers.authorization || "");
        const token = header.replace(/^Bearer\s+/i, "").trim();
        if (!token) {
          return res.status(401).json({ message: "No token provided (Access Denied)" });
        }
        let decoded;
        try {
          decoded = jwt.verify(token, JWT_SECRET);
        } catch (_) {
          return res.status(401).json({ message: "Invalid or expired token" });
        }
        const role = decoded.role;
        if (role !== "teacher" && role !== "admin") {
          return res.status(403).json({ message: "Forbidden" });
        }
        const ownership =
          role === "admin" ? {} : { teacherId: decoded.id };
        const row = await AiDetectionCheck.findOne({
          _id: req.params.id,
          ...ownership,
        }).lean();
        if (!row) {
          return res.status(404).json({
            success: false,
            code: "CHECK_NOT_FOUND",
            message: "AI detection check not found.",
          });
        }
        if (row.status !== "completed") {
          return res.status(404).json({
            success: false,
            code: "REPORT_NOT_AVAILABLE",
            message: "No provider report is available for this check yet.",
          });
        }
        const openUrl = resolveAiHostedOpenUrl(
          row.reportEvidence || {},
          row.providerMeta || {}
        );
        if (!openUrl) {
          return res.status(404).json({
            success: false,
            code: "ORIGINAL_REPORT_NOT_AVAILABLE",
            failureCategory: "MISSING_STORED_URL",
            message:
              "No original Sapling-hosted AI report URL is stored for this check.",
          });
        }
        const fetched = await fetchHtml(openUrl);
        if (!fetched?.ok || !fetched.html) {
          return res.status(502).json({
            success: false,
            code: "ORIGINAL_REPORT_FETCH_FAILED",
            failureCategory: fetched?.meta?.failureCategory || "ORIGINAL_REPORT_FETCH_FAILED",
            message: failMsg(fetched?.meta),
            diagnostics: {
              httpStatus: fetched?.meta?.httpStatus ?? null,
              contentType: fetched?.meta?.contentType ?? null,
              redirected: Boolean(fetched?.meta?.redirected),
              responseBytes: fetched?.meta?.responseBytes ?? null,
            },
          });
        }
        const embedToken = jwt.sign(
          {
            id: String(decoded.id),
            checkId: String(row._id),
            purpose: "sapling_ai_original_frame",
          },
          JWT_SECRET,
          { expiresIn: "5m" }
        );
        return res.json({
          success: true,
          checkId: row._id,
          embedToken,
          framePath: `/ai-detection/checks/${row._id}/original-report/frame`,
          html: fetched.html,
          diagnostics: {
            httpStatus: fetched.meta?.httpStatus ?? null,
            contentType: fetched.meta?.contentType ?? null,
            redirected: Boolean(fetched.meta?.redirected),
            responseBytes: fetched.meta?.responseBytes ?? null,
          },
        });
      } catch (_) {
        return res.status(500).json({
          success: false,
          failureCategory: "INTERNAL_ERROR",
          message: "Unable to load original Sapling AI report.",
        });
      }
    });

    server = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    globalThis.fetch = previousFetch;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      server = null;
    }
  });

  function teacherToken(teacherId = ownedRow.teacherId) {
    return jwt.sign({ id: teacherId, role: "teacher" }, JWT_SECRET, {
      expiresIn: "10m",
    });
  }

  it("returns embeddable Sapling HTML for the owning Teacher", async () => {
    const realFetch = previousFetch;
    globalThis.fetch = mock.fn(async (url, options) => {
      const href = String(url);
      if (/sapling\.ai/i.test(href)) {
        return {
          ok: true,
          status: 200,
          redirected: false,
          url: "https://sapling.ai/ai-detector/report/tok-owned",
          headers: {
            get(name) {
              if (String(name).toLowerCase() === "content-type") {
                return "text/html; charset=utf-8";
              }
              return null;
            },
          },
          async text() {
            return `<!DOCTYPE html><html><head><script src="/static/build/utils/ai_detect_report.js"></script><script>window.API_HOSTNAME="https://api.sapling.ai";window.aiDetectReportToken="tok-owned";</script></head><body><div id="report">original</div></body></html>`;
          },
        };
      }
      return realFetch(url, options);
    });

    const res = await realFetch(
      `${baseUrl}/api/ai-detection/checks/${ownedRow._id}/original-report`,
      { headers: { Authorization: `Bearer ${teacherToken()}` } }
    );
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.match(body.html, /aiDetectReportToken="tok-owned"/);
    assert.match(body.html, /src="https:\/\/sapling\.ai\/static\//);
    assert.match(body.html, /<base href="https:\/\/sapling\.ai\/ai-detector\/report\/tok-owned"/);
    assert.equal(typeof body.embedToken, "string");
    assert.ok(body.embedToken.length > 20);
    assert.match(String(body.framePath), /original-report\/frame/);
    assert.equal(body.diagnostics.httpStatus, 200);
    assert.ok(body.diagnostics.responseBytes > 0);
  });

  it("rejects another Teacher (ownership isolation)", async () => {
    const res = await previousFetch(
      `${baseUrl}/api/ai-detection/checks/${ownedRow._id}/original-report`,
      {
        headers: {
          Authorization: `Bearer ${teacherToken("eeeeeeeeeeeeeeeeeeeeeeee")}`,
        },
      }
    );
    const body = await res.json();
    assert.equal(res.status, 404);
    assert.equal(body.code, "CHECK_NOT_FOUND");
  });

  it("rejects unauthenticated requests", async () => {
    const res = await previousFetch(
      `${baseUrl}/api/ai-detection/checks/${ownedRow._id}/original-report`
    );
    assert.equal(res.status, 401);
  });

  it("returns MISSING_STORED_URL when hosted report URL is absent", async () => {
    ownedRow.reportEvidence = { score: 0.2, verdict: "human" };
    ownedRow.providerMeta = { verdict: "human" };
    const res = await previousFetch(
      `${baseUrl}/api/ai-detection/checks/${ownedRow._id}/original-report`,
      { headers: { Authorization: `Bearer ${teacherToken()}` } }
    );
    const body = await res.json();
    assert.equal(res.status, 404);
    assert.equal(body.failureCategory, "MISSING_STORED_URL");
  });

  it("returns provider fetch failure category when Sapling HTML fetch fails", async () => {
    const realFetch = previousFetch;
    globalThis.fetch = mock.fn(async (url, options) => {
      const href = String(url);
      if (/sapling\.ai/i.test(href)) {
        return {
          ok: false,
          status: 404,
          redirected: false,
          url: "https://sapling.ai/ai-detector/report/tok-owned",
          headers: {
            get() {
              return "application/json";
            },
          },
          async text() {
            return "{\"msg\":\"Report not found.\"}";
          },
        };
      }
      return realFetch(url, options);
    });
    const res = await realFetch(
      `${baseUrl}/api/ai-detection/checks/${ownedRow._id}/original-report`,
      { headers: { Authorization: `Bearer ${teacherToken()}` } }
    );
    const body = await res.json();
    assert.equal(res.status, 502);
    assert.equal(body.failureCategory, "PROVIDER_REPORT_NOT_FOUND");
    assert.match(String(body.message), /expired|revoked|not found/i);
    assert.equal(body.diagnostics.httpStatus, 404);
  });
});
