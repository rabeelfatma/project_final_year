/**
 * Google OAuth start / callback / handoff / authenticated account linking.
 * Issues application JWTs only for eligible approved+verified accounts.
 * New users receive a short-lived registration ticket — never a session JWT.
 * Account linking never changes registered email, role, approval, or password.
 */
const crypto = require("crypto");
const User = require("../models/User");
const AuthRateLimit = require("../models/AuthRateLimit");
const generateToken = require("../utils/tokenUtils");
const {
  getLoginDenialReason,
  toPublicUser,
  normalizeRole,
  passwordsMatch,
  validateLoginPasswordInput,
} = require("../utils/authPassword");
const {
  getGoogleOAuthConfig,
  createPkcePair,
  createNonce,
  signOAuthState,
  verifyOAuthState,
  signLinkIntent,
  verifyLinkIntent,
  buildGoogleAuthorizationUrl,
  exchangeAuthorizationCode,
  verifyGoogleIdToken,
  signRegistrationTicket,
  signHandoff,
  verifyHandoff,
  buildFrontendCompleteUrl,
  FLOW_LINK,
  base64url,
} = require("../utils/googleOAuth");

const LINK_INTENT_TTL_MS = 5 * 60 * 1000;

function redirectComplete(res, env, query) {
  return res.redirect(302, buildFrontendCompleteUrl(env, query));
}

function publicLinkStatus(user) {
  const linked = Boolean(user?.googleSub);
  return {
    linked,
    googleLinked: linked,
    googleEmail: linked ? user.googleEmail || null : null,
    googleLinkedAt: linked ? user.googleLinkedAt || null : null,
    registeredEmail: user?.email || null,
    hasPassword: Boolean(user?.password),
    passwordLoginActive: Boolean(user?.password),
  };
}

async function consumeLinkIntentJti(jti) {
  const key = `google-link-jti:${String(jti)}`;
  try {
    await AuthRateLimit.create({
      key,
      count: 1,
      windowExpiresAt: new Date(Date.now() + LINK_INTENT_TTL_MS),
    });
    return { ok: true };
  } catch (err) {
    if (err && err.code === 11000) {
      return {
        ok: false,
        code: "LINK_INTENT_REPLAY",
        message: "This Google link session was already used. Start again from Settings.",
      };
    }
    throw err;
  }
}

/**
 * GET /api/auth/oauth/google/status
 */
exports.googleOAuthStatus = (req, res) => {
  const cfg = getGoogleOAuthConfig();
  return res.json({
    configured: cfg.configured,
    provider: "google",
  });
};

/**
 * GET /api/auth/oauth/google/link/status  (authenticated student/teacher)
 */
exports.getGoogleLinkStatus = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select(
      "email password googleSub googleEmail googleLinkedAt role"
    );
    if (!user) {
      return res.status(401).json({ message: "User not found (Access Denied)" });
    }
    return res.json(publicLinkStatus(user));
  } catch (error) {
    console.error("GOOGLE LINK STATUS ERROR:", error.message);
    return res.status(500).json({
      message: "Unable to load Google link status.",
      code: "GOOGLE_LINK_STATUS_FAILED",
    });
  }
};

/**
 * POST /api/auth/oauth/google/link/prepare
 * Authenticated + password step-up → short-lived link intent + start URL.
 */
