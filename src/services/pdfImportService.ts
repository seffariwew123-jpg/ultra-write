import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { TextDirection } from "../types";
import { ImportedAssetRecord } from "./importedAssetsStorage";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export interface ExtractedPdfChunk {
  title: string;
  contentHtml: string;
  dir: TextDirection;
  wordCount: number;
}

export interface ExtractedPdfResult {
  chunks: ExtractedPdfChunk[];
  assets: ImportedAssetRecord[];
  assetScopeId: string;
  usedFonts: string[];
  totalPages: number;
  importedPages: number;
  imageCount: number;
  totalWords: number;
  dir: TextDirection;
  truncated: boolean;
}

const MAX_IMPORT_PAGES = 300;
const PAGES_PER_TAB_THRESHOLD = 30;
const PAGES_PER_TAB = 25;
const MAX_CHUNK_HTML_CHARS = 470_000;
const MIN_IMAGE_PT = 12; // Keep corner symbols, badges, publisher icons, and scene-break stars
const MAX_CROP_WIDTH_PX = 1000;
const SMALL_ICON_MAX_PT = 96;

type Matrix = [number, number, number, number, number, number];

function multiplyMatrix(m1: Matrix, m2: Matrix): Matrix {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrixToPoint(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

interface PdfBox {
  x0: number;
  y0: number; // top (PDF viewport Y, 0 = top of page)
  x1: number;
  y1: number; // bottom
}

function boxWidth(b: PdfBox): number {
  return Math.max(0, b.x1 - b.x0);
}

function boxHeight(b: PdfBox): number {
  return Math.max(0, b.y1 - b.y0);
}

function boxesOverlapOrTouch(a: PdfBox, b: PdfBox, pad = 6): boolean {
  return !(
    a.x1 + pad < b.x0 ||
    b.x1 + pad < a.x0 ||
    a.y1 + pad < b.y0 ||
    b.y1 + pad < a.y0
  );
}

function mergeOverlappingBoxes(boxes: PdfBox[]): PdfBox[] {
  const result = boxes.map((b) => ({ ...b }));
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < result.length; i += 1) {
      for (let j = i + 1; j < result.length; j += 1) {
        // Only merge overlapping/near-touching boxes (don't merge distant left/right corner badges!)
        const distPad = Math.max(boxWidth(result[i]), boxWidth(result[j])) > SMALL_ICON_MAX_PT ? 10 : 3;
        if (boxesOverlapOrTouch(result[i], result[j], distPad)) {
          result[i] = {
            x0: Math.min(result[i].x0, result[j].x0),
            y0: Math.min(result[i].y0, result[j].y0),
            x1: Math.max(result[i].x1, result[j].x1),
            y1: Math.max(result[i].y1, result[j].y1),
          };
          result.splice(j, 1);
          merged = true;
          break;
        }
      }
      if (merged) break;
    }
  }
  return result;
}

