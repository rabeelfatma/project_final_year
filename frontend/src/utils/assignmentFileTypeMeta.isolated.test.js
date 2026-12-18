import { describe, it, expect } from "vitest";
import {
  ASSIGNMENT_FILE_TYPE_EXTENSIONS,
  assignmentFileTypeBadgeLabelLen,
  getFileTypeMeta,
} from "./assignmentFileTypeMeta.js";

const EXPECTED_EXTS = [
  "pdf", "doc", "docx", "txt", "md", "rtf",
  "csv", "tsv", "json", "xml", "yaml", "yml",
  "xlsx", "xls", "ods",
  "pptx", "ppt", "odp",
  "zip", "rar", "7z", "tar", "gz",
  "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "heic", "heif", "tif", "tiff",
  "mp3", "wav", "ogg", "aac", "flac", "m4a",
  "py", "ipynb", "js", "jsx", "ts", "tsx", "cpp", "c", "h", "hpp", "java", "php", "cs", "swift", "go", "rs", "kt", "kts", "sql",
  "html", "htm", "css", "scss", "sass", "less", "vue", "svelte",
  "sh", "bat", "ps1", "rb", "r", "m", "mm", "dart", "lua", "pl",
];

describe("getFileTypeMeta", () => {
  it("maps all 77 allowed extensions", () => {
    expect(EXPECTED_EXTS).toHaveLength(77);
    expect(ASSIGNMENT_FILE_TYPE_EXTENSIONS).toHaveLength(77);
    for (const ext of EXPECTED_EXTS) {
      expect(ASSIGNMENT_FILE_TYPE_EXTENSIONS).toContain(ext);
      const meta = getFileTypeMeta(`file.${ext}`);
      expect(meta.ext).toBe(ext);
      expect(meta.label).toBeTruthy();
      expect(meta.bg).toMatch(/^#/);
      expect(meta.metaLabel).toBe(ext.toUpperCase());
    }
  });

  it("handles filenames, query strings, and bare extensions", () => {
    expect(getFileTypeMeta("A03_Sorting_Algorithms.pptx").label).toBe("P");
    expect(getFileTypeMeta("A02_Linked_Lists.docx").label).toBe("W");
    expect(getFileTypeMeta("notes.pdf?v=1").label).toBe("PDF");
    expect(getFileTypeMeta("PY").label).toBe("PY");
    expect(getFileTypeMeta("report.json").label).toBe("{ }");
    expect(getFileTypeMeta("archive.zip").bg).toBe("#a16207");
    expect(getFileTypeMeta("shot.png").bg).toBe("#7c3aed");
    expect(getFileTypeMeta("track.mp3").bg).toBe("#db2777");
  });

  it("returns gray FILE / unknown badges", () => {
    expect(getFileTypeMeta("")).toMatchObject({
      label: "FILE",
      bg: "#4b5563",
      metaLabel: "FILE",
    });
    expect(getFileTypeMeta("readme")).toMatchObject({
      label: "FILE",
      bg: "#4b5563",
    });
    const unknown = getFileTypeMeta("weird.abcdefg");
    expect(unknown.label).toBe("ABCD");
    expect(unknown.bg).toBe("#4b5563");
    expect(unknown.metaLabel).toBe("ABCDEFG");
  });

  it("sizes badge label length classes", () => {
    expect(assignmentFileTypeBadgeLabelLen("W")).toBe(1);
    expect(assignmentFileTypeBadgeLabelLen("PY")).toBe(3);
    expect(assignmentFileTypeBadgeLabelLen("PDF")).toBe(3);
    expect(assignmentFileTypeBadgeLabelLen("{ }")).toBe(3);
    expect(assignmentFileTypeBadgeLabelLen("IPYNB")).toBe(4);
    expect(assignmentFileTypeBadgeLabelLen("C++")).toBe(3);
  });

  it("uses dark text for JS badges", () => {
    expect(getFileTypeMeta("app.js").color).toBe("#111");
  });
});
