/**
 * Shared print / PDF download / Web Share helpers for Admin registration profiles.
 * Never includes passwords, hashes, tokens, or other secrets.
 */

export function displayOrNA(value) {
  if (value == null) return "N/A";
  const text = String(value).trim();
  return text ? text : "N/A";
}

export function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function safeFilePart(value, fallback = "profile") {
  const raw = String(value || fallback)
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return raw || fallback;
}

export function pdfEscape(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function printHtmlDocument(html) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);

  const win = frame.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    frame.remove();
    throw new Error("Unable to open print preview.");
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    try {
      frame.remove();
    } catch (_) {
      /* ignore */
    }
  };

  const trigger = () => {
    try {
      win.focus();
      win.print();
    } finally {
      window.setTimeout(cleanup, 1000);
    }
  };

  window.setTimeout(trigger, 250);
  return { ok: true };
}

export function renderProfilePictureHtml(pictureUrl) {
  if (!pictureUrl) {
    return `
    <section>
      <h2>Profile Picture</h2>
      <div class="row">
        <div class="label">Image</div>
        <div class="value">N/A</div>
      </div>
    </section>`;
  }
  return `
    <section>
      <h2>Profile Picture</h2>
      <div class="avatar-wrap">
        <img class="avatar" src="${escapeHtml(pictureUrl)}" alt="Profile picture" />
      </div>
    </section>`;
}

