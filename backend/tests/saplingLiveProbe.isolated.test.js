/**
 * Optional live Sapling probe — runs ONLY when SAPLING_API_KEY is set locally.
 * Uses a synthetic temp .txt file. Never touches production student files or DB.
 * Does not print the API key.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// Load local env without logging values.
try {
  require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
} catch {
  /* optional */
}

const keyPresent = Boolean(String(process.env.SAPLING_API_KEY || "").trim());

describe("Sapling live provider probe (optional)", { skip: !keyPresent }, () => {
  const sample =
    "Photosynthesis is a system of biological processes by which photosynthetic organisms, such as most plants, algae, and cyanobacteria, convert light energy, typically from sunlight, into the chemical energy necessary to fuel their metabolism. In this field report we measured weekly algae growth across twelve coastal stations. Additional analysis covered chlorophyll density, salinity gradients, and seasonal bloom timing for the coastal monitoring program.";

  it("file-aidetect accepts a synthetic txt upload", async () => {
    const { postSaplingFile, toPercent } = require("../services/sapling/client");
    const tmp = path.join(os.tmpdir(), `sapling-probe-${Date.now()}.txt`);
    fs.writeFileSync(tmp, sample, "utf8");
    try {
      const body = await postSaplingFile({
        path: "/file-aidetect",
        buffer: fs.readFileSync(tmp),
        fileName: "sapling-probe.txt",
        jsonParams: {},
        env: { SAPLING_API_KEY: process.env.SAPLING_API_KEY },
      });
      assert.ok(body && typeof body === "object");
      assert.ok(Number.isFinite(Number(body.score)));
      const pct = toPercent(body.score);
      assert.ok(pct !== null && pct >= 0 && pct <= 100);
      console.log(
        JSON.stringify({
          liveProbe: "file-aidetect",
          httpImplied: 200,
          hasScore: true,
          hasVerdict: Boolean(body.verdict),
        })
      );
    } finally {
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* ignore */
      }
    }
  });

  it("file-plagiarism accepts a synthetic txt upload", async () => {
    const { postSaplingFile, toPercent } = require("../services/sapling/client");
    const tmp = path.join(os.tmpdir(), `sapling-plag-probe-${Date.now()}.txt`);
    fs.writeFileSync(tmp, sample, "utf8");
    try {
      const body = await postSaplingFile({
        path: "/file-plagiarism",
        buffer: fs.readFileSync(tmp),
        fileName: "sapling-plag-probe.txt",
        jsonParams: { include_minor_changes: true },
        env: { SAPLING_API_KEY: process.env.SAPLING_API_KEY },
      });
      assert.ok(body && typeof body === "object");
      assert.ok(Number.isFinite(Number(body.similarity)));
      const pct = toPercent(body.similarity);
      assert.ok(pct !== null && pct >= 0 && pct <= 100);
      console.log(
        JSON.stringify({
          liveProbe: "file-plagiarism",
          httpImplied: 200,
          hasSimilarity: true,
          sourceCount: Array.isArray(body.sources) ? body.sources.length : 0,
        })
      );
    } finally {
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* ignore */
      }
    }
  });
});
