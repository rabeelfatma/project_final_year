const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const connectDB = require("./config/db");

// Import route files
const authRoutes = require("./routes/authRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const adminRoutes = require("./routes/adminRoutes");
const teacherRoutes = require("./routes/teacherRoutes");
const studentRoutes = require("./routes/studentRoutes");
const evaluationRoutes = require("./routes/evaluationRoutes");
const evaluationHistoryRoutes = require("./routes/evaluationHistoryRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const plagiarismRoutes = require("./routes/plagiarismRoutes");
const aiDetectionRoutes = require("./routes/aiDetectionRoutes");
const detectionRoutes = require("./routes/detectionRoutes");
const userRoutes = require("./routes/userRoutes");
const messageRoutes = require("./routes/messageRoutes");
const fileRoutes = require("./routes/fileRoutes");
const aiRoutes = require("./routes/aiRoutes");
const aiChatRoutes = require("./routes/aiChatRoutes");
const cronRoutes = require("./routes/cronRoutes");

const app = express();

const isVercel = process.env.VERCEL === "1";

/* ===============================
    Global Middleware
================================= */
// Vercel sits behind a reverse proxy. Required so req.ip is the client hop
// Express trusts — password-reset rate limits must not read raw XFF.
app.set("trust proxy", 1);

// Exact production frontend origin is always allowed. CLIENT_ORIGIN /
// FRONTEND_URL may add more. Non-production also allows loopback and
// private-LAN origins. No production wildcard and no Host-header trust.
const { buildCorsOptions } = require("./utils/corsOrigins");

app.use(cors(buildCorsOptions()));

// Vercel request body limit is ~4.5MB on Hobby; local runs keep 100mb.
const bodyLimit = isVercel ? "4.5mb" : "100mb";
app.use(express.json({ limit: bodyLimit }));
app.use(express.urlencoded({ limit: bodyLimit, extended: true }));

/* ===============================
    MongoDB
    - Local: connect at boot (process.exit on failure, unchanged).
    - Vercel: await on API/upload requests; never process.exit.
================================= */
if (!isVercel) {
  connectDB();
}

app.use(async (req, res, next) => {
  const p = req.path || "";
  if (p === "/health" || p === "/api/health") return next();
  if (!p.startsWith("/api") && !p.startsWith("/uploads")) return next();
  try {
    await connectDB();
    return next();
  } catch (error) {
    console.error("MongoDB unavailable for request:", error.message);
    return res.status(503).json({
      message: "Database unavailable. Check MONGO_URI and Atlas network access.",
    });
  }
});

/* ===============================
    Upload storage (not publicly browsable for academic files)
================================= */
const {
  getUploadsRoot,
  ensureUploadSubdirs,
  configureUploadStatic,
} = require("./utils/uploadsPath");

let uploadsPath = getUploadsRoot();
try {
  uploadsPath = ensureUploadSubdirs();
} catch (error) {
  console.log("⚠️ Notice: Skipping local folder creation on read-only file system:", error.message);
}

const setCustomHeaders = (res, filePath) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Cross-Origin-Resource-Policy", "cross-origin");

  const ext = path.extname(filePath).toLowerCase();
  const allExtensions = [
    ".pdf", ".docx", ".doc", ".txt", ".md", ".html",
    ".py", ".js", ".cpp", ".c", ".java", ".php", ".cs", ".swift", ".go", ".sql",
    ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif",
    ".mp4", ".mov", ".avi", ".wmv", ".mpeg",
    ".mp3", ".wav", ".aac", ".flac"
  ];

  if (allExtensions.includes(ext)) {
    const inlineExtensions = [
      ".png", ".jpg", ".jpeg", ".webp", ".gif", ".heic", ".heif",
      ".mp3", ".wav", ".aac", ".flac", ".ogg", ".mp4", ".webm", ".mov"
    ];
    res.set(
      "Content-Disposition",
      `${inlineExtensions.includes(ext) ? "inline" : "attachment"}; filename="${path.basename(filePath)}"`
    );
  }
};

// Profile avatars only via static URL (img tags). Assignments/submissions/messages
// require authenticated /api/files/* routes — guessing /uploads/... no longer works.
configureUploadStatic(app, { setHeaders: setCustomHeaders });

/* ===============================
    Health (before SPA static fallback)
================================= */
function sendHealth(_req, res) {
  res.status(200).json({
    status: "ok",
    service: "QuickCheck Hub",
    mode: "full",
  });
}
app.get("/api/health", sendHealth);
app.get("/health", sendHealth);

// Intentional API root — not an SPA. Safe public status only (no secrets/env/DB).
app.get("/", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "QuickCheck Hub",
    message: "QuickCheck Hub API is running. Use /api/health for health checks.",
    health: "/api/health",
  });
});