export function renderProfilePrintShell({
  documentTitle,
  profileHeading,
  bodyHtml,
  pictureUrl = "",
}) {
  const generatedAt = new Date().toLocaleString();
  const pictureBlock = renderProfilePictureHtml(pictureUrl);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(documentTitle)}</title>
  <style>
    @page { margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Segoe UI", Arial, sans-serif;
      color: #111;
      background: #fff;
      font-size: 12pt;
      line-height: 1.45;
    }
    .sheet { max-width: 800px; margin: 0 auto; padding: 8mm 0; }
    h1 {
      margin: 0 0 4px;
      font-size: 20pt;
      letter-spacing: 0.02em;
    }
    .subtitle {
      margin: 0 0 18px;
      font-size: 11pt;
      color: #333;
    }
    .meta {
      margin: 0 0 22px;
      font-size: 9pt;
      color: #555;
    }
    section {
      margin: 0 0 18px;
      padding: 0 0 8px;
      border-bottom: 1px solid #ddd;
    }
    h2 {
      margin: 0 0 10px;
      font-size: 12pt;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #111;
    }
    h3 {
      margin: 12px 0 8px;
      font-size: 11pt;
      color: #111;
    }
    .row {
      display: grid;
      grid-template-columns: 200px 1fr;
      gap: 8px 16px;
      margin: 0 0 8px;
    }
    .label { font-weight: 600; color: #222; }
    .value { color: #111; word-break: break-word; }
    .avatar-wrap { margin: 0 0 4px; }
    .avatar {
      width: 96px;
      height: 96px;
      object-fit: cover;
      border: 1px solid #ccc;
      border-radius: 8px;
    }
    @media print {
      body { background: #fff; color: #000; }
      .sheet { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <h1>QuickCheck Hub</h1>
    <p class="subtitle">${escapeHtml(profileHeading)}</p>
    <p class="meta">Generated ${escapeHtml(generatedAt)}</p>
    ${pictureBlock}
    ${bodyHtml}
  </div>
</body>
</html>`;
}

export function renderFieldRowsHtml(fields) {
  return fields
    .map(
      (field) => `
      <div class="row">
        <div class="label">${escapeHtml(field.label)}</div>
        <div class="value">${escapeHtml(field.value)}</div>
      </div>`
    )
    .join("");
}

export function renderSectionHtml(title, fields) {
  return `
    <section>
      <h2>${escapeHtml(title)}</h2>
      ${renderFieldRowsHtml(fields)}
    </section>`;
}

/**
 * Share a PDF File via Web Share API when supported; otherwise download.
 * - shared: navigator.share() resolved (destination confirmed by browser API only)
 * - cancelled: user dismissed share sheet (silent; no success/error)
 * - error: share failed after attempt
 * - downloaded: fallback when file sharing is unsupported
 */
export async function shareOrDownloadPdfFile({
  blob,
  filename,
  title,
  text,
}) {
  const file = new File([blob], filename, { type: "application/pdf" });

  const canShareFiles =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] });

  if (canShareFiles) {
    try {
      await navigator.share({
        files: [file],
        title,
        text,
      });
      return {
        ok: true,
        mode: "shared",
        message: "Share completed",
        toast: "success",
      };
    } catch (err) {
      if (err && err.name === "AbortError") {
        return {
          ok: false,
          mode: "cancelled",
          message: "",
          toast: "none",
        };
      }
      return {
        ok: false,
        mode: "error",
        message: "Sharing failed. Try Download PDF instead.",
        toast: "error",
      };
    }
  }

  downloadBlob(blob, filename);
  return {
    ok: true,
    mode: "downloaded",
    message:
      "PDF downloaded. Share WhatsApp/Drive by attaching the saved file manually.",
    toast: "info",
  };
}

async function loadImageDataUrl(pictureUrl) {
  if (!pictureUrl || typeof fetch !== "function") return null;
  try {
    const response = await fetch(pictureUrl, { credentials: "include" });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob || !String(blob.type || "").startsWith("image/")) return null;
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function detectPdfImageFormat(dataUrl) {
  if (String(dataUrl).startsWith("data:image/png")) return "PNG";
  if (String(dataUrl).startsWith("data:image/webp")) return "WEBP";
  return "JPEG";
}

export async function writeSimplePdfDocument({
  profileHeading,
  sections,
  pictureUrl = "",
}) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const marginX = 48;
  let y = 56;
  const lineGap = 16;
  const pageHeight = doc.internal.pageSize.getHeight();

  const ensureSpace = (needed = 24) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 56;
    }
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("QuickCheck Hub", marginX, y);
  y += 22;
  doc.setFontSize(13);
  doc.text(profileHeading, marginX, y);
  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(80);
  doc.text(`Generated ${new Date().toLocaleString()}`, marginX, y);
  doc.setTextColor(0);
  y += 24;

  ensureSpace(36);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("PROFILE PICTURE", marginX, y);
  y += lineGap;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);

  const imageData = pictureUrl ? await loadImageDataUrl(pictureUrl) : null;
  if (imageData) {
    try {
      ensureSpace(110);
      const format = detectPdfImageFormat(imageData);
      doc.addImage(imageData, format, marginX, y, 72, 72);
      y += 84;
    } catch {
      doc.text("N/A", marginX, y);
      y += lineGap;
    }
  } else {
    doc.text("N/A", marginX, y);
    y += lineGap;
  }
  y += 8;

  const writeFields = (fields) => {
    for (const field of fields) {
      ensureSpace(28);
      const label = `${pdfEscape(field.label)}:`;
      const value = pdfEscape(field.value);
      doc.setFont("helvetica", "bold");
      doc.text(label, marginX, y);
      doc.setFont("helvetica", "normal");
      const valueLines = doc.splitTextToSize(value, 340);
      doc.text(valueLines, marginX + 160, y);
      y += Math.max(lineGap, valueLines.length * 12 + 4);
    }
  };

  for (const section of sections) {
    ensureSpace(36);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(String(section.title || "").toUpperCase(), marginX, y);
    y += lineGap;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    if (section.subtitle) {
      ensureSpace(20);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text(pdfEscape(section.subtitle), marginX, y);
      y += lineGap;
      doc.setFont("helvetica", "normal");
    }
    writeFields(section.fields || []);
    y += 8;
  }

  return doc.output("blob");
}
