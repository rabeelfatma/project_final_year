import React from "react";
import FileLink from "./FileLink";
import { buildFileMeta, formatFileSizeLabel } from "../../utils/fileMetaDisplay";

/**
 * Reusable attached-file chip: original name, type, actual size, optional open.
 * roleLabel distinguishes teacher question vs student solution in surrounding UI.
 */
export default function FileMetaDisplay({
  fileName,
  fileSizeBytes,
  onOpen,
  openLabel = "View File",
  roleLabel = "",
  className = "",
  showOpenButton = true,
  disabled = false,
}) {
  const meta = buildFileMeta(fileName, fileSizeBytes);
  const sizeText = formatFileSizeLabel(fileSizeBytes);

  return (
    <div className={`qc-file-meta ${className}`.trim()}>
      {roleLabel ? (
        <span className="qc-file-meta__role">{roleLabel}</span>
      ) : null}
      <FileLink
        fileName={meta.name}
        subtitle={sizeText}
        onOpen={onOpen}
        openLabel={openLabel}
        disabled={disabled || !onOpen}
        variant="chip"
      />
      {showOpenButton && typeof onOpen === "function" ? (
        <button
          type="button"
          className="qc-btn qc-btn-ghost qc-file-meta__open"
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
