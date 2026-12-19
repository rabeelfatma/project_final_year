/**
 * Isolated SMTP transport selection + send mocks.
 * No MongoDB, no real SMTP, no Resend network, no secrets logged.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  getSmtpConfig,
  sendSmtpEmail,
  parseSmtpSecure,
  parseSmtpPort,
} = require("../services/smtpTransport");
const {
  getEmailConfig,
  sendTransactionalEmail,
  templateSignupVerification,
  buildVerificationLink,
} = require("../services/transactionalEmail");
const {
  getResetEmailConfig,
  sendPasswordResetEmail,
  buildResetLink,
} = require("../services/passwordResetEmail");

const PUBLIC_APP = "https://app.example.com";

function smtpEnv(extra = {}) {
  return {
    SMTP_HOST: "smtp.gmail.com",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_USER: "sender@example.com",
    SMTP_PASS: "app-password-placeholder",
    SMTP_FROM: "QuickCheck Hub <sender@example.com>",
    PUBLIC_APP_URL: PUBLIC_APP,
    ...extra,
  };
}

function resendEnv(extra = {}) {
  return {
    RESEND_API_KEY: "re_test_not_real",
    PASSWORD_RESET_FROM_EMAIL: "QuickCheck Hub <noreply@example.com>",
    PUBLIC_APP_URL: PUBLIC_APP,
    ...extra,
  };
}

describe("smtpTransport config helpers", () => {
  it("is unconfigured when required SMTP fields are missing", () => {
    assert.equal(getSmtpConfig({}).configured, false);
    assert.equal(
      getSmtpConfig({
        SMTP_HOST: "smtp.gmail.com",
        SMTP_USER: "sender@example.com",
      }).configured,
      false
    );
  });

  it("parses port/secure defaults without exposing secrets", () => {
    assert.equal(parseSmtpSecure("false"), false);
    assert.equal(parseSmtpSecure("true"), true);
    assert.equal(parseSmtpPort("", false), 587);
    assert.equal(parseSmtpPort("", true), 465);
    assert.equal(parseSmtpPort("587", false), 587);

    const cfg = getSmtpConfig(smtpEnv());
    assert.equal(cfg.configured, true);
    assert.equal(cfg.host, "smtp.gmail.com");
    assert.equal(cfg.port, 587);
    assert.equal(cfg.secure, false);
    // Ensure helper returns pass for auth wiring but tests never print it.
    assert.equal(typeof cfg.pass, "string");
    assert.ok(cfg.pass.length > 0);
  });

  it("sendSmtpEmail succeeds with injected transport mock", async () => {
    let sent = null;
    const result = await sendSmtpEmail(
      {
        to: "user@example.com",
        subject: "Hello",
        text: "plain",
        html: "<p>plain</p>",
      },
      {
        env: smtpEnv(),
        createTransportImpl: () => ({
          fromEmail: "QuickCheck Hub <sender@example.com>",
          transport: {
            sendMail: async (payload) => {
              sent = payload;
              return { messageId: "mock-1" };
            },
          },
        }),
      }
    );
    assert.equal(result.ok, true);
    assert.equal(result.transport, "smtp");
    assert.equal(sent.to, "user@example.com");
    assert.equal(sent.subject, "Hello");
    assert.match(String(sent.from), /sender@example\.com/);
  });

  it("sendSmtpEmail fails closed on transport send error without Resend fallback", async () => {
    const result = await sendSmtpEmail(
      {
        to: "user@example.com",
        subject: "Hello",
        text: "plain",
        html: "<p>plain</p>",
      },
      {
        env: smtpEnv(),
        createTransportImpl: () => ({
          fromEmail: "QuickCheck Hub <sender@example.com>",
          transport: {
            sendMail: async () => {
              const err = new Error("smtp down");
              err.name = "SMTPConnectionError";
              err.responseCode = 454;
              throw err;
            },
          },
        }),
      }
    );
    assert.equal(result.ok, false);
    assert.equal(result.code, "EMAIL_PROVIDER_ERROR");
    assert.equal(result.providerStatus, 454);
  });
});

describe("transactionalEmail SMTP-first selection", () => {
  it("selects SMTP when SMTP and Resend are both present", () => {
    const cfg = getEmailConfig({ ...smtpEnv(), ...resendEnv() });
    assert.equal(cfg.configured, true);
    assert.equal(cfg.transport, "smtp");
    assert.equal(cfg.smtpConfigured, true);
    assert.equal(cfg.resendConfigured, true);
    assert.match(cfg.fromEmail, /sender@example\.com/);
  });

  it("falls back to Resend only when SMTP is incomplete", () => {
    const cfg = getEmailConfig({
      ...resendEnv(),
      SMTP_HOST: "smtp.gmail.com",
      SMTP_USER: "sender@example.com",
      // missing SMTP_PASS / SMTP_FROM
    });
    assert.equal(cfg.configured, true);
    assert.equal(cfg.transport, "resend");
  });

  it("sends via SMTP mock and never calls Resend fetch", async () => {
    let fetchCalled = 0;
    let smtpCalled = 0;
    const result = await sendTransactionalEmail(
      {
        to: "applicant@example.com",
        subject: "Verify",
        text: "link",
        html: "<p>link</p>",
      },
      {
        env: { ...smtpEnv(), ...resendEnv() },
        fetchImpl: async () => {
          fetchCalled += 1;
          return { ok: true };
        },
        sendSmtpEmailImpl: async () => {
          smtpCalled += 1;
          return { ok: true, transport: "smtp" };
        },
      }
    );
    assert.equal(result.ok, true);
    assert.equal(result.transport, "smtp");
    assert.equal(smtpCalled, 1);
    assert.equal(fetchCalled, 0);
  });

  it("does not fall back to Resend after SMTP failure", async () => {
    let fetchCalled = 0;
    const result = await sendTransactionalEmail(
      {
        to: "applicant@example.com",
        subject: "Verify",
        text: "link",
        html: "<p>link</p>",
      },
      {
        env: { ...smtpEnv(), ...resendEnv() },
        fetchImpl: async () => {
          fetchCalled += 1;
          return { ok: true };
        },
        sendSmtpEmailImpl: async () => ({
          ok: false,
          code: "EMAIL_PROVIDER_ERROR",
          message: "Email provider rejected the message.",
          category: "smtp_rejected",
          providerStatus: 535,
        }),
      }
    );
    assert.equal(result.ok, false);
    assert.equal(result.code, "EMAIL_PROVIDER_ERROR");
    assert.equal(fetchCalled, 0);
  });

  it("uses Resend when SMTP is absent", async () => {
    let fetchCalled = 0;
    const result = await sendTransactionalEmail(
      {
        to: "applicant@example.com",
        subject: "Verify",
        text: "link",
        html: "<p>link</p>",
      },
      {
        env: resendEnv(),
        fetchImpl: async (url, init) => {
          fetchCalled += 1;
          assert.match(String(url), /api\.resend\.com/);
          const body = JSON.parse(init.body);
          assert.equal(body.to[0], "applicant@example.com");
          return { ok: true };
        },
      }
    );
    assert.equal(result.ok, true);
    assert.equal(result.transport, "resend");
    assert.equal(fetchCalled, 1);
  });

  it("preserves verification template and frontend link shape under SMTP config", () => {
    const cfg = getEmailConfig(smtpEnv());
    const link = buildVerificationLink(cfg.publicAppUrl, "tok123");
    assert.match(link, /\/verify-email\?token=tok123/);
    assert.doesNotMatch(link, /\/api\/auth\/verify-email/);
    const content = templateSignupVerification({
      name: "Ada",
      verifyLink: link,
      expiresHours: 24,
    });
    assert.match(content.subject, /Verify/i);
    assert.match(content.text, /Ada/);
    assert.match(content.text, /tok123/);
    assert.doesNotMatch(content.text, /SMTP_PASS|RESEND_API_KEY/i);
  });
});

describe("passwordResetEmail SMTP-first selection", () => {
  it("selects SMTP first and preserves reset link fragment", async () => {
    const cfg = getResetEmailConfig({ ...smtpEnv(), ...resendEnv() });
    assert.equal(cfg.transport, "smtp");
    const link = buildResetLink(cfg.publicAppUrl, "reset-token-xyz");
    assert.equal(link, `${PUBLIC_APP}/reset-password#reset-token-xyz`);

    let fetchCalled = 0;
    let smtpPayload = null;
    const result = await sendPasswordResetEmail(
      { to: "user@example.com", rawToken: "reset-token-xyz", expiresMinutes: 15 },
      {
        env: { ...smtpEnv(), ...resendEnv() },
        fetchImpl: async () => {
          fetchCalled += 1;
          return { ok: true };
        },
        sendSmtpEmailImpl: async (payload) => {
          smtpPayload = payload;
          return { ok: true, transport: "smtp" };
        },
      }
    );
    assert.equal(result.ok, true);
    assert.equal(result.transport, "smtp");
    assert.equal(fetchCalled, 0);
    assert.match(smtpPayload.text, /reset-password#reset-token-xyz/);
    assert.match(smtpPayload.html, /reset-password#reset-token-xyz/);
  });

  it("does not call Resend after SMTP reset failure", async () => {
    let fetchCalled = 0;
    const result = await sendPasswordResetEmail(
      { to: "user@example.com", rawToken: "t", expiresMinutes: 15 },
      {
        env: { ...smtpEnv(), ...resendEnv() },
        fetchImpl: async () => {
          fetchCalled += 1;
          return { ok: true };
        },
        sendSmtpEmailImpl: async () => ({
          ok: false,
          code: "EMAIL_PROVIDER_ERROR",
          message: "Email provider rejected the message.",
        }),
      }
    );
    assert.equal(result.ok, false);
    assert.equal(result.code, "EMAIL_PROVIDER_ERROR");
    assert.equal(fetchCalled, 0);
  });

  it("uses Resend fallback when SMTP is not configured", async () => {
    let fetchCalled = 0;
    const result = await sendPasswordResetEmail(
      { to: "user@example.com", rawToken: "t", expiresMinutes: 15 },
      {
        env: resendEnv(),
        fetchImpl: async () => {
          fetchCalled += 1;
          return { ok: true };
        },
      }
    );
    assert.equal(result.ok, true);
    assert.equal(result.transport, "resend");
    assert.equal(fetchCalled, 1);
  });
});

describe("source contracts — SMTP primary, Resend retained", () => {
  it("keeps Resend fallback code and SMTP helper wiring", () => {
    const root = path.join(__dirname, "..");
    const transactional = fs.readFileSync(
      path.join(root, "services", "transactionalEmail.js"),
      "utf8"
    );
    const reset = fs.readFileSync(
      path.join(root, "services", "passwordResetEmail.js"),
      "utf8"
    );
    const appFull = fs.readFileSync(path.join(root, "appFull.js"), "utf8");
    const pkg = JSON.parse(
      fs.readFileSync(path.join(root, "package.json"), "utf8")
    );

    assert.ok(pkg.dependencies.nodemailer, "nodemailer must be a backend dependency");
    assert.match(transactional, /sendSmtpEmail/);
    assert.match(transactional, /api\.resend\.com/);
    assert.match(transactional, /transport === "smtp"/);
    assert.match(reset, /sendSmtpEmail/);
    assert.match(reset, /api\.resend\.com/);
    assert.match(appFull, /SMTP_HOST|getSmtpConfig/);
    assert.match(appFull, /Transactional email transport: SMTP/);
  });
});
