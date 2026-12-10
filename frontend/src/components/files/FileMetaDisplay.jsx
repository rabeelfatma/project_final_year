import React from "react";
import FileLink from "./FileLink";
import { describeFile } from "../../utils/fileTypeMeta";

/**
 * Compact file chip for Teacher / Student / Admin dashboards.
 * Shows original name, extension/type, icon, and View File — never file size.
 * fileSizeBytes is accepted for call-site compatibility but intentionally unused.
 * boxed: single compact box with filename + inline View action (no separate button below).
 */
export default function FileMetaDisplay({
  fileName,
  fileSizeBytes: _fileSizeBytes,
  onOpen,
  openLabel = "View File",
  roleLabel = "",
  className = "",
  showOpenButton = true,
  disabled = false,
  showFullName = false,
  boxed = false,
}) {
  const meta = describeFile(fileName || "file");
  const rootClass = [
    "qc-file-meta",
    boxed ? "qc-file-meta--boxed" : "qc-file-meta--inline",
    showFullName ? "qc-file-meta--fullname" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClass}>
      {roleLabel ? (
        <span className="qc-file-meta__role">{roleLabel}</span>
      ) : null}
      <FileLink
        fileName={meta.name}
        onOpen={onOpen}
        openLabel={openLabel}
        disabled={disabled || !onOpen}
        variant="chip"
        showFullName={showFullName}
        className={boxed ? "qc-file-meta__link-bare" : ""}
      />
      {showOpenButton && typeof onOpen === "function" ? (
        <button
          type="button"
          className={`qc-view-file-btn qc-file-meta__open${boxed ? " qc-file-meta__open--inline" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onOpen(e);
          }}
          disabled={disabled}
        >
          {openLabel}
        </button>
      ) : null}
    </div>
  );
}
