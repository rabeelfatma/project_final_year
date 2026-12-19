const { describe, it, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const utilPath = path.resolve(__dirname, "../utils/recaptchaVerify.js");

function loadUtil() {
  delete require.cache[utilPath];
  return require(utilPath);
}

describe("recaptchaVerify", () => {
  const originalFetch = global.fetch;
  const originalSecret = process.env.RECAPTCHA_SECRET_KEY;

  beforeEach(() => {
    delete process.env.RECAPTCHA_SECRET_KEY;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalSecret == null) delete process.env.RECAPTCHA_SECRET_KEY;
    else process.env.RECAPTCHA_SECRET_KEY = originalSecret;
    delete require.cache[utilPath];
  });

  it("skips verification when secret is not configured", async () => {
    const { verifyRecaptchaToken, isRecaptchaConfigured } = loadUtil();
    assert.equal(isRecaptchaConfigured(), false);
    const result = await verifyRecaptchaToken("");
    assert.equal(result.ok, true);
    assert.equal(result.skipped, true);
  });

  it("rejects missing token when secret is configured", async () => {
    process.env.RECAPTCHA_SECRET_KEY = "test-secret";
    const { verifyRecaptchaToken } = loadUtil();
    const result = await verifyRecaptchaToken("");
    assert.equal(result.ok, false);
    assert.match(result.message, /CAPTCHA/i);
  });

  it("accepts Google siteverify success payloads", async () => {
    process.env.RECAPTCHA_SECRET_KEY = "test-secret";
    global.fetch = mock.fn(async () => ({
      json: async () => ({ success: true }),
    }));
    const { verifyRecaptchaToken } = loadUtil();
    const result = await verifyRecaptchaToken("client-token", "127.0.0.1");
    assert.equal(result.ok, true);
    assert.equal(global.fetch.mock.calls.length, 1);
  });

  it("rejects Google siteverify failure payloads", async () => {
    process.env.RECAPTCHA_SECRET_KEY = "test-secret";
    global.fetch = mock.fn(async () => ({
      json: async () => ({ success: false, "error-codes": ["invalid-input-response"] }),
    }));
    const { verifyRecaptchaToken } = loadUtil();
    const result = await verifyRecaptchaToken("bad-token");
    assert.equal(result.ok, false);
    assert.match(result.message, /failed/i);
  });
});
