/**
 * Assignment-card file-type badge metadata for all academic allowlist extensions.
 * Used only by Student AssignmentCard — do not wire into other surfaces.
 */

const BADGE_MAP = {
  // Documents
  pdf: { label: "PDF", bg: "#dc2626", color: "#fff" },
  doc: { label: "W", bg: "#2563eb", color: "#fff" },
  docx: { label: "W", bg: "#2563eb", color: "#fff" },
  txt: { label: "TXT", bg: "#64748b", color: "#fff" },
  md: { label: "MD", bg: "#475569", color: "#fff" },
  rtf: { label: "RTF", bg: "#3b82f6", color: "#fff" },
  // Data
  csv: { label: "CSV", bg: "#16a34a", color: "#fff" },
  tsv: { label: "TSV", bg: "#15803d", color: "#fff" },
  json: { label: "{ }", bg: "#ca8a04", color: "#fff" },
  xml: { label: "XML", bg: "#ea580c", color: "#fff" },
  yaml: { label: "YML", bg: "#be123c", color: "#fff" },
  yml: { label: "YML", bg: "#be123c", color: "#fff" },
  // Spreadsheets
  xlsx: { label: "X", bg: "#16a34a", color: "#fff" },
  xls: { label: "X", bg: "#16a34a", color: "#fff" },
  ods: { label: "ODS", bg: "#0d9488", color: "#fff" },
  // Presentations
  pptx: { label: "P", bg: "#c2410c", color: "#fff" },
  ppt: { label: "P", bg: "#c2410c", color: "#fff" },
  odp: { label: "ODP", bg: "#ea580c", color: "#fff" },
  // Archives
  zip: { label: "ZIP", bg: "#a16207", color: "#fff" },
  rar: { label: "RAR", bg: "#a16207", color: "#fff" },
  "7z": { label: "7Z", bg: "#a16207", color: "#fff" },
  tar: { label: "TAR", bg: "#a16207", color: "#fff" },
  gz: { label: "GZ", bg: "#a16207", color: "#fff" },
  // Images
  png: { label: "PNG", bg: "#7c3aed", color: "#fff" },
  jpg: { label: "JPG", bg: "#7c3aed", color: "#fff" },
  jpeg: { label: "JPG", bg: "#7c3aed", color: "#fff" },
  gif: { label: "GIF", bg: "#7c3aed", color: "#fff" },
  webp: { label: "WEBP", bg: "#7c3aed", color: "#fff" },
  bmp: { label: "BMP", bg: "#7c3aed", color: "#fff" },
  svg: { label: "SVG", bg: "#7c3aed", color: "#fff" },
  heic: { label: "HEIC", bg: "#7c3aed", color: "#fff" },
  heif: { label: "HEIF", bg: "#7c3aed", color: "#fff" },
  tif: { label: "TIF", bg: "#7c3aed", color: "#fff" },
  tiff: { label: "TIF", bg: "#7c3aed", color: "#fff" },
  // Audio
  mp3: { label: "MP3", bg: "#db2777", color: "#fff" },
  wav: { label: "WAV", bg: "#db2777", color: "#fff" },
  ogg: { label: "OGG", bg: "#db2777", color: "#fff" },
  aac: { label: "AAC", bg: "#db2777", color: "#fff" },
  flac: { label: "FLAC", bg: "#db2777", color: "#fff" },
  m4a: { label: "M4A", bg: "#db2777", color: "#fff" },
  // Programming
  py: { label: "PY", bg: "#2563eb", color: "#fff" },
  ipynb: { label: "IPYNB", bg: "#ea580c", color: "#fff" },
  js: { label: "JS", bg: "#ca8a04", color: "#111" },
  jsx: { label: "JSX", bg: "#0891b2", color: "#fff" },
  ts: { label: "TS", bg: "#2563eb", color: "#fff" },
  tsx: { label: "TSX", bg: "#0284c7", color: "#fff" },
  cpp: { label: "C++", bg: "#1d4ed8", color: "#fff" },
  c: { label: "C", bg: "#475569", color: "#fff" },
  h: { label: "H", bg: "#64748b", color: "#fff" },
  hpp: { label: "HPP", bg: "#1e40af", color: "#fff" },
  java: { label: "JAVA", bg: "#b91c1c", color: "#fff" },
  php: { label: "PHP", bg: "#6366f1", color: "#fff" },
  cs: { label: "C#", bg: "#7e22ce", color: "#fff" },
  swift: { label: "SWIFT", bg: "#ea580c", color: "#fff" },
  go: { label: "GO", bg: "#0891b2", color: "#fff" },
  rs: { label: "RS", bg: "#9a3412", color: "#fff" },
  kt: { label: "KT", bg: "#7c3aed", color: "#fff" },
  kts: { label: "KTS", bg: "#6d28d9", color: "#fff" },
  sql: { label: "SQL", bg: "#0369a1", color: "#fff" },
  // Web
  html: { label: "HTML", bg: "#ea580c", color: "#fff" },
  htm: { label: "HTM", bg: "#ea580c", color: "#fff" },
  css: { label: "CSS", bg: "#2563eb", color: "#fff" },
  scss: { label: "SCSS", bg: "#db2777", color: "#fff" },
  sass: { label: "SASS", bg: "#be185d", color: "#fff" },
  less: { label: "LESS", bg: "#1e3a8a", color: "#fff" },
  vue: { label: "VUE", bg: "#16a34a", color: "#fff" },
  svelte: { label: "SVLT", bg: "#ea580c", color: "#fff" },
  // Other code
  sh: { label: "SH", bg: "#374151", color: "#fff" },
  bat: { label: "BAT", bg: "#4b5563", color: "#fff" },
  ps1: { label: "PS1", bg: "#1d4ed8", color: "#fff" },
  rb: { label: "RB", bg: "#dc2626", color: "#fff" },
  r: { label: "R", bg: "#2563eb", color: "#fff" },
  m: { label: "M", bg: "#d97706", color: "#fff" },
  mm: { label: "MM", bg: "#b45309", color: "#fff" },
  dart: { label: "DART", bg: "#0891b2", color: "#fff" },
  lua: { label: "LUA", bg: "#1e3a8a", color: "#fff" },
  pl: { label: "PL", bg: "#0f766e", color: "#fff" },
};

