/**
 * Minimal multi-page PDF builder for detection report downloads.
 * No external PDF library — Helvetica text only. Never invents scores.
 */

function sanitizeFilePart(value, fallback = "Report") {
  const cleaned = String(value || "")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned.slice(0, 80) || fallback;
}

function escapePdfText(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "?");
}

function wrapLine(text, maxChars) {
  const raw = String(text || "");
  if (!raw) return [""];
  const words = raw.split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    if (word.length <= maxChars) {
      current = word;
    } else {
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      current = "";
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

/**
 * @param {string[]} lines
 * @returns {Buffer}
 */
function buildTextPdf(lines) {
  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 48;
  const fontSize = 11;
  const leading = 14;
  const maxChars = 90;
  const usableHeight = pageHeight - margin * 2;
  const linesPerPage = Math.max(1, Math.floor(usableHeight / leading));

  const wrapped = [];
  for (const line of lines) {
    wrapped.push(...wrapLine(line, maxChars));
  }
  if (!wrapped.length) wrapped.push("(empty report)");

  const pageLineGroups = [];
  for (let i = 0; i < wrapped.length; i += linesPerPage) {
    pageLineGroups.push(wrapped.slice(i, i + linesPerPage));
  }

  /** @type {string[]} */
  const objectBodies = [];
  const add = (body) => {
    objectBodies.push(body);
    return objectBodies.length; // 1-based object id
  };

  const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  const contentIds = pageLineGroups.map((pageLines) => {
    let y = pageHeight - margin - fontSize;
    const parts = [`BT /F1 ${fontSize} Tf`];
    pageLines.forEach((line) => {
      parts.push(
        `1 0 0 1 ${margin} ${y.toFixed(2)} Tm (${escapePdfText(line)}) Tj`
      );
      y -= leading;
    });
    parts.push("ET");
    const stream = parts.join("\n");
    return add(
      `<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream`
    );
  });

  // Placeholder: pages object id will be assigned after page objects.
  const pageIds = [];
  contentIds.forEach((contentId) => {
    pageIds.push(
      add(
        `<< /Type /Page /Parent PLACEHOLDER_PAGES 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`
      )
    );
  });

  const kids = pageIds.map((id) => `${id} 0 R`).join(" ");
  const pagesId = add(
    `<< /Type /Pages /Kids [${kids}] /Count ${pageIds.length} >>`
  );
  // Patch page objects with real pages id.
  pageIds.forEach((pageId) => {
    objectBodies[pageId - 1] = objectBodies[pageId - 1].replace(
      "PLACEHOLDER_PAGES",
      String(pagesId)
    );
  });

  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objectBodies.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${i + 1} 0 obj\n${objectBodies[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objectBodies.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objectBodies.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objectBodies.length + 1} /Root ${catalogId} 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}

function formatCheckedAt(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatPercent(value) {
  if (value == null || !Number.isFinite(Number(value))) return "N/A";
  return `${Number(value)}%`;
}

/**
 * Build a downloadable PDF from a detailed detection report DTO.
 * @param {object} report
 * @param {'ai'|'plagiarism'} type
 * @returns {{ buffer: Buffer, filename: string, title: string }}
 */
function buildDetectionReportPdf(report, type) {
  const isAi = type === "ai" || type === "ai_detection";
  const title = isAi ? "AI Detection Report" : "Plagiarism Report";
  const studentName =
    (report?.student && report.student.name) ||
    report?.studentName ||
    "Student";
  const assignmentTitle = report?.assignmentTitle || "Assignment";
  const filename = `${sanitizeFilePart(studentName, "Student")}_${sanitizeFilePart(
    assignmentTitle,
    "Assignment"
  )}_${isAi ? "AI-Report" : "Plagiarism-Report"}.pdf`;

  const lines = [
    `QuickCheck Hub — ${title}`,
    "",
    `Student: ${studentName}`,
    `Assignment: ${assignmentTitle}`,
    `Checked: ${formatCheckedAt(report?.checkedAt)}`,
    "Source: Sapling",
    "",
  ];

  if (isAi) {
    lines.push(
      `AI probability: ${formatPercent(report?.summary?.aiProbability)}`,
      `Verdict: ${
        report?.summary?.verdict != null ? String(report.summary.verdict) : "N/A"
      }`,
      ""
    );
    const flagged = Array.isArray(report?.highlightedPassages)
      ? report.highlightedPassages
      : Array.isArray(report?.evidence?.sentenceScores)
        ? report.evidence.sentenceScores
        : [];
    if (flagged.length) {
      lines.push("Flagged sentences / passages:");
      flagged.slice(0, 40).forEach((row, index) => {
        const text =
          (typeof row?.text === "string" && row.text) ||
          (typeof row?.sentence === "string" && row.sentence) ||
          (typeof row === "string" ? row : "");
        if (text) lines.push(`${index + 1}. ${text}`);
      });
      lines.push("");
    }
  } else {
    lines.push(
      `Similarity: ${formatPercent(
        report?.summary?.similarityPercent ?? report?.similarityPercent
      )}`,
      ""
    );
    const sources = Array.isArray(report?.matchedSources) ? report.matchedSources : [];
    if (sources.length) {
      lines.push("Matched sources:");
      sources.slice(0, 40).forEach((source, index) => {
        const label =
          (source && (source.title || source.url || source.domain)) || "Source";
        const pct =
          source?.percent != null && Number.isFinite(Number(source.percent))
            ? ` (${Number(source.percent)}%)`
            : "";
        lines.push(`${index + 1}. ${label}${pct}`);
        if (source?.url) lines.push(`   ${source.url}`);
      });
      lines.push("");
    }
  }

  const documentText = String(
    report?.documentText || report?.submissionText || ""
  ).trim();
  lines.push("Checked text:");
  lines.push(documentText || "Complete student submission text is not available.");
  lines.push("");
  lines.push(
    "Indicators are not proof of misconduct. Use them with academic judgment."
  );

  return { buffer: buildTextPdf(lines), filename, title };
}

module.exports = {
  buildDetectionReportPdf,
  sanitizeFilePart,
  buildTextPdf,
};
