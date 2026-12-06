/**
 * Student registration profile helpers for Admin View / Print / PDF / Share
 * and Student My Profile export.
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
  shareOrDownloadPdfFile,
  writeSimplePdfDocument,
} from "./profileDocumentExport";

/**
 * Structured fields for View Details, print, and PDF (no secrets).
 * Layout matches Student My Profile / registration requirements.
 */
export function buildStudentRegistrationSections(student) {
  const program = displayOrNA(student?.program || student?.degreeProgram);
  const degreeProgram = displayOrNA(student?.degreeProgram || student?.program);

  return {
    personal: [
      { label: "Full Name", value: displayOrNA(student?.name) },
      { label: "Email", value: displayOrNA(student?.email) },
    ],
    registration: [
      {
        label: "Registration Number",
        value: displayOrNA(student?.registrationNumber),
      },
      { label: "Campus", value: displayOrNA(student?.campus) },
      { label: "Department", value: displayOrNA(student?.department) },
    ],
    academic: [
      { label: "Program", value: program },
      { label: "Degree Program", value: degreeProgram },
      {
        label: "Academic Session",
        value: displayOrNA(student?.academicSession),
      },
      { label: "Batch", value: displayOrNA(student?.batch) },
      {
        label: "Current Semester",
        value: displayOrNA(student?.currentSemester),
      },
      { label: "Section", value: displayOrNA(student?.section) },
    ],
  };
}

export function buildStudentRegistrationPrintHtml(student, { pictureUrl = "" } = {}) {
  const sections = buildStudentRegistrationSections(student);
  const bodyHtml = [
    renderSectionHtml("Personal Information", sections.personal),
    renderSectionHtml("Registration Information", sections.registration),
    renderSectionHtml("Academic Information", sections.academic),
  ].join("");

  return renderProfilePrintShell({
    documentTitle: "QuickCheck Hub — Student Registration Profile",
    profileHeading: "Student Registration Profile",
    bodyHtml,
    pictureUrl,
  });
}

/**
 * Open a print-only window for one student profile (browser Print / Save as PDF).
 */
export function printStudentRegistrationProfile(student, options = {}) {
  return printHtmlDocument(buildStudentRegistrationPrintHtml(student, options));
}

/**
 * Build a PDF Blob for one student using the existing jspdf dependency.
 */
export async function buildStudentRegistrationPdfBlob(student, { pictureUrl = "" } = {}) {
  const sections = buildStudentRegistrationSections(student);
  return writeSimplePdfDocument({
    profileHeading: "Student Registration Profile",
    pictureUrl,
    sections: [
      { title: "Personal Information", fields: sections.personal },
      { title: "Registration Information", fields: sections.registration },
      { title: "Academic Information", fields: sections.academic },
    ],
  });
}

export function studentRegistrationPdfFilename(student) {
  const reg = safeFilePart(student?.registrationNumber, "");
  const name = safeFilePart(student?.name, "student");
  const stamp = new Date().toISOString().slice(0, 10);
  return reg
    ? `QuickCheck_Hub_Student_${reg}_${stamp}.pdf`
    : `QuickCheck_Hub_Student_${name}_${stamp}.pdf`;
}

export async function downloadStudentRegistrationProfile(student, options = {}) {
  const blob = await buildStudentRegistrationPdfBlob(student, options);
  const filename = studentRegistrationPdfFilename(student);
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
 * Does not emit a "Share sheet opened" message.
 */
export async function shareOrDownloadStudentRegistrationProfile(
  student,
  options = {}
) {
  const blob = await buildStudentRegistrationPdfBlob(student, options);
  const filename = studentRegistrationPdfFilename(student);
  return shareOrDownloadPdfFile({
    blob,
    filename,
    title: "QuickCheck Hub — Student Registration Profile",
    text: "Student registration profile from QuickCheck Hub",
  });
}

export const __test__ = {
  displayOrNA,
  escapeHtml,
  safeFilePart,
};
