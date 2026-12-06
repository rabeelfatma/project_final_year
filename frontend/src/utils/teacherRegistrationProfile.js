/**
 * Teacher registration profile helpers for Admin View / Print / PDF / Share
 * and Teacher My Profile export.
 * Never includes password, hashes, tokens, or other secrets.
 */

import {
  displayOrNA,
  escapeHtml,
  safeFilePart,
  downloadBlob,
  printHtmlDocument,
  renderProfilePrintShell,
  renderSectionHtml,
  renderFieldRowsHtml,
  shareOrDownloadPdfFile,
  writeSimplePdfDocument,
} from "./profileDocumentExport";

function formatCourseType(value) {
  if (Array.isArray(value)) {
    const joined = value
      .map((v) => String(v || "").trim())
      .filter(Boolean)
      .join(", ");
    return joined || "N/A";
  }
  return displayOrNA(value?.courseTypeLabel || value);
}

function teachingCourseCode(entry) {
  return entry?.courseCode || entry?.code || entry?.course_code || "";
}

function accountStatusLabel(teacher) {
  if (teacher?.isAllowedLogin === false) return "Login disabled";
  const status = String(teacher?.approvalStatus || "").toLowerCase();
  if (status === "pending") return "Pending";
  if (status === "rejected") return "Rejected";
  if (status === "approved" || !status) return "Approved";
  return displayOrNA(teacher?.approvalStatus);
}

export function primaryTeachingEntry(teacher) {
  const list = Array.isArray(teacher?.teachingInformation)
    ? teacher.teachingInformation
    : [];
  return list.length ? list[0] : null;
}

export function buildTeachingEntryFields(entry) {
  const courseTypeValue =
    entry?.courseTypeLabel ||
    (Array.isArray(entry?.courseType)
      ? entry.courseType.join(", ")
      : entry?.courseType);

  return [
    { label: "Department", value: displayOrNA(entry?.department) },
    { label: "Degree Program", value: displayOrNA(entry?.degreeProgram) },
    { label: "Semester", value: displayOrNA(entry?.semester) },
    { label: "Subject Name", value: displayOrNA(entry?.subjectName) },
    { label: "Course Code", value: displayOrNA(teachingCourseCode(entry)) },
    { label: "Credit Hours", value: displayOrNA(entry?.creditHours) },
    { label: "Course Type", value: formatCourseType(courseTypeValue) },
    { label: "Section", value: displayOrNA(entry?.section) },
    { label: "Academic Year", value: displayOrNA(entry?.academicYear) },
  ];
}

/**
 * Structured fields for print and PDF (no secrets). Includes every teaching entry.
 * Contact Number lives under Personal Information per Teacher My Profile requirements.
 */
export function buildTeacherRegistrationSections(teacher) {
  const teaching = Array.isArray(teacher?.teachingInformation)
    ? teacher.teachingInformation
    : [];

  return {
    personal: [
      { label: "Full Name", value: displayOrNA(teacher?.name) },
      { label: "Email", value: displayOrNA(teacher?.email) },
      { label: "Contact Number", value: displayOrNA(teacher?.contactNumber) },
    ],
    employment: [
      {
        label: "Faculty / Employee ID",
        value: displayOrNA(teacher?.facultyEmployeeId),
      },
      { label: "Campus", value: displayOrNA(teacher?.campus) },
      { label: "Department", value: displayOrNA(teacher?.department) },
      { label: "Designation", value: displayOrNA(teacher?.designation) },
    ],
    account: [
      { label: "Account Status", value: accountStatusLabel(teacher) },
      {
        label: "Email Verification Status",
        value: teacher?.emailVerified === true ? "Verified" : "Unverified",
      },
    ],
    teachingEntries: teaching.map((entry, index) => ({
      title: `Teaching Entry ${index + 1}`,
      fields: buildTeachingEntryFields(entry),
    })),
  };
}

export function buildTeacherRegistrationPrintHtml(teacher, { pictureUrl = "" } = {}) {
  const sections = buildTeacherRegistrationSections(teacher);
  const teachingHtml =
    sections.teachingEntries.length > 0
      ? `
    <section>
      <h2>Teaching Information</h2>
      ${sections.teachingEntries
        .map(
          (entry) => `
        <h3>${escapeHtml(entry.title)}</h3>
        ${renderFieldRowsHtml(entry.fields)}`
        )
        .join("")}
    </section>`
      : renderSectionHtml("Teaching Information", [
          { label: "Entries", value: "No teaching entries recorded." },
        ]);

  const bodyHtml = [
    renderSectionHtml("Personal Information", sections.personal),
    renderSectionHtml("Employment Information", sections.employment),
    teachingHtml,
    renderSectionHtml("Account Status", sections.account),
  ].join("");

  return renderProfilePrintShell({
    documentTitle: "QuickCheck Hub — Teacher Registration Profile",
    profileHeading: "Teacher Registration Profile",
    bodyHtml,
    pictureUrl,
  });
}

export function printTeacherRegistrationProfile(teacher, options = {}) {
  return printHtmlDocument(buildTeacherRegistrationPrintHtml(teacher, options));
}

export async function buildTeacherRegistrationPdfBlob(teacher, { pictureUrl = "" } = {}) {
  const sections = buildTeacherRegistrationSections(teacher);
  const pdfSections = [
    { title: "Personal Information", fields: sections.personal },
    { title: "Employment Information", fields: sections.employment },
  ];

  if (sections.teachingEntries.length) {
    for (const entry of sections.teachingEntries) {
      pdfSections.push({
        title: "Teaching Information",
        subtitle: entry.title,
        fields: entry.fields,
      });
    }
  } else {
    pdfSections.push({
      title: "Teaching Information",
      fields: [{ label: "Entries", value: "No teaching entries recorded." }],
    });
  }

  pdfSections.push({ title: "Account Status", fields: sections.account });

  return writeSimplePdfDocument({
    profileHeading: "Teacher Registration Profile",
    pictureUrl,
    sections: pdfSections,
  });
}

export function teacherRegistrationPdfFilename(teacher) {
  const faculty = safeFilePart(teacher?.facultyEmployeeId, "");
  const name = safeFilePart(teacher?.name, "teacher");
  const stamp = new Date().toISOString().slice(0, 10);
  return faculty
    ? `QuickCheck_Hub_Teacher_${faculty}_${stamp}.pdf`
    : `QuickCheck_Hub_Teacher_${name}_${stamp}.pdf`;
}

export async function downloadTeacherRegistrationProfile(teacher, options = {}) {
  const blob = await buildTeacherRegistrationPdfBlob(teacher, options);
  const filename = teacherRegistrationPdfFilename(teacher);
  downloadBlob(blob, filename);
  return {
    ok: true,
    mode: "downloaded",
    message: "PDF downloaded.",
    toast: "success",
  };
}

/**
 * Share PDF via Web Share API when possible; otherwise download as PDF fallback.
 * Never claims WhatsApp/Drive success unless navigator.share() resolves.
 */
export async function shareOrDownloadTeacherRegistrationProfile(
  teacher,
  options = {}
) {
  const blob = await buildTeacherRegistrationPdfBlob(teacher, options);
  const filename = teacherRegistrationPdfFilename(teacher);
  return shareOrDownloadPdfFile({
    blob,
    filename,
    title: "QuickCheck Hub — Teacher Registration Profile",
    text: "Teacher registration profile from QuickCheck Hub",
  });
}

export const __test__ = {
  displayOrNA,
  escapeHtml,
  safeFilePart,
  teachingCourseCode,
  formatCourseType,
};