function pointInsideBox(x: number, y: number, b: PdfBox, pad = 2): boolean {
  return x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function detectDirection(sample: string): TextDirection {
  const rtlMatches = sample.match(/[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/g) || [];
  const ltrMatches = sample.match(/[A-Za-z]/g) || [];
  return rtlMatches.length > ltrMatches.length * 0.4 && rtlMatches.length > 5 ? "rtl" : "ltr";
}

function countWordsFromText(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function makeAssetId(scopeId: string, pageNum: number, idx: number): string {
  return `img_${scopeId}_p${pageNum}_${idx}`;
}

function makeScopeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    clamp(r).toString(16).padStart(2, "0") +
    clamp(g).toString(16).padStart(2, "0") +
    clamp(b).toString(16).padStart(2, "0")
  );
}

function isNearBlack(hex: string): boolean {
  if (!hex || hex.length !== 7) return true;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return r < 48 && g < 48 && b < 48;
}

function parsePdfColorArg(args: unknown[], kind: "rgb" | "gray" | "cmyk"): string {
  try {
    if (kind === "rgb" && args.length >= 1) {
      if (typeof args[0] === "string" && args[0].startsWith("#")) {
        return args[0].toLowerCase();
      }
      if (args.length >= 3) {
        const nums = [Number(args[0]), Number(args[1]), Number(args[2])];
        const scale = nums.every((n) => n <= 1) ? 255 : 1;
        return rgbToHex(nums[0] * scale, nums[1] * scale, nums[2] * scale);
      }
    } else if (kind === "gray" && args.length >= 1) {
      const g = Number(args[0]);
      const v = g <= 1 ? g * 255 : g;
      return rgbToHex(v, v, v);
    } else if (kind === "cmyk" && args.length >= 4) {
      const c = Number(args[0]);
      const m = Number(args[1]);
      const y = Number(args[2]);
      const k = Number(args[3]);
      return rgbToHex(255 * (1 - c) * (1 - k), 255 * (1 - m) * (1 - k), 255 * (1 - y) * (1 - k));
    }
  } catch {
    // ignore malformed color args
  }
  return "#000000";
}

interface TextOpMeta {
  bold: boolean;
  italic: boolean;
  color: string;
  fontName: string;
}

interface OpListAnalysis {
  imageBoxes: PdfBox[];
  /** Ordered font names encountered in OPS.setFont */
  fontNames: string[];
  /** Per-draw text style hints aligned with text operator order */
  textOpMetas: TextOpMeta[];
  /** Font name -> faux-bold / real-font metadata hint */
  fauxBoldFonts: Set<string>;
}

/**
 * Inspects a page's PDF operator list to extract:
 * - Embedded image bounding boxes (including small corner badges >= 12pt and Form XObjects)
 * - Exact text colors, faux-bold rendering modes (stroke+fill), and font names
 */
async function analyzePageOperatorList(
  page: pdfjsLib.PDFPageProxy,
  pageW: number,
  pageH: number,
  vpTransform: Matrix,
): Promise<OpListAnalysis> {
  const opList = await page.getOperatorList();
  const OPS = pdfjsLib.OPS;

  const stack: Array<{ ctm: Matrix; color: string; renderMode: number; fontName: string }> = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  let color = "#000000";
  let renderMode = 0;
  let fontName = "";

  const rawBoxes: PdfBox[] = [];
  const fontNames = new Set<string>();
  const textOpMetas: TextOpMeta[] = [];
  const fauxBoldFonts = new Set<string>();

  for (let i = 0; i < opList.fnArray.length; i += 1) {
    const fn = opList.fnArray[i];
    const args = Array.isArray(opList.argsArray[i]) ? opList.argsArray[i] : [];

    if (fn === OPS.save) {
      stack.push({ ctm: [...ctm] as Matrix, color, renderMode, fontName });
    } else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) {
      const prev = stack.pop();
      if (prev) {
        ctm = prev.ctm;
        color = prev.color;
        renderMode = prev.renderMode;
        fontName = prev.fontName;
      } else {
        ctm = [1, 0, 0, 1, 0, 0];
      }
    } else if (fn === OPS.paintFormXObjectBegin) {
      stack.push({ ctm: [...ctm] as Matrix, color, renderMode, fontName });
      if (Array.isArray(args[0]) && args[0].length >= 6) {
        ctm = multiplyMatrix(ctm, args[0] as Matrix);
      }
    } else if (fn === OPS.transform && args.length >= 6) {
      ctm = multiplyMatrix(ctm, args as Matrix);
    } else if (fn === OPS.setFillRGBColor) {
      color = parsePdfColorArg(args, "rgb");
    } else if (fn === OPS.setFillGray) {
      color = parsePdfColorArg(args, "gray");
    } else if (fn === OPS.setFillCMYKColor) {
      color = parsePdfColorArg(args, "cmyk");
    } else if (fn === OPS.setTextRenderingMode && args.length >= 1) {
      renderMode = Number(args[0]) || 0;
    } else if (fn === OPS.setFont && args.length >= 1) {
      fontName = String(args[0] || "");
      if (fontName) fontNames.add(fontName);
    } else if (
      fn === OPS.showText ||
      fn === OPS.showSpacedText ||
      fn === OPS.nextLineShowText ||
      fn === OPS.nextLineSetSpacingShowText
    ) {
      const isFauxBold = renderMode === 1 || renderMode === 2;
      if (isFauxBold && fontName) fauxBoldFonts.add(fontName);
      textOpMetas.push({
        bold: isFauxBold,
        italic: false,
        color,
        fontName,
      });
    } else if (
      fn === OPS.paintImageXObject ||
      fn === OPS.paintInlineImageXObject ||
      fn === OPS.paintImageXObjectRepeat
    ) {
      const fullM = multiplyMatrix(vpTransform, ctm);
      const pts = [
        applyMatrixToPoint(fullM, 0, 0),
        applyMatrixToPoint(fullM, 1, 0),
        applyMatrixToPoint(fullM, 0, 1),
        applyMatrixToPoint(fullM, 1, 1),
      ];
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const x0 = Math.max(0, Math.min(...xs));
      const x1 = Math.min(pageW, Math.max(...xs));
      const y0 = Math.max(0, Math.min(...ys));
      const y1 = Math.min(pageH, Math.max(...ys));
      const w = x1 - x0;
      const h = y1 - y0;

      if (w >= MIN_IMAGE_PT && h >= MIN_IMAGE_PT) {
        rawBoxes.push({ x0, y0, x1, y1 });
      }
    }
  }

  return {
    imageBoxes: mergeOverlappingBoxes(rawBoxes),
    fontNames: Array.from(fontNames),
    textOpMetas,
    fauxBoldFonts,
  };
}

/** Check if a cropped canvas region is nearly solid blank white */
function isMostlyBlankWhite(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    const stepX = Math.max(1, Math.floor(w / 16));
    const stepY = Math.max(1, Math.floor(h / 16));
    const data = ctx.getImageData(0, 0, w, h).data;
    let nonWhite = 0;
    let total = 0;
    for (let y = 0; y < h; y += stepY) {
      for (let x = 0; x < w; x += stepX) {
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        total += 1;
        if (r < 248 || g < 248 || b < 248) nonWhite += 1;
      }
    }
    return total > 0 && nonWhite / total < 0.015;
  } catch {
    return false;
  }
}

interface CapturedImage {
  box: PdfBox;
  record: ImportedAssetRecord;
  widthPct: number;
  widthPx: number;
  isSmallIcon: boolean;
}

