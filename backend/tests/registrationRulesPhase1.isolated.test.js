/**
 * Phase 1 — remove old public-registration rules (isolated mocks only).
 * No MongoDB connection, no production DB, no seeds.
 */
const assert = require("node:assert/strict");
const { describe, it, beforeEach, afterEach } = require("node:test");
const path = require("path");
const fs = require("fs");

const { validStudentProfile, validTeacherProfile } = require("./fixtures/registrationProfiles");
const controllerPath = path.resolve(__dirname, "../controllers/authController.js");
const userPath = path.resolve(__dirname, "../models/User.js");
const tokenPath = path.resolve(__dirname, "../utils/tokenUtils.js");
const rateLimitModelPath = path.resolve(__dirname, "../models/AuthRateLimit.js");
const rateLimitServicePath = path.resolve(__dirname, "../services/authRateLimit.js");
const transactionalEmailPath = path.resolve(
  __dirname,
  "../services/transactionalEmail.js"
);
const emailVerificationPath = path.resolve(
  __dirname,
  "../services/emailVerificationService.js"
);

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function installSignupMocks({ emailConfigured = true, sendOk = true } = {}) {
  require.cache[transactionalEmailPath] = {
    id: transactionalEmailPath,
    filename: transactionalEmailPath,
    loaded: true,
    exports: {
      getEmailConfig: () => ({
        configured: emailConfigured,
        apiKey: emailConfigured ? "re_test" : "",
        fromEmail: emailConfigured ? "QuickCheck Hub <noreply@example.com>" : "",
        publicAppUrl: emailConfigured ? "https://app.example.com" : "",
      }),
      sendTransactionalEmail: async () =>
        sendOk
          ? { ok: true }
          : { ok: false, code: "EMAIL_PROVIDER_ERROR", message: "fail" },
    },
  };
  require.cache[emailVerificationPath] = {
    id: emailVerificationPath,
    filename: emailVerificationPath,
    loaded: true,
    exports: {
      issueEmailVerificationToken: async () => ({
        rawToken: "a".repeat(64),
        expiresHours: 24,
      }),
      sendSignupVerificationEmail: async () =>
        sendOk
          ? { ok: true }
          : { ok: false, code: "EMAIL_PROVIDER_ERROR", message: "fail" },
      verifyEmailWithToken: async () => ({
        ok: true,
        status: 200,
        message: "ok",
      }),
      resendVerificationEmail: async () => ({
        ok: true,
        status: 200,
        message: "If an unverified registration exists...",
      }),
      createDefaultDeps: () => ({}),
    },
  };
  require.cache[rateLimitServicePath] = {
    id: rateLimitServicePath,
    filename: rateLimitServicePath,
    loaded: true,
    exports: {
      assertWithinRateLimit: async () => ({ ok: true }),
      DEFAULT_WINDOW_MS: 60_000,
    },
  };
  require.cache[rateLimitModelPath] = {
    id: rateLimitModelPath,
    filename: rateLimitModelPath,
    loaded: true,
    exports: {},
  };
  require.cache[tokenPath] = {
    id: tokenPath,
    filename: tokenPath,
    loaded: true,
    exports: () => "jwt-test",
  };
}

function loadAuthController(userMock) {
  delete require.cache[controllerPath];
  installSignupMocks({ emailConfigured: true, sendOk: true });
  require.cache[userPath] = {
    id: userPath,
    filename: userPath,
    loaded: true,
    exports: userMock,
  };
  delete require.cache[require.resolve("../utils/authPassword")];
  delete require.cache[require.resolve("../utils/emailValidation")];
  return require(controllerPath);
}

