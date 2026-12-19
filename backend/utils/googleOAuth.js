/**
 * Google OAuth 2.0 Authorization Code + PKCE helpers.
 * Client secret and token exchange stay server-side only.
 * Identity is taken from a verified ID token — never from browser-submitted email/name.
 */
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { OAuth2Client } = require("google-auth-library");
const { resolvePublicApiRoot } = require("./publicApiUrl");
const { resolvePublicAppUrl } = require("./publicAppUrl");

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_ISSUERS = new Set([
  "https://accounts.google.com",
  "accounts.google.com",
]);

const STATE_PURPOSE = "google_oauth_state";
const REG_TICKET_PURPOSE = "google_registration";
const HANDOFF_PURPOSE = "google_oauth_handoff";
const LINK_INTENT_PURPOSE = "google_link_intent";

const FLOW_LOGIN = "login";
const FLOW_LINK = "link";

const STATE_TTL_SEC = 600;
const REG_TICKET_TTL_SEC = 900;
const HANDOFF_TTL_SEC = 120;
const LINK_INTENT_TTL_SEC = 300;

function base64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function requireJwtSecret(env = process.env) {
  const secret = String(env.JWT_SECRET || "").trim();
  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }
  return secret;
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{
 *   configured: boolean,
 *   clientId: string,
 *   clientSecret: string,
 *   redirectUri: string,
 * }}
 */
