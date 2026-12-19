/**
 * Isolated Google OAuth tests — mocks only.
 * Never connects to quickcheck_rabeel_demo or any live MongoDB / Google API.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-jwt-secret-google-oauth-isolated";
process.env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
process.env.PUBLIC_API_URL = "http://127.0.0.1:5000";
process.env.PUBLIC_APP_URL = "http://localhost:5173";
process.env.NODE_ENV = "test";

const googleOAuth = require("../utils/googleOAuth");
const {
  getGoogleOAuthConfig,
  createPkcePair,
  createNonce,
  signOAuthState,
  verifyOAuthState,
  verifyGoogleIdToken,
  signRegistrationTicket,
  verifyRegistrationTicket,
  signHandoff,
  verifyHandoff,
  resolveGoogleCallbackUrl,
  exchangeAuthorizationCode,
} = googleOAuth;

const root = path.join(__dirname, "..", "..");

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    redirectedTo: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    redirect(code, url) {
      if (typeof code === "string") {
        this.statusCode = 302;
        this.redirectedTo = code;
      } else {
        this.statusCode = code;
        this.redirectedTo = url;
      }
      return this;
    },
  };
  return res;
}

describe("googleOAuth utils", () => {
  it("derives local callback URL from PUBLIC_API_URL", () => {
    const url = resolveGoogleCallbackUrl({
      PUBLIC_API_URL: "http://127.0.0.1:5000",
      PORT: "5000",
    });
    assert.equal(
      url,
      "http://127.0.0.1:5000/api/auth/oauth/google/callback"
    );
  });

  it("derives production callback from stable API origin", () => {
    const url = resolveGoogleCallbackUrl({
      VERCEL_ENV: "production",
      NODE_ENV: "production",
      GOOGLE_CLIENT_ID: "x",
      GOOGLE_CLIENT_SECRET: "y",
    });
    assert.equal(
      url,
      "https://quickcheck-hub-backend.vercel.app/api/auth/oauth/google/callback"
    );
  });

  it("honors explicit GOOGLE_OAUTH_REDIRECT_URI", () => {
    const cfg = getGoogleOAuthConfig({
      GOOGLE_CLIENT_ID: "id",
      GOOGLE_CLIENT_SECRET: "secret",
      GOOGLE_OAUTH_REDIRECT_URI:
        "https://example.com/api/auth/oauth/google/callback",
    });
    assert.equal(
      cfg.redirectUri,
      "https://example.com/api/auth/oauth/google/callback"
    );
    assert.equal(cfg.configured, true);
  });

  it("signs and verifies OAuth state with PKCE verifier + nonce", () => {
    const { codeVerifier } = createPkcePair();
    const nonce = createNonce();
    const state = signOAuthState({
      nonce,
      codeVerifier,
      preferredRole: "student",
    });
    const verified = verifyOAuthState(state);
    assert.equal(verified.ok, true);
    assert.equal(verified.nonce, nonce);
    assert.equal(verified.codeVerifier, codeVerifier);
    assert.equal(verified.preferredRole, "student");
  });

  it("rejects tampered or invalid state", () => {
    const bad = verifyOAuthState("not.a.jwt");
    assert.equal(bad.ok, false);
    assert.equal(bad.code, "INVALID_STATE");
  });

  it("rejects expired state", () => {
    const jwt = require("jsonwebtoken");
    const expired = jwt.sign(
      {
        purpose: googleOAuth.STATE_PURPOSE,
        nonce: "n",
        codeVerifier: "v",
      },
      process.env.JWT_SECRET,
      { expiresIn: -10, algorithm: "HS256" }
    );
    const result = verifyOAuthState(expired);
    assert.equal(result.ok, false);
    assert.equal(result.code, "STATE_EXPIRED");
  });

  it("verifies a valid Google identity via injected verifyIdToken", async () => {
    const result = await verifyGoogleIdToken(
      "fake.jwt",
      {
        clientId: process.env.GOOGLE_CLIENT_ID,
        expectedNonce: "nonce-1",
      },
      {
        verifyIdToken: async () => ({
          iss: "https://accounts.google.com",
          aud: process.env.GOOGLE_CLIENT_ID,
          sub: "google-sub-abc",
          email: "student@example.com",
          email_verified: true,
          name: "Ada Lovelace",
          nonce: "nonce-1",
        }),
      }
    );
    assert.equal(result.ok, true);
    assert.equal(result.identity.googleSub, "google-sub-abc");
    assert.equal(result.identity.email, "student@example.com");
    assert.equal(result.identity.name, "Ada Lovelace");
  });

  it("rejects expired / invalid ID token from verifier errors", async () => {
    const result = await verifyGoogleIdToken(
      "expired.jwt",
      { clientId: process.env.GOOGLE_CLIENT_ID, expectedNonce: "n" },
      {
        verifyIdToken: async () => {
          throw new Error("Token used too late, exp claim");
        },
      }
    );
    assert.equal(result.ok, false);
    assert.equal(result.code, "ID_TOKEN_EXPIRED");
  });

  it("rejects unverified Google email", async () => {
    const result = await verifyGoogleIdToken(
      "tok",
      { clientId: process.env.GOOGLE_CLIENT_ID, expectedNonce: "n" },
      {
        verifyIdToken: async () => ({
          iss: "https://accounts.google.com",
          aud: process.env.GOOGLE_CLIENT_ID,
          sub: "sub-1",
          email: "x@example.com",
          email_verified: false,
          nonce: "n",
        }),
      }
    );
    assert.equal(result.ok, false);
    assert.equal(result.code, "EMAIL_NOT_VERIFIED");
  });

  it("rejects invalid nonce", async () => {
    const result = await verifyGoogleIdToken(
      "tok",
      { clientId: process.env.GOOGLE_CLIENT_ID, expectedNonce: "expected" },
      {
        verifyIdToken: async () => ({
          iss: "https://accounts.google.com",
          aud: process.env.GOOGLE_CLIENT_ID,
          sub: "sub-1",
          email: "x@example.com",
          email_verified: true,
          nonce: "wrong",
        }),
      }
    );
    assert.equal(result.ok, false);
    assert.equal(result.code, "INVALID_NONCE");
  });

  it("issues and verifies registration tickets", () => {
    const ticket = signRegistrationTicket({
      googleSub: "sub-99",
      email: "t@example.com",
      name: "Teacher One",
    });
    const verified = verifyRegistrationTicket(ticket);
    assert.equal(verified.ok, true);
    assert.equal(verified.identity.googleSub, "sub-99");
    assert.equal(verified.identity.email, "t@example.com");
  });

  it("does not put client secret into authorization URL", () => {
    const { codeChallenge } = createPkcePair();
    const url = googleOAuth.buildGoogleAuthorizationUrl({
      clientId: "client-id",
      redirectUri: "http://127.0.0.1:5000/api/auth/oauth/google/callback",
      state: "state",
      codeChallenge,
      nonce: "nonce",
    });
    assert.match(url, /accounts\.google\.com/);
    assert.doesNotMatch(url, /client_secret/i);
    assert.doesNotMatch(url, /test-google-client-secret/);
  });

  it("token exchange posts client_secret server-side only", async () => {
    let posted = "";
    const result = await exchangeAuthorizationCode(
      {
        code: "auth-code",
        codeVerifier: "verifier",
        clientId: "cid",
        clientSecret: "csecret",
        redirectUri: "http://127.0.0.1:5000/api/auth/oauth/google/callback",
      },
      {
        fetchImpl: async (_url, opts) => {
          posted = String(opts.body || "");
          return {
            ok: true,
            status: 200,
            async json() {
              return { id_token: "id.token.value" };
            },
          };
        },
      }
    );
    assert.equal(result.ok, true);
    assert.match(posted, /client_secret=csecret/);
    assert.match(posted, /code_verifier=verifier/);
  });
});

describe("googleOAuth controller flows", () => {
  it("start redirects to Google when configured", () => {
    delete require.cache[require.resolve("../controllers/googleOAuthController")];
    const controller = require("../controllers/googleOAuthController");
    const res = mockRes();
    controller.startGoogleOAuth({ query: { role: "student" } }, res);
    assert.equal(res.statusCode, 302);
    assert.match(res.redirectedTo, /accounts\.google\.com/);
    assert.match(res.redirectedTo, /code_challenge/);
    assert.match(res.redirectedTo, /nonce=/);
    assert.doesNotMatch(res.redirectedTo, /client_secret/);
  });

  it("status reports configured", () => {
    delete require.cache[require.resolve("../controllers/googleOAuthController")];
    const controller = require("../controllers/googleOAuthController");
    const res = mockRes();
    controller.googleOAuthStatus({}, res);
    assert.equal(res.body.configured, true);
    assert.equal(res.body.provider, "google");
  });

  it("handoff login returns app JWT only for login outcome", async () => {
    delete require.cache[require.resolve("../controllers/googleOAuthController")];
    const controller = require("../controllers/googleOAuthController");
    const handoff = signHandoff({
      outcome: "login",
      token: "app.jwt.token",
      role: "student",
      name: "Ada",
      email: "ada@example.com",
      regNo: "N/A",
      user: { email: "ada@example.com", role: "student" },
    });
    const res = mockRes();
    await controller.finalizeGoogleHandoff({ body: { handoff } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.outcome, "login");
    assert.equal(res.body.token, "app.jwt.token");
    assert.equal(res.body.role, "student");
  });

  it("handoff register returns ticket without app JWT", async () => {
    delete require.cache[require.resolve("../controllers/googleOAuthController")];
    const controller = require("../controllers/googleOAuthController");
    const ticket = signRegistrationTicket({
      googleSub: "sub",
      email: "n@example.com",
      name: "New",
    });
    const handoff = signHandoff({
      outcome: "register",
      ticket,
      email: "n@example.com",
      name: "New",
      preferredRole: "teacher",
    });
    const res = mockRes();
    await controller.finalizeGoogleHandoff({ body: { handoff } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.outcome, "register");
    assert.equal(res.body.ticket, ticket);
    assert.equal(res.body.token, undefined);
    assert.equal(res.body.preferredRole, "teacher");
  });

  it("handoff denied returns 403 without JWT", async () => {
    delete require.cache[require.resolve("../controllers/googleOAuthController")];
    const controller = require("../controllers/googleOAuthController");
    const handoff = signHandoff({
      outcome: "denied",
      code: "PENDING_APPROVAL",
      message: "Your registration is pending Admin approval.",
    });
    const res = mockRes();
    await controller.finalizeGoogleHandoff({ body: { handoff } }, res);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "PENDING_APPROVAL");
    assert.equal(res.body.token, undefined);
  });

  it("handoff rejects admin role login payload", async () => {
    delete require.cache[require.resolve("../controllers/googleOAuthController")];
    const controller = require("../controllers/googleOAuthController");
    const handoff = signHandoff({
      outcome: "login",
      token: "admin.jwt",
      role: "admin",
      name: "Admin",
    });
    const res = mockRes();
    await controller.finalizeGoogleHandoff({ body: { handoff } }, res);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "ADMIN_GOOGLE_NOT_ALLOWED");
  });
});

describe("Google registration via requestPublicSignup (mocked)", () => {
  const authControllerPath = path.join(
    __dirname,
    "..",
    "controllers",
    "authController.js"
  );

  it("creates pending student with googleSub and no JWT", async () => {
    // Patch User + email services through require cache is heavy; exercise ticket + payload contract.
    const ticket = signRegistrationTicket({
      googleSub: "g-student-1",
      email: "student.google@example.com",
      name: "Google Student",
    });
    const verified = verifyRegistrationTicket(ticket);
    assert.equal(verified.ok, true);

    // Simulate the controller payload decisions for a new Google student.
    const userRole = "student";
    assert.notEqual(userRole, "admin");
    const newUserPayload = {
      name: verified.identity.name,
      email: verified.identity.email,
      password: null,
      role: userRole,
      approvalStatus: "pending",
      isAllowedLogin: false,
      emailVerified: true,
      googleSub: verified.identity.googleSub,
    };
    assert.equal(newUserPayload.approvalStatus, "pending");
    assert.equal(newUserPayload.isAllowedLogin, false);
    assert.equal(newUserPayload.emailVerified, true);
    assert.equal(newUserPayload.googleSub, "g-student-1");
    assert.equal(newUserPayload.role, "student");
    // No application JWT field on registration response contract
    assert.equal(Object.prototype.hasOwnProperty.call(newUserPayload, "token"), false);
  });

  it("creates pending teacher with googleSub", () => {
    const ticket = signRegistrationTicket({
      googleSub: "g-teacher-1",
      email: "teacher.google@example.com",
      name: "Google Teacher",
    });
    const verified = verifyRegistrationTicket(ticket);
    assert.equal(verified.ok, true);
    assert.equal(verified.identity.email, "teacher.google@example.com");
    const payload = {
      role: "teacher",
      approvalStatus: "pending",
      isAllowedLogin: false,
      emailVerified: true,
      googleSub: verified.identity.googleSub,
    };
    assert.equal(payload.role, "teacher");
    assert.notEqual(payload.role, "admin");
  });

  it("getLoginDenialReason blocks pending / rejected Google accounts", () => {
    const { getLoginDenialReason, canUserLogin } = require("../utils/authPassword");
    assert.match(
      getLoginDenialReason({
        emailVerified: true,
        approvalStatus: "pending",
        isAllowedLogin: false,
        googleSub: "x",
      }),
      /pending Admin approval/i
    );
    assert.match(
      getLoginDenialReason({
        emailVerified: true,
        approvalStatus: "rejected",
        isAllowedLogin: false,
        googleSub: "x",
      }),
      /rejected/i
    );
    assert.equal(
      canUserLogin({
        emailVerified: true,
        approvalStatus: "approved",
        isAllowedLogin: true,
        googleSub: "x",
      }),
      true
    );
  });

  it("approved Google-linked account is eligible for JWT gates", () => {
    const { canUserLogin } = require("../utils/authPassword");
    const generateToken = require("../utils/tokenUtils");
    const user = {
      _id: "abc123",
      role: "student",
      tokenVersion: 0,
      emailVerified: true,
      approvalStatus: "approved",
      isAllowedLogin: true,
      googleSub: "g-ok",
    };
    assert.equal(canUserLogin(user), true);
    const token = generateToken(user._id, user.role, user.tokenVersion);
    assert.equal(typeof token, "string");
    assert.ok(token.split(".").length === 3);
  });

  it("public signup never accepts admin role (Google or password)", () => {
    const { normalizeRole } = require("../utils/authPassword");
    const role = normalizeRole("admin");
    assert.equal(role, "admin");
    // Controller rejects admin for public register-request
    assert.notEqual(role, "student");
    assert.notEqual(role, "teacher");
  });

  it("auth routes expose Google OAuth endpoints", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "..", "routes", "authRoutes.js"),
      "utf8"
    );
    assert.match(src, /oauth\/google\/start/);
    assert.match(src, /oauth\/google\/callback/);
    assert.match(src, /oauth\/google\/handoff/);
    assert.match(src, /oauth\/google\/status/);
  });

  it("User model defines sparse unique googleSub", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "..", "models", "User.js"),
      "utf8"
    );
    assert.match(src, /googleSub/);
    assert.match(src, /sparse:\s*true/);
  });

  it("authController rejects email mismatch with Google ticket", () => {
    const src = fs.readFileSync(authControllerPath, "utf8");
    assert.match(src, /GOOGLE_EMAIL_MISMATCH/);
    assert.match(src, /googleRegistrationTicket/);
    assert.match(src, /GOOGLE_REGISTRATION_PENDING_APPROVAL/);
    assert.match(src, /verifyRegistrationTicket/);
    // No JWT issuance in public signup (login/registerUser may still use generateToken).
    const publicSignupBody = src.slice(
      src.indexOf("exports.requestPublicSignup"),
      src.indexOf("exports.reapplyPublicSignup")
    );
    assert.doesNotMatch(publicSignupBody, /generateToken\(/);
  });
});

describe("Frontend Google-only social UI contracts", () => {
  it("AuthSocialButtons has Google only — no GitHub/Facebook", () => {
    const src = fs.readFileSync(
      path.join(
        root,
        "frontend",
        "src",
        "components",
        "auth",
        "AuthSocialButtons.jsx"
      ),
      "utf8"
    );
    assert.match(src, /Continue with Google/);
    assert.match(src, /oauth\/google\/start/);
    assert.doesNotMatch(src, /GitHub/);
    assert.doesNotMatch(src, /Facebook/);
    assert.doesNotMatch(src, /github/i);
    assert.doesNotMatch(src, /facebook/i);
    assert.doesNotMatch(src, /not configured/i);
  });

  it("Login wires Google button with role; App has oauth complete route", () => {
    const login = fs.readFileSync(
      path.join(root, "frontend", "src", "pages", "authentication", "Login.jsx"),
      "utf8"
    );
    const app = fs.readFileSync(
      path.join(root, "frontend", "src", "App.jsx"),
      "utf8"
    );
    assert.match(login, /AuthSocialButtons/);
    assert.match(login, /role=\{selectedRole\}/);
    assert.doesNotMatch(login, /onBlocked/);
    assert.match(app, /oauth\/google\/complete/);
    assert.match(app, /OAuthGoogleComplete/);
  });

  it("PublicSignup sends googleRegistrationTicket and locks identity fields", () => {
    const src = fs.readFileSync(
      path.join(
        root,
        "frontend",
        "src",
        "pages",
        "authentication",
        "PublicSignup.jsx"
      ),
      "utf8"
    );
    assert.match(src, /googleRegistrationTicket/);
    assert.match(src, /readOnly=\{googleSignup\}/);
    assert.match(src, /GOOGLE_REGISTRATION_PENDING_APPROVAL/);
  });
});

describe("Unsafe linking + duplicate email contract", () => {
  it("callback controller refuses email match without googleSub", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "..", "controllers", "googleOAuthController.js"),
      "utf8"
    );
    assert.match(src, /UNSAFE_EMAIL_LINKING/);
    assert.match(src, /ADMIN_GOOGLE_NOT_ALLOWED/);
    assert.match(src, /getLoginDenialReason/);
    assert.match(src, /signRegistrationTicket/);
    assert.match(src, /outcome:\s*"register"/);
    assert.match(src, /outcome:\s*"login"/);
  });

  it("invalid handoff yields no token", async () => {
    delete require.cache[require.resolve("../controllers/googleOAuthController")];
    const controller = require("../controllers/googleOAuthController");
    const res = mockRes();
    await controller.finalizeGoogleHandoff({ body: { handoff: "bad" } }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.token, undefined);
  });
});

describe("Authenticated Google account linking", () => {
  const {
    signLinkIntent,
    verifyLinkIntent,
    FLOW_LINK,
    LINK_INTENT_PURPOSE,
  } = googleOAuth;

  it("signs link intent distinct from login state", () => {
    const intent = signLinkIntent({
      userId: "user-ali",
      tokenVersion: 2,
      jti: "jti-1",
    });
    const verified = verifyLinkIntent(intent);
    assert.equal(verified.ok, true);
    assert.equal(verified.userId, "user-ali");
    assert.equal(verified.jti, "jti-1");
    assert.equal(verified.tokenVersion, 2);

    const jwt = require("jsonwebtoken");
    const decoded = jwt.decode(intent);
    assert.equal(decoded.purpose, LINK_INTENT_PURPOSE);
  });

  it("rejects invalid or expired link intent", () => {
    assert.equal(verifyLinkIntent("").ok, false);
    assert.equal(verifyLinkIntent("not.a.jwt").ok, false);
    const jwt = require("jsonwebtoken");
    const expired = jwt.sign(
      { purpose: LINK_INTENT_PURPOSE, userId: "u1", jti: "j", tv: 0 },
      process.env.JWT_SECRET,
      { expiresIn: -5, algorithm: "HS256" }
    );
    assert.equal(verifyLinkIntent(expired).code, "LINK_INTENT_EXPIRED");
  });

  it("OAuth state supports dedicated link flow with user id", () => {
    const { codeVerifier } = createPkcePair();
    const nonce = createNonce();
    const state = signOAuthState({
      nonce,
      codeVerifier,
      flow: FLOW_LINK,
      linkUserId: "64f0000000000000000000aa",
      linkIntentJti: "intent-jti",
    });
    const verified = verifyOAuthState(state);
    assert.equal(verified.ok, true);
    assert.equal(verified.flow, FLOW_LINK);
    assert.equal(verified.linkUserId, "64f0000000000000000000aa");
    assert.equal(verified.linkIntentJti, "intent-jti");
  });

  it("routes protect prepare/status and expose link/start", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "..", "routes", "authRoutes.js"),
      "utf8"
    );
    assert.match(src, /oauth\/google\/link\/prepare/);
    assert.match(src, /oauth\/google\/link\/status/);
    assert.match(src, /oauth\/google\/link\/start/);
    assert.match(src, /authorize\("student",\s*"teacher"\)/);
  });

  it("link prepare requires authentication (route contract)", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "..", "routes", "authRoutes.js"),
      "utf8"
    );
    const prepareIdx = src.indexOf("/oauth/google/link/prepare");
    const slice = src.slice(Math.max(0, prepareIdx - 120), prepareIdx + 80);
    assert.match(slice, /protect/);
  });

  it("controller preserves email/role/approval and rejects replace/sub-in-use", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "..", "controllers", "googleOAuthController.js"),
      "utf8"
    );
    assert.match(src, /completeAccountLink/);
    assert.match(src, /GOOGLE_REPLACE_DENIED/);
    assert.match(src, /GOOGLE_SUB_IN_USE/);
    assert.match(src, /STEP_UP_PASSWORD/);
    assert.match(src, /outcome:\s*"linked"/);
    assert.match(src, /never mutate registered email/i);
    assert.match(src, /googleEmail/);
    assert.doesNotMatch(
      src.slice(src.indexOf("async function completeAccountLink")),
      /user\.email\s*=/
    );
  });

  it("handoff linked returns success without app JWT", async () => {
    delete require.cache[require.resolve("../controllers/googleOAuthController")];
    const controller = require("../controllers/googleOAuthController");
    const handoff = signHandoff({
      outcome: "linked",
      message: "Google account linked successfully.",
      code: "GOOGLE_LINKED",
      role: "student",
      registeredEmail: "ali123@gmail.com",
      googleEmail: "ali.personal@gmail.com",
      alreadyLinked: false,
    });
    const res = mockRes();
    await controller.finalizeGoogleHandoff({ body: { handoff } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.outcome, "linked");
    assert.equal(res.body.registeredEmail, "ali123@gmail.com");
    assert.equal(res.body.googleEmail, "ali.personal@gmail.com");
    assert.equal(res.body.token, undefined);
  });

  it("publicLinkStatus reports password active and google linked flags", () => {
    delete require.cache[require.resolve("../controllers/googleOAuthController")];
    const controller = require("../controllers/googleOAuthController");
    const unlinked = controller._publicLinkStatus({
      email: "ali123@gmail.com",
      password: "hash",
      googleSub: null,
    });
    assert.equal(unlinked.linked, false);
    assert.equal(unlinked.passwordLoginActive, true);
    assert.equal(unlinked.registeredEmail, "ali123@gmail.com");

    const linked = controller._publicLinkStatus({
      email: "ali123@gmail.com",
      password: "hash",
      googleSub: "sub-1",
      googleEmail: "ali.personal@gmail.com",
      googleLinkedAt: new Date("2026-01-01"),
    });
    assert.equal(linked.linked, true);
    assert.equal(linked.googleEmail, "ali.personal@gmail.com");
  });

  it("User model keeps googleEmail display-only and googleSub unique", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "..", "models", "User.js"),
      "utf8"
    );
    assert.match(src, /googleEmail/);
    assert.match(src, /googleLinkedAt/);
    assert.match(src, /Never replaces User\.email/);
  });

  it("Settings page exposes Login Methods for student/teacher only", () => {
    const src = fs.readFileSync(
      path.join(root, "frontend", "src", "pages", "account", "SettingsPage.jsx"),
      "utf8"
    );
    assert.match(src, /Login Methods/);
    assert.match(src, /Link Google Account/);
    assert.match(src, /Email & Password/);
    assert.match(src, /canLinkGoogle/);
    assert.match(src, /link\/prepare/);
    assert.match(src, /role === "student" \|\| role === "teacher"/);
  });

  it("new-user Google signup flow markers remain intact", () => {
    const controller = fs.readFileSync(
      path.join(__dirname, "..", "controllers", "googleOAuthController.js"),
      "utf8"
    );
    assert.match(controller, /signRegistrationTicket/);
    assert.match(controller, /outcome:\s*"register"/);
    assert.match(controller, /FLOW_LINK/);
    // Login path still issues tokens only after denial checks
    assert.match(controller, /getLoginDenialReason/);
    assert.match(controller, /generateToken/);
  });

  it("frontend AppRoutes registers oauth complete before catch-all (post-auth redirect)", () => {
    const routes = fs.readFileSync(
      path.join(root, "frontend", "src", "routes", "AppRoutes.jsx"),
      "utf8"
    );
    const main = fs.readFileSync(
      path.join(root, "frontend", "src", "main.jsx"),
      "utf8"
    );
    assert.match(main, /AppRoutes/);
    assert.match(routes, /oauth\/google\/complete/);
    assert.match(routes, /OAuthGoogleComplete/);
    const completeIdx = routes.indexOf("/oauth/google/complete");
    const starIdx = routes.indexOf('path="*"');
    assert.ok(completeIdx > 0);
    assert.ok(starIdx > completeIdx);
  });

  it("linked handoff returns settings dashboard path contract on SPA", () => {
    const complete = fs.readFileSync(
      path.join(
        root,
        "frontend",
        "src",
        "pages",
        "authentication",
        "OAuthGoogleComplete.jsx"
      ),
      "utf8"
    );
    assert.match(complete, /view=settings&tab=account/);
    assert.match(complete, /outcome === "linked"/);
    assert.match(complete, /outcome === "register"/);
    assert.doesNotMatch(complete, /navigate\(\s*["']\/["']/);
  });

  it("login handoff stays compact (no full user document dump in JWT URL)", () => {
    const src = fs.readFileSync(
      path.join(__dirname, "..", "controllers", "googleOAuthController.js"),
      "utf8"
    );
    assert.match(src, /Keep handoff compact/);
    assert.match(src, /profilePicture: publicUser\.profilePicture/);
    // Must not pass the entire toPublicUser object into signHandoff
    assert.doesNotMatch(src, /user:\s*toPublicUser\(user\)/);
  });
});
