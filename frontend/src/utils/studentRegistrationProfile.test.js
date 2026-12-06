/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  buildStudentRegistrationSections,
  buildStudentRegistrationPrintHtml,
  studentRegistrationPdfFilename,
  shareOrDownloadStudentRegistrationProfile,
  downloadStudentRegistrationProfile,
  buildStudentRegistrationPdfBlob,
  __test__,
} from "./studentRegistrationProfile";

const sampleStudent = {
  name: "Ada Student",
  email: "ada@example.com",
  registrationNumber: "FA22-BSE-042",
  campus: "COMSATS University Islamabad, Vehari Campus",
  department: "Department of Computer Science",
  program: "Bachelor of Software Engineering",
  degreeProgram: "Bachelor of Software Engineering",
  academicSession: "2022-2026",
  batch: "2022",
  currentSemester: 5,
  section: "A",
  password: "should-never-appear",
  token: "secret-token",
};

describe("studentRegistrationProfile sections", () => {
  it("exposes personal, registration, and academic fields with N/A for blanks", () => {
    const sections = buildStudentRegistrationSections(sampleStudent);
    expect(sections.personal.map((f) => f.label)).toEqual(["Full Name", "Email"]);
    expect(sections.registration.map((f) => f.label)).toEqual([
      "Registration Number",
      "Campus",
      "Department",
    ]);
    expect(sections.academic.map((f) => f.label)).toEqual([
      "Program",
      "Degree Program",
      "Academic Session",
      "Batch",
      "Current Semester",
      "Section",
    ]);
    expect(sections.personal[0].value).toBe("Ada Student");
    expect(buildStudentRegistrationSections({}).registration[0].value).toBe("N/A");
  });

  it("never embeds password or token secrets in print HTML", () => {
    const html = buildStudentRegistrationPrintHtml(sampleStudent);
    expect(html).toMatch(/QuickCheck Hub/);
    expect(html).toMatch(/Student Registration Profile/);
    expect(html).toMatch(/Personal Information/);
    expect(html).toMatch(/Registration Information/);
    expect(html).toMatch(/Academic Information/);
    expect(html).toMatch(/FA22-BSE-042/);
    expect(html).not.toMatch(/should-never-appear/);
    expect(html).not.toMatch(/secret-token/);
    expect(html).toMatch(/@page/);
    expect(html).toMatch(/background:\s*#fff/);
  });

  it("builds a safe PDF filename", () => {
    expect(studentRegistrationPdfFilename(sampleStudent)).toMatch(
      /^QuickCheck_Hub_Student_FA22-BSE-042_\d{4}-\d{2}-\d{2}\.pdf$/
    );
  });
});

describe("shareOrDownloadStudentRegistrationProfile", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("downloads PDF when Web Share file sharing is unavailable", async () => {
    const click = vi.fn();
    const createObjectURL = vi.fn(() => "blob:mock-pdf");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", {
      createObjectURL,
      revokeObjectURL,
    });
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag, options) => {
      const el = originalCreate(tag, options);
      if (tag === "a") {
        el.click = click;
      }
      return el;
    });

    const result = await shareOrDownloadStudentRegistrationProfile(sampleStudent);
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("downloaded");
    expect(result.message).toMatch(/manually/i);
    expect(result.message).not.toMatch(/Share sheet opened/i);
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
  });

  it("returns Share completed only after navigator.share resolves", async () => {
    const share = vi.fn(async () => undefined);
    const canShare = vi.fn(() => true);
    vi.stubGlobal("navigator", {
      ...navigator,
      share,
      canShare,
    });

    const result = await shareOrDownloadStudentRegistrationProfile(sampleStudent);
    expect(share).toHaveBeenCalled();
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("shared");
    expect(result.message).toBe("Share completed");
    expect(result.message).not.toMatch(/Share sheet opened/i);
  });

  it("stays silent when the user cancels sharing", async () => {
    const err = new Error("Abort");
    err.name = "AbortError";
    const share = vi.fn(async () => {
      throw err;
    });
    vi.stubGlobal("navigator", {
      ...navigator,
      share,
      canShare: () => true,
    });

    const result = await shareOrDownloadStudentRegistrationProfile(sampleStudent);
    expect(result.ok).toBe(false);
    expect(result.mode).toBe("cancelled");
    expect(result.toast).toBe("none");
    expect(result.message).toBe("");
  });

  it("reports a non-blocking error when sharing fails", async () => {
    const share = vi.fn(async () => {
      throw new Error("NotAllowedError");
    });
    vi.stubGlobal("navigator", {
      ...navigator,
      share,
      canShare: () => true,
    });

    const result = await shareOrDownloadStudentRegistrationProfile(sampleStudent);
    expect(result.ok).toBe(false);
    expect(result.mode).toBe("error");
    expect(result.toast).toBe("error");
    expect(result.message).toMatch(/fail|Download PDF/i);
  });

  it("always supports explicit Download PDF", async () => {
    const click = vi.fn();
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:mock-pdf"),
      revokeObjectURL: vi.fn(),
    });
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag, options) => {
      const el = originalCreate(tag, options);
      if (tag === "a") el.click = click;
      return el;
    });

    const result = await downloadStudentRegistrationProfile(sampleStudent);
    expect(result.mode).toBe("downloaded");
    expect(click).toHaveBeenCalled();
  });

  it("creates a PDF blob without secrets", async () => {
    const blob = await buildStudentRegistrationPdfBlob(sampleStudent);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(100);
  });
});

describe("helpers", () => {
  it("displayOrNA and escapeHtml stay safe", () => {
    expect(__test__.displayOrNA("  ")).toBe("N/A");
    expect(__test__.escapeHtml(`<script>"x"`)).toBe("&lt;script&gt;&quot;x&quot;");
  });
});