describe("Phase 1 public registration rule removals", () => {
  let createdPayload = null;

  beforeEach(() => {
    createdPayload = null;
  });

  afterEach(() => {
    delete require.cache[controllerPath];
  });

  it("public student signup does not auto-generate registrationNumber", async () => {
    let countCalls = 0;
    const auth = loadAuthController({
      findOne: async () => null,
      countDocuments: async () => {
        countCalls += 1;
        return 0;
      },
      create: async (payload) => {
        createdPayload = payload;
        return { ...payload, _id: "u-student-1" };
      },
    });
    const res = mockRes();
    await auth.requestPublicSignup(
      {
        ip: "127.0.0.1",
        body: { name: "Ada Student", email: "ada.student@example.com", password: "Secure1!pass", confirmPassword: "Secure1!pass", role: "student", ...validStudentProfile({ registrationNumber: "FA22-BSE-101" }) },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.token, undefined);
    assert.equal(createdPayload.registrationNumber, "FA22-BSE-101");
    // Must keep the manually entered value — not an auto SP/FA + BCS sequence.
    assert.equal(countCalls, 0);
    assert.doesNotMatch(String(createdPayload.registrationNumber), /^SP\d{2}-BCS-\d{3}$/);
    assert.doesNotMatch(String(createdPayload.registrationNumber), /^FA\d{2}-BCS-\d{3}$/);
  });

  it("public teacher signup does not set department to CS", async () => {
    const auth = loadAuthController({
      findOne: async () => null,
      create: async (payload) => {
        createdPayload = payload;
        return { ...payload, _id: "u-teacher-1" };
      },
    });
    const res = mockRes();
    await auth.requestPublicSignup(
      {
        ip: "127.0.0.1",
        body: { name: "Ada Teacher", email: "ada.teacher@example.com", password: "Secure1!pass", confirmPassword: "Secure1!pass", role: "teacher", ...validTeacherProfile() },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(createdPayload.department, "Department of Computer Science");
    assert.notEqual(createdPayload.department, "CS");
  });

  it("public student signup does not default department to CS", async () => {
    const auth = loadAuthController({
      findOne: async () => null,
      create: async (payload) => {
        createdPayload = payload;
        return { ...payload, _id: "u-student-2" };
      },
    });
    const res = mockRes();
    await auth.requestPublicSignup(
      {
        ip: "127.0.0.1",
        body: { name: "Ada Student", email: "ada.student2@example.com", password: "Secure1!pass", confirmPassword: "Secure1!pass", role: "student", ...validStudentProfile({ registrationNumber: "FA22-BSE-102" }) },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.notEqual(createdPayload.department, "CS");
    assert.equal(createdPayload.department, "Department of Computer Science");
    assert.equal(createdPayload.registrationNumber, "FA22-BSE-102");
    assert.equal(createdPayload.batch, "2022");
  });

  it("reapply does not auto-generate a missing registrationNumber", async () => {
    const doc = {
      _id: "rej-1",
      name: "Rejected Student",
      email: "rej@example.com",
      role: "student",
      password: "$2a$10$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUV",
      approvalStatus: "rejected",
      reapplicationDisabled: false,
      emailVerified: false,
      applicationAttempt: 1,
      applicationHistory: [],
      registrationNumber: null,
      save: async function save() {
        return this;
      },
    };
    let countCalls = 0;
    const auth = loadAuthController({
      findById: async () => doc,
      findOne: async (query) => {
        if (query && query.email === "rej@example.com") return doc;
        return null;
      },
      countDocuments: async () => {
        countCalls += 1;
        return 0;
      },
      create: async () => {
        throw new Error("must not create");
      },
    });
    const res = mockRes();
    await auth.reapplyPublicSignup(
      {
        ip: "127.0.0.1",
        body: { name: "Rejected Student", email: "rej@example.com", accountEmail: "rej@example.com", accountId: "rej-1", password: "Secure1!pass", confirmPassword: "Secure1!pass", role: "student", ...validStudentProfile({ registrationNumber: "SP23-BCS-015" }) },
      },
      res
    );
    assert.equal(res.statusCode, 200);
    // Manually submitted value is persisted; sequence generator is not used.
    assert.equal(doc.registrationNumber, "SP23-BCS-015");
    assert.equal(countCalls, 0);
    assert.equal(doc.approvalStatus, "pending");
    assert.equal(doc.isAllowedLogin, false);
    assert.equal(doc.emailVerified, false);
  });

  it("admin create without department does not force CS", async () => {
    const auth = loadAuthController({
      findOne: async () => null,
      create: async (payload) => {
        createdPayload = payload;
        return {
          ...payload,
          _id: "admin-created-1",
          toObject() {
            return { ...this };
          },
        };
      },
    });
    const res = mockRes();
    await auth.registerUser(
      {
        user: { role: "admin", _id: "admin1" },
        body: {
          name: "Admin Created",
          email: "admin.created@example.com",
          password: "Secure1!pass",
          role: "student",
        },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(createdPayload.department, undefined);
    assert.equal(createdPayload.registrationNumber, undefined);
  });

  it("admin create may still supply an explicit department including non-CS/SE", async () => {
    const auth = loadAuthController({
      findOne: async () => null,
      create: async (payload) => {
        createdPayload = payload;
        return {
          ...payload,
          _id: "admin-created-2",
          toObject() {
            return { ...this };
          },
        };
      },
    });
    const res = mockRes();
    await auth.registerUser(
      {
        user: { role: "admin", _id: "admin1" },
        body: {
          name: "EE Student",
          email: "ee.student@example.com",
          password: "Secure1!pass",
          role: "student",
          department: "Electrical Engineering",
        },
      },
      res
    );
    assert.equal(res.statusCode, 201);
    assert.equal(createdPayload.department, "Electrical Engineering");
    assert.equal(createdPayload.registrationNumber, undefined);
  });
});

describe("Phase 1 User department schema (no CS/SE-only enum)", () => {
  it("User.js no longer declares a CS/SE-only enum or CS default", () => {
    const source = fs.readFileSync(userPath, "utf8");
    assert.doesNotMatch(source, /enum:\s*\[\s*["']CS["']\s*,\s*["']SE["']\s*\]/);
    assert.doesNotMatch(source, /default:\s*["']CS["']/);
    assert.match(source, /department:\s*\{/);
  });

  it("mongoose schema accepts non-CS/SE department values", () => {
    // Load real User model with a stubbed mongoose connection-free schema compile.
    delete require.cache[userPath];
    let User;
    try {
      User = require(userPath);
    } catch (err) {
      assert.fail(`Unable to load User model: ${err.message}`);
    }
    const pathDept = User.schema.path("department");
    assert.ok(pathDept, "department path exists");
    assert.equal(pathDept.enumValues == null || pathDept.enumValues.length === 0, true);
    // Validate a document-shaped payload without DB I/O.
    const doc = new User({
      name: "Campus Applicant",
      email: `campus.applicant.${Date.now()}@example.com`,
      role: "student",
      department: "Electrical Engineering",
      password: "hashed-placeholder",
    });
    const err = doc.validateSync();
    assert.equal(err, undefined);
    assert.equal(doc.department, "Electrical Engineering");
  });
});

describe("Phase 1 source contracts: public signup no SP/FA generator", () => {
  it("authController public signup/reapply no longer contain SP/FA BCS generators", () => {
    const source = fs.readFileSync(controllerPath, "utf8");
    assert.doesNotMatch(source, /\$\{season\}\$\{year\}-BCS-/);
    assert.doesNotMatch(source, /department:\s*["']CS["']/);
    // Auto sequence generation removed from registration flows.
    assert.doesNotMatch(source, /padStart\(3,\s*["']0["']\)/);
  });
});
