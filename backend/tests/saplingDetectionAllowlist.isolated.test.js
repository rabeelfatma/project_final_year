/**
 * Sapling Content Check gates — isolated from normal uploads / Gemini.
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const allowlist = require("../utils/uploadAllowlist");
const {
  SAPLING_DETECTION_EXTENSIONS,
  SAPLING_MAX_FILE_BYTES,
  NO_ELIGIBLE_MESSAGE,
  isSaplingDetectionExtension,
  evaluateSaplingDetectionFile,
  filterSaplingEligibleSubmissions,
  evaluateSaplingDetectionSubmission,
} = require("../utils/saplingDetectionAllowlist");

describe("academic allowlist gains .odt without Sapling-only shrinkage", () => {
  it("contains exactly 78 academic extensions including .odt", () => {
    assert.equal(allowlist.ACADEMIC_EXTENSIONS.length, 78);
    assert.equal(allowlist.ACADEMIC_EXTENSIONS.includes(".odt"), true);
    assert.equal(allowlist.MAX_DURABLE_FILE_BYTES, 200 * 1024 * 1024);
  });

  it("still allows non-Sapling academic types for normal uploads", () => {
    assert.equal(allowlist.isAllowedAcademicExtension("lab.py"), true);
    assert.equal(allowlist.isAllowedAcademicExtension("sheet.xlsx"), true);
    assert.equal(allowlist.isAllowedAcademicExtension("clip.mp4"), false);
  });
});

describe("Sapling detection allowlist", () => {
  it("lists exactly the 8 Sapling file-upload extensions", () => {
    assert.deepEqual([...SAPLING_DETECTION_EXTENSIONS], [
      ".pdf",
      ".docx",
      ".pptx",
      ".odt",
      ".txt",
      ".md",
      ".html",
      ".htm",
    ]);
    assert.equal(SAPLING_MAX_FILE_BYTES, 30 * 1024 * 1024);
  });

  it("accepts supported types at or under 30 MB", () => {
    assert.equal(isSaplingDetectionExtension("essay.PDF"), true);
    assert.equal(
      evaluateSaplingDetectionFile({
        originalFileName: "essay.docx",
        fileSize: SAPLING_MAX_FILE_BYTES,
      }).ok,
      true
    );
  });

  it("rejects unsupported types and files over 30 MB", () => {
    assert.equal(
      evaluateSaplingDetectionFile({ originalFileName: "lab.py" }).ok,
      false
    );
    assert.equal(
      evaluateSaplingDetectionFile({
        originalFileName: "big.pdf",
        fileSize: SAPLING_MAX_FILE_BYTES + 1,
      }).code,
      "SAPLING_FILE_TOO_LARGE"
    );
  });

  it("filters student solutions only — hides oversize and bad types", () => {
    const rows = [
      { _id: "1", originalFileName: "ok.pdf", fileSize: 1000, student: "s1" },
      { _id: "2", originalFileName: "code.py", fileSize: 1000, student: "s2" },
      {
        _id: "3",
        originalFileName: "huge.docx",
        fileSize: SAPLING_MAX_FILE_BYTES + 5,
        student: "s3",
      },
      {
        _id: "4",
        originalFileName: "question.pdf",
        fileSize: 1000,
        isTeacherReference: true,
      },
    ];
    const eligible = filterSaplingEligibleSubmissions(rows);
    assert.deepEqual(
      eligible.map((r) => r._id),
      ["1"]
    );
    assert.match(NO_ELIGIBLE_MESSAGE, /No eligible student solution/i);
  });

  it("async gate can resolve size via injected getByteLength", async () => {
    const ok = await evaluateSaplingDetectionSubmission(
      { originalFileName: "notes.md", file: "uploads/submissions/notes.md" },
      { getByteLength: async () => 2048 }
    );
    assert.equal(ok.ok, true);

    const tooBig = await evaluateSaplingDetectionSubmission(
      { originalFileName: "notes.md", file: "uploads/submissions/notes.md" },
      { getByteLength: async () => SAPLING_MAX_FILE_BYTES + 10 }
    );
    assert.equal(tooBig.code, "SAPLING_FILE_TOO_LARGE");

    const unknown = await evaluateSaplingDetectionSubmission(
      { originalFileName: "notes.md", file: "uploads/submissions/notes.md" },
      { getByteLength: async () => null }
    );
    assert.equal(unknown.code, "SAPLING_SIZE_UNKNOWN");
  });
});