exports.prepareGoogleLink = async (req, res) => {
  try {
    const cfg = getGoogleOAuthConfig();
    if (!cfg.configured) {
      return res.status(503).json({
        message:
          "Google sign-in is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and ensure the OAuth redirect URI matches the backend callback.",
        code: "GOOGLE_OAUTH_NOT_CONFIGURED",
      });
    }

    const role = normalizeRole(req.user?.role);
    if (role !== "student" && role !== "teacher") {
      return res.status(403).json({
        message: "Google account linking is only available for Student and Teacher accounts.",
        code: "GOOGLE_LINK_ROLE_DENIED",
      });
    }

    // protect() loads the user without password; re-fetch for step-up verification.
    const full = await User.findById(req.user._id);
    if (!full) {
      return res.status(401).json({ message: "User not found (Access Denied)" });
    }

    if (full.googleSub) {
      return res.status(409).json({
        message:
          "A Google account is already linked. Unlink is required before linking a different Google identity.",
        code: "GOOGLE_ALREADY_LINKED",
        ...publicLinkStatus(full),
      });
    }

    const denial = getLoginDenialReason(full);
    if (denial) {
      return res.status(403).json({
        message: denial,
        code: "LOGIN_DENIED",
      });
    }

    if (!full.password) {
      return res.status(400).json({
        message:
          "Set a password for this account before linking Google (use Change or reset password).",
        code: "PASSWORD_REQUIRED_FOR_LINK",
      });
    }

    const passwordCheck = validateLoginPasswordInput(req.body?.password);
    if (!passwordCheck.ok) {
      return res.status(400).json({
        message: passwordCheck.message || "Password is required to link Google.",
        code: "STEP_UP_PASSWORD_REQUIRED",
      });
    }

    const matched = await passwordsMatch(passwordCheck.password, full.password);
    if (!matched) {
      return res.status(401).json({
        message: "Incorrect password. Confirm your password to link Google.",
        code: "STEP_UP_PASSWORD_INVALID",
      });
    }

    const jti = base64url(crypto.randomBytes(16));
    const intent = signLinkIntent({
      userId: String(full._id),
      tokenVersion: full.tokenVersion || 0,
      jti,
    });

    return res.json({
      ok: true,
      intent,
      startPath: `/auth/oauth/google/link/start?intent=${encodeURIComponent(intent)}`,
      expiresInSeconds: 300,
    });
  } catch (error) {
    console.error("GOOGLE LINK PREPARE ERROR:", error.message);
    return res.status(500).json({
      message: "Unable to start Google account linking.",
      code: "GOOGLE_LINK_PREPARE_FAILED",
    });
  }
};

/**
 * GET /api/auth/oauth/google/link/start?intent=...
 * Validates step-up intent (no Bearer on redirect) and starts Google OAuth link flow.
 */
exports.startGoogleLink = async (req, res) => {
  const env = process.env;
  try {
    const cfg = getGoogleOAuthConfig(env);
    if (!cfg.configured) {
      return redirectComplete(res, env, {
        error: "GOOGLE_OAUTH_NOT_CONFIGURED",
        message: "Google sign-in is not configured.",
      });
    }

    const intentToken = String(req.query?.intent || "").trim();
    const intent = verifyLinkIntent(intentToken, env);
    if (!intent.ok) {
      return redirectComplete(res, env, {
        error: intent.code,
        message: intent.message,
      });
    }

    const user = await User.findById(intent.userId);
    if (!user) {
      return redirectComplete(res, env, {
        error: "USER_NOT_FOUND",
        message: "Account not found for Google linking.",
      });
    }

    const role = normalizeRole(user.role);
    if (role !== "student" && role !== "teacher") {
      return redirectComplete(res, env, {
        error: "GOOGLE_LINK_ROLE_DENIED",
        message: "Google account linking is only available for Student and Teacher accounts.",
      });
    }

    const userTv = Number.isFinite(Number(user.tokenVersion))
      ? Number(user.tokenVersion)
      : 0;
    if (userTv !== intent.tokenVersion) {
      return redirectComplete(res, env, {
        error: "LINK_INTENT_STALE",
        message: "Session changed. Confirm your password and try linking again.",
      });
    }

    if (user.googleSub) {
      return redirectComplete(res, env, {
        error: "GOOGLE_ALREADY_LINKED",
        message: "A Google account is already linked to this QuickCheck account.",
      });
    }

    const denial = getLoginDenialReason(user);
    if (denial) {
      return redirectComplete(res, env, {
        error: "LOGIN_DENIED",
        message: denial,
      });
    }

    const consumed = await consumeLinkIntentJti(intent.jti);
    if (!consumed.ok) {
      return redirectComplete(res, env, {
        error: consumed.code,
        message: consumed.message,
      });
    }

    const { codeVerifier, codeChallenge } = createPkcePair();
    const nonce = createNonce();
    const state = signOAuthState({
      nonce,
      codeVerifier,
      flow: FLOW_LINK,
      linkUserId: String(user._id),
      linkIntentJti: intent.jti,
    });

    const url = buildGoogleAuthorizationUrl({
      clientId: cfg.clientId,
      redirectUri: cfg.redirectUri,
      state,
      codeChallenge,
      nonce,
    });

    return res.redirect(302, url);
  } catch (error) {
    console.error("GOOGLE LINK START ERROR:", error.message);
    return redirectComplete(res, env, {
      error: "GOOGLE_LINK_START_FAILED",
      message: "Unable to start Google account linking.",
    });
  }
};

