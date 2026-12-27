import { jsPDF } from "jspdf";
import { toJpeg } from "html-to-image";
import { loadGoogleFonts } from "../data/fonts";
import { PageColor, PageMargins, PageSize, PdfDocument, PdfTab } from "../types";
import { buildTabTree, flattenTabTree } from "./storageService";
import { getImportedAssetBlob } from "./importedAssetsStorage";

async function inlineAssetImagesForExport(rootEl: HTMLElement, pdfId?: string): Promise<boolean> {
  const imgs = Array.from(rootEl.querySelectorAll<HTMLImageElement>("img[data-uw-asset]"));
  if (imgs.length === 0) return false;
  await Promise.all(
    imgs.map(async (img) => {
      const assetId = img.getAttribute("data-uw-asset");
      if (!assetId) return;
      try {
        const blob = await getImportedAssetBlob(assetId, pdfId);
        if (!blob) return;
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        if (!dataUrl) return;
        await new Promise<void>((resolve) => {
          const done = () => {
            img.removeEventListener("load", done);
            img.removeEventListener("error", done);
            resolve();
          };
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
          img.src = dataUrl;
          if (img.complete) done();
        });
      } catch {
        // leave image blank if missing from local store
      }
    }),
  );
  return true;
}

export const PAGE_DIMENSIONS_MM: Record<PageSize, { width: number; height: number; label: string; pxWidth: number; pxHeight: number }> = {
  a4: { width: 210, height: 297, label: "A4 (210 × 297 mm)", pxWidth: 794, pxHeight: 1123 },
  a5: { width: 148, height: 210, label: "A5 (148 × 210 mm)", pxWidth: 559, pxHeight: 794 },
  letter: { width: 215.9, height: 279.4, label: "Letter (8.5 × 11 in)", pxWidth: 816, pxHeight: 1056 },
  book: { width: 152.4, height: 228.6, label: "Story Book (6 × 9 in)", pxWidth: 576, pxHeight: 864 },
};

export const PAGE_COLORS: Record<PageColor, { bg: string; text: string; muted: string; label: string }> = {
  white: { bg: "#FFFFFF", text: "#111827", muted: "#6B7280", label: "White" },
  paper: { bg: "#FAF8F3", text: "#1F1D1A", muted: "#6E675C", label: "Warm Paper" },
  sepia: { bg: "#F4ECD8", text: "#3B2F23", muted: "#75604A", label: "Sepia" },
  night: { bg: "#1C1D21", text: "#E4E4E7", muted: "#A1A1AA", label: "Dark Night" },
};

export const PAGE_MARGINS_PX: Record<PageMargins, { top: number; bottom: number; x: number; label: string }> = {
  compact: { top: 44, bottom: 44, x: 48, label: "Compact" },
  normal: { top: 64, bottom: 64, x: 72, label: "Normal" },
  wide: { top: 82, bottom: 82, x: 96, label: "Wide" },
  book: { top: 70, bottom: 78, x: 76, label: "Book" },
};