function getGoogleOAuthConfig(env = process.env) {
  const clientId = String(env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = String(env.GOOGLE_CLIENT_SECRET || "").trim();
  const explicitRedirect = String(env.GOOGLE_OAUTH_REDIRECT_URI || "").trim();
  const apiRoot = resolvePublicApiRoot(env);
  const redirectUri =
    explicitRedirect ||
    (apiRoot ? `${apiRoot}/auth/oauth/google/callback` : "");

  return {
    configured: Boolean(clientId && clientSecret && redirectUri),
    clientId,
    clientSecret,
    redirectUri,
  };
}

function createPkcePair() {
  const codeVerifier = base64url(crypto.randomBytes(32));
  const codeChallenge = base64url(
    crypto.createHash("sha256").update(codeVerifier).digest()
  );
  return { codeVerifier, codeChallenge };
}

function createNonce() {
  return base64url(crypto.randomBytes(16));
}

/**
 * Signed OAuth state carrying PKCE verifier + nonce (stateless / Vercel-safe).
 * flow: "login" (default signup/sign-in) or "link" (authenticated account linking).
 */
function signOAuthState(
  {
    nonce,
    codeVerifier,
    preferredRole = "",
    flow = FLOW_LOGIN,
    linkUserId = "",
    linkIntentJti = "",
  },
  env = process.env
) {
  const secret = requireJwtSecret(env);
  const role = String(preferredRole || "").trim().toLowerCase();
  const safeRole = role === "teacher" || role === "student" ? role : "";
  const safeFlow = flow === FLOW_LINK ? FLOW_LINK : FLOW_LOGIN;
  const payload = {
    purpose: STATE_PURPOSE,
    nonce: String(nonce || ""),
    codeVerifier: String(codeVerifier || ""),
    preferredRole: safeRole,
    flow: safeFlow,
  };
  if (safeFlow === FLOW_LINK) {
    payload.linkUserId = String(linkUserId || "").trim();
    payload.linkIntentJti = String(linkIntentJti || "").trim();
  }
  return jwt.sign(payload, secret, {
    expiresIn: STATE_TTL_SEC,
    algorithm: "HS256",
  });
}

function verifyOAuthState(stateToken, env = process.env) {
  if (!stateToken || typeof stateToken !== "string") {
    return { ok: false, code: "INVALID_STATE", message: "Missing OAuth state." };
  }
  try {
    const payload = jwt.verify(stateToken, requireJwtSecret(env), {
      algorithms: ["HS256"],
    });
    if (payload.purpose !== STATE_PURPOSE) {
      return { ok: false, code: "INVALID_STATE", message: "Invalid OAuth state." };
    }
    if (!payload.nonce || !payload.codeVerifier) {
      return { ok: false, code: "INVALID_STATE", message: "Incomplete OAuth state." };
    }
    const flow = payload.flow === FLOW_LINK ? FLOW_LINK : FLOW_LOGIN;
    if (flow === FLOW_LINK) {
      const linkUserId = String(payload.linkUserId || "").trim();
      const linkIntentJti = String(payload.linkIntentJti || "").trim();
      if (!linkUserId || !linkIntentJti) {
        return {
          ok: false,
          code: "INVALID_STATE",
          message: "Incomplete Google account-linking state.",
        };
      }
      return {
        ok: true,
        nonce: String(payload.nonce),
        codeVerifier: String(payload.codeVerifier),
        preferredRole: "",
        flow,
        linkUserId,
        linkIntentJti,
      };
    }
    return {
      ok: true,
      nonce: String(payload.nonce),
      codeVerifier: String(payload.codeVerifier),
      preferredRole:
        payload.preferredRole === "teacher" || payload.preferredRole === "student"
          ? payload.preferredRole
          : "",
      flow: FLOW_LOGIN,
      linkUserId: "",
      linkIntentJti: "",
    };
  } catch (err) {
    const expired = err?.name === "TokenExpiredError";
    return {
      ok: false,
      code: expired ? "STATE_EXPIRED" : "INVALID_STATE",
      message: expired
        ? "Google sign-in expired. Please try again."
        : "Invalid OAuth state.",
    };
  }
}

/**
 * Short-lived intent issued only after authenticated password step-up.
 * Consumed by GET /oauth/google/link/start (no Bearer header on browser redirect).
 */
function signLinkIntent({ userId, tokenVersion = 0, jti }, env = process.env) {
  const secret = requireJwtSecret(env);
  return jwt.sign(
    {
      purpose: LINK_INTENT_PURPOSE,
      userId: String(userId || ""),
      tv: Number.isFinite(Number(tokenVersion)) ? Number(tokenVersion) : 0,
      jti: String(jti || base64url(crypto.randomBytes(16))),
    },
    secret,
    { expiresIn: LINK_INTENT_TTL_SEC, algorithm: "HS256" }
  );
}

function verifyLinkIntent(intentToken, env = process.env) {
  if (!intentToken || typeof intentToken !== "string") {
    return {
      ok: false,
      code: "INVALID_LINK_INTENT",
      message: "Missing Google link intent.",
    };
  }
  try {
    const payload = jwt.verify(intentToken, requireJwtSecret(env), {
      algorithms: ["HS256"],
    });
    if (payload.purpose !== LINK_INTENT_PURPOSE) {
      return {
        ok: false,
        code: "INVALID_LINK_INTENT",
        message: "Invalid Google link intent.",
      };
    }
    const userId = String(payload.userId || "").trim();
    const jti = String(payload.jti || "").trim();
    if (!userId || !jti) {
      return {
        ok: false,
        code: "INVALID_LINK_INTENT",
        message: "Incomplete Google link intent.",
      };
    }
    return {
      ok: true,
      userId,
      jti,
      tokenVersion: Number.isFinite(Number(payload.tv)) ? Number(payload.tv) : 0,
    };
  } catch (err) {
    const expired = err?.name === "TokenExpiredError";
    return {
      ok: false,
      code: expired ? "LINK_INTENT_EXPIRED" : "INVALID_LINK_INTENT",
      message: expired
        ? "Google link session expired. Confirm your password and try again."
        : "Invalid Google link intent.",
    };
  }
}

function buildGoogleAuthorizationUrl({
  clientId,
  redirectUri,
  state,
  codeChallenge,
  nonce,
}) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    nonce,
    prompt: "select_account",
    access_type: "online",
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

/**
 * Exchange authorization code for tokens (server-side; uses client secret).
 */
async function exchangeAuthorizationCode(
  { code, codeVerifier, clientId, clientSecret, redirectUri },
  deps = {}
) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    return { ok: false, code: "FETCH_UNAVAILABLE", message: "HTTP client unavailable." };
  }
  if (!code || !codeVerifier) {
    return { ok: false, code: "INVALID_CODE", message: "Missing authorization code." };
  }

  const body = new URLSearchParams({
    code: String(code),
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: String(codeVerifier),
  });

  let response;
  try {
    response = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
  } catch (err) {
    return {
      ok: false,
      code: "TOKEN_EXCHANGE_FAILED",
      message: "Could not reach Google token endpoint.",
      detail: err?.message || String(err),
    };
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok || !data.id_token) {
    return {
      ok: false,
      code: "TOKEN_EXCHANGE_FAILED",
      message: "Google token exchange failed.",
      status: response.status,
    };
  }

  return {
    ok: true,
    idToken: String(data.id_token),
    accessToken: data.access_token ? String(data.access_token) : "",
  };
}