/** Renders the page ONCE to an offscreen canvas and crops crisp WebP/JPEG blobs for each image box */
async function captureImageAssetsFromPage(
  page: pdfjsLib.PDFPageProxy,
  boxes: PdfBox[],
  pageW: number,
  pageNum: number,
  scopeId: string,
): Promise<CapturedImage[]> {
  if (boxes.length === 0) return [];

  const targetScale = Math.max(1.5, Math.min(2.2, MAX_CROP_WIDTH_PX / Math.max(pageW, 1)));
  const vp = page.getViewport({ scale: targetScale });
  const pageCanvas = document.createElement("canvas");
  pageCanvas.width = Math.max(1, Math.floor(vp.width));
  pageCanvas.height = Math.max(1, Math.floor(vp.height));
  const pageCtx = pageCanvas.getContext("2d", { alpha: false });
  if (!pageCtx) return [];

  pageCtx.fillStyle = "#ffffff";
  pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);

  const task = page.render({ canvasContext: pageCtx, viewport: vp, canvas: pageCanvas });
  await task.promise;

  const captured: CapturedImage[] = [];

  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    const bw = boxWidth(b);
    const bh = boxHeight(b);
    const sx = Math.max(0, Math.floor(b.x0 * targetScale));
    const sy = Math.max(0, Math.floor(b.y0 * targetScale));
    const sw = Math.max(1, Math.min(pageCanvas.width - sx, Math.ceil(bw * targetScale)));
    const sh = Math.max(1, Math.min(pageCanvas.height - sy, Math.ceil(bh * targetScale)));

    const cropCanvas = document.createElement("canvas");
    const scaleDown = sw > MAX_CROP_WIDTH_PX ? MAX_CROP_WIDTH_PX / sw : 1;
    cropCanvas.width = Math.max(1, Math.round(sw * scaleDown));
    cropCanvas.height = Math.max(1, Math.round(sh * scaleDown));
    const cropCtx = cropCanvas.getContext("2d", { alpha: false });
    if (!cropCtx) continue;

    cropCtx.fillStyle = "#ffffff";
    cropCtx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
    cropCtx.drawImage(pageCanvas, sx, sy, sw, sh, 0, 0, cropCanvas.width, cropCanvas.height);

    if (isMostlyBlankWhite(cropCtx, cropCanvas.width, cropCanvas.height)) {
      cropCanvas.width = 0;
      cropCanvas.height = 0;
      continue;
    }

    const blob = await new Promise<Blob | null>((resolve) => {
      cropCanvas.toBlob((res) => resolve(res), "image/webp", 0.88);
    });
    const finalBlob =
      blob ||
      (await new Promise<Blob | null>((resolve) => {
        cropCanvas.toBlob((res) => resolve(res), "image/jpeg", 0.88);
      }));

    const outW = cropCanvas.width;
    const outH = cropCanvas.height;
    cropCanvas.width = 0;
    cropCanvas.height = 0;

    if (!finalBlob) continue;

    const isSmallIcon = bw <= SMALL_ICON_MAX_PT && bh <= SMALL_ICON_MAX_PT;
    const widthPct = Math.max(6, Math.min(100, Math.round((bw / Math.max(pageW, 1)) * 100)));
    const widthPx = Math.max(14, Math.min(140, Math.round(bw * 1.18)));

    captured.push({
      box: b,
      widthPct,
      widthPx,
      isSmallIcon,
      record: {
        id: makeAssetId(scopeId, pageNum, i),
        pdfId: "",
        blob: finalBlob,
        mimeType: finalBlob.type || "image/webp",
        width: outW,
        height: outH,
      },
    });
  }

  pageCanvas.width = 0;
  pageCanvas.height = 0;

  return captured;
}

interface FontMeta {
  bold: boolean;
  italic: boolean;
  cssFamily: string;
  googleFontName: string | null;
}

const FONT_MAP: Array<{ pattern: RegExp; css: string; google: string | null }> = [
  { pattern: /calibri|carlito/i, css: '"Carlito", "Plus Jakarta Sans", sans-serif', google: "Carlito" },
  { pattern: /cambria|caladea/i, css: '"Caladea", "Lora", Georgia, serif', google: "Caladea" },
  { pattern: /times|tinos|liberation\s*serif/i, css: '"Tinos", "Lora", Georgia, serif', google: "Tinos" },
  { pattern: /garamond/i, css: '"EB Garamond", Georgia, serif', google: "EB Garamond" },
  { pattern: /georgia|palatino|minion|book|baskerville|crimson|caslon|lora|merriweather/i, css: '"Lora", Georgia, serif', google: "Lora" },
  { pattern: /playfair/i, css: '"Playfair Display", Georgia, serif', google: "Playfair Display" },
  { pattern: /arial|helvetica|liberation\s*sans|arimo/i, css: '"Arimo", "Plus Jakarta Sans", Arial, sans-serif', google: "Arimo" },
  { pattern: /dejavu\s*sans|verdana|tahoma|open\s*sans|trebuchet|segoe|noto\s*sans/i, css: '"Open Sans", "Plus Jakarta Sans", sans-serif', google: "Open Sans" },
  { pattern: /roboto/i, css: '"Roboto", sans-serif', google: "Roboto" },
  { pattern: /lato/i, css: '"Lato", sans-serif', google: "Lato" },
  { pattern: /inter/i, css: '"Inter", sans-serif', google: "Inter" },
  { pattern: /montserrat/i, css: '"Montserrat", sans-serif', google: "Montserrat" },
  { pattern: /courier|consolas|mono|inconsolata|fira\s*code/i, css: '"IBM Plex Mono", monospace', google: "IBM Plex Mono" },
  { pattern: /amiri|traditional\s*arabic|arabic\s*typesetting|scheherazade/i, css: '"Amiri", serif', google: "Amiri" },
  { pattern: /cairo/i, css: '"Cairo", sans-serif', google: "Cairo" },
  { pattern: /tajawal/i, css: '"Tajawal", sans-serif', google: "Tajawal" },
  { pattern: /ibm\s*plex\s*sans\s*arabic/i, css: '"IBM Plex Sans Arabic", sans-serif', google: "IBM Plex Sans Arabic" },
  { pattern: /serif/i, css: '"Lora", Georgia, serif', google: "Lora" },
  { pattern: /sans/i, css: '"Open Sans", "Plus Jakarta Sans", sans-serif', google: "Open Sans" },
];

