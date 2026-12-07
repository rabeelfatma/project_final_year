/**
 * Shared file metadata formatting for Teacher / Student / Admin dashboards.
 * Never invents sizes — returns "Size unavailable" when bytes are missing.
 */

import { describeFile } from "./fileTypeMeta";

export function formatFileSizeLabel(bytes) {
  // null/undefined/"" must not coerce to 0 — that would invent a size.
  if (bytes === null || bytes === undefined || bytes === "") {
    return "Size unavailable";
  }
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return "Size unavailable";
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) {
    const kb = n / 1024;
    return `${kb >= 10 ? kb.toFixed(0) : kb.toFixed(1)} KB`;
  }
  const mb = n / (1024 * 1024);
  return `${mb >= 10 ? mb.toFixed(1) : mb.toFixed(1)} MB`;
}

export function buildFileMeta(fileName, fileSizeBytes) {
  const meta = describeFile(fileName || "file");
  return {
    name: meta.name,
    displayName: meta.displayName,
    ext: meta.ext,
    displayType: meta.displayType,
    kind: meta.kind,
    icon: meta.icon,
    sizeLabel: formatFileSizeLabel(fileSizeBytes),
    sizeKnown:
      fileSizeBytes !== null &&
      fileSizeBytes !== undefined &&
      fileSizeBytes !== "" &&
      Number.isFinite(Number(fileSizeBytes)) &&
      Number(fileSizeBytes) >= 0,
    summary: `${meta.name} — ${meta.displayType} · ${formatFileSizeLabel(fileSizeBytes)}`,
  };
}