/**
 * Verify Google ID token signature, audience, issuer, expiry, and optional nonce.
 * @returns {Promise<{ok:true, identity}|{ok:false, code, message}>}
 */
async function verifyGoogleIdToken(idToken, { clientId, expectedNonce }, deps = {}) {
  if (!idToken || typeof idToken !== "string") {
    return { ok: false, code: "INVALID_ID_TOKEN", message: "Missing ID token." };
  }
  if (!clientId) {
    return { ok: false, code: "GOOGLE_OAUTH_NOT_CONFIGURED", message: "Google OAuth is not configured." };
  }

  try {
    const verify =
      typeof deps.verifyIdToken === "function"
        ? deps.verifyIdToken
        : async (token, audience) => {
            const client = new OAuth2Client(audience);
            const ticket = await client.verifyIdToken({
              idToken: token,
              audience,
            });
            return ticket.getPayload();
          };

    const payload = await verify(idToken, clientId);
    if (!payload || typeof payload !== "object") {
      return { ok: false, code: "INVALID_ID_TOKEN", message: "Invalid Google ID token." };
    }

    const iss = String(payload.iss || "");
    if (!GOOGLE_ISSUERS.has(iss)) {
      return { ok: false, code: "INVALID_ISSUER", message: "Unexpected Google token issuer." };
    }

    const aud = payload.aud;
    const audOk = Array.isArray(aud)
      ? aud.includes(clientId)
      : String(aud || "") === clientId;
    if (!audOk) {
      return { ok: false, code: "INVALID_AUDIENCE", message: "Google token audience mismatch." };
    }

    if (expectedNonce) {
      if (!payload.nonce || String(payload.nonce) !== String(expectedNonce)) {
        return {
          ok: false,
          code: "INVALID_NONCE",
          message: "Google sign-in nonce validation failed.",
        };
      }
    }

    const sub = String(payload.sub || "").trim();
    if (!sub) {
      return { ok: false, code: "INVALID_ID_TOKEN", message: "Google subject missing." };
    }

    const email = String(payload.email || "")
      .trim()
      .toLowerCase();
    if (!email) {
      return {
        ok: false,
        code: "EMAIL_REQUIRED",
        message: "Google account did not provide an email address.",
      };
    }

    if (payload.email_verified !== true && payload.email_verified !== "true") {
      return {
        ok: false,
        code: "EMAIL_NOT_VERIFIED",
        message: "Google email is not verified. Use a verified Google account.",
      };
    }

    const name = String(payload.name || payload.given_name || "")
      .trim()
      .slice(0, 120);

    return {
      ok: true,
      identity: {
        googleSub: sub,
        email,
        emailVerified: true,
        name: name || email.split("@")[0] || "Google User",
      },
    };
  } catch (err) {
    const msg = String(err?.message || err || "");
    if (/expired|exp /i.test(msg)) {
      return {
        ok: false,
        code: "ID_TOKEN_EXPIRED",
        message: "Google sign-in expired. Please try again.",
      };
    }
    return {
      ok: false,
      code: "INVALID_ID_TOKEN",
      message: "Google identity verification failed.",
    };
  }
}

function signRegistrationTicket(identity, env = process.env) {
  const secret = requireJwtSecret(env);
  return jwt.sign(
    {
      purpose: REG_TICKET_PURPOSE,
      googleSub: identity.googleSub,
      email: identity.email,
      name: identity.name,
      emailVerified: true,
    },
    secret,
    { expiresIn: REG_TICKET_TTL_SEC, algorithm: "HS256" }
  );
}

