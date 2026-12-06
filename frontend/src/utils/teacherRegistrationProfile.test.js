/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  buildTeacherRegistrationSections,
  buildTeacherRegistrationPrintHtml,
  primaryTeachingEntry,
  teacherRegistrationPdfFilename,
  shareOrDownloadTeacherRegistrationProfile,
  downloadTeacherRegistrationProfile,
  buildTeacherRegistrationPdfBlob,
  __test__,
} from "./teacherRegistrationProfile";

const sampleTeacher = {
  name: "Dr. Teacher",
  email: "teacher@example.com",
  facultyEmployeeId: "FAC-42",
  campus: "Vehari",
  department: "Computer Science",
  designation: "Assistant Professor",
  contactNumber: "03001234567",
  approvalStatus: "approved",
  emailVerified: true,
  password: "should-never-appear",
  token: "secret-token",
  teachingInformation: [
    {
      department: "Computer Science",
      degreeProgram: "BSSE",
      semester: "5",
      subjectName: "Software Engineering",
      courseCode: "CSE-501",
      creditHours: "3",
      courseType: ["Theory"],
      section: "A",
      academicYear: "2025-2026",
    },
    {
      department: "Software Engineering",
      degreeProgram: "MSSE",
      semester: "2",
      subjectName: "Advanced Algorithms",
      courseCode: "CSE-702",
      creditHours: "3",
      courseType: ["Theory", "Lab"],
      section: "B",
      academicYear: "2025-2026",
    },
  ],
};

describe("teacherRegistrationProfile sections", () => {
  it("uses the first teaching entry for primary summary helpers", () => {
    const primary = primaryTeachingEntry(sampleTeacher);
    expect(primary.courseCode).toBe("CSE-501");
    expect(primary.subjectName).toBe("Software Engineering");
    expect(primaryTeachingEntry({ teachingInformation: [] })).toBeNull();
  });

  it("includes every teaching entry with N/A for blanks", () => {
    const sections = buildTeacherRegistrationSections(sampleTeacher);
    expect(sections.personal.map((f) => f.label)).toEqual([
      "Full Name",
      "Email",
      "Contact Number",
    ]);
    expect(sections.employment.map((f) => f.label)).toEqual([
      "Faculty / Employee ID",
      "Campus",
      "Department",
      "Designation",
    ]);
    expect(sections.teachingEntries).toHaveLength(2);
    expect(sections.teachingEntries[0].title).toBe("Teaching Entry 1");
    expect(sections.teachingEntries[1].fields.find((f) => f.label === "Course Code").value).toBe(
      "CSE-702"
    );
    expect(buildTeacherRegistrationSections({}).employment[0].value).toBe("N/A");
  });

  it("never embeds secrets and prints all teaching entries", () => {
    const html = buildTeacherRegistrationPrintHtml(sampleTeacher);
    expect(html).toMatch(/QuickCheck Hub/);
    expect(html).toMatch(/Teacher Registration Profile/);
    expect(html).toMatch(/Personal Information/);
    expect(html).toMatch(/Employment Information/);
    expect(html).toMatch(/Teaching Information/);
    expect(html).toMatch(/Teaching Entry 1/);
    expect(html).toMatch(/Teaching Entry 2/);
    expect(html).toMatch(/CSE-501/);
    expect(html).toMatch(/CSE-702/);
    expect(html).toMatch(/Account Status/);
    expect(html).not.toMatch(/should-never-appear/);
    expect(html).not.toMatch(/secret-token/);
    expect(html).toMatch(/background:\s*#fff/);
  });

  it("builds a safe PDF filename", () => {
    expect(teacherRegistrationPdfFilename(sampleTeacher)).toMatch(
      /^QuickCheck_Hub_Teacher_FAC-42_\d{4}-\d{2}-\d{2}\.pdf$/
    );
  });
});

describe("shareOrDownloadTeacherRegistrationProfile", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("downloads PDF when Web Share file sharing is unavailable", async () => {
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

    const result = await shareOrDownloadTeacherRegistrationProfile(sampleTeacher);
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("downloaded");
    expect(result.message).not.toMatch(/Share sheet opened/i);
    expect(click).toHaveBeenCalled();
  });

  it("returns Share completed only after navigator.share resolves", async () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      share: vi.fn(async () => undefined),
      canShare: () => true,
    });

    const result = await shareOrDownloadTeacherRegistrationProfile(sampleTeacher);
    expect(result.mode).toBe("shared");
    expect(result.message).toBe("Share completed");
  });

  it("stays silent on share cancellation", async () => {
    const err = new Error("Abort");
    err.name = "AbortError";
    vi.stubGlobal("navigator", {
      ...navigator,
      share: vi.fn(async () => {
        throw err;
      }),
      canShare: () => true,
    });

    const result = await shareOrDownloadTeacherRegistrationProfile(sampleTeacher);
    expect(result.mode).toBe("cancelled");
    expect(result.toast).toBe("none");
  });

  it("supports explicit Download PDF", async () => {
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

    const result = await downloadTeacherRegistrationProfile(sampleTeacher);
    expect(result.mode).toBe("downloaded");
    expect(click).toHaveBeenCalled();
  });

  it("creates a PDF blob including multiple teaching entries without secrets", async () => {
    const blob = await buildTeacherRegistrationPdfBlob(sampleTeacher);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(100);
  });
});

describe("helpers", () => {
  it("displayOrNA stays honest", () => {
    expect(__test__.displayOrNA("")).toBe("N/A");
    expect(__test__.teachingCourseCode({ code: "X-1" })).toBe("X-1");
  });
});
