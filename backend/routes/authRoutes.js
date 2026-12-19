const express = require("express");
const router = express.Router();

const authController = require("../controllers/authController");
const googleOAuthController = require("../controllers/googleOAuthController");
const passwordResetController = require("../controllers/passwordResetController");
const { protect, authorize } = require("../middleware/authMiddleware");
const {
  normalizeRole,
  isPublicAdminBootstrapAllowed,
} = require("../utils/authPassword");

/**
 * Student/teacher signup: admin JWT required.
 * Admin signup: always requires an authenticated admin.
 * Public first-admin bootstrap is disabled pending an approved setup decision.
 */
async function gateSignup(req, res, next) {
  const role = normalizeRole(req.body?.role);

  if (role === "student" || role === "teacher") {
    return protect(req, res, () => authorize("admin")(req, res, next));
  }

  if (role === "admin") {
    if (!isPublicAdminBootstrapAllowed()) {
      // Existing admins may create additional admins with a valid admin JWT.
      return protect(req, res, () => authorize("admin")(req, res, next));
    }
    return next();
  }

  return res.status(400).json({ message: "Invalid role selected" });
}

router.post("/signup", gateSignup, (req, res) => authController.registerUser(req, res));
/** Public Teacher/Student registration requests (pending Admin approval). Never issues JWT. */
router.post("/register-request", (req, res) =>
  authController.requestPublicSignup(req, res)
);
/** Rejected Teacher/Student reapplication — reuses the existing User document. */
router.post("/reapply", (req, res) =>
  authController.reapplyPublicSignup(req, res)
);
router.post("/verify-email", (req, res) => authController.verifyEmail(req, res));
router.get("/verify-email", (req, res) => authController.verifyEmail(req, res));
router.post("/resend-verification", (req, res) =>
  authController.resendVerificationEmail(req, res)
);
router.post("/login", (req, res) => authController.loginUser(req, res));

/** Google OAuth (Authorization Code + PKCE). Secret stays server-side. */
router.get("/oauth/google/status", (req, res) =>
  googleOAuthController.googleOAuthStatus(req, res)
);
router.get("/oauth/google/start", (req, res) =>
  googleOAuthController.startGoogleOAuth(req, res)
);
router.get("/oauth/google/callback", (req, res) =>
  googleOAuthController.handleGoogleCallback(req, res)
);
router.post("/oauth/google/handoff", (req, res) =>
  googleOAuthController.finalizeGoogleHandoff(req, res)
);
/** Authenticated Google account linking (Student/Teacher only). */
router.get(
  "/oauth/google/link/status",
  protect,
  authorize("student", "teacher"),
  (req, res) => googleOAuthController.getGoogleLinkStatus(req, res)
);
router.post(
  "/oauth/google/link/prepare",
  protect,
  authorize("student", "teacher"),
  (req, res) => googleOAuthController.prepareGoogleLink(req, res)
);
router.get("/oauth/google/link/start", (req, res) =>
  googleOAuthController.startGoogleLink(req, res)
);

/**
 * Legacy insecure reset (email + newPassword) remains permanently disabled.
 * Use the tokenized email recovery endpoints below instead.
 */
router.post("/reset-password", (_req, res) => {
  return res.status(503).json({
    message:
      "Password recovery is temporarily unavailable. Contact an administrator for assistance.",
    code: "PASSWORD_RESET_DISABLED",
  });
});

/** Secure email-based recovery (Admin / Teacher / Student). */
router.post("/password-reset/request", (req, res) =>
  passwordResetController.requestReset(req, res)
);
router.post("/password-reset/confirm", (req, res) =>
  passwordResetController.confirmReset(req, res)
);

module.exports = router;