function mapRawFontToCss(rawName: string, fallbackFamily: string): { css: string; google: string | null } {
  const cleaned = rawName.replace(/^[A-Z]{6}\+/, "").trim();
  const candidates = [cleaned, fallbackFamily].filter(Boolean);
  for (const candidate of candidates) {
    for (const entry of FONT_MAP) {
      if (entry.pattern.test(candidate)) {
        return { css: entry.css, google: entry.google };
      }
    }
  }
  return { css: "", google: null };
}

function isBoldFontName(name: string): boolean {
  return /bold|black|heavy|semibold|demibold|extrabold|ultrabold|\bdemi\b|medium|[-_,]bd\b|[-_,]b\b|boldmt|bolditalic|ps-bold|[a-z]bd$/i.test(
    name,
  );
}

function isItalicFontName(name: string): boolean {
  return /italic|oblique|slant|cursiv|[-_,]it\b|[-_,]ita\b|itmt|obliq|boldit|[a-z]it$/i.test(name);
}

/** Resolve actual font descriptors via PDF.js commonObjs with a safe non-blocking timeout */
async function resolvePageFonts(
  page: pdfjsLib.PDFPageProxy,
  fontNames: string[],
  styles: Record<string, { fontFamily?: string; ascent?: number; descent?: number; vertical?: boolean }>,
  fauxBoldFonts: Set<string>,
): Promise<Map<string, FontMeta>> {
  const map = new Map<string, FontMeta>();
  const allNames = new Set<string>([...fontNames, ...Object.keys(styles)]);

  const getObjSafe = (name: string): Promise<Record<string, unknown> | null> =>
    new Promise((resolve) => {
      try {
        if (page.commonObjs.has(name)) {
          resolve(page.commonObjs.get(name) as Record<string, unknown>);
          return;
        }
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(null);
          }
        }, 60);
        page.commonObjs.get(name, (obj: unknown) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve((obj as Record<string, unknown>) || null);
          }
        });
      } catch {
        resolve(null);
      }
    });

  for (const name of allNames) {
    const fallbackFamily = styles[name]?.fontFamily || "";
    const fontObj = await getObjSafe(name);

    const realName = String(fontObj?.name || "");
    const fallbackName = String(fontObj?.fallbackName || "");
    const systemInfo = (fontObj?.systemFontInfo as { css?: string } | undefined)?.css || "";
    const combined = [name, realName, fallbackName, fallbackFamily, systemInfo]
      .filter(Boolean)
      .join(" ");

    const bold =
      fauxBoldFonts.has(name) ||
      Boolean(fontObj?.bold) ||
      Boolean(fontObj?.black) ||
      isBoldFontName(realName) ||
      isBoldFontName(name) ||
      isBoldFontName(fallbackFamily);

    const italic =
      Boolean(fontObj?.italic) ||
      isItalicFontName(realName) ||
      isItalicFontName(name) ||
      isItalicFontName(fallbackFamily);

    const mapped = mapRawFontToCss(realName || name, fallbackFamily);

    map.set(name, {
      bold,
      italic,
      cssFamily: mapped.css,
      googleFontName: mapped.google,
    });
  }

  return map;
}

interface TextItemRaw {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  fontName?: string;
  hasEOL?: boolean;
}

interface PositionedSpan {
  text: string;
  x0: number;
  x1: number;
  y: number;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: string;
  fontFamily: string;
}

interface LineBlock {
  y: number;
  x0: number;
  x1: number;
  fontSize: number;
  spans: PositionedSpan[];
  plain: string;
}

