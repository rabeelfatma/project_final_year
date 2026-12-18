import React from "react";
import { useStudentDetectionReport } from "./StudentDetectionReportPanels";
import DetectionReportModal from "./DetectionReportModal";

/**
 * Student read-only report popup — shared DetectionReportModal with student permissions.
 */
export default function InlineStudentReportPanel({ submissionId, kind, onClose }) {
  const reportKind = kind === "plagiarism" ? "plagiarism" : "ai";
  const { loading, error, report } = useStudentDetectionReport(submissionId, reportKind);

  return (
    <DetectionReportModal
      open
      loading={loading}
      error={error || ""}
      reportKind={reportKind}
      report={report}
      viewerRole="student"
      submissionId={submissionId}
      onClose={onClose}
    />
  );
}