function extractExtension(fileNameOrExt) {
  let raw = String(fileNameOrExt || "").trim().toLowerCase();
  if (!raw) return "";
  // Strip query/hash if a path-like string was passed.
  raw = raw.split(/[?#]/)[0];
  raw = raw.split(/[\\/]/).pop() || raw;
  if (raw.includes(".")) {
    const parts = raw.split(".");
    return parts[parts.length - 1] || "";
  }
  // Bare token: treat known/short tokens as extensions; longer names as "no extension".
  const bare = raw.replace(/^\./, "");
  if (BADGE_MAP[bare]) return bare;
  if (bare.length <= 5 && /^[a-z0-9]+$/.test(bare)) return bare;
  return "";
}

/**
 * @param {string} fileNameOrExt
 * @returns {{ ext: string, label: string, bg: string, color: string, metaLabel: string, labelLen: number }}
 */
export function getFileTypeMeta(fileNameOrExt) {
  const ext = extractExtension(fileNameOrExt);
  if (!ext) {
    return {
      ext: "",
      label: "FILE",
      bg: "#4b5563",
      color: "#fff",
      metaLabel: "FILE",
      labelLen: 4,
    };
  }
  const mapped = BADGE_MAP[ext];
  if (mapped) {
    return {
      ext,
      label: mapped.label,
      bg: mapped.bg,
      color: mapped.color || "#fff",
      metaLabel: ext.toUpperCase(),
      labelLen: String(mapped.label).replace(/\s/g, "").length,
    };
  }
  const label = ext.toUpperCase().slice(0, 4);
  return {
    ext,
    label,
    bg: "#4b5563",
    color: "#fff",
    metaLabel: ext.toUpperCase(),
    labelLen: label.length,
  };
}

export function assignmentFileTypeBadgeLabelLen(label) {
  const len = String(label || "").replace(/\s/g, "").length;
  if (len <= 1) return 1;
  if (len <= 3) return 3;
  return 4;
}

/** All mapped extensions (for tests). */
export const ASSIGNMENT_FILE_TYPE_EXTENSIONS = Object.freeze(Object.keys(BADGE_MAP));
