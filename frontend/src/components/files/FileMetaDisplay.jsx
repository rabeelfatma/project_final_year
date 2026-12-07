import React from "react";
import FileLink from "./FileLink";
import { describeFile } from "../../utils/fileTypeMeta";

/**
 * Compact file chip for Teacher / Student / Admin dashboards.
 * Shows original name, extension/type, icon, and View File — never file size.
 * fileSizeBytes is accepted for call-site compatibility but intentionally unused.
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
}) {
  const meta = describeFile(fileName || "file");

  return (
    <div className={`qc-file-meta qc-file-meta--inline ${className}`.trim()}>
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
      />
      {showOpenButton && typeof onOpen === "function" ? (
        <button
          type="button"
          className="qc-view-file-btn qc-file-meta__open"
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
