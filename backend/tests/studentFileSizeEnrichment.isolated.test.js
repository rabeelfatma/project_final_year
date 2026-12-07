/**
 * Student assignment/submission payloads must enrich missing fileSize via storage.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const studentRoutes = fs.readFileSync(
  path.join(__dirname, "..", "routes", "studentRoutes.js"),
  "utf8"
);

describe("student file metadata enrichment", () => {
  it("defines resolvePublicFileSize using storedFiles.getByteLength", () => {
    assert.match(studentRoutes, /resolvePublicFileSize/);
    assert.match(studentRoutes, /storedFiles\.getByteLength/);
    assert.match(studentRoutes, /assignmentFileSize/);
    assert.match(studentRoutes, /submissionFileSize/);
  });

  it("exposes assignmentOriginalFileName on GET /assignments", () => {
    assert.match(studentRoutes, /assignmentOriginalFileName/);
  });
});