export interface PdfExportOptions {
  scope: "current" | "all";
  pageSize: PageSize;
  includeCoverPage: boolean;
  includeToc: boolean;
  includePageNumbers: boolean;
  pageBreakBetweenTabs: boolean;
  pageColor?: PageColor;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function buildPrintableSections(
  pdf: PdfDocument,
  tabs: PdfTab[],
  currentTabId: string | null,
  options: PdfExportOptions,
): string {
  const palette = PAGE_COLORS[options.pageColor || pdf.pageColor || "white"];
  const tree = buildTabTree(tabs);
  const ordered = flattenTabTree(tree);
  const selectedTabs =
    options.scope === "current" && currentTabId
      ? ordered.filter((t) => t.id === currentTabId)
      : ordered;

  const isDocRtl =
    pdf.language === "ar" ||
    pdf.language === "ur" ||
    pdf.language === "fa" ||
    isArabicText(pdf.title);

  const parts: string[] = [];

  if (options.includeCoverPage) {
    parts.push(`
      <section class="uw-export-cover" dir="${isDocRtl ? "rtl" : "ltr"}" style="
        min-height: 760px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        text-align: center;
        padding: 48px 24px;
        page-break-after: always;
        break-after: page;
      ">
        <div style="width: 54px; height: 2px; background: ${palette.muted}; opacity: 0.45; margin-bottom: 28px;"></div>
        <h1 style="font-size: 34px; font-weight: 700; margin: 0 0 14px; line-height: 1.25; color: ${palette.text};">${escapeHtml(pdf.title)}</h1>
        <p style="font-size: 14px; color: ${palette.muted}; margin: 0 0 8px;">${escapeHtml(pdf.ownerName || pdf.ownerUsername)}</p>
        <p style="font-size: 12px; color: ${palette.muted}; opacity: 0.75; margin: 0;">ULTRAWRITE</p>
        <div style="width: 54px; height: 2px; background: ${palette.muted}; opacity: 0.45; margin-top: 28px;"></div>
      </section>
    `);
  }

  if (options.includeToc && selectedTabs.length > 1) {
    const tocItems = selectedTabs
      .map(
        (t) =>
          `<li style="margin: 6px 0; padding-inline-start: ${t.depth * 18}px; font-size: ${t.depth === 0 ? 14 : 13}px; font-weight: ${t.depth === 0 ? 600 : 400}; color: ${palette.text};">${escapeHtml(t.title)}</li>`,
      )
      .join("");
    parts.push(`
      <section dir="${isDocRtl ? "rtl" : "ltr"}" style="margin-bottom: 28px; page-break-after: always; break-after: page;">
        <h2 style="font-size: 20px; font-weight: 700; margin: 0 0 16px; color: ${palette.text};">
          ${isDocRtl ? "الفهرس" : "Table of Contents"}
        </h2>
        <ul style="list-style: none; padding: 0; margin: 0;">${tocItems}</ul>
      </section>
    `);
  }

  selectedTabs.forEach((tab, idx) => {
    const effectiveDir =
      tab.dir === "rtl"
        ? "rtl"
        : tab.dir === "ltr"
          ? "ltr"
          : isArabicText(tab.title + tab.contentHtml.slice(0, 200))
            ? "rtl"
            : isDocRtl
              ? "rtl"
              : "ltr";

    const breakStyle =
      idx > 0 && options.pageBreakBetweenTabs
        ? "page-break-before: always; break-before: page;"
        : idx > 0
          ? "margin-top: 32px; padding-top: 24px; border-top: 1px solid rgba(113,113,122,0.22);"
          : "";

    const headingSize = tab.depth === 0 ? "22px" : tab.depth === 1 ? "18px" : "15px";
    parts.push(`
      <article dir="${effectiveDir}" style="${breakStyle} color: ${palette.text};">
        <h2 style="font-size: ${headingSize}; font-weight: 700; margin: 0 0 16px; line-height: 1.3; color: ${palette.text};">
          ${escapeHtml(tab.title)}
        </h2>
        <div class="uw-doc-content ${pdf.indentParagraphs ? "uw-doc-indent" : ""}" style="color: ${palette.text}; font-size: 15px; line-height: 1.75;">
          ${tab.contentHtml || "<p></p>"}
        </div>
      </article>
    `);
  });

  return parts.join("\n");
}

function getExportBaseStyles(pageColor: PageColor, margins: PageMargins): string {
  const palette = PAGE_COLORS[pageColor];
  const m = PAGE_MARGINS_PX[margins];
  return `
    body {
      margin: 0;
      background: ${palette.bg};
      color: ${palette.text};
      font-family: "IBM Plex Sans Arabic", "Lora", "Plus Jakarta Sans", sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .uw-export-root {
      background: ${palette.bg};
      color: ${palette.text};
      padding: ${m.top}px ${m.x}px ${m.bottom}px;
      box-sizing: border-box;
    }
    .uw-doc-content p { margin: 0 0 0.75em; }
    .uw-doc-content h1 { font-size: 2em; font-weight: 700; line-height: 1.25; margin: 0.6em 0 0.45em; }
    .uw-doc-content h2 { font-size: 1.45em; font-weight: 700; line-height: 1.3; margin: 0.7em 0 0.4em; }
    .uw-doc-content h3 { font-size: 1.18em; font-weight: 600; line-height: 1.35; margin: 0.6em 0 0.35em; }
    .uw-doc-content blockquote { margin: 1em 0; padding: 0.65em 1.1em; border-radius: 8px; background: rgba(113,113,122,0.08); font-style: italic; }
    .uw-doc-content ul { list-style: disc; padding-inline-start: 1.6em; margin: 0.6em 0; }
    .uw-doc-content ol { list-style: decimal; padding-inline-start: 1.6em; margin: 0.6em 0; }
    .uw-doc-content table { width: 100%; border-collapse: collapse; margin: 1em 0; }
    .uw-doc-content th, .uw-doc-content td { border: 1px solid rgba(113,113,122,0.35); padding: 0.5em 0.75em; vertical-align: top; }
    .uw-doc-content th { font-weight: 600; background: rgba(113,113,122,0.1); }
    .uw-doc-content hr.uw-scene-break { border: none; text-align: center; margin: 1.8em auto; height: 1.5em; }
    .uw-doc-content hr.uw-scene-break::after { content: "✦   ✦   ✦"; letter-spacing: 0.35em; font-size: 0.85em; opacity: 0.55; }
    .uw-doc-content hr.uw-plain-rule { border: none; border-top: 1px solid rgba(113,113,122,0.35); margin: 1.4em 0; }
    .uw-doc-content .uw-page-break { border: none; margin: 0; padding: 0; height: 0; overflow: hidden; page-break-before: always; break-before: page; font-size: 0; }
    .uw-doc-content .uw-callout { margin: 1.1em 0; padding: 0.9em 1.15em; border-radius: 10px; border: 1px solid rgba(113,113,122,0.28); background: rgba(113,113,122,0.06); }
    .uw-doc-content .uw-drop-cap::first-letter { font-size: 3.1em; line-height: 0.88; font-weight: 700; float: inline-start; margin-inline-end: 0.14em; }
    .uw-doc-content img { max-width: 100%; height: auto; }
    .uw-doc-content figure.uw-img-figure { margin: 1em auto; max-width: 100%; display: table; }
    .uw-doc-content figure.uw-img-figure figcaption { font-size: 0.82em; opacity: 0.72; text-align: center; margin-top: 0.35em; }
    .uw-doc-indent p { text-indent: 1.8em; }
    .uw-doc-indent h1, .uw-doc-indent h2, .uw-doc-indent h3, .uw-doc-indent blockquote { text-indent: 0; }
  `;
}

/**
 * Direct one-click PDF file download using html-to-image + jsPDF.
 * Preserves Arabic shaping, RTL direction, custom Google Fonts, and embedded images.
 */
export async function downloadPdfFile(
  pdf: PdfDocument,
  tabs: PdfTab[],
  currentTabId: string | null,
  options: PdfExportOptions,
): Promise<void> {
  if (pdf.customFonts?.length) {
    loadGoogleFonts(pdf.customFonts);
  }
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const dims = PAGE_DIMENSIONS_MM[options.pageSize];
  const color = options.pageColor || pdf.pageColor || "white";
  const palette = PAGE_COLORS[color];
  const margin = PAGE_MARGINS_PX[pdf.margins || "normal"];

  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.left = "-9999px";
  host.style.top = "0";
  host.style.width = `${dims.pxWidth}px`;
  host.style.background = palette.bg;
  host.style.zIndex = "-1";
  host.style.pointerEvents = "none";

  const styleEl = document.createElement("style");
  styleEl.textContent = getExportBaseStyles(color, pdf.margins || "normal");
  host.appendChild(styleEl);

  const root = document.createElement("div");
  root.className = "uw-export-root";
  root.style.width = `${dims.pxWidth}px`;
  root.innerHTML = buildPrintableSections(pdf, tabs, currentTabId, options);
  host.appendChild(root);
  document.body.appendChild(host);

  const hasLocalAssets = await inlineAssetImagesForExport(root, pdf.id);

  // Let layout settle & images decode
  await new Promise((r) => setTimeout(r, 120));

  try {
    const imgData = await toJpeg(root, {
      quality: 0.94,
      pixelRatio: 2,
      backgroundColor: palette.bg,
      cacheBust: !hasLocalAssets,
    });

    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not render PDF pages."));
      img.src = imgData;
    });