function renderLineRunsHtml(
  spans: PositionedSpan[],
  bodyFontSize: number,
  bodyFontFamily: string,
): string {
  const merged: Array<{
    text: string;
    bold: boolean;
    italic: boolean;
    sizePt: number;
    color: string;
    fontFamily: string;
  }> = [];

  for (const s of spans) {
    const sizePt = Math.round(s.fontSize);
    const prev = merged[merged.length - 1];
    const needSpace =
      prev &&
      !prev.text.endsWith(" ") &&
      !s.text.startsWith(" ") &&
      !/^[,.;:!?)»\]\u2019]/.test(s.text) &&
      !/[(«\[—]$/.test(prev.text);

    if (
      prev &&
      prev.bold === s.bold &&
      prev.italic === s.italic &&
      prev.color === s.color &&
      prev.fontFamily === s.fontFamily &&
      Math.abs(prev.sizePt - sizePt) <= 1
    ) {
      prev.text += (needSpace ? " " : "") + s.text;
    } else {
      if (prev && needSpace) prev.text += " ";
      merged.push({
        text: s.text,
        bold: s.bold,
        italic: s.italic,
        sizePt,
        color: s.color,
        fontFamily: s.fontFamily,
      });
    }
  }

  return merged
    .map((run) => {
      let inner = escapeHtml(run.text);
      if (run.italic) inner = `<em>${inner}</em>`;
      if (run.bold) inner = `<strong>${inner}</strong>`;

      const styles: string[] = [];
      if (Math.abs(run.sizePt - bodyFontSize) >= 1.8) {
        const pxSize = Math.max(10, Math.min(48, Math.round(run.sizePt * 1.28)));
        styles.push(`font-size:${pxSize}px`);
      }
      if (run.color && !isNearBlack(run.color)) {
        styles.push(`color:${run.color}`);
      }
      if (run.fontFamily && run.fontFamily !== bodyFontFamily) {
        styles.push(`font-family:${run.fontFamily}`);
      }

      if (styles.length > 0) {
        inner = `<span style="${styles.join(";")}">${inner}</span>`;
      }
      return inner;
    })
    .join("");
}

function buildImageTagHtml(img: CapturedImage, isTallCover: boolean, inlineMode = false): string {
  if (img.isSmallIcon || inlineMode) {
    return `<img data-uw-asset="${img.record.id}" src="" alt="" style="display:inline-block;width:${img.widthPx}px;max-width:100%;height:auto;vertical-align:middle;" />`;
  }
  const finalWidth = isTallCover ? Math.min(96, Math.max(75, img.widthPct)) : img.widthPct;
  return `<img data-uw-asset="${img.record.id}" src="" alt="Illustration" style="display:block;margin:10px auto;width:${finalWidth}%;max-width:100%;height:auto;border-radius:4px;" />`;
}