/* ===============================
    API Routes
================================= */
app.use("/api/auth", authRoutes);
app.use("/api/user", userRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/teacher", teacherRoutes);
app.use("/api/student", studentRoutes);
app.use("/api/evaluation", evaluationRoutes);
app.use("/api/evaluation-history", evaluationHistoryRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/plagiarism", plagiarismRoutes);
app.use("/api/ai-detection", aiDetectionRoutes);
app.use("/api/detection", detectionRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/files", fileRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/ai-chats", aiChatRoutes);
app.use("/api/cron", cronRoutes);

/* ===============================
    Same-origin SPA (Vite production build)
================================= */
const frontendDist = path.join(__dirname, "..", "frontend", "dist");
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.path.startsWith("/api") || req.path.startsWith("/uploads")) return next();
    return res.sendFile(path.join(frontendDist, "index.html"));
  });
}

/* ===============================
    Safe API error handler (after routes)
================================= */
app.use((err, req, res, next) => {
  if (err && err.code === "R2_NOT_CONFIGURED") {
    return res.status(503).json({
      message:
        err.message ||
        "Cloudflare R2 is required on Vercel but is not configured.",
    });
  }
  return next(err);
});

/* ===============================
    Listen (local). Skip on Vercel serverless.
================================= */
const PORT = process.env.PORT || 5000;
const shouldListen = process.env.VERCEL !== "1";

if (shouldListen) {
  app.listen(PORT, () => {
    console.log(`✅ Server running on port ${PORT}`);
    console.log(`📂 Upload storage root: ${uploadsPath}`);
    console.log("🔒 Academic uploads require authenticated /api/files routes.");
    if (fs.existsSync(frontendDist)) {
      console.log(`🌐 Serving frontend build from: ${frontendDist}`);
    }
    // Provider boot status — never log SAPLING_API_KEY or other secrets.
    try {
      const aiDetectionProvider = require("./services/aiDetectionProvider");
      const plagiarismProvider = require("./services/plagiarismProvider");
      const aiState = aiDetectionProvider.getConnectionState();
      const plagState = plagiarismProvider.getConnectionState();
      const aiRegistered = Object.keys(aiDetectionProvider.adapters || {});
      const plagRegistered = Object.keys(plagiarismProvider.adapters || {});
      console.log(
        `🔎 AI detection: provider=${aiState.provider || "none"} connected=${Boolean(aiState.connected)} registered=[${aiRegistered.join(",")}]`
      );
      console.log(
        `🔎 Plagiarism: provider=${plagState.provider || "none"} connected=${Boolean(plagState.connected)} registered=[${plagRegistered.join(",")}]`
      );
    } catch (providerBootError) {
      console.warn(
        "⚠️  Unable to read AI/plagiarism provider boot status:",
        providerBootError?.message || providerBootError
      );
    }
    // Email transport: names only — never log secret values (SMTP_PASS / API keys).
    try {
      const { getEmailConfig } = require("./services/transactionalEmail");
      const { getSmtpConfig } = require("./services/smtpTransport");
      const emailCfg = getEmailConfig();
      if (!emailCfg.configured) {
        const smtp = getSmtpConfig();
        const missing = [];
        if (!smtp.host) missing.push("SMTP_HOST");
        if (!smtp.user) missing.push("SMTP_USER");
        if (!smtp.pass) missing.push("SMTP_PASS");
        if (!smtp.fromEmail) missing.push("SMTP_FROM");
        if (!emailCfg.apiKey) missing.push("RESEND_API_KEY");
        if (!String(process.env.PASSWORD_RESET_FROM_EMAIL || "").trim()) {
          missing.push("PASSWORD_RESET_FROM_EMAIL");
        }
        if (!emailCfg.publicAppUrl) {
          missing.push("PUBLIC_APP_URL (or FRONTEND_URL / CLIENT_ORIGIN)");
        }
        if (!emailCfg.publicApiUrl) {
          missing.push("PUBLIC_API_URL (or API_PUBLIC_URL)");
        }
        console.warn(
          `⚠️  Transactional email not configured (missing: ${missing.join(", ")}). Set SMTP_* for Gmail or Resend fallback. Public signup and password reset return 503 EMAIL_NOT_CONFIGURED until set.`
        );
      } else if (emailCfg.transport === "smtp") {
        console.log("✉️  Transactional email transport: SMTP");
      } else if (emailCfg.transport === "resend") {
        console.log("✉️  Transactional email transport: Resend (SMTP not configured)");
      }
    } catch (_) {
      /* ignore — email module optional at boot */
    }
  });
}

module.exports = app;