    const docPdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: [dims.width, dims.height],
      compress: true,
    });

    const contentWidthMm = dims.width;
    const totalHeightMm = (img.height * contentWidthMm) / img.width;
    const pageHeightMm = dims.height;

    let position = 0;
    let pageIndex = 1;
    const totalPages = Math.max(1, Math.ceil(totalHeightMm / pageHeightMm));

    while (position < totalHeightMm - 0.5) {
      if (pageIndex > 1) {
        docPdf.addPage([dims.width, dims.height], "portrait");
      }
      docPdf.setFillColor(palette.bg);
      docPdf.rect(0, 0, dims.width, dims.height, "F");
      docPdf.addImage(imgData, "JPEG", 0, -position, contentWidthMm, totalHeightMm, undefined, "FAST");

      if (options.includePageNumbers && (!options.includeCoverPage || pageIndex > 1)) {
        docPdf.setFontSize(9);
        docPdf.setTextColor(palette.muted);
        docPdf.text(
          `${pageIndex} / ${totalPages}`,
          dims.width / 2,
          dims.height - Math.max(8, (margin.bottom * 0.14)),
          { align: "center" },
        );
      }

      position += pageHeightMm;
      pageIndex += 1;
      if (pageIndex > 120) break;
    }

    const safeName = pdf.title.trim().replace(/[\\/:*?"<>|]+/g, "_") || "ULTRAWRITE_Document";
    const suffix =
      options.scope === "current" && currentTabId
        ? `_${(tabs.find((t) => t.id === currentTabId)?.title || "Tab").replace(/[\\/:*?"<>|]+/g, "_")}`
        : "";
    docPdf.save(`${safeName}${suffix}.pdf`);
  } finally {
    document.body.removeChild(host);
  }
}