function verifyRegistrationTicket(ticket, env = process.env) {
  if (!ticket || typeof ticket !== "string") {
    return { ok: false, code: "INVALID_GOOGLE_TICKET", message: "Missing Google registration ticket." };
  }
  try {
    const payload = jwt.verify(ticket, requireJwtSecret(env), {
      algorithms: ["HS256"],
    });
    if (payload.purpose !== REG_TICKET_PURPOSE) {
      return { ok: false, code: "INVALID_GOOGLE_TICKET", message: "Invalid Google registration ticket." };
    }
    const googleSub = String(payload.googleSub || "").trim();
    const email = String(payload.email || "")
      .trim()
      .toLowerCase();
    if (!googleSub || !email) {
      return { ok: false, code: "INVALID_GOOGLE_TICKET", message: "Incomplete Google registration ticket." };
    }
    if (payload.emailVerified !== true) {
      return {
        ok: false,
        code: "EMAIL_NOT_VERIFIED",
        message: "Google email is not verified.",
      };
    }
    return {
      ok: true,
      identity: {
        googleSub,
        email,
        emailVerified: true,
        name: String(payload.name || "").trim().slice(0, 120) || email.split("@")[0],
      },
    };
  } catch (err) {
    const expired = err?.name === "TokenExpiredError";
    return {
      ok: false,
      code: expired ? "GOOGLE_TICKET_EXPIRED" : "INVALID_GOOGLE_TICKET",
      message: expired
        ? "Google registration session expired. Please sign in with Google again."
        : "Invalid Google registration ticket.",
    };
  }
}

function signHandoff(payload, env = process.env) {
  const secret = requireJwtSecret(env);
  const jti = base64url(crypto.randomBytes(16));
  return jwt.sign(
    {
      purpose: HANDOFF_PURPOSE,
      jti,
      ...payload,
    },
    secret,
    { expiresIn: HANDOFF_TTL_SEC, algorithm: "HS256" }
  );
}

function verifyHandoff(handoffToken, env = process.env) {
  if (!handoffToken || typeof handoffToken !== "string") {
    return { ok: false, code: "INVALID_HANDOFF", message: "Missing OAuth handoff." };
  }
  try {
    const payload = jwt.verify(handoffToken, requireJwtSecret(env), {
      algorithms: ["HS256"],
    });
    if (payload.purpose !== HANDOFF_PURPOSE) {
      return { ok: false, code: "INVALID_HANDOFF", message: "Invalid OAuth handoff." };
    }
    return { ok: true, payload };
  } catch (err) {
    const expired = err?.name === "TokenExpiredError";
    return {
      ok: false,
      code: expired ? "HANDOFF_EXPIRED" : "INVALID_HANDOFF",
      message: expired
        ? "Google sign-in session expired. Please try again."
        : "Invalid OAuth handoff.",
    };
  }
}

function buildFrontendCompleteUrl(env = process.env, query = {}) {
  const origin =
    resolvePublicAppUrl(env) ||
    String(env.FRONTEND_URL || env.PUBLIC_APP_URL || "http://localhost:5173")
      .trim()
      .replace(/\/+$/, "") ||
    "http://localhost:5173";
  const url = new URL(`${origin}/oauth/google/complete`);
  for (const [key, value] of Object.entries(query)) {
    if (value == null || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function resolveGoogleCallbackUrl(env = process.env) {
  return getGoogleOAuthConfig(env).redirectUri;
}

module.exports = {
  GOOGLE_AUTH_URL,
  GOOGLE_TOKEN_URL,
  STATE_PURPOSE,
  REG_TICKET_PURPOSE,
  HANDOFF_PURPOSE,
  LINK_INTENT_PURPOSE,
  FLOW_LOGIN,
  FLOW_LINK,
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
  verifyRegistrationTicket,
  signHandoff,
  verifyHandoff,
  buildFrontendCompleteUrl,
  resolveGoogleCallbackUrl,
  base64url,
};
