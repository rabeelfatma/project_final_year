/**
 * Focused registration/configuration tests for Sapling providers.
 * No secrets printed. No production DB.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const root = path.join(__dirname, "..");

describe("Sapling provider registration / configuration", () => {
  it("registers sapling adapters in both provider registries", () => {
    const aiSrc = fs.readFileSync(
      path.join(root, "services/aiDetectionProvider.js"),
      "utf8"
    );
    const plagSrc = fs.readFileSync(
      path.join(root, "services/plagiarismProvider.js"),
      "utf8"
    );
    assert.match(aiSrc, /sapling:\s*require\("\.\/aiDetection\/saplingAdapter"\)/);
    assert.match(plagSrc, /sapling:\s*require\("\.\/plagiarism\/saplingAdapter"\)/);
    assert.ok(fs.existsSync(path.join(root, "services/aiDetection/saplingAdapter.js")));
    assert.ok(fs.existsSync(path.join(root, "services/plagiarism/saplingAdapter.js")));
  });

  it("reports connected only when provider id is sapling and key present", () => {
    // Fresh requires avoid polluted caches from other tests.
    for (const rel of [
      "services/aiDetection/saplingAdapter.js",
      "services/plagiarism/saplingAdapter.js",
      "services/aiDetectionProvider.js",
      "services/plagiarismProvider.js",
      "services/sapling/client.js",
    ]) {
      delete require.cache[require.resolve(path.join(root, rel))];
    }
    const ai = require("../services/aiDetectionProvider");
    const plag = require("../services/plagiarismProvider");

    const connectedEnv = {
      AI_DETECTION_PROVIDER: "sapling",
      PLAGIARISM_PROVIDER: "sapling",
      SAPLING_API_KEY: "test-key-not-real",
    };
    assert.equal(ai.resolveAdapter(connectedEnv).id, "sapling");
    assert.equal(plag.resolveAdapter(connectedEnv).id, "sapling");
    assert.equal(ai.isConfigured(connectedEnv), true);
    assert.equal(plag.isConfigured(connectedEnv), true);
    assert.equal(ai.getConnectionState(connectedEnv).connected, true);
    assert.equal(plag.getConnectionState(connectedEnv).connected, true);

    const missingKey = {
      AI_DETECTION_PROVIDER: "sapling",
      PLAGIARISM_PROVIDER: "sapling",
      SAPLING_API_KEY: "",
    };
    assert.equal(ai.isConfigured(missingKey), false);
    assert.equal(plag.isConfigured(missingKey), false);

    const noneEnv = {
      AI_DETECTION_PROVIDER: "none",
      PLAGIARISM_PROVIDER: "none",
      SAPLING_API_KEY: "test-key-not-real",
    };
    assert.equal(ai.getConnectionState(noneEnv).connected, false);
    assert.equal(plag.getConnectionState(noneEnv).connected, false);
  });

  it("keeps AI and plagiarism adapter selection independent", () => {
    for (const rel of [
      "services/aiDetectionProvider.js",
      "services/plagiarismProvider.js",
    ]) {
      delete require.cache[require.resolve(path.join(root, rel))];
    }
    const ai = require("../services/aiDetectionProvider");
    const plag = require("../services/plagiarismProvider");
    const env = {
      AI_DETECTION_PROVIDER: "sapling",
      PLAGIARISM_PROVIDER: "none",
      SAPLING_API_KEY: "test-key-not-real",
    };
    assert.equal(ai.isConfigured(env), true);
    assert.equal(plag.isConfigured(env), false);
  });
});