/**
 * Vector print-to-PDF via hidden iframe (zero window.open, crisp selectable text & Arabic shaping).
 */
export function printVectorPdf(
  pdf: PdfDocument,
  tabs: PdfTab[],
  currentTabId: string | null,
  options: PdfExportOptions,
): void {
  const dims = PAGE_DIMENSIONS_MM[options.pageSize];
  const color = options.pageColor || pdf.pageColor || "white";
  const m = PAGE_MARGINS_PX[pdf.margins || "normal"];
  const fontsToLoad = Array.from(
    new Set([
      "Amiri",
      "IBM Plex Sans Arabic",
      "Cairo",
      "Lora",
      "Merriweather",
      "EB Garamond",
      "Playfair Display",
      "Plus Jakarta Sans",
      ...(pdf.customFonts || []),
    ]),
  );
  const googleLinks = fontsToLoad
    .map(
      (f) =>
        `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(f).replace(/%20/g, "+")}:ital,wght@0,400;0,600;0,700;1,400&display=swap" />`,
    )
    .join("");

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(pdf.title)}</title>
  ${googleLinks}
  <style>
    @page {
      size: ${dims.width}mm ${dims.height}mm;
      margin: ${Math.round(m.top * 0.26)}mm ${Math.round(m.x * 0.26)}mm ${Math.round(m.bottom * 0.26)}mm;
      ${
        options.includePageNumbers
          ? `@bottom-center { content: counter(page) " / " counter(pages); font-size: 9pt; color: #71717a; }`
          : ""
      }
    }
    ${getExportBaseStyles(color, pdf.margins || "normal")}
    .uw-export-root { padding: 0; }
  </style>
</head>
<body>
  <div class="uw-export-root">
    ${buildPrintableSections(pdf, tabs, currentTabId, options)}
  </div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  };

  iframe.onload = () => {
    const iframeBody = iframe.contentDocument?.body;
    if (iframeBody && iframeBody.querySelector("img[data-uw-asset]")) {
      void inlineAssetImagesForExport(iframeBody, pdf.id).finally(() => {
        window.setTimeout(triggerPrint, 250);
      });
    } else {
      window.setTimeout(triggerPrint, 350);
    }
  };
}