/** Build ordered HTML elements (images, corner-icon footer rows, formatted paragraphs) for a PDF page */
function buildPageFlowHtml(params: {
  spans: PositionedSpan[];
  images: CapturedImage[];
  pageW: number;
  pageH: number;
  bodyFontSize: number;
  bodyFontFamily: string;
  bodyLeftX: number;
}): { html: string; plain: string } {
  const { spans, images, pageW, pageH, bodyFontSize, bodyFontFamily, bodyLeftX } = params;

  // Group spans into horizontal lines by baseline Y
  const sorted = [...spans].sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const lines: LineBlock[] = [];

  for (const s of sorted) {
    if (!s.text.trim()) continue;
    let target = lines.find((l) => Math.abs(l.y - s.y) <= Math.max(3.5, s.fontSize * 0.42));
    if (!target) {
      target = { y: s.y, x0: s.x0, x1: s.x1, fontSize: s.fontSize, spans: [s], plain: "" };
      lines.push(target);
    } else {
      target.spans.push(s);
      target.x0 = Math.min(target.x0, s.x0);
      target.x1 = Math.max(target.x1, s.x1);
      target.fontSize = Math.max(target.fontSize, s.fontSize);
    }
  }

  for (const l of lines) {
    l.spans.sort((a, b) => a.x0 - b.x0);
    l.plain = l.spans
      .map((s) => s.text)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }
  lines.sort((a, b) => a.y - b.y);

  // Detect horizontal rows combining small corner badges/symbols (e.g., left logo + footer text + right logo)
  const consumedLines = new Set<LineBlock>();
  const consumedImages = new Set<CapturedImage>();

  type FlowEvent =
    | { kind: "line"; y: number; line: LineBlock }
    | { kind: "image"; y: number; img: CapturedImage }
    | { kind: "row"; y: number; items: Array<{ xCenter: number; html: string; plain: string }> };

  const events: FlowEvent[] = [];

  const smallImages = images.filter((im) => im.isSmallIcon);
  for (const anchor of smallImages) {
    if (consumedImages.has(anchor)) continue;
    const anchorCy = (anchor.box.y0 + anchor.box.y1) / 2;
    const rowImgs = smallImages.filter(
      (im) =>
        !consumedImages.has(im) &&
        Math.abs((im.box.y0 + im.box.y1) / 2 - anchorCy) <= 24,
    );
    const rowLines = lines.filter(
      (l) => !consumedLines.has(l) && Math.abs(l.y - anchorCy) <= 20 && l.plain.length <= 90,
    );

    if (rowImgs.length >= 2 || (rowImgs.length >= 1 && rowLines.length >= 1)) {
      rowImgs.forEach((im) => consumedImages.add(im));
      rowLines.forEach((l) => consumedLines.add(l));
      const rowItems: Array<{ xCenter: number; html: string; plain: string }> = [
        ...rowImgs.map((im) => ({
          xCenter: (im.box.x0 + im.box.x1) / 2,
          html: buildImageTagHtml(im, false, true),
          plain: "",
        })),
        ...rowLines.map((l) => ({
          xCenter: (l.x0 + l.x1) / 2,
          html: `<span style="text-align:center;flex:1;min-width:0;">${renderLineRunsHtml(l.spans, bodyFontSize, bodyFontFamily)}</span>`,
          plain: l.plain,
        })),
      ].sort((a, b) => a.xCenter - b.xCenter);

      events.push({ kind: "row", y: anchorCy, items: rowItems });
    }
  }

  for (const line of lines) {
    if (!consumedLines.has(line)) {
      events.push({ kind: "line", y: line.y, line });
    }
  }
  for (const img of images) {
    if (!consumedImages.has(img)) {
      events.push({ kind: "image", y: img.box.y0, img });
    }
  }
  events.sort((a, b) => a.y - b.y);

  const contentWidth = Math.max(200, pageW - bodyLeftX * 2);
  const bodyRightX = Math.max(bodyLeftX + contentWidth, ...lines.map((l) => l.x1), pageW - 48);
  const baseFontCss = bodyFontFamily ? `font-family:${bodyFontFamily};` : "";

  const htmlParts: string[] = [];
  const plainParts: string[] = [];

  let paraLines: LineBlock[] = [];
  let paraIndentPx = 0;
  let paraAlign: "left" | "center" | "right" | "justify" = "left";
  let paraMarginTopPx = 0;

  const flushParagraph = () => {
    if (paraLines.length === 0) return;
    const allSpans: PositionedSpan[] = [];
    paraLines.forEach((l, idx) => {
      if (idx > 0 && allSpans.length > 0) {
        const last = allSpans[allSpans.length - 1];
        if (!last.text.endsWith("-") && !last.text.endsWith(" ")) {
          allSpans.push({ ...last, text: " " });
        }
      }
      allSpans.push(...l.spans);
    });
    const innerHtml = renderLineRunsHtml(allSpans, bodyFontSize, bodyFontFamily);
    const plain = paraLines.map((l) => l.plain).join(" ").replace(/\s+/g, " ").trim();
    if (!plain) {
      paraLines = [];
      return;
    }

    const styles: string[] = [];
    if (baseFontCss) styles.push(baseFontCss.replace(/;$/, ""));
    if (paraAlign !== "left") styles.push(`text-align:${paraAlign}`);
    if (paraIndentPx >= 8 && paraAlign !== "center" && paraAlign !== "right") {
      styles.push(`text-indent:${paraIndentPx}px`);
    }
    if (paraMarginTopPx >= 6) {
      styles.push(`margin-top:${Math.min(48, Math.round(paraMarginTopPx))}px`);
    } else {
      styles.push("margin-top:0px");
    }
    styles.push("margin-bottom:4px");
    styles.push("line-height:1.55");

    htmlParts.push(`<p style="${styles.join(";")}">${innerHtml}</p>`);
    plainParts.push(plain);
    paraLines = [];
    paraIndentPx = 0;
    paraAlign = "left";
    paraMarginTopPx = 0;
  };

  let prevLineBottom: number | null = null;

  for (const ev of events) {
    if (ev.kind === "row") {
      flushParagraph();
      const rowHtml = ev.items.map((it) => it.html).join("");
      htmlParts.push(
        `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin:10px 0;${baseFontCss}">${rowHtml}</div>`,
      );
      const rowPlain = ev.items.map((it) => it.plain).filter(Boolean).join(" ");
      if (rowPlain) plainParts.push(rowPlain);
      prevLineBottom = ev.y + 18;
      continue;
    }

    if (ev.kind === "image") {
      flushParagraph();
      const { img } = ev;
      const isTallCover = boxHeight(img.box) > pageH * 0.68 && lines.length <= 4;
      const centerRatio = (img.box.x0 + img.box.x1) / 2 / Math.max(pageW, 1);
      const align =
        centerRatio > 0.42 && centerRatio < 0.58
          ? "center"
          : centerRatio >= 0.58
            ? "right"
            : "left";
      htmlParts.push(
        `<p style="text-align:${align};margin:8px 0">${buildImageTagHtml(img, isTallCover, false)}</p>`,
      );
      prevLineBottom = img.box.y1;
      continue;
    }

    const line = ev.line;
    const lineW = line.x1 - line.x0;
    const leftGap = line.x0 - bodyLeftX;
    const rightGap = bodyRightX - line.x1;
    const lineCenter = (line.x0 + line.x1) / 2;
    const pageCenter = pageW / 2;
    const isShortLine = lineW < contentWidth * 0.72;
    const isCentered =
      isShortLine &&
      Math.abs(lineCenter - pageCenter) <= 24 &&
      leftGap > 24 &&
      rightGap > 24;
    const isRightAligned =
      isShortLine &&
      !isCentered &&
      line.x0 > pageW * 0.58 &&
      rightGap < 48;
    const isDialogueStart =
      /^[-—–•*]\s/.test(line.plain) || /^[\d\s\u00a0]+[eᵉʳᵉ]+\s+fois/i.test(line.plain);
    const isHeadingLine =
      line.fontSize >= bodyFontSize + 1.5 ||
      (isCentered && line.spans.every((s) => s.bold));
    const isIndented = !isCentered && !isRightAligned && leftGap >= 10 && leftGap <= 72;
    const yGap = prevLineBottom !== null ? line.y - prevLineBottom : 0;
    const bigVerticalGap =
      prevLineBottom !== null && yGap > Math.max(line.fontSize * 1.48, bodyFontSize * 1.55);

    const startNewPara =
      paraLines.length === 0 ||
      bigVerticalGap ||
      isIndented ||
      isCentered ||
      isRightAligned ||
      isHeadingLine ||
      isDialogueStart ||
      paraAlign === "center" ||
      paraAlign === "right" ||
      (paraLines.length > 0 &&
        paraLines[paraLines.length - 1].x1 < bodyRightX - Math.max(55, contentWidth * 0.16));

    if (startNewPara) {
      flushParagraph();
      paraAlign = isCentered ? "center" : isRightAligned ? "right" : "left";
      paraIndentPx = isIndented ? Math.min(48, Math.round(leftGap * 1.25)) : 0;
      paraMarginTopPx =
        bigVerticalGap && prevLineBottom !== null
          ? Math.max(8, Math.min(36, (yGap - line.fontSize) * 0.75))
          : 0;
    }

    paraLines.push(line);
    prevLineBottom = line.y + line.fontSize * 0.25;
  }

  flushParagraph();

  return {
    html: htmlParts.join(""),
    plain: plainParts.join("\n\n"),
  };
}