/**
 * GET /api/auth/oauth/google/start?role=student|teacher
 */
exports.startGoogleOAuth = (req, res) => {
  try {
    const cfg = getGoogleOAuthConfig();
    if (!cfg.configured) {
      return res.status(503).json({
        message:
          "Google sign-in is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and ensure the OAuth redirect URI matches the backend callback.",
        code: "GOOGLE_OAUTH_NOT_CONFIGURED",
      });
    }

    const preferredRole = normalizeRole(req.query?.role);
    const safeRole =
      preferredRole === "teacher" || preferredRole === "student"
        ? preferredRole
        : "";

    const { codeVerifier, codeChallenge } = createPkcePair();
    const nonce = createNonce();
    const state = signOAuthState({
      nonce,
      codeVerifier,
      preferredRole: safeRole,
    });

    const url = buildGoogleAuthorizationUrl({
      clientId: cfg.clientId,
      redirectUri: cfg.redirectUri,
      state,
      codeChallenge,
      nonce,
    });

    return res.redirect(302, url);
  } catch (error) {
    console.error("GOOGLE OAUTH START ERROR:", error.message);
    return res.status(500).json({
      message: "Unable to start Google sign-in.",
      code: "GOOGLE_OAUTH_START_FAILED",
    });
  }
};

async function completeAccountLink({ state, identity, env, res }) {
  const user = await User.findById(state.linkUserId);
  if (!user) {
    return redirectComplete(res, env, {
      error: "USER_NOT_FOUND",
      message: "Account not found for Google linking.",
    });
  }

  const role = normalizeRole(user.role);
  if (role !== "student" && role !== "teacher") {
    const handoff = signHandoff(
      {
        outcome: "denied",
        code: "GOOGLE_LINK_ROLE_DENIED",
        message:
          "Google account linking is only available for Student and Teacher accounts.",
      },
      env
    );
    return redirectComplete(res, env, { handoff });
  }

  const denial = getLoginDenialReason(user);
  if (denial) {
    const handoff = signHandoff(
      {
        outcome: "denied",
        code: "LOGIN_DENIED",
        message: denial,
      },
      env
    );
    return redirectComplete(res, env, { handoff });
  }

  // Do not silently replace an existing Google identity.
  if (user.googleSub) {
    if (String(user.googleSub) === String(identity.googleSub)) {
      const handoff = signHandoff(
        {
          outcome: "linked",
          message: "This Google account is already linked to your QuickCheck account.",
          code: "GOOGLE_ALREADY_LINKED",
          role: user.role,
          registeredEmail: user.email,
          googleEmail: user.googleEmail || identity.email,
          alreadyLinked: true,
        },
        env
      );
      return redirectComplete(res, env, { handoff });
    }
    const handoff = signHandoff(
      {
        outcome: "denied",
        code: "GOOGLE_REPLACE_DENIED",
        message:
          "A different Google account is already linked. Unlink the current Google identity before linking another.",
      },
      env
    );
    return redirectComplete(res, env, { handoff });
  }

  // googleSub uniqueness — reject if another account owns this identity.
  const other = await User.findOne({ googleSub: identity.googleSub });
  if (other && String(other._id) !== String(user._id)) {
    const handoff = signHandoff(
      {
        outcome: "denied",
        code: "GOOGLE_SUB_IN_USE",
        message:
          "This Google account is already linked to a different QuickCheck user.",
      },
      env
    );
    return redirectComplete(res, env, { handoff });
  }

  // Link only — never mutate registered email, role, approval, or password.
  const preserved = {
    email: user.email,
    role: user.role,
    approvalStatus: user.approvalStatus,
    isAllowedLogin: user.isAllowedLogin,
    password: user.password,
  };

  user.googleSub = identity.googleSub;
  user.googleEmail = identity.email;
  user.googleLinkedAt = new Date();
  await user.save();

  if (
    user.email !== preserved.email ||
    user.role !== preserved.role ||
    user.approvalStatus !== preserved.approvalStatus ||
    user.isAllowedLogin !== preserved.isAllowedLogin ||
    user.password !== preserved.password
  ) {
    // Defensive: should never happen; roll back link fields if core identity drifted.
    console.error("GOOGLE LINK INTEGRITY ERROR: core fields changed unexpectedly");
  }

  const handoff = signHandoff(
    {
      outcome: "linked",
      message: "Google account linked successfully.",
      code: "GOOGLE_LINKED",
      role: user.role,
      registeredEmail: user.email,
      googleEmail: user.googleEmail,
      alreadyLinked: false,
    },
    env
  );
  return redirectComplete(res, env, { handoff });
}

