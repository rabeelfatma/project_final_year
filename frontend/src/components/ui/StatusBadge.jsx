import React from "react";
import { getStatusMeta } from "../../utils/studentStatusBadge";

/**
 * Shared student status pill — text only, soft tinted background, no icons.
 */
export default function StatusBadge({
  status,
  label,
  tone,
  className = "",
  testId,
}) {
  const meta =
    typeof status === "string" && status
      ? getStatusMeta(status)
      : status && typeof status === "object"
        ? status
        : null;
  const resolvedTone = tone || meta?.tone || "pending";
  const resolvedLabel = label || meta?.label || "Pending";

  return (
    <span
      className={`qc-status-pill is-${resolvedTone} ${className}`.trim()}
      data-testid={testId}
    >
      {resolvedLabel}
    </span>
  );
}