export async function extractEditableContentFromPdf(
  file: File,
  onProgress?: (current: number, total: number, status?: string) => void,
): Promise<ExtractedPdfResult> {
  if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
    throw new Error("Please select a valid .pdf file.");
  }

  const scopeId = makeScopeId();
  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  try {
    const buffer = await file.arrayBuffer();
    loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      disableAutoFetch: true,
      disableStream: false,
      enableXfa: false,
      useSystemFonts: true,
    });
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const importCount = Math.min(totalPages, MAX_IMPORT_PAGES);
    const truncated = totalPages > MAX_IMPORT_PAGES;

    const pageDataList: Array<{
      pageNum: number;
      pageW: number;
      pageH: number;
      spans: PositionedSpan[];
      images: CapturedImage[];
    }> = [];

    const allFontSizes: number[] = [];
    const allFontFamilies: string[] = [];
    const allLeftXs: number[] = [];
    const allAssets: ImportedAssetRecord[] = [];
    const usedGoogleFonts = new Set<string>();
    let sampleText = "";

    for (let p = 1; p <= importCount; p += 1) {
      onProgress?.(p, importCount, `Reading page ${p}/${importCount}...`);
      const page = await pdfDoc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const pageW = vp.width || 595;
      const pageH = vp.height || 842;
      const vpTransform = vp.transform as Matrix;

      // Analyze operator list for ALL images (including corner symbols >= 12pt), colors, and faux bold
      const analysis = await analyzePageOperatorList(page, pageW, pageH, vpTransform);

      let capturedImages: CapturedImage[] = [];
      if (analysis.imageBoxes.length > 0) {
        onProgress?.(p, importCount, `Extracting images (page ${p}/${importCount})...`);
        capturedImages = await captureImageAssetsFromPage(
          page,
          analysis.imageBoxes,
          pageW,
          p,
          scopeId,
        );
        for (const item of capturedImages) {
          allAssets.push(item.record);
        }
      }

      // Extract text + styles
      const textContent = await page.getTextContent();
      const styles = (textContent.styles || {}) as Record<
        string,
        { fontFamily?: string; ascent?: number; descent?: number; vertical?: boolean }
      >;

      // Resolve real font names (Calibri-Bold, TimesNewRoman-Italic, etc.) via commonObjs
      const fontMetaMap = await resolvePageFonts(
        page,
        analysis.fontNames,
        styles,
        analysis.fauxBoldFonts,
      );

      // Build dominant color per font on this page (reliable for gray footers & colored headings)
      const colorByFont = new Map<string, string>();
      for (const tm of analysis.textOpMetas) {
        if (tm.fontName && !colorByFont.has(tm.fontName)) {
          colorByFont.set(tm.fontName, tm.color);
        }
      }

      const rawSpans: PositionedSpan[] = [];
      const seenKeys = new Map<string, PositionedSpan>();

      for (const raw of textContent.items as TextItemRaw[]) {
        const str = raw.str ?? "";
        if (!str.trim()) continue;
        const m = raw.transform;
        if (!m || m.length < 6) continue;

        const fontSize = Math.max(6, Math.hypot(m[0], m[1]) || Math.abs(m[3]) || 11);
        const [vx, vy] = applyMatrixToPoint(vpTransform, m[4], m[5]);
        const width = Math.max(0, raw.width || str.length * fontSize * 0.48);

        // Skip text baked inside BIG illustrations only (never skip text near tiny corner badges!)
        const insideBigImg = capturedImages.some(
          (ci) =>
            !ci.isSmallIcon &&
            pointInsideBox(vx + width * 0.5, vy - fontSize * 0.35, ci.box, 4),
        );
        if (insideBigImg) continue;

        // Detect duplicate-draw faux bold (same string drawn twice within ~1pt offset)
        const dedupKey = `${str.trim()}|${Math.round(vx / 1.5)}|${Math.round(vy / 1.5)}`;
        const existing = seenKeys.get(dedupKey);
        if (existing) {
          existing.bold = true;
          continue;
        }

        const fMeta = raw.fontName ? fontMetaMap.get(raw.fontName) : undefined;
        const skewItalic = Math.abs(m[2]) / Math.max(1, Math.abs(m[3])) > 0.08;
        const spanColor = (raw.fontName && colorByFont.get(raw.fontName)) || "#000000";

        if (fMeta?.googleFontName) {
          usedGoogleFonts.add(fMeta.googleFontName);
        }

        const span: PositionedSpan = {
          text: str,
          x0: vx,
          x1: vx + width,
          y: vy,
          fontSize,
          bold: Boolean(fMeta?.bold),
          italic: Boolean(fMeta?.italic || skewItalic),
          color: spanColor,
          fontFamily: fMeta?.cssFamily || "",
        };

        seenKeys.set(dedupKey, span);
        rawSpans.push(span);

        if (str.trim().length > 3) {
          allFontSizes.push(Math.round(fontSize));
          allLeftXs.push(Math.round(vx / 4) * 4);
          if (span.fontFamily) allFontFamilies.push(span.fontFamily);
        }
        if (sampleText.length < 4000) {
          sampleText += " " + str;
        }
      }

      pageDataList.push({
        pageNum: p,
        pageW,
        pageH,
        spans: rawSpans,
        images: capturedImages,
      });

      if (p % 6 === 0) {
        await new Promise((r) => window.setTimeout(r, 0));
      }
    }

    const modeValue = <T,>(arr: T[], fallback: T): T => {
      if (arr.length === 0) return fallback;
      const counts = new Map<T, number>();
      let best = fallback;
      let bestCount = 0;
      for (const v of arr) {
        const c = (counts.get(v) || 0) + 1;
        counts.set(v, c);
        if (c > bestCount) {
          bestCount = c;
          best = v;
        }
      }
      return best;
    };

    const bodyFontSize = Math.max(8, Math.min(20, modeValue(allFontSizes, 11)));
    const bodyFontFamily = modeValue(allFontFamilies, "");
    const bodyLeftX = modeValue(allLeftXs, 64);

    const dir = detectDirection(sampleText);
    const usePageTabs = importCount > PAGES_PER_TAB_THRESHOLD;

    const chunks: ExtractedPdfChunk[] = [];
    let currentHtml = "";
    let currentPlain = "";
    let chunkStartPage = 1;
    let pagesInChunk = 0;

    const flushChunk = (endPage: number) => {
      if (!currentHtml && !currentPlain) return;
      const label =
        usePageTabs || chunks.length > 0
          ? dir === "rtl"
            ? `صفحات ${chunkStartPage}–${endPage}`
            : `Pages ${chunkStartPage}–${endPage}`
          : dir === "rtl"
            ? "المحتوى"
            : "Imported";
      chunks.push({
        title: label,
        contentHtml: currentHtml,
        dir,
        wordCount: countWordsFromText(currentPlain),
      });
      currentHtml = "";
      currentPlain = "";
      pagesInChunk = 0;
    };

    for (const pd of pageDataList) {
      const { html, plain } = buildPageFlowHtml({
        spans: pd.spans,
        images: pd.images,
        pageW: pd.pageW,
        pageH: pd.pageH,
        bodyFontSize,
        bodyFontFamily,
        bodyLeftX,
      });

      const pageHtml = html || `<p></p>`;
      const separator = currentHtml
        ? `<div class="uw-page-break" contenteditable="false">— Page Break —</div>`
        : "";

      const hitCharLimit =
        currentHtml.length > 0 &&
        currentHtml.length + separator.length + pageHtml.length > MAX_CHUNK_HTML_CHARS;
      const hitPageLimit = usePageTabs && pagesInChunk >= PAGES_PER_TAB;

      if (hitCharLimit || hitPageLimit) {
        flushChunk(pd.pageNum - 1);
        chunkStartPage = pd.pageNum;
      }

      const finalSep = currentHtml
        ? `<div class="uw-page-break" contenteditable="false">— Page Break —</div>`
        : "";
      currentHtml += finalSep + pageHtml;
      if (plain) currentPlain += (currentPlain ? "\n\n" : "") + plain;
      pagesInChunk += 1;
    }

    flushChunk(importCount);

    const hasAnyContent = allAssets.length > 0 || chunks.some((c) => c.wordCount > 0);
    if (!hasAnyContent) {
      throw new Error(
        "No text or images could be extracted from this PDF. Try opening it in Story Time instead.",
      );
    }

    const totalWords = chunks.reduce((sum, c) => sum + c.wordCount, 0);

    return {
      chunks,
      assets: allAssets,
      assetScopeId: scopeId,
      usedFonts: Array.from(usedGoogleFonts),
      totalPages,
      importedPages: importCount,
      imageCount: allAssets.length,
      totalWords,
      dir,
      truncated,
    };
  } catch (err) {
    if (err instanceof Error && err.message) throw err;
    throw new Error("Could not read this PDF file.");
  } finally {
    if (loadingTask) void loadingTask.destroy();
  }
}