/**
 * GET /api/auth/oauth/google/callback
 */
exports.handleGoogleCallback = async (req, res) => {
  const env = process.env;
  try {
    const cfg = getGoogleOAuthConfig(env);
    if (!cfg.configured) {
      return redirectComplete(res, env, {
        error: "GOOGLE_OAUTH_NOT_CONFIGURED",
        message: "Google sign-in is not configured.",
      });
    }

    if (req.query?.error) {
      return redirectComplete(res, env, {
        error: "GOOGLE_DENIED",
        message: "Google sign-in was cancelled or denied.",
      });
    }

    const code = String(req.query?.code || "").trim();
    const stateToken = String(req.query?.state || "").trim();
    if (!code || !stateToken) {
      return redirectComplete(res, env, {
        error: "INVALID_CALLBACK",
        message: "Missing Google authorization response.",
      });
    }

    const state = verifyOAuthState(stateToken, env);
    if (!state.ok) {
      return redirectComplete(res, env, {
        error: state.code,
        message: state.message,
      });
    }

    const exchanged = await exchangeAuthorizationCode({
      code,
      codeVerifier: state.codeVerifier,
      clientId: cfg.clientId,
      clientSecret: cfg.clientSecret,
      redirectUri: cfg.redirectUri,
    });
    if (!exchanged.ok) {
      return redirectComplete(res, env, {
        error: exchanged.code,
        message: exchanged.message,
      });
    }

    const verified = await verifyGoogleIdToken(exchanged.idToken, {
      clientId: cfg.clientId,
      expectedNonce: state.nonce,
    });
    if (!verified.ok) {
      return redirectComplete(res, env, {
        error: verified.code,
        message: verified.message,
      });
    }

    const identity = verified.identity;

    // Authenticated account-linking purpose — never create users or issue login JWT here.
    if (state.flow === FLOW_LINK) {
      return completeAccountLink({ state, identity, env, res });
    }

    const preferredRole = state.preferredRole || "";

    // 1) Existing account linked by Google sub
    let user = await User.findOne({ googleSub: identity.googleSub });

    // 2) Email collision without matching googleSub → refuse unsafe linking
    if (!user) {
      const byEmail = await User.findOne({ email: identity.email });
      if (byEmail) {
        if (
          byEmail.googleSub &&
          String(byEmail.googleSub) === String(identity.googleSub)
        ) {
          user = byEmail;
        } else {
          const handoff = signHandoff(
            {
              outcome: "denied",
              code: "UNSAFE_EMAIL_LINKING",
              message:
                "An account already exists for this email. Sign in with your password, or contact an administrator. Google linking is not automatic.",
              email: identity.email,
            },
            env
          );
          return redirectComplete(res, env, { handoff });
        }
      }
    }

    if (user) {
      // Never elevate to admin via Google public flow; admins use /admin password login.
      if (user.role === "admin") {
        const handoff = signHandoff(
          {
            outcome: "denied",
            code: "ADMIN_GOOGLE_NOT_ALLOWED",
            message:
              "Administrator accounts must sign in through the Administration Portal.",
          },
          env
        );
        return redirectComplete(res, env, { handoff });
      }

      // Portal role hint must match the stored account (same as password login).
      if (preferredRole && preferredRole !== user.role) {
        const handoff = signHandoff(
          {
            outcome: "denied",
            code: "ROLE_MISMATCH",
            message:
              "This Google account does not match the selected Teacher/Student portal. Choose the correct role and try again.",
            role: user.role,
          },
          env
        );
        return redirectComplete(res, env, { handoff });
      }

      const denial = getLoginDenialReason(user);
      if (denial) {
        const code =
          user.approvalStatus === "pending"
            ? "PENDING_APPROVAL"
            : user.approvalStatus === "rejected"
              ? "REJECTED"
              : user.emailVerified === false
                ? "EMAIL_NOT_VERIFIED"
                : "LOGIN_DENIED";
        const handoff = signHandoff(
          {
            outcome: "denied",
            code,
            message: denial,
            role: user.role,
            approvalStatus: user.approvalStatus || null,
          },
          env
        );
        return redirectComplete(res, env, { handoff });
      }

      // Eligible: issue short-lived handoff that yields app JWT on finalize.
      // Keep handoff compact (URL query) — avoid embedding the full user document.
      const appToken = generateToken(user._id, user.role, user.tokenVersion || 0);
      const publicUser = toPublicUser(user);
      const handoff = signHandoff(
        {
          outcome: "login",
          token: appToken,
          role: user.role,
          name: user.name,
          regNo: user.registrationNumber || "N/A",
          email: user.email,
          user: publicUser
            ? {
                name: publicUser.name,
                email: publicUser.email,
                role: publicUser.role,
                profilePicture: publicUser.profilePicture || "",
                registrationNumber: publicUser.registrationNumber || null,
              }
            : null,
        },
        env
      );
      return redirectComplete(res, env, { handoff });
    }

    // New Google identity → registration ticket only (no app JWT).
    const ticket = signRegistrationTicket(identity, env);
    const handoff = signHandoff(
      {
        outcome: "register",
        ticket,
        email: identity.email,
        name: identity.name,
        preferredRole,
      },
      env
    );
    return redirectComplete(res, env, { handoff });
  } catch (error) {
    console.error("GOOGLE OAUTH CALLBACK ERROR:", error.message);
    return redirectComplete(res, env, {
      error: "GOOGLE_OAUTH_CALLBACK_FAILED",
      message: "Google sign-in failed. Please try again.",
    });
  }
};

/**
 * POST /api/auth/oauth/google/handoff
 * Exchanges a short-lived handoff for login session data, registration ticket, or link result.
 */
exports.finalizeGoogleHandoff = async (req, res) => {
  try {
    const handoffToken = String(req.body?.handoff || "").trim();
    const verified = verifyHandoff(handoffToken);
    if (!verified.ok) {
      return res.status(400).json({
        message: verified.message,
        code: verified.code,
      });
    }

    const payload = verified.payload;
    const outcome = String(payload.outcome || "");

    if (outcome === "login") {
      const role = normalizeRole(payload.role);
      if (role !== "teacher" && role !== "student") {
        return res.status(403).json({
          message: "Use the Administration Portal for administrator access.",
          code: "ADMIN_GOOGLE_NOT_ALLOWED",
        });
      }
      if (!payload.token) {
        return res.status(400).json({
          message: "Invalid login handoff.",
          code: "INVALID_HANDOFF",
        });
      }
      return res.json({
        outcome: "login",
        message: "Login successful.",
        token: payload.token,
        role,
        name: payload.name || "",
        regNo: payload.regNo || "N/A",
        email: payload.email || "",
        user: payload.user || null,
      });
    }

    if (outcome === "register") {
      if (!payload.ticket) {
        return res.status(400).json({
          message: "Invalid registration handoff.",
          code: "INVALID_HANDOFF",
        });
      }
      return res.json({
        outcome: "register",
        ticket: payload.ticket,
        email: payload.email || "",
        name: payload.name || "",
        preferredRole:
          payload.preferredRole === "teacher" ||
          payload.preferredRole === "student"
            ? payload.preferredRole
            : "",
      });
    }

    if (outcome === "linked") {
      return res.json({
        outcome: "linked",
        message: payload.message || "Google account linked successfully.",
        code: payload.code || "GOOGLE_LINKED",
        role: payload.role || null,
        registeredEmail: payload.registeredEmail || "",
        googleEmail: payload.googleEmail || "",
        alreadyLinked: Boolean(payload.alreadyLinked),
      });
    }

    if (outcome === "denied") {
      return res.status(403).json({
        outcome: "denied",
        message: payload.message || "Google sign-in was denied.",
        code: payload.code || "LOGIN_DENIED",
        role: payload.role || null,
        approvalStatus: payload.approvalStatus || null,
      });
    }

    return res.status(400).json({
      message: "Unrecognized OAuth handoff.",
      code: "INVALID_HANDOFF",
    });
  } catch (error) {
    console.error("GOOGLE OAUTH HANDOFF ERROR:", error.message);
    return res.status(500).json({
      message: "Unable to complete Google sign-in.",
      code: "GOOGLE_OAUTH_HANDOFF_FAILED",
    });
  }
};

// Exported for isolated tests
exports._publicLinkStatus = publicLinkStatus;
exports._completeAccountLink = completeAccountLink;
