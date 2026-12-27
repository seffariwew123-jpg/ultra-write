import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bold,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eraser,
  Eye,
  FilePlus,
  FileText,
  FolderPlus,
  GripVertical,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Languages,
  Link2,
  List,
  ListOrdered,
  Loader2,
  MoreVertical,
  Move,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pipette,
  Plus,
  Quote,
  Redo2,
  Replace,
  RotateCcw,
  RotateCw,
  Ruler,
  Search,
  SeparatorHorizontal,
  Share2,
  Sparkles,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
} from "lucide-react";
import { DEFAULT_STORY_FONTS, loadGoogleFont, loadGoogleFonts } from "../data/fonts";
import { SUPPORTED_LANGUAGES, UiStrings } from "../i18n/languages";
import { compressImageFile } from "../services/imageUtils";
import {
  dehydrateAssetImages,
  hydrateAssetImages,
  syncPdfLocalAssetsToCloud,
} from "../services/importedAssetsStorage";
import {
  PAGE_COLORS,
  PAGE_DIMENSIONS_MM,
  PAGE_MARGINS_PX,
} from "../services/pdfExportService";
import {
  buildTabTree,
  collectDescendantIds,
  countWordsFromHtml,
  createPdfTab,
  deletePdfTabs,
  fetchPdfTabs,
  flattenTabTree,
  updatePdfMeta,
  updatePdfTab,
} from "../services/storageService";
import {
  PageColor,
  PageMargins,
  PageSize,
  PdfDocument,
  PdfTab,
  PdfTabTreeNode,
  TextDirection,
  VisibilityMode,
} from "../types";
import {
  getAssistantEndpoint,
  getAssistantUnavailableMessage,
  isAssistantConfigured,
} from "../services/assistantClient";
import {
  AssistantPanel,
  TaskTabStep,
  TranslateAllResult,
  restoreImagesFromAi,
  stripImagesForAi,
} from "./AssistantPanel";
import { ExportPdfModal } from "./ExportPdfModal";
import { FontBrowserModal } from "./FontBrowserModal";
import { PdfFileIcon } from "./PdfFileIcon";
import { SharePdfModal } from "./SharePdfModal";
import { VisibilityBadge } from "./VisibilityBadge";

interface PdfEditorViewProps {
  pdf: PdfDocument;
  isOwner: boolean;
  customFonts: string[];
  strings: UiStrings;
  onBack: () => void;
  onUpdatePdf: (next: PdfDocument) => void;
  onAddCustomFont: (family: string) => void;
  onMoveToTrash: (pdf: PdfDocument) => Promise<void>;
  onDuplicatePdf: (pdf: PdfDocument) => Promise<void>;
  onToast: (message: string, tone?: "info" | "success" | "error") => void;
}

// Full Google Docs–style 10 × 8 harmonic color palette
const GOOGLE_DOCS_COLORS: string[][] = [
  ["#000000", "#434343", "#666666", "#999999", "#B7B7B7", "#CCCCCC", "#D9D9D9", "#EFEFEF", "#F3F3F3", "#FFFFFF"],
  ["#980000", "#FF0000", "#FF9900", "#FFFF00", "#00FF00", "#00FFFF", "#4A86E8", "#0000FF", "#9900FF", "#FF00FF"],
  ["#E6B8AF", "#F4CCCC", "#FCE5CD", "#FFF2CC", "#D9EAD3", "#D0E0E3", "#C9DAF8", "#CFE2F3", "#D9D2E9", "#EAD1DC"],
  ["#DD7E6B", "#EA9999", "#F9CB9C", "#FFE599", "#B6D7A8", "#A2C4C9", "#A4C2F4", "#9FC5E8", "#B4A7D6", "#D5A6BD"],
  ["#CC4125", "#E06666", "#F6B26B", "#FFD966", "#93C47D", "#76A5AF", "#6D9EEB", "#6FA8DC", "#8E7CC3", "#C27BA0"],
  ["#A61C00", "#CC0000", "#E69138", "#F1C232", "#6AA84F", "#45818E", "#3C78D8", "#3D85C6", "#674EA7", "#A64D79"],
  ["#85200C", "#990000", "#B45F06", "#BF9000", "#38761D", "#134F5C", "#1155CC", "#0B5394", "#351C75", "#741B47"],
  ["#5B0F00", "#660000", "#783F04", "#7F6000", "#274E13", "#0C343D", "#1C4587", "#073763", "#20124D", "#4C1130"],
];

const LINE_SPACINGS = [
  { label: "1.15", value: "1.15" },
  { label: "1.4", value: "1.4" },
  { label: "1.6", value: "1.6" },
  { label: "1.75", value: "1.75" },
  { label: "2.0", value: "2.0" },
  { label: "2.3", value: "2.3" },
];

const CHAPTER_TEMPLATES: Array<{ id: string; label: string; html: string }> = [
  {
    id: "chapter_opening",
    label: "Chapter Opening",
    html: `<h1 style="text-align:center;">Chapter Title</h1><p style="text-align:center;opacity:0.65;"><em>Subtitle or date / location</em></p><hr class="uw-scene-break" /><p class="uw-drop-cap">Begin your scene here with a vivid image, sound, or moment that pulls the reader straight into the world.</p><p></p>`,
  },
  {
    id: "dialogue_scene",
    label: "Dialogue Scene",
    html: `<h3>Scene Break — Dialogue</h3><p>“We shouldn’t stay here after sunset,” she whispered, glancing toward the narrow archway.</p><p>“Then we leave before the lanterns go out,” he replied, fastening the brass clasp on his satchel.</p><p>Silence stretched between them, broken only by distant footsteps echoing down the stone corridor.</p><p></p>`,
  },
  {
    id: "letter",
    label: "In-Story Letter",
    html: `<div class="uw-callout" style="font-family:'Caveat',cursive;font-size:1.25em;"><p>My dearest friend,</p><p>If this letter reaches you before winter, know that the map was right. Wait by the harbor clock at dawn.</p><p style="text-align:end;">— Always yours</p></div><p></p>`,
  },
  {
    id: "prologue",
    label: "Prologue / Epilogue",
    html: `<h2 style="text-align:center;letter-spacing:0.08em;">PROLOGUE</h2><p style="text-align:center;opacity:0.7;"><em>Seven Years Earlier</em></p><hr class="uw-scene-break" /><p class="uw-drop-cap">Long before the bells rang across the valley, a single promise was sealed in ink and ash.</p><p></p>`,
  },
];

const MAX_TAB_HTML_WARN = 540000;
const MAX_TAB_HTML_HARD = 595000;
const PAGE_GAP = 24;

type OpenMenu = "file" | "edit" | "view" | "insert" | "format" | "tools" | null;
type OpenPopover = "textColor" | "highlight" | "lineSpacing" | "link" | "pageSetup" | null;

type ImagePos =
  | "tl"
  | "tc"
  | "tr"
  | "ml"
  | "c"
  | "mr"
  | "bl"
  | "bc"
  | "br"
  | "free";

const POSITION_GRID: Array<{ id: ImagePos; label: string; arrow: string }> = [
  { id: "tl", label: "Top Left", arrow: "↖" },
  { id: "tc", label: "Top Center", arrow: "↑" },
  { id: "tr", label: "Top Right", arrow: "↗" },
  { id: "ml", label: "Middle Left", arrow: "←" },
  { id: "c", label: "Center", arrow: "•" },
  { id: "mr", label: "Middle Right", arrow: "→" },
  { id: "bl", label: "Bottom Left", arrow: "↙" },
  { id: "bc", label: "Bottom Center", arrow: "↓" },
  { id: "br", label: "Bottom Right", arrow: "↘" },
];

interface SelectedImageState {
  widthPct: number;
  borderRadius: number;
  pos: ImagePos;
  freeX: number;
  freeY: number;
  filter: "none" | "grayscale" | "sepia" | "contrast" | "soft";
  rotate: number;
  caption: string;
}

const FILTER_CSS: Record<SelectedImageState["filter"], string> = {
  none: "none",
  grayscale: "grayscale(100%)",
  sepia: "sepia(80%)",
  contrast: "contrast(1.22) saturate(1.08)",
  soft: "brightness(1.06) contrast(0.92) saturate(0.9)",
};

function readImageState(img: HTMLImageElement): SelectedImageState {
  const wAttr = parseFloat(img.dataset.uwWidth || "");
  const rAttr = parseFloat(img.dataset.uwRadius || "");
  const rotAttr = parseFloat(img.dataset.uwRotate || "");
  const posAttr = img.dataset.uwPos as ImagePos | undefined;
  const fxAttr = parseFloat(img.dataset.uwFreeX || "80");
  const fyAttr = parseFloat(img.dataset.uwFreeY || "120");
  const filterAttr = img.dataset.uwFilter as SelectedImageState["filter"] | undefined;
  const figure = img.closest("figure.uw-img-figure");
  const capEl = figure?.querySelector("figcaption");

  return {
    widthPct: Number.isFinite(wAttr) ? wAttr : 55,
    borderRadius: Number.isFinite(rAttr) ? rAttr : 8,
    pos: posAttr || "tc",
    freeX: Number.isFinite(fxAttr) ? fxAttr : 80,
    freeY: Number.isFinite(fyAttr) ? fyAttr : 120,
    filter:
      filterAttr === "grayscale" ||
      filterAttr === "sepia" ||
      filterAttr === "contrast" ||
      filterAttr === "soft"
        ? filterAttr
        : "none",
    rotate: Number.isFinite(rotAttr) ? rotAttr : 0,
    caption: capEl?.textContent || "",
  };
}

function applyImageStyles(img: HTMLImageElement, next: SelectedImageState): void {
  img.dataset.uwWidth = String(next.widthPct);
  img.dataset.uwRadius = String(next.borderRadius);
  img.dataset.uwPos = next.pos;
  img.dataset.uwFreeX = String(Math.round(next.freeX));
  img.dataset.uwFreeY = String(Math.round(next.freeY));
  img.dataset.uwFilter = next.filter;
  img.dataset.uwRotate = String(next.rotate);

  img.style.width = "100%";
  img.style.borderRadius = `${next.borderRadius}px`;
  img.style.filter = FILTER_CSS[next.filter];
  img.style.transform = next.rotate ? `rotate(${next.rotate}deg)` : "";
  img.style.display = "block";
  img.style.userSelect = "none";

  const target = (img.closest("figure.uw-img-figure") as HTMLElement | null) || img;
  target.style.width = `${next.widthPct}%`;
  target.style.maxWidth = "100%";
  target.style.zIndex = next.pos === "free" ? "10" : "";
  target.style.clear = "";

  if (next.pos === "free") {
    target.style.position = "absolute";
    target.style.left = `${Math.round(next.freeX)}px`;
    target.style.top = `${Math.round(next.freeY)}px`;
    target.style.right = "";
    target.style.bottom = "";
    target.style.float = "none";
    target.style.margin = "0";
  } else {
    target.style.position = "";
    target.style.left = "";
    target.style.top = "";
    target.style.right = "";
    target.style.bottom = "";
    if (next.pos === "tl" || next.pos === "ml" || next.pos === "bl") {
      target.style.float = "left";
      target.style.margin =
        next.pos === "bl" ? "1.2em 1.2em 0.5em 0" : "0.4em 1.2em 0.75em 0";
      if (next.pos === "bl") target.style.clear = "both";
    } else if (next.pos === "tr" || next.pos === "mr" || next.pos === "br") {
      target.style.float = "right";
      target.style.margin =
        next.pos === "br" ? "1.2em 0 0.5em 1.2em" : "0.4em 0 0.75em 1.2em";
      if (next.pos === "br") target.style.clear = "both";
    } else {
      target.style.float = "none";
      target.style.clear = "both";
      target.style.margin =
        next.pos === "bc" ? "1.5em auto 0.5em" : "1.1em auto";
    }
  }

  const figure = img.closest("figure.uw-img-figure") as HTMLElement | null;
  if (figure) {
    let capEl = figure.querySelector("figcaption");
    if (next.caption.trim()) {
      if (!capEl) {
        capEl = document.createElement("figcaption");
        figure.appendChild(capEl);
      }
      capEl.textContent = next.caption;
    } else if (capEl) {
      capEl.remove();
    }
  }
}

function isArabicText(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export const PdfEditorView: React.FC<PdfEditorViewProps> = ({
  pdf,
  isOwner,
  customFonts,
  strings,
  onBack,
  onUpdatePdf,
  onAddCustomFont,
  onMoveToTrash,
  onDuplicatePdf,
  onToast,
}) => {
  const [tabs, setTabs] = useState<PdfTab[]>([]);
  const [loadingTabs, setLoadingTabs] = useState(true);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(isOwner);
  const [titleInput, setTitleInput] = useState(pdf.title);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">("saved");
  const [zoom, setZoom] = useState(100);
  const [showTabsSidebar, setShowTabsSidebar] = useState(true);
  const [showAssistant, setShowAssistant] = useState(false);
  const [showRuler, setShowRuler] = useState(false);
  const [pageless, setPageless] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [tabMenuId, setTabMenuId] = useState<string | null>(null);

  // Drag-and-drop Tabs state
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const [dragHoverTarget, setDragHoverTarget] = useState<{
    tabId: string;
    zone: "before" | "inside" | "after";
  } | null>(null);
  const dragBadgeCountRef = useRef(0);

  // C.AI-style horizontal draggable toolbar scroll state
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const toolbarDragRef = useRef<{ active: boolean; startX: number; scrollLeft: number; moved: boolean }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  // Toolbar state
  const [activeFont, setActiveFont] = useState("IBM Plex Sans Arabic");
  const [activeFontSize, setActiveFontSize] = useState(16);
  const [fontSizeDraft, setFontSizeDraft] = useState("16");
  const [activeTextColor, setActiveTextColor] = useState("#111827");
  const [activeHighlightColor, setActiveHighlightColor] = useState("#FEF08A");
  const [customHexDraft, setCustomHexDraft] = useState("#111827");
  const [activeLineSpacing, setActiveLineSpacing] = useState("1.75");
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkText, setLinkText] = useState("");
  const [showPosMenu, setShowPosMenu] = useState(false);
  const customColorInputRef = useRef<HTMLInputElement | null>(null);
  const customHighlightInputRef = useRef<HTMLInputElement | null>(null);

  // Find & Replace
  const [showFindBar, setShowFindBar] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");
  const [findMatchesCount, setFindMatchesCount] = useState(0);

  // Modals
  const [showFontBrowser, setShowFontBrowser] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showWordCountModal, setShowWordCountModal] = useState(false);
  const [confirmTrashOpen, setConfirmTrashOpen] = useState(false);

  // Image editing & live overlay box
  const [selectedImgEl, setSelectedImgEl] = useState<HTMLImageElement | null>(null);
  const [selectedImgState, setSelectedImgState] = useState<SelectedImageState | null>(null);
  const [imgOverlayRect, setImgOverlayRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const pageSheetRef = useRef<HTMLDivElement | null>(null);
  const replaceImgTargetRef = useRef<HTMLImageElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement | null>(null);

  // Contenteditable & auto-save refs
  const editorRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingHtmlRef = useRef<{ tabId: string; html: string } | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const tabsRef = useRef<PdfTab[]>([]);
  const pdfRef = useRef<PdfDocument>(pdf);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Track true Google Docs separated pages & active page on scroll
  const [pageCountVisual, setPageCountVisual] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [showPageBadge, setShowPageBadge] = useState(false);
  const [paginationCss, setPaginationCss] = useState("");
  const prevPushMapRef = useRef<Map<number, number>>(new Map());
  const paginationTimerRef = useRef<number | null>(null);
  const pageBadgeTimerRef = useRef<number | null>(null);
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  useEffect(() => {
    pdfRef.current = pdf;
    setTitleInput(pdf.title);
  }, [pdf]);

  useEffect(() => {
    setEditMode(isOwner);
  }, [isOwner, pdf.id]);

  // Load custom fonts used in this PDF
  useEffect(() => {
    const allFonts = Array.from(new Set([...(pdf.customFonts || []), ...customFonts]));
    if (allFonts.length > 0) loadGoogleFonts(allFonts);
  }, [pdf.customFonts, customFonts]);

  // Update toolbar scroll arrow visibility
  const refreshToolbarArrows = useCallback(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    refreshToolbarArrows();
    window.addEventListener("resize", refreshToolbarArrows);
    return () => window.removeEventListener("resize", refreshToolbarArrows);
  }, [refreshToolbarArrows, editMode, isOwner, showAssistant, showTabsSidebar]);

  const scrollToolbarBy = (delta: number) => {
    toolbarRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  // Vertical mouse wheel scrolls the formatting toolbar horizontally
  const handleToolbarWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = toolbarRef.current;
    if (!el) return;
    if (el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
      refreshToolbarArrows();
    }
  };

  const handleToolbarPointerDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, select, input")) return;
    const el = toolbarRef.current;
    if (!el) return;
    toolbarDragRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handleToolbarPointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!toolbarDragRef.current.active || !toolbarRef.current) return;
    const dx = e.clientX - toolbarDragRef.current.startX;
    if (Math.abs(dx) > 3) toolbarDragRef.current.moved = true;
    toolbarRef.current.scrollLeft = toolbarDragRef.current.scrollLeft - dx;
    refreshToolbarArrows();
  };

  const handleToolbarPointerUp = () => {
    toolbarDragRef.current.active = false;
  };

  // Close menus on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setOpenPopover(null);
        setShowPosMenu(false);
      }
      setTabMenuId(null);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Load tabs on mount / pdf switch
  useEffect(() => {
    let cancelled = false;
    setLoadingTabs(true);
    setSelectedImgEl(null);
    setSelectedImgState(null);
    setImgOverlayRect(null);
    fetchPdfTabs(pdf.id)
      .then(async (loaded) => {
        if (cancelled) return;
        let finalTabs = loaded;
        if (finalTabs.length === 0 && isOwner) {
          const initialDir: TextDirection =
            pdf.language === "ar" || pdf.language === "ur" || pdf.language === "fa"
              ? "rtl"
              : "ltr";
          const created = await createPdfTab({
            pdfId: pdf.id,
            ownerId: pdf.ownerId,
            parentId: "",
            orderIndex: 0,
            title: initialDir === "rtl" ? "الفصل الأول" : "Chapter 1",
            dir: initialDir,
          });
          finalTabs = [created];
          await updatePdfMeta(pdf.id, { tabCount: 1 }).catch(() => {});
        }
        setTabs(finalTabs);
        const tree = buildTabTree(finalTabs);
        const ordered = flattenTabTree(tree);
        setActiveTabId((prev) =>
          prev && finalTabs.some((t) => t.id === prev)
            ? prev
            : ordered[0]?.id || finalTabs[0]?.id || null,
        );
      })
      .catch((err) => {
        if (!cancelled) {
          onToast(err instanceof Error ? err.message : "Could not load document tabs.", "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTabs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pdf.id, isOwner, pdf.ownerId, onToast]);

  const tabTree = useMemo(() => buildTabTree(tabs), [tabs]);
  const orderedTabs = useMemo(() => flattenTabTree(tabTree), [tabTree]);
  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || null,
    [tabs, activeTabId],
  );

  // Visual overlay positioning for selected image
  const updateImgOverlay = useCallback(() => {
    const img = selectedImgEl;
    const sheet = pageSheetRef.current;
    if (!img || !sheet || !document.body.contains(img)) {
      setImgOverlayRect(null);
      return;
    }
    const target = (img.closest("figure.uw-img-figure") as HTMLElement | null) || img;
    const tRect = target.getBoundingClientRect();
    const sRect = sheet.getBoundingClientRect();
    const scale = zoom / 100 || 1;
    setImgOverlayRect({
      left: (tRect.left - sRect.left) / scale,
      top: (tRect.top - sRect.top) / scale,
      width: tRect.width / scale,
      height: tRect.height / scale,
    });
  }, [selectedImgEl, zoom]);

  useEffect(() => {
    updateImgOverlay();
    window.addEventListener("resize", updateImgOverlay);
    return () => window.removeEventListener("resize", updateImgOverlay);
  }, [updateImgOverlay, selectedImgState, showTabsSidebar, showAssistant, paginationCss, pageCountVisual]);

  // Non-destructive real Google Docs pagination via dynamic :nth-child CSS rules
  const pageDims = PAGE_DIMENSIONS_MM[pdf.pageSize || "a4"];
  const pageMarginTop = PAGE_MARGINS_PX[pdf.margins || "normal"].top;
  const pageMarginBottom = PAGE_MARGINS_PX[pdf.margins || "normal"].bottom;

  const recomputePagination = useCallback(() => {
    const sheet = pageSheetRef.current;
    const editor = editorRef.current;
    if (!sheet || !editor || pageless) {
      prevPushMapRef.current = new Map();
      setPaginationCss((prev) => (prev ? "" : prev));
      setPageCountVisual(1);
      setCurrentPage(1);
      return;
    }

    const scale = zoom / 100 || 1;
    const sheetRect = sheet.getBoundingClientRect();
    const stride = pageDims.pxHeight + PAGE_GAP;
    const maxBlockHeight = Math.max(120, pageDims.pxHeight - pageMarginTop - pageMarginBottom);
    const children = Array.from(editor.children) as HTMLElement[];

    const prevMap = prevPushMapRef.current;
    const nextMap = new Map<number, number>();
    const rules: string[] = [];
    let cumulativeDelta = 0;
    let maxBottom = pageMarginTop + 120;

    // Batch layout reads first to minimize layout thrashing on large documents
    const rects = children.map((el) => el.getBoundingClientRect());
    const prevMargins = children.map((_, i) =>
      i > 0 ? parseFloat(window.getComputedStyle(children[i - 1]).marginBottom) || 0 : 0,
    );

    for (let i = 0; i < children.length; i += 1) {
      const el = children[i];
      const rect = rects[i];
      const prevPush = prevMap.get(i) || 0;
      const curTop = (rect.top - sheetRect.top) / scale;
      const naturalTop = curTop - prevPush + cumulativeDelta;
      const blockHeight = rect.height / scale;

      const pageIdx = Math.max(0, Math.floor(naturalTop / stride));
      const pageStart = pageIdx * stride;
      const writableTop = pageStart + pageMarginTop;
      const writableBottom = pageStart + pageDims.pxHeight - pageMarginBottom;
      const isManualBreak = el.classList.contains("uw-page-break");

      let nextPush = 0;
      if (isManualBreak && pageIdx >= 0 && naturalTop > writableTop + 12) {
        nextPush = (pageIdx + 1) * stride + pageMarginTop - naturalTop;
      } else if (naturalTop < writableTop - 0.5) {
        nextPush = writableTop - naturalTop;
      } else if (
        naturalTop + blockHeight > writableBottom + 0.5 &&
        blockHeight <= maxBlockHeight * 0.92
      ) {
        nextPush = (pageIdx + 1) * stride + pageMarginTop - naturalTop;
      }

      if (nextPush > 0.5) {
        const cssMarginTop = Math.round(nextPush + prevMargins[i]);
        const rounded = Math.round(nextPush);
        nextMap.set(i, rounded);
        rules.push(`.uw-paginated-editor > :nth-child(${i + 1}) { margin-top: ${cssMarginTop}px !important; }`);
        cumulativeDelta += rounded - prevPush;
        maxBottom = Math.max(maxBottom, naturalTop + rounded + blockHeight);
      } else {
        cumulativeDelta += 0 - prevPush;
        maxBottom = Math.max(maxBottom, naturalTop + blockHeight);
      }
    }

    prevPushMapRef.current = nextMap;
    const nextCss = rules.join("\n");
    setPaginationCss((prev) => (prev === nextCss ? prev : nextCss));

    const contentBottomWithPad = maxBottom + pageMarginBottom;
    const pages = Math.max(1, Math.min(200, Math.ceil((contentBottomWithPad + PAGE_GAP) / stride)));
    setPageCountVisual((prev) => (prev === pages ? prev : pages));
    setCurrentPage((prev) => {
      const clamped = Math.min(Math.max(1, prev), pages);
      return prev === clamped ? prev : clamped;
    });
  }, [pageDims.pxHeight, pageMarginTop, pageMarginBottom, pageless, zoom]);

  const schedulePagination = useCallback(
    (delay = 35) => {
      if (paginationTimerRef.current) window.clearTimeout(paginationTimerRef.current);
      paginationTimerRef.current = window.setTimeout(() => {
        recomputePagination();
      }, delay);
    },
    [recomputePagination],
  );

  const updateVisualPages = useCallback(() => {
    schedulePagination(60);
  }, [schedulePagination]);

  useEffect(() => {
    schedulePagination(40);
    const onResize = () => schedulePagination(80);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (paginationTimerRef.current) window.clearTimeout(paginationTimerRef.current);
    };
  }, [schedulePagination, showTabsSidebar, showAssistant, showRuler]);

  // Track current page when scrolling the center canvas (Google Docs "X of Y")
  const handleCanvasScroll = useCallback(() => {
    const scroller = canvasScrollRef.current;
    if (!scroller || pageless) return;
    const scale = zoom / 100 || 1;
    const stride = (pageDims.pxHeight + PAGE_GAP) * scale;
    const viewportMid = scroller.scrollTop + scroller.clientHeight * 0.35;
    const idx = Math.max(1, Math.min(pageCountVisual, Math.floor(Math.max(0, viewportMid - 24) / stride) + 1));
    setCurrentPage((prev) => (prev === idx ? prev : idx));
    setShowPageBadge((prev) => (prev ? prev : true));
    if (pageBadgeTimerRef.current) window.clearTimeout(pageBadgeTimerRef.current);
    pageBadgeTimerRef.current = window.setTimeout(() => {
      setShowPageBadge(false);
    }, 1800);
  }, [pageless, zoom, pageDims.pxHeight, pageCountVisual]);

  useEffect(() => {
    return () => {
      if (pageBadgeTimerRef.current) window.clearTimeout(pageBadgeTimerRef.current);
    };
  }, []);

  // Sync editor DOM when switching tabs
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !activeTab) return;
    prevPushMapRef.current = new Map();
    setPaginationCss("");
    const incomingHtml = activeTab.contentHtml || "";
    if (dehydrateAssetImages(el.innerHTML) !== dehydrateAssetImages(incomingHtml)) {
      el.innerHTML = incomingHtml;
    }
    if (incomingHtml.includes("data-uw-asset") || el.innerHTML.includes("data-uw-asset")) {
      void hydrateAssetImages(el, pdf.id, { syncLocalToCloud: isOwner }).then((hydratedCount) => {
        if (hydratedCount > 0) recomputePagination();
      });
    }
    try {
      document.execCommand("defaultParagraphSeparator", false, "p");
    } catch {
      // ignore if unsupported
    }
    setSelectedImgEl(null);
    setSelectedImgState(null);
    setImgOverlayRect(null);
    el.querySelectorAll("img[data-uw-selected]").forEach((img) =>
      img.removeAttribute("data-uw-selected"),
    );
    window.setTimeout(recomputePagination, 70);
  }, [activeTab?.id, loadingTabs, pdf.id, isOwner, recomputePagination]);

  // Migrate any pre-existing local-only PDF images to cloud storage once per opened PDF
  useEffect(() => {
    if (!isOwner || !pdf.id) return;
    void syncPdfLocalAssetsToCloud(pdf.id);
  }, [isOwner, pdf.id]);

  // Flush any pending save
  const flushSave = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingHtmlRef.current;
    if (!pending || !isOwner) return;
    pendingHtmlRef.current = null;

    const cleanHtml = dehydrateAssetImages(pending.html).slice(0, MAX_TAB_HTML_HARD);
    const wordCount = countWordsFromHtml(cleanHtml);
    setSaveStatus("saving");
    try {
      await updatePdfTab(pdfRef.current.id, pending.tabId, {
        contentHtml: cleanHtml,
        wordCount,
      });
      const totalWords = tabsRef.current.reduce(
        (sum, t) => sum + (t.id === pending.tabId ? wordCount : t.wordCount || 0),
        0,
      );
      await updatePdfMeta(pdfRef.current.id, {
        wordCount: totalWords,
        tabCount: tabsRef.current.length,
      });
      onUpdatePdf({
        ...pdfRef.current,
        wordCount: totalWords,
        tabCount: tabsRef.current.length,
      });
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
    }
  }, [isOwner, onUpdatePdf]);

  useEffect(() => {
    return () => {
      if (pendingHtmlRef.current) void flushSave();
    };
  }, [flushSave]);

  const scheduleContentSave = useCallback(
    (tabId: string, html: string) => {
      if (!isOwner) return;
      const dehydratedHtml = dehydrateAssetImages(html);
      if (dehydratedHtml.length > MAX_TAB_HTML_HARD) {
        onToast(
          "This tab is near the storage limit. Create a sub-document for more content.",
          "error",
        );
        return;
      }
      const wordCount = countWordsFromHtml(dehydratedHtml);
      setTabs((prev) =>
        prev.map((t) => (t.id === tabId ? { ...t, contentHtml: dehydratedHtml, wordCount } : t)),
      );
      pendingHtmlRef.current = { tabId, html: dehydratedHtml };
      setSaveStatus("saving");
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void flushSave();
      }, 1200);
    },
    [isOwner, flushSave, onToast],
  );

  const handleEditorInput = () => {
    const el = editorRef.current;
    if (!el || !activeTabId || !editMode || !isOwner) return;
    scheduleContentSave(activeTabId, el.innerHTML);
    updateVisualPages();
    updateImgOverlay();
  };

  const handleSwitchTab = async (nextId: string) => {
    if (nextId === activeTabId) return;
    await flushSave();
    setActiveTabId(nextId);
  };

  const handleBackClick = async () => {
    await flushSave();
    onBack();
  };

  const commitTitle = async () => {
    const clean = titleInput.trim().slice(0, 140) || "Untitled PDF";
    setTitleInput(clean);
    if (!isOwner || clean === pdf.title) return;
    try {
      await updatePdfMeta(pdf.id, { title: clean });
      onUpdatePdf({ ...pdf, title: clean });
    } catch {
      onToast("Could not rename document.", "error");
    }
  };

  // Selection helpers
  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (!sel || !savedRangeRef.current) return;
    sel.removeAllRanges();
    sel.addRange(savedRangeRef.current);
  };

  const runExec = (command: string, value?: string) => {
    if (!editMode || !isOwner) return;
    editorRef.current?.focus();
    restoreSelection();
    try {
      document.execCommand(command, false, value);
    } catch {
      // ignore unsupported command
    }
    handleEditorInput();
  };

  const applyInlineFontFamily = (family: string) => {
    if (!editMode || !isOwner) return;
    loadGoogleFont(family);
    setActiveFont(family);
    editorRef.current?.focus();
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      const span = document.createElement("span");
      span.style.fontFamily = `"${family}", sans-serif`;
      try {
        range.surroundContents(span);
      } catch {
        document.execCommand("fontName", false, family);
      }
    } else if (editorRef.current) {
      editorRef.current.style.fontFamily = `"${family}", sans-serif`;
    }
    handleEditorInput();
  };

  const applyFontSizePx = (px: number, refocusEditor = true) => {
    const clamped = Math.max(8, Math.min(120, Math.round(px)));
    setActiveFontSize(clamped);
    setFontSizeDraft(String(clamped));
    if (!editMode || !isOwner) return;
    if (refocusEditor) editorRef.current?.focus();
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      if (editorRef.current?.contains(range.commonAncestorContainer)) {
        const span = document.createElement("span");
        span.style.fontSize = `${clamped}px`;
        try {
          const frag = range.extractContents();
          span.appendChild(frag);
          range.insertNode(span);
          const nextRange = document.createRange();
          nextRange.selectNodeContents(span);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          savedRangeRef.current = nextRange.cloneRange();
        } catch {
          document.execCommand("fontSize", false, "4");
          editorRef.current?.querySelectorAll('font[size="4"]').forEach((f) => {
            const replacement = document.createElement("span");
            replacement.style.fontSize = `${clamped}px`;
            replacement.innerHTML = f.innerHTML;
            f.replaceWith(replacement);
          });
        }
      }
    } else if (refocusEditor && editorRef.current) {
      editorRef.current.focus();
    }
    handleEditorInput();
  };

  // Smart per-line / per-block alignment (works even on Shift+Enter soft breaks or a single selected character!)
  const applyAlignment = (align: "left" | "center" | "right" | "justify") => {
    if (!editMode || !isOwner || !editorRef.current) return;
    editorRef.current.focus();
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const editor = editorRef.current;
    const range = sel.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return;

    const BLOCK_TAGS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI"]);
    const findBlock = (node: Node | null): HTMLElement | null => {
      let cur: Node | null = node;
      while (cur && cur !== editor) {
        if (cur instanceof HTMLElement && BLOCK_TAGS.has(cur.tagName)) return cur;
        cur = cur.parentNode;
      }
      return null;
    };

    const startBlock = findBlock(range.startContainer);
    const endBlock = findBlock(range.endContainer);

    if (!startBlock && !endBlock) {
      // Bare text inside editor root -> wrap cleanly in a <p> and align it
      const p = document.createElement("p");
      p.style.textAlign = align;
      try {
        range.surroundContents(p);
      } catch {
        document.execCommand("formatBlock", false, "P");
        const fallbackBlock = findBlock(window.getSelection()?.anchorNode || null);
        if (fallbackBlock) fallbackBlock.style.textAlign = align;
      }
      handleEditorInput();
      return;
    }

    // Collect every block intersecting the selection range
    const targets: HTMLElement[] = [];
    if (startBlock && endBlock && startBlock === endBlock) {
      // If paragraph contains <br> soft breaks (Shift+Enter), split lines so ONLY the selected line aligns!
      const hasBr = Boolean(startBlock.querySelector("br"));
      if (hasBr && startBlock.tagName === "P") {
        const beforeRange = document.createRange();
        beforeRange.setStart(startBlock, 0);
        beforeRange.setEnd(range.startContainer, range.startOffset);
        const afterRange = document.createRange();
        afterRange.setStart(range.endContainer, range.endOffset);
        afterRange.setEnd(startBlock, startBlock.childNodes.length);

        const parts = startBlock.innerHTML.split(/<br\s*\/?>/i);
        if (parts.length > 1) {
          const beforeTextLen = beforeRange.toString().length;
          const afterTextLen = afterRange.toString().length;
          const totalTextLen = (startBlock.textContent || "").length;
          const selStart = beforeTextLen;
          const selEnd = Math.max(selStart, totalTextLen - afterTextLen);

          let cursor = 0;
          const frag = document.createDocumentFragment();
          parts.forEach((partHtml, idx) => {
            const tmp = document.createElement("div");
            tmp.innerHTML = partHtml;
            const len = (tmp.textContent || "").length;
            const lineStart = cursor;
            const lineEnd = cursor + len;
            cursor = lineEnd;
            const intersects =
              sel.isCollapsed
                ? selStart >= lineStart && selStart <= lineEnd
                : selStart <= lineEnd && selEnd >= lineStart;
            const p = document.createElement("p");
            p.innerHTML = partHtml || "<br>";
            p.style.textAlign = intersects
              ? align
              : startBlock.style.textAlign || "";
            if (!p.style.textAlign) p.removeAttribute("style");
            if (idx === 0 && !startBlock.innerHTML.trim()) p.innerHTML = "<br>";
            frag.appendChild(p);
          });
          startBlock.replaceWith(frag);
          handleEditorInput();
          return;
        }
      }
      targets.push(startBlock);
    } else {
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_ELEMENT);
      let node = walker.nextNode();
      while (node) {
        if (
          node instanceof HTMLElement &&
          BLOCK_TAGS.has(node.tagName) &&
          range.intersectsNode(node)
        ) {
          targets.push(node);
        }
        node = walker.nextNode();
      }
      if (targets.length === 0 && startBlock) targets.push(startBlock);
    }

    targets.forEach((b) => {
      b.style.textAlign = align;
    });
    handleEditorInput();
  };

  // Apply custom text or highlight color strictly to selection
  const applyColor = (type: "text" | "highlight", color: string) => {
    if (type === "text") {
      setActiveTextColor(color);
      setCustomHexDraft(color);
    } else if (color !== "transparent") {
      setActiveHighlightColor(color);
      setCustomHexDraft(color);
    }
    if (!editMode || !isOwner) return;
    editorRef.current?.focus();
    restoreSelection();
    if (type === "text") {
      document.execCommand("foreColor", false, color);
    } else {
      document.execCommand("hiliteColor", false, color);
    }
    handleEditorInput();
  };

  const handleCopyColorHex = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex.toUpperCase());
      onToast(`Copied ${hex.toUpperCase()}`, "success");
    } catch {
      onToast(`Color: ${hex.toUpperCase()}`, "info");
    }
  };

  const handleEyedropper = async (type: "text" | "highlight") => {
    const EyeDropperCtor = (
      window as unknown as {
        EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
      }
    ).EyeDropper;
    if (!EyeDropperCtor) {
      onToast("Color picker eyedropper is not supported in this browser.", "info");
      return;
    }
    try {
      const result = await new EyeDropperCtor().open();
      if (result?.sRGBHex) {
        applyColor(type, result.sRGBHex);
        setOpenPopover(null);
      }
    } catch {
      // user cancelled eyedropper
    }
  };

  const insertHtmlAtCursor = (html: string) => {
    if (!editMode || !isOwner) return;
    editorRef.current?.focus();
    restoreSelection();
    try {
      document.execCommand("insertHTML", false, html);
    } catch {
      if (editorRef.current) editorRef.current.innerHTML += html;
    }
    handleEditorInput();
  };

  const applyLineSpacing = (value: string) => {
    setActiveLineSpacing(value);
    if (editorRef.current) editorRef.current.style.lineHeight = value;
    setOpenPopover(null);
  };

  const toggleDropCap = () => {
    if (!editMode || !isOwner) return;
    const sel = window.getSelection();
    let node: Node | null = sel?.anchorNode || null;
    while (node && node !== editorRef.current) {
      if (node instanceof HTMLElement && node.tagName === "P") {
        node.classList.toggle("uw-drop-cap");
        handleEditorInput();
        return;
      }
      node = node.parentNode;
    }
    onToast("Place cursor inside a paragraph to toggle Drop Cap.", "info");
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = linkUrl.trim();
    if (!raw) return;
    const safeUrl = /^https?:\/\//i.test(raw) || /^mailto:/i.test(raw) ? raw : `https://${raw}`;
    const label = (linkText.trim() || safeUrl).replace(/[<>]/g, "");
    insertHtmlAtCursor(`<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`);
    setLinkUrl("");
    setLinkText("");
    setOpenPopover(null);
  };

  // Image insertion & editing
  const handleImageUpload = async (file: File) => {
    if (!editMode || !isOwner) return;
    try {
      const dataUrl = await compressImageFile(file, 720, 0.72);
      const figHtml = `<figure class="uw-img-figure" style="width:55%;max-width:100%;margin:1.1em auto;float:none;"><img src="${dataUrl}" alt="${file.name.replace(/"/g, "")}" data-uw-width="55" data-uw-radius="8" data-uw-pos="tc" data-uw-free-x="80" data-uw-free-y="120" data-uw-filter="none" data-uw-rotate="0" style="width:100%;border-radius:8px;display:block;" /></figure><p></p>`;
      const currentLen = editorRef.current?.innerHTML.length || 0;
      if (currentLen + figHtml.length > MAX_TAB_HTML_HARD) {
        onToast(
          "Not enough space left in this tab for another image. Create a new tab.",
          "error",
        );
        return;
      }
      insertHtmlAtCursor(figHtml);
      onToast("Image inserted. Click it to drag, resize, or move freely.", "success");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Could not insert image.", "error");
    }
  };

  const handleReplaceImage = async (file: File) => {
    const img = replaceImgTargetRef.current;
    if (!img || !editMode || !isOwner) return;
    try {
      const dataUrl = await compressImageFile(file, 720, 0.72);
      img.removeAttribute("data-uw-asset");
      img.removeAttribute("data-uw-asset-state");
      img.removeAttribute("data-uw-retried");
      img.src = dataUrl;
      handleEditorInput();
      onToast("Image replaced.", "success");
    } catch {
      onToast("Could not replace image.", "error");
    } finally {
      replaceImgTargetRef.current = null;
    }
  };

  // Editor keyboard shortcuts: Shift+Enter soft break, Ctrl/Cmd+Enter page break, Tab indent
  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!editMode || !isOwner) return;

    if (e.key === "Enter" && e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const inserted = document.execCommand("insertLineBreak", false);
      if (!inserted) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          const br = document.createElement("br");
          range.insertNode(br);
          range.setStartAfter(br);
          range.setEndAfter(br);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
      handleEditorInput();
      return;
    }

    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      insertHtmlAtCursor(`<div class="uw-page-break" contenteditable="false">— Page Break —</div><p></p>`);
      schedulePagination(40);
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      const sel = window.getSelection();
      const node = sel?.anchorNode;
      const inList =
        node &&
        (node instanceof HTMLElement ? node : node.parentElement)?.closest("ul, ol");
      if (inList) {
        document.execCommand(e.shiftKey ? "outdent" : "indent", false);
      } else {
        document.execCommand("insertText", false, "\u00A0\u00A0\u00A0\u00A0");
      }
      handleEditorInput();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "b" || k === "i" || k === "u") {
        window.setTimeout(handleEditorInput, 0);
      } else if (k === "f") {
        e.preventDefault();
        setShowFindBar(true);
      }
    }
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG" && editMode && isOwner) {
      editorRef.current?.querySelectorAll("img[data-uw-selected]").forEach((el) =>
        el.removeAttribute("data-uw-selected"),
      );
      const img = target as HTMLImageElement;
      img.setAttribute("data-uw-selected", "true");
      setSelectedImgEl(img);
      setSelectedImgState(readImageState(img));
    } else if (selectedImgEl) {
      selectedImgEl.removeAttribute("data-uw-selected");
      setSelectedImgEl(null);
      setSelectedImgState(null);
      setImgOverlayRect(null);
      setShowPosMenu(false);
    }
  };

  const updateSelectedImage = (patch: Partial<SelectedImageState>) => {
    if (!selectedImgEl || !selectedImgState) return;
    const next: SelectedImageState = { ...selectedImgState, ...patch };
    applyImageStyles(selectedImgEl, next);
    setSelectedImgState(next);
    window.requestAnimationFrame(updateImgOverlay);
    handleEditorInput();
  };

  // Direct corner drag resize on selected image
  const startImageResizeDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedImgEl || !selectedImgState || !pageSheetRef.current) return;
    const startX = e.clientX;
    const startWidthPct = selectedImgState.widthPct;
    const sheetWidth = pageSheetRef.current.clientWidth || 700;
    const isRtlSheet = effectiveDir === "rtl";

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const signed = isRtlSheet ? -dx : dx;
      const deltaPct = (signed / sheetWidth) * 100;
      const nextWidth = Math.max(10, Math.min(100, Math.round(startWidthPct + deltaPct)));
      updateSelectedImage({ widthPct: nextWidth });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Direct free-drag move on selected image (automatically switches to Free Move)
  const startImageFreeMoveDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedImgEl || !selectedImgState || !pageSheetRef.current) return;
    const sheet = pageSheetRef.current;
    const target = (selectedImgEl.closest("figure.uw-img-figure") as HTMLElement | null) || selectedImgEl;
    const sRect = sheet.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    const scale = zoom / 100 || 1;
    const originX = selectedImgState.pos === "free" ? selectedImgState.freeX : (tRect.left - sRect.left) / scale;
    const originY = selectedImgState.pos === "free" ? selectedImgState.freeY : (tRect.top - sRect.top) / scale;
    const startX = e.clientX;
    const startY = e.clientY;

    const onMove = (ev: MouseEvent) => {
      const dx = (ev.clientX - startX) / scale;
      const dy = (ev.clientY - startY) / scale;
      const maxX = Math.max(0, sheet.clientWidth - 40);
      const maxY = Math.max(0, sheet.scrollHeight - 40);
      const nextX = Math.max(0, Math.min(maxX, originX + dx));
      const nextY = Math.max(0, Math.min(maxY, originY + dy));
      updateSelectedImage({ pos: "free", freeX: nextX, freeY: nextY });
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const deleteSelectedImage = () => {
    if (!selectedImgEl) return;
    const fig = selectedImgEl.closest("figure.uw-img-figure");
    if (fig) fig.remove();
    else selectedImgEl.remove();
    setSelectedImgEl(null);
    setSelectedImgState(null);
    setImgOverlayRect(null);
    setShowPosMenu(false);
    handleEditorInput();
  };

  // Assistant callbacks
  const handleAssistantReplaceTab = (html: string, newTitle?: string) => {
    if (!activeTab || !isOwner) return;
    if (editorRef.current) {
      editorRef.current.innerHTML = html;
      if (html.includes("data-uw-asset")) {
        void hydrateAssetImages(editorRef.current, pdf.id, { syncLocalToCloud: isOwner }).then(
          (hydratedCount) => {
            if (hydratedCount > 0) recomputePagination();
          },
        );
      }
    }
    scheduleContentSave(activeTab.id, html);
    if (newTitle && newTitle.trim()) {
      const clean = newTitle.trim().slice(0, 140);
      setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, title: clean } : t)));
      void updatePdfTab(pdf.id, activeTab.id, { title: clean }).catch(() => {});
    }
    window.setTimeout(updateVisualPages, 60);
    onToast("Applied Assistant changes to current tab.", "success");
  };

  const handleAssistantInsertHtml = (html: string) => {
    if (!activeTab || !isOwner) return;
    const el = editorRef.current;
    if (el) {
      const next = `${el.innerHTML}${html}`;
      el.innerHTML = next;
      if (next.includes("data-uw-asset")) {
        void hydrateAssetImages(el, pdf.id, { syncLocalToCloud: isOwner }).then(
          (hydratedCount) => {
            if (hydratedCount > 0) recomputePagination();
          },
        );
      }
      scheduleContentSave(activeTab.id, next);
      window.setTimeout(updateVisualPages, 60);
      onToast("Inserted into current tab.", "success");
    }
  };

  const chunkHtmlForTranslation = (html: string, maxChars = 4500): string[] => {
    const clean = html.trim();
    if (!clean) return [];
    if (clean.length <= maxChars) return [clean];

    const blocks = clean.split(/(?<=<\/(?:p|div|h[1-6]|blockquote|ul|ol|table|tr)>|<br\s*\/?>)/i);
    const chunks: string[] = [];
    let buf = "";

    for (const block of blocks) {
      if (!block) continue;
      if (buf.length > 0 && buf.length + block.length > maxChars) {
        chunks.push(buf);
        buf = "";
      }
      if (block.length > maxChars) {
        if (buf) {
          chunks.push(buf);
          buf = "";
        }
        let rest = block;
        while (rest.length > maxChars) {
          let cut = rest.lastIndexOf(" ", maxChars);
          const lastLt = rest.lastIndexOf("<", cut);
          const lastGt = rest.lastIndexOf(">", cut);
          if (lastLt > lastGt || cut < maxChars * 0.4) {
            const nextGt = rest.indexOf(">", maxChars);
            cut = nextGt >= 0 && nextGt < maxChars + 400 ? nextGt + 1 : maxChars;
          }
          chunks.push(rest.slice(0, cut));
          rest = rest.slice(cut);
        }
        if (rest) buf = rest;
      } else {
        buf += block;
      }
    }
    if (buf) chunks.push(buf);
    return chunks;
  };

  const hasTranslatableContent = (html: string): boolean => {
    const stripped = html
      .replace(/\[\[UW_IMG_\d+\]\]/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return /[\p{L}\p{N}]/u.test(stripped);
  };

  const parseJsonSafe = async (
    res: Response,
  ): Promise<{ title?: string; html?: string; dir?: "ltr" | "rtl"; error?: string }> => {
    const text = await res.text();
    if (!text) return {};
    try {
      return JSON.parse(text) as {
        title?: string;
        html?: string;
        dir?: "ltr" | "rtl";
        error?: string;
      };
    } catch {
      return {
        error:
          res.status === 504 || res.status === 502
            ? "Request timed out. Please retry."
            : "Unexpected server response.",
      };
    }
  };

  const handleTranslateAllTabs = async (
    targetLanguage: string,
    langCode?: string,
    options?: {
      signal?: AbortSignal;
      onlyTabIds?: string[];
      skipTabIds?: string[];
      onProgress?: (steps: TaskTabStep[], activeIndex: number) => void;
    },
  ): Promise<TranslateAllResult> => {
    if (!isOwner) {
      return { completed: 0, total: 0, stopped: false, failed: 0 };
    }
    await flushSave();
    const signal = options?.signal;
    const onProgress = options?.onProgress;
    const isSubset = Boolean(options?.onlyTabIds && options.onlyTabIds.length > 0);
    const onlySet = isSubset ? new Set(options!.onlyTabIds!) : null;
    const skipSet = new Set(options?.skipTabIds || []);
    const treeOrdered = flattenTabTree(buildTabTree(tabsRef.current));
    const orderedAll = treeOrdered.length > 0 ? treeOrdered : [...tabsRef.current];
    const sourceTabs = onlySet ? orderedAll.filter((t) => onlySet.has(t.id)) : orderedAll;
    const total = sourceTabs.length;
    const steps: TaskTabStep[] = sourceTabs.map((t) => ({
      id: t.id,
      title: t.title,
      status: skipSet.has(t.id) ? "done" : "pending",
    }));

    const emit = (activeIndex: number) => {
      onProgress?.(steps.map((s) => ({ ...s })), activeIndex);
    };

    const sleepWithAbort = (ms: number) =>
      new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        const timer = window.setTimeout(() => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        }, ms);
        const onAbort = () => {
          window.clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
      });

    const translateSingleChunk = async (payload: {
      tabTitle: string;
      tabHtml: string;
      translateTitle: boolean;
    }): Promise<{ title?: string; html?: string; dir?: "ltr" | "rtl" }> => {
      const maxAttempts = 3;
      let lastErr: Error | null = null;
      const endpoint = getAssistantEndpoint();
      if (!isAssistantConfigured()) {
        throw new Error(getAssistantUnavailableMessage(targetLanguage));
      }
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        if (signal?.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        try {
          const res = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal,
            body: JSON.stringify({
              mode: "translate_chunk",
              targetLanguage,
              tabTitle: payload.tabTitle,
              tabHtml: payload.tabHtml,
              translateTitle: payload.translateTitle,
            }),
          });
          const data = await parseJsonSafe(res);
          if (!res.ok) {
            const errMsg = data.error || `Translation failed (${res.status}).`;
            const err = new Error(errMsg) as Error & { status?: number };
            err.status = res.status;
            // Don't waste retries on daily quota exhaustion or auth errors
            if (res.status === 429 || res.status === 403 || res.status === 400) {
              throw err;
            }
            lastErr = err;
            if (attempt < maxAttempts) {
              const delayMs = res.status === 503 ? 2000 * attempt : 900 * attempt;
              await sleepWithAbort(delayMs);
              continue;
            }
            throw err;
          }
          return data;
        } catch (err) {
          if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
            throw err;
          }
          const status = (err as { status?: number }).status;
          if (status === 429 || status === 403 || status === 400) {
            throw err;
          }
          lastErr = err instanceof Error ? err : new Error("Translation failed.");
          if (attempt < maxAttempts) {
            const delayMs = status === 503 ? 2000 * attempt : 900 * attempt;
            await sleepWithAbort(delayMs);
            continue;
          }
          throw lastErr;
        }
      }
      throw lastErr || new Error("Translation failed.");
    };

    const encoder = new TextEncoder();
    const MAX_TAB_UTF8_BYTES = 920_000;

    let completed = steps.filter((s) => s.status === "done").length;
    let failed = 0;
    let stopped = false;
    let firstErrorMessage = "";

    for (let i = 0; i < sourceTabs.length; i += 1) {
      if (skipSet.has(sourceTabs[i].id)) {
        continue;
      }
      if (signal?.aborted) {
        stopped = true;
        break;
      }

      const t = sourceTabs[i];
      steps[i].status = "active";
      steps[i].error = undefined;
      steps[i].progressText = undefined;
      emit(i);

      try {
        const dehydratedSource = dehydrateAssetImages(t.contentHtml || "");
        const { cleanHtml, images } = stripImagesForAi(dehydratedSource);
        const chunks = chunkHtmlForTranslation(cleanHtml, 2200);

        let nextTitle = t.title;
        let nextDir: TextDirection = t.dir === "rtl" ? "rtl" : "ltr";
        let translatedHtml = "";

        if (chunks.length === 0) {
          const data = await translateSingleChunk({
            tabTitle: t.title,
            tabHtml: "",
            translateTitle: true,
          });
          if (data.title) nextTitle = data.title;
          if (data.dir === "rtl" || data.dir === "ltr") nextDir = data.dir;
        } else {
          const parts: string[] = [];
          let titleDone = !t.title.trim();

          for (let c = 0; c < chunks.length; c += 1) {
            if (signal?.aborted) {
              throw new DOMException("Aborted", "AbortError");
            }
            if (chunks.length > 1) {
              steps[i].progressText = `${c + 1}/${chunks.length}`;
              emit(i);
            }
            const part = chunks[c];
            const needsText = hasTranslatableContent(part);
            const shouldTranslateTitle = !titleDone && (needsText || c === 0);

            if (!needsText && !shouldTranslateTitle) {
              parts.push(part);
              continue;
            }

            const data = await translateSingleChunk({
              tabTitle: t.title,
              tabHtml: part,
              translateTitle: shouldTranslateTitle,
            });
            if (shouldTranslateTitle) {
              if (data.title) nextTitle = data.title;
              titleDone = true;
            }
            if (data.dir === "rtl" || data.dir === "ltr") nextDir = data.dir;
            parts.push(data.html && data.html.trim() ? data.html : part);

            if (c < chunks.length - 1) {
              await sleepWithAbort(250);
            }
          }

          translatedHtml = parts.join("");
        }

        if (signal?.aborted) {
          steps[i].status = "stopped";
          steps[i].progressText = undefined;
          stopped = true;
          emit(i);
          break;
        }

        const restoredHtml = restoreImagesFromAi(translatedHtml || cleanHtml, images);
        let saveHtml = dehydrateAssetImages(restoredHtml);

        // Guard against Firestore 1 MiB document size limit (Arabic UTF-8 uses 2 bytes/char)
        if (saveHtml.length > MAX_TAB_HTML_HARD) {
          throw new Error("This tab is too large to save after translation.");
        }
        if (encoder.encode(saveHtml).length > MAX_TAB_UTF8_BYTES) {
          throw new Error("Translated text exceeds the page size limit. Split this tab into smaller tabs.");
        }

        nextTitle = (nextTitle || t.title).slice(0, 140);
        const wordCount = countWordsFromHtml(restoredHtml);
        await updatePdfTab(pdf.id, t.id, {
          title: nextTitle,
          contentHtml: saveHtml,
          dir: nextDir,
          wordCount,
        });

        const updatedTab: PdfTab = {
          ...t,
          title: nextTitle,
          contentHtml: saveHtml,
          dir: nextDir,
          wordCount,
        };

        // Update UI immediately as each tab completes
        setTabs((prev) => prev.map((x) => (x.id === t.id ? updatedTab : x)));
        if (t.id === activeTabId && editorRef.current) {
          editorRef.current.innerHTML = updatedTab.contentHtml;
          void hydrateAssetImages(editorRef.current, pdf.id, { syncLocalToCloud: isOwner }).catch(() => {});
        }

        completed += 1;
        steps[i].title = nextTitle;
        steps[i].status = "done";
        steps[i].progressText = undefined;
        steps[i].error = undefined;
        emit(i);
      } catch (err) {
        if (signal?.aborted || (err instanceof Error && err.name === "AbortError")) {
          steps[i].status = "stopped";
          steps[i].progressText = undefined;
          stopped = true;
          emit(i);
          break;
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Translation failed. Please retry.";
        if (!firstErrorMessage) firstErrorMessage = message;
        failed += 1;
        steps[i].status = "error";
        steps[i].progressText = undefined;
        steps[i].error = message;
        emit(i);
        if ((err as { status?: number }).status === 429) {
          break;
        }
      }
    }

    if (!stopped && !isSubset && langCode && completed > 0) {
      await updatePageSetting({ language: langCode.slice(0, 16) });
    }

    if (stopped) {
      onToast(
        isSubset && total === 1
          ? `Stopped translating "${sourceTabs[0]?.title || "tab"}".`
          : `Stopped after translating ${completed} of ${total} tabs.`,
        "info",
      );
    } else if (failed > 0) {
      onToast(
        isSubset && total === 1
          ? firstErrorMessage || `Could not translate "${sourceTabs[0]?.title || "tab"}".`
          : `Translated ${completed} of ${total} tabs (${failed} failed)${firstErrorMessage ? `: ${firstErrorMessage}` : "."}`,
        "error",
      );
    } else {
      onToast(
        isSubset && total === 1
          ? `Translated "${steps[0]?.title || sourceTabs[0]?.title || "tab"}" into ${targetLanguage}.`
          : `Translated PDF into ${targetLanguage}.`,
        "success",
      );
    }

    return { completed, total, stopped, failed };
  };

  // Document settings updater
  const updatePageSetting = async (
    patch: Partial<
      Pick<
        PdfDocument,
        "pageSize" | "pageColor" | "margins" | "language" | "showPageNumbers" | "indentParagraphs"
      >
    >,
  ) => {
    if (!isOwner) return;
    const nextPdf: PdfDocument = { ...pdf, ...patch };
    onUpdatePdf(nextPdf);
    try {
      await updatePdfMeta(pdf.id, patch);
    } catch {
      onToast("Could not save page setup.", "error");
    }
  };

  const handleAddFont = async (family: string) => {
    loadGoogleFont(family);
    onAddCustomFont(family);
    if (!isOwner) return;
    const existing = pdf.customFonts || [];
    if (existing.some((f) => f.toLowerCase() === family.toLowerCase())) return;
    const nextFonts = [...existing, family].slice(-25);
    onUpdatePdf({ ...pdf, customFonts: nextFonts });
    await updatePdfMeta(pdf.id, { customFonts: nextFonts }).catch(() => {});
  };

  // Tab CRUD & Hierarchy operations
  const handleAddTab = async (parentId = "") => {
    if (!isOwner) return;
    await flushSave();
    const siblings = tabs.filter((t) => (t.parentId || "") === parentId);
    const maxOrder = siblings.reduce((m, s) => Math.max(m, s.orderIndex), -1);
    const dir: TextDirection = activeTab?.dir || (pdf.language === "ar" ? "rtl" : "ltr");
    const defaultTitle = parentId
      ? dir === "rtl"
        ? `مستند فرعي ${siblings.length + 1}`
        : `Sub-document ${siblings.length + 1}`
      : dir === "rtl"
        ? `الفصل ${siblings.length + 1}`
        : `Chapter ${siblings.length + 1}`;
    try {
      const created = await createPdfTab({
        pdfId: pdf.id,
        ownerId: pdf.ownerId,
        parentId,
        orderIndex: maxOrder + 1,
        title: defaultTitle,
        dir,
      });
      const nextTabs = [...tabs, created];
      setTabs(nextTabs);
      setActiveTabId(created.id);
      if (parentId) {
        setCollapsedIds((prev) => {
          const next = new Set(prev);
          next.delete(parentId);
          return next;
        });
      }
      await updatePdfMeta(pdf.id, { tabCount: nextTabs.length });
      onUpdatePdf({ ...pdf, tabCount: nextTabs.length });
      setRenamingTabId(created.id);
      setRenameValue(created.title);
    } catch {
      onToast("Could not create tab.", "error");
    }
  };

  const handleRenameCommit = async (tabId: string) => {
    const clean = renameValue.trim().slice(0, 140);
    setRenamingTabId(null);
    if (!clean || !isOwner) return;
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, title: clean } : t)));
    await updatePdfTab(pdf.id, tabId, { title: clean }).catch(() => {
      onToast("Could not rename tab.", "error");
    });
  };

  const handleDuplicateTab = async (tab: PdfTab) => {
    if (!isOwner) return;
    const siblings = tabs.filter((t) => (t.parentId || "") === (tab.parentId || ""));
    const maxOrder = siblings.reduce((m, s) => Math.max(m, s.orderIndex), -1);
    try {
      const copy = await createPdfTab({
        pdfId: pdf.id,
        ownerId: pdf.ownerId,
        parentId: tab.parentId || "",
        orderIndex: maxOrder + 1,
        title: `${tab.title} (Copy)`.slice(0, 140),
        contentHtml: tab.contentHtml,
        dir: tab.dir,
      });
      const nextTabs = [...tabs, copy];
      setTabs(nextTabs);
      setActiveTabId(copy.id);
      await updatePdfMeta(pdf.id, { tabCount: nextTabs.length });
      onUpdatePdf({ ...pdf, tabCount: nextTabs.length });
    } catch {
      onToast("Could not duplicate tab.", "error");
    }
  };

  // Drag-and-Drop Tab Reordering & Nesting (Google Docs style!)
  const handleDropTab = async (
    dragId: string,
    targetId: string,
    zone: "before" | "inside" | "after",
  ) => {
    if (!isOwner || dragId === targetId) return;
    const draggedTab = tabs.find((t) => t.id === dragId);
    const targetTab = tabs.find((t) => t.id === targetId);
    if (!draggedTab || !targetTab) return;

    // Prevent dropping a parent into itself or any descendant
    const blockedIds = new Set(collectDescendantIds(tabs, dragId));
    if (blockedIds.has(targetId)) {
      onToast("You can't move a tab inside its own sub-documents.", "info");
      return;
    }

    const updates: Array<{ id: string; parentId: string; orderIndex: number }> = [];
    let nextParentId = targetTab.parentId || "";

    if (zone === "inside") {
      nextParentId = targetTab.id;
      const children = tabs
        .filter((t) => (t.parentId || "") === nextParentId && t.id !== dragId)
        .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));
      children.push(draggedTab);
      children.forEach((c, idx) => {
        updates.push({ id: c.id, parentId: nextParentId, orderIndex: idx });
      });
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        next.delete(targetTab.id);
        return next;
      });
    } else {
      const siblings = tabs
        .filter((t) => (t.parentId || "") === nextParentId && t.id !== dragId)
        .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));
      const tIdx = siblings.findIndex((s) => s.id === targetId);
      const insertAt = zone === "before" ? Math.max(0, tIdx) : tIdx + 1;
      siblings.splice(insertAt, 0, draggedTab);
      siblings.forEach((s, idx) => {
        updates.push({ id: s.id, parentId: nextParentId, orderIndex: idx });
      });
    }

    const updateMap = new Map(updates.map((u) => [u.id, u]));
    setTabs((prev) =>
      prev.map((t) => {
        const u = updateMap.get(t.id);
        return u ? { ...t, parentId: u.parentId, orderIndex: u.orderIndex } : t;
      }),
    );

    await Promise.all(
      updates.map((u) =>
        updatePdfTab(pdf.id, u.id, {
          parentId: u.parentId,
          orderIndex: u.orderIndex,
        }),
      ),
    ).catch(() => {
      onToast("Could not reorder tab.", "error");
    });
  };

  const handleMoveTab = async (tab: PdfTab, dir: "up" | "down") => {
    if (!isOwner) return;
    const siblings = tabs
      .filter((t) => (t.parentId || "") === (tab.parentId || ""))
      .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));
    const idx = siblings.findIndex((s) => s.id === tab.id);
    const swapIdx = dir === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;
    const other = siblings[swapIdx];
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id === tab.id) return { ...t, orderIndex: swapIdx };
        if (t.id === other.id) return { ...t, orderIndex: idx };
        return t;
      }),
    );
    await Promise.all([
      updatePdfTab(pdf.id, tab.id, { orderIndex: swapIdx }),
      updatePdfTab(pdf.id, other.id, { orderIndex: idx }),
    ]).catch(() => {});
  };

  const handleIndentTab = async (tab: PdfTab) => {
    if (!isOwner) return;
    const siblings = tabs
      .filter((t) => (t.parentId || "") === (tab.parentId || ""))
      .sort((a, b) => a.orderIndex - b.orderIndex || a.id.localeCompare(b.id));
    const idx = siblings.findIndex((s) => s.id === tab.id);
    if (idx <= 0) return;
    await handleDropTab(tab.id, siblings[idx - 1].id, "inside");
  };

  const handleOutdentTab = async (tab: PdfTab) => {
    if (!isOwner || !tab.parentId) return;
    const parent = tabs.find((t) => t.id === tab.parentId);
    if (!parent) return;
    await handleDropTab(tab.id, parent.id, "after");
  };

  const handleDeleteTab = async (tab: PdfTab) => {
    if (!isOwner) return;
    const toRemove = collectDescendantIds(tabs, tab.id);
    if (toRemove.length >= tabs.length) {
      onToast("A document must keep at least one tab.", "info");
      return;
    }
    const remaining = tabs.filter((t) => !toRemove.includes(t.id));
    setTabs(remaining);
    if (activeTabId && toRemove.includes(activeTabId)) {
      const ordered = flattenTabTree(buildTabTree(remaining));
      setActiveTabId(ordered[0]?.id || remaining[0]?.id || null);
    }
    await deletePdfTabs(pdf.id, toRemove).catch(() => {
      onToast("Could not delete tab.", "error");
    });
    const totalWords = remaining.reduce((s, t) => s + (t.wordCount || 0), 0);
    await updatePdfMeta(pdf.id, { tabCount: remaining.length, wordCount: totalWords }).catch(
      () => {},
    );
    onUpdatePdf({ ...pdf, tabCount: remaining.length, wordCount: totalWords });
  };

  const handleToggleTabDirection = async () => {
    if (!activeTab || !isOwner) return;
    const nextDir: TextDirection = getEffectiveDir(activeTab) === "rtl" ? "ltr" : "rtl";
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, dir: nextDir } : t)));
    await updatePdfTab(pdf.id, activeTab.id, { dir: nextDir }).catch(() => {});
  };

  const handleShareSave = async (next: {
    visibility: VisibilityMode;
    allowedUids: string[];
    allowedUsernames: string[];
  }) => {
    await updatePdfMeta(pdf.id, next);
    onUpdatePdf({ ...pdf, ...next });
    onToast("Visibility updated.", "success");
  };

  // Find & Replace
  useEffect(() => {
    if (!showFindBar || !findQuery.trim()) {
      setFindMatchesCount(0);
      return;
    }
    const text = editorRef.current?.innerText || "";
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matches = text.match(new RegExp(escaped, "gi"));
    setFindMatchesCount(matches ? matches.length : 0);
  }, [showFindBar, findQuery, activeTab?.contentHtml]);

  const handleReplaceAll = () => {
    if (!editMode || !isOwner || !findQuery.trim() || !editorRef.current) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "gi");
    const walker = document.createTreeWalker(editorRef.current, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      nodes.push(current as Text);
      current = walker.nextNode();
    }
    let count = 0;
    for (const node of nodes) {
      const value = node.nodeValue || "";
      if (regex.test(value)) {
        count += (value.match(regex) || []).length;
        node.nodeValue = value.replace(regex, replaceQuery);
      }
      regex.lastIndex = 0;
    }
    if (count > 0) {
      handleEditorInput();
      onToast(`Replaced ${count} match${count === 1 ? "" : "es"}.`, "success");
    } else {
      onToast("No matches found.", "info");
    }
  };

  const getEffectiveDir = (tab: PdfTab | null): "ltr" | "rtl" => {
    if (!tab) return "ltr";
    if (tab.dir === "rtl") return "rtl";
    if (tab.dir === "ltr") return "ltr";
    if (pdf.language === "ar" || pdf.language === "ur" || pdf.language === "fa") return "rtl";
    if (isArabicText(tab.title + (tab.contentHtml || "").slice(0, 200))) return "rtl";
    return "ltr";
  };

  const effectiveDir = getEffectiveDir(activeTab);

  const availableFonts = useMemo(() => {
    const map = new Map<string, string>();
    DEFAULT_STORY_FONTS.forEach((f) => map.set(f.family.toLowerCase(), f.family));
    customFonts.forEach((f) => map.set(f.toLowerCase(), f));
    (pdf.customFonts || []).forEach((f) => map.set(f.toLowerCase(), f));
    return Array.from(map.values());
  }, [customFonts, pdf.customFonts]);

  const activeWordCount = activeTab
    ? activeTab.wordCount || countWordsFromHtml(activeTab.contentHtml)
    : 0;
  const activeCharCount = useMemo(() => {
    if (!activeTab) return 0;
    return activeTab.contentHtml.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").length;
  }, [activeTab]);
  const totalWordCount = useMemo(
    () => tabs.reduce((sum, t) => sum + (t.wordCount || 0), 0),
    [tabs],
  );
  const readingMinutes = Math.max(1, Math.ceil(activeWordCount / 200));

  const pagePalette = PAGE_COLORS[pdf.pageColor || "white"];
  const pageMargin = PAGE_MARGINS_PX[pdf.margins || "normal"];
  const nearLimit = (activeTab?.contentHtml?.length || 0) > MAX_TAB_HTML_WARN;

  const renderTabNode = (node: PdfTabTreeNode) => {
    const isActive = node.id === activeTabId;
    const isCollapsed = collapsedIds.has(node.id);
    const hasChildren = node.children.length > 0;
    const isRenaming = renamingTabId === node.id;
    const descendantCount = collectDescendantIds(tabs, node.id).length - 1;
    const isDragging = draggingTabId === node.id;
    const hoverZone =
      dragHoverTarget && dragHoverTarget.tabId === node.id && draggingTabId !== node.id
        ? dragHoverTarget.zone
        : null;

    return (
      <div key={node.id} className="select-none relative">
        {hoverZone === "before" && (
          <div className="absolute -top-0.5 inset-x-2 h-0.5 rounded-full bg-blue-500 z-20 pointer-events-none" />
        )}

        <div
          draggable={isOwner && !isRenaming}
          onDragStart={(e) => {
            if (!isOwner || isRenaming) {
              e.preventDefault();
              return;
            }
            setDraggingTabId(node.id);
            dragBadgeCountRef.current = descendantCount;
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", node.id);

            // Custom Google Docs-style drag ghost showing nested count badge!
            const ghost = document.createElement("div");
            ghost.style.cssText =
              "position:fixed;top:-999px;left:-999px;display:flex;align-items:center;gap:8px;padding:7px 12px;border-radius:10px;background:#18181B;color:#fff;font-size:12px;font-weight:600;box-shadow:0 12px 28px rgba(0,0,0,0.35);max-width:240px;font-family:sans-serif;";
            const label = document.createElement("span");
            label.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
            label.textContent = node.title;
            ghost.appendChild(label);
            if (descendantCount > 0) {
              const badge = document.createElement("span");
              badge.style.cssText =
                "display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:#3B82F6;color:#fff;font-size:11px;font-weight:700;";
              badge.textContent = `+${descendantCount}`;
              ghost.appendChild(badge);
            }
            document.body.appendChild(ghost);
            e.dataTransfer.setDragImage(ghost, 24, 18);
            window.setTimeout(() => ghost.remove(), 0);
          }}
          onDragEnd={() => {
            setDraggingTabId(null);
            setDragHoverTarget(null);
          }}
          onDragOver={(e) => {
            if (!isOwner || !draggingTabId || draggingTabId === node.id) return;
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            const relY = (e.clientY - rect.top) / rect.height;
            const zone: "before" | "inside" | "after" =
              relY < 0.28 ? "before" : relY > 0.72 ? "after" : "inside";
            setDragHoverTarget({ tabId: node.id, zone });
          }}
          onDragLeave={() => {
            setDragHoverTarget((cur) => (cur?.tabId === node.id ? null : cur));
          }}
          onDrop={(e) => {
            e.preventDefault();
            const dragId = e.dataTransfer.getData("text/plain") || draggingTabId;
            const zone = dragHoverTarget?.zone || "inside";
            setDraggingTabId(null);
            setDragHoverTarget(null);
            if (dragId && dragId !== node.id) {
              void handleDropTab(dragId, node.id, zone);
            }
          }}
          className={`group relative flex items-center gap-1 rounded-xl pr-1 py-1.5 text-xs transition-all ${
            isDragging ? "opacity-40" : ""
          } ${
            hoverZone === "inside"
              ? "bg-blue-500/15 ring-2 ring-blue-500/60"
              : isActive
                ? "bg-zinc-200 text-zinc-950 dark:bg-[#2A2B33] dark:text-zinc-100 font-semibold"
                : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#23242A]"
          }`}
          style={{ paddingLeft: `${6 + node.depth * 14}px` }}
        >
          {isOwner && !isRenaming && (
            <GripVertical className="w-3.5 h-3.5 shrink-0 text-zinc-400 opacity-0 group-hover:opacity-75 cursor-grab active:cursor-grabbing" />
          )}

          {isRenaming ? (
            <div className="flex-1 min-w-0 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
              <input
                type="text"
                value={renameValue}
                autoFocus
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={() => void handleRenameCommit(node.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleRenameCommit(node.id);
                  if (e.key === "Escape") setRenamingTabId(null);
                }}
                className="flex-1 min-w-0 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white px-2 py-0.5 rounded-lg text-xs focus:outline-none"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleSwitchTab(node.id)}
              onDoubleClick={() => {
                if (!isOwner) return;
                setRenamingTabId(node.id);
                setRenameValue(node.title);
              }}
              className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 shrink-0 opacity-75" />
              <span className="truncate">{node.title}</span>
              {descendantCount > 0 && isCollapsed && (
                <span className="ml-auto text-[10px] font-mono-tabular px-1.5 rounded-full bg-zinc-300/80 dark:bg-zinc-700/80 text-zinc-700 dark:text-zinc-200">
                  {descendantCount}
                </span>
              )}
            </button>
          )}

          {hasChildren && !isRenaming && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setCollapsedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  return next;
                });
              }}
              className="w-5 h-5 flex items-center justify-center shrink-0 rounded hover:bg-zinc-300/60 dark:hover:bg-zinc-700/70 opacity-70 hover:opacity-100 cursor-pointer"
              aria-label={isCollapsed ? "Expand" : "Collapse"}
            >
              {isCollapsed ? (
                <ChevronRight className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>
          )}

          {isOwner && !isRenaming && (
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleAddTab(node.id);
                }}
                title="Add sub-document"
                className="w-5 h-5 rounded-md flex items-center justify-center cursor-pointer hover:bg-zinc-300/70 dark:hover:bg-zinc-700"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setTabMenuId(tabMenuId === node.id ? null : node.id);
                }}
                title="Tab options"
                className="w-5 h-5 rounded-md flex items-center justify-center cursor-pointer hover:bg-zinc-300/70 dark:hover:bg-zinc-700"
              >
                <MoreVertical className="w-3 h-3" />
              </button>
            </div>
          )}

          {tabMenuId === node.id && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute top-full end-1 mt-1 z-50 w-48 rounded-2xl bg-white dark:bg-[#222328] shadow-2xl py-1.5 text-xs text-zinc-800 dark:text-zinc-200"
            >
              <button
                type="button"
                onClick={() => {
                  setTabMenuId(null);
                  void handleAddTab(node.id);
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 opacity-70" />
                Add Sub-document
              </button>
              <button
                type="button"
                onClick={() => {
                  setTabMenuId(null);
                  setRenamingTabId(node.id);
                  setRenameValue(node.title);
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 opacity-70" />
                Rename
              </button>
              <button
                type="button"
                onClick={() => {
                  setTabMenuId(null);
                  void handleDuplicateTab(node);
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 opacity-70" />
                Duplicate
              </button>
              <div className="my-1 border-t border-zinc-200/60 dark:border-zinc-700/60" />
              <button
                type="button"
                onClick={() => {
                  setTabMenuId(null);
                  void handleMoveTab(node, "up");
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5 opacity-70" />
                Move Up
              </button>
              <button
                type="button"
                onClick={() => {
                  setTabMenuId(null);
                  void handleMoveTab(node, "down");
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5 opacity-70" />
                Move Down
              </button>
              <button
                type="button"
                onClick={() => {
                  setTabMenuId(null);
                  void handleIndentTab(node);
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
              >
                <IndentIncrease className="w-3.5 h-3.5 opacity-70" />
                Nest Inside Above
              </button>
              {node.parentId && (
                <button
                  type="button"
                  onClick={() => {
                    setTabMenuId(null);
                    void handleOutdentTab(node);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                >
                  <IndentDecrease className="w-3.5 h-3.5 opacity-70" />
                  Move Out One Level
                </button>
              )}
              <div className="my-1 border-t border-zinc-200/60 dark:border-zinc-700/60" />
              <button
                type="button"
                onClick={() => {
                  setTabMenuId(null);
                  void handleDeleteTab(node);
                }}
                className="w-full px-3 py-1.5 flex items-center gap-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-start cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          )}
        </div>

        {hoverZone === "after" && (
          <div className="absolute -bottom-0.5 inset-x-2 h-0.5 rounded-full bg-blue-500 z-20 pointer-events-none" />
        )}

        {hasChildren && !isCollapsed && (
          <div className="mt-0.5 space-y-0.5">
            {node.children.map((child) => renderTabNode(child))}
          </div>
        )}
      </div>
    );
  };

  // Horizontal Ruler ticks in cm (1 cm ≈ 37.8 px)
  const rulerCmCount = Math.floor(pageDims.pxWidth / 37.8);

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#ECECEF] dark:bg-[#101013] text-zinc-900 dark:text-zinc-100">
      {/* Hidden image inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleImageUpload(file);
        }}
      />
      <input
        ref={replaceImageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleReplaceImage(file);
        }}
      />

      {/* Top Header + Clean Menu Bar + C.AI-Style Draggable Toolbar */}
      <div
        ref={menuContainerRef}
        className="shrink-0 bg-white dark:bg-[#16161A] shadow-sm relative z-40"
      >
        {/* Row 1: Left = Read/Edit + Assistant | Right = Title + Menus + Save Status + Icon + Back */}
        <div dir="ltr" className="flex flex-row-reverse items-center justify-between gap-3 px-3 sm:px-4 h-14">
          <div className="flex flex-row-reverse items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => void handleBackClick()}
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#23242A] transition-colors cursor-pointer shrink-0"
              title={strings.back}
              aria-label={strings.back}
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <PdfFileIcon size="sm" />
            <div className="min-w-0 flex-1 flex flex-col items-end">
              <div className="flex flex-row-reverse items-center gap-2 min-w-0 max-w-full">
                {isOwner ? (
                  <input
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    onBlur={() => void commitTitle()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    className="min-w-0 max-w-md bg-transparent text-sm sm:text-base font-semibold text-zinc-950 dark:text-white rounded-lg px-1.5 -mr-1.5 hover:bg-zinc-100 dark:hover:bg-[#23242A] focus:bg-zinc-100 dark:focus:bg-[#23242A] focus:outline-none truncate text-right"
                    aria-label="PDF Title"
                  />
                ) : (
                  <h1 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white truncate text-right">
                    {pdf.title}
                  </h1>
                )}
                <VisibilityBadge visibility={pdf.visibility} compact />
              </div>

              {/* Clean Menu Bar (no overlapping outlines!) + Save Status */}
              <div className="hidden md:flex flex-row-reverse items-center gap-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {(
                  [
                    { id: "file", label: "File" },
                    { id: "edit", label: "Edit" },
                    { id: "view", label: "View" },
                    { id: "insert", label: "Insert" },
                    { id: "format", label: "Format" },
                    { id: "tools", label: "Tools" },
                  ] as Array<{ id: Exclude<OpenMenu, null>; label: string }>
                ).map((menu) => (
                  <div key={menu.id} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        saveSelection();
                        setOpenPopover(null);
                        setOpenMenu(openMenu === menu.id ? null : menu.id);
                      }}
                      className={`px-2 py-0.5 rounded-md hover:bg-zinc-100 dark:hover:bg-[#23242A] hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer ${
                        openMenu === menu.id
                          ? "bg-zinc-200/80 dark:bg-[#282931] text-zinc-950 dark:text-white"
                          : ""
                      }`}
                    >
                      {menu.label}
                    </button>

                    {openMenu === menu.id && (
                      <div className="absolute top-full right-0 mt-1.5 z-50 w-60 rounded-2xl bg-white dark:bg-[#222328] shadow-2xl py-1.5 text-xs text-zinc-800 dark:text-zinc-200">
                        {menu.id === "file" && (
                          <>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  void handleAddTab("");
                                }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                              >
                                <FilePlus className="w-3.5 h-3.5 opacity-70" />
                                New Chapter Tab
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                void onDuplicatePdf(pdf);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 opacity-70" />
                              Make a Copy
                            </button>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  setShowShareModal(true);
                                }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                              >
                                <Share2 className="w-3.5 h-3.5 opacity-70" />
                                Share &amp; Visibility
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                void flushSave();
                                setShowExportModal(true);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 opacity-70" />
                              Export / Download PDF
                            </button>
                            {isOwner && (
                              <>
                                <div className="my-1 border-t border-zinc-200/60 dark:border-zinc-700/60" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenu(null);
                                    setOpenPopover("pageSetup");
                                  }}
                                  className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                                >
                                  <BookOpen className="w-3.5 h-3.5 opacity-70" />
                                  Page Setup
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenu(null);
                                    setConfirmTrashOpen(true);
                                  }}
                                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-start cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  {strings.moveToTrash}
                                </button>
                              </>
                            )}
                          </>
                        )}

                        {menu.id === "edit" && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                runExec("undo");
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <Undo2 className="w-3.5 h-3.5 opacity-70" />
                              Undo
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                runExec("redo");
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <Redo2 className="w-3.5 h-3.5 opacity-70" />
                              Redo
                            </button>
                            <div className="my-1 border-t border-zinc-200/60 dark:border-zinc-700/60" />
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                setShowFindBar(true);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <Search className="w-3.5 h-3.5 opacity-70" />
                              Find &amp; Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                runExec("selectAll");
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5 opacity-70" />
                              Select All
                            </button>
                          </>
                        )}

                        {menu.id === "view" && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                setShowTabsSidebar((v) => !v);
                              }}
                              className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <span className="flex items-center gap-2.5">
                                {showTabsSidebar ? (
                                  <PanelLeftClose className="w-3.5 h-3.5 opacity-70" />
                                ) : (
                                  <PanelLeftOpen className="w-3.5 h-3.5 opacity-70" />
                                )}
                                <span>Document Tabs Outline</span>
                              </span>
                              {showTabsSidebar && <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                setShowRuler((v) => !v);
                              }}
                              className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <span className="flex items-center gap-2.5">
                                <Ruler className="w-3.5 h-3.5 opacity-70" />
                                <span>Show Ruler</span>
                              </span>
                              {showRuler && <Check className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                setPageless((v) => !v);
                              }}
                              className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <span className="flex items-center gap-2.5">
                                <BookOpen className="w-3.5 h-3.5 opacity-70" />
                                <span>{pageless ? "Switch to Pages View" : "Pages View"}</span>
                              </span>
                              {!pageless && <Check className="w-3.5 h-3.5" />}
                            </button>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  void updatePageSetting({ indentParagraphs: !pdf.indentParagraphs });
                                }}
                                className="w-full px-3.5 py-2 flex items-center justify-between hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                              >
                                <span className="flex items-center gap-2.5">
                                  <IndentIncrease className="w-3.5 h-3.5 opacity-70" />
                                  <span>Book First-Line Indent</span>
                                </span>
                                {pdf.indentParagraphs && <Check className="w-3.5 h-3.5" />}
                              </button>
                            )}
                          </>
                        )}

                        {menu.id === "insert" && (
                          <>
                            <button
                              type="button"
                              disabled={!editMode || !isOwner}
                              onClick={() => {
                                setOpenMenu(null);
                                imageInputRef.current?.click();
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer disabled:opacity-40"
                            >
                              <ImageIcon className="w-3.5 h-3.5 opacity-70" />
                              Image
                            </button>
                            <button
                              type="button"
                              disabled={!editMode || !isOwner}
                              onClick={() => {
                                setOpenMenu(null);
                                setOpenPopover("link");
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer disabled:opacity-40"
                            >
                              <Link2 className="w-3.5 h-3.5 opacity-70" />
                              Link
                            </button>
                            <button
                              type="button"
                              disabled={!editMode || !isOwner}
                              onClick={() => {
                                setOpenMenu(null);
                                insertHtmlAtCursor(
                                  `<table><thead><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr></thead><tbody><tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr></tbody></table><p></p>`,
                                );
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer disabled:opacity-40"
                            >
                              <Table2 className="w-3.5 h-3.5 opacity-70" />
                              Table (3 × 2)
                            </button>
                            <button
                              type="button"
                              disabled={!editMode || !isOwner}
                              onClick={() => {
                                setOpenMenu(null);
                                insertHtmlAtCursor(`<hr class="uw-scene-break" /><p></p>`);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer disabled:opacity-40"
                            >
                              <Sparkles className="w-3.5 h-3.5 opacity-70" />
                              Scene Break (✦ ✦ ✦)
                            </button>
                            <button
                              type="button"
                              disabled={!editMode || !isOwner}
                              onClick={() => {
                                setOpenMenu(null);
                                insertHtmlAtCursor(
                                  `<div class="uw-page-break" contenteditable="false">— Page Break —</div><p></p>`,
                                );
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer disabled:opacity-40"
                            >
                              <SeparatorHorizontal className="w-3.5 h-3.5 opacity-70" />
                              Page Break
                            </button>
                            <button
                              type="button"
                              disabled={!editMode || !isOwner}
                              onClick={() => {
                                setOpenMenu(null);
                                insertHtmlAtCursor(
                                  `<div class="uw-callout"><strong>Note:</strong> Write your story note or epigraph here.</div><p></p>`,
                                );
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer disabled:opacity-40"
                            >
                              <Quote className="w-3.5 h-3.5 opacity-70" />
                              Callout Box
                            </button>
                            <div className="my-1 border-t border-zinc-200/60 dark:border-zinc-700/60" />
                            <div className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                              Story Templates
                            </div>
                            {CHAPTER_TEMPLATES.map((tpl) => (
                              <button
                                key={tpl.id}
                                type="button"
                                disabled={!editMode || !isOwner}
                                onClick={() => {
                                  setOpenMenu(null);
                                  insertHtmlAtCursor(tpl.html);
                                }}
                                className="w-full px-3.5 py-1.5 text-start hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-40"
                              >
                                {tpl.label}
                              </button>
                            ))}
                          </>
                        )}

                        {menu.id === "format" && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                setShowFontBrowser(true);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <Type className="w-3.5 h-3.5 opacity-70" />
                              Add More Google Fonts...
                            </button>
                            <button
                              type="button"
                              disabled={!editMode || !isOwner}
                              onClick={() => {
                                setOpenMenu(null);
                                toggleDropCap();
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer disabled:opacity-40"
                            >
                              <Sparkles className="w-3.5 h-3.5 opacity-70" />
                              Toggle Drop Cap
                            </button>
                            <button
                              type="button"
                              disabled={!editMode || !isOwner}
                              onClick={() => {
                                setOpenMenu(null);
                                void handleToggleTabDirection();
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer disabled:opacity-40"
                            >
                              <Languages className="w-3.5 h-3.5 opacity-70" />
                              Switch RTL / LTR ({effectiveDir.toUpperCase()})
                            </button>
                            <button
                              type="button"
                              disabled={!editMode || !isOwner}
                              onClick={() => {
                                setOpenMenu(null);
                                runExec("removeFormat");
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer disabled:opacity-40"
                            >
                              <Eraser className="w-3.5 h-3.5 opacity-70" />
                              Clear Formatting
                            </button>
                          </>
                        )}

                        {menu.id === "tools" && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                setShowWordCountModal(true);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 opacity-70" />
                              Word Count &amp; Stats
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenu(null);
                                setShowFindBar(true);
                              }}
                              className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                            >
                              <Replace className="w-3.5 h-3.5 opacity-70" />
                              Find &amp; Replace
                            </button>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  setOpenPopover("pageSetup");
                                }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-start cursor-pointer"
                              >
                                <BookOpen className="w-3.5 h-3.5 opacity-70" />
                                Page Setup &amp; Language
                              </button>
                            )}
                          </>
                        )}

                      </div>
                    )}
                  </div>
                ))}

                {isOwner && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-2.5">
                    {saveStatus === "saving" ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        {strings.saving}
                      </>
                    ) : saveStatus === "error" ? (
                      <span className="text-red-500">Save failed</span>
                    ) : (
                      <>
                        <Check className="w-3 h-3 text-emerald-500" />
                        {strings.saved}
                      </>
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Header Controls: ONLY Read/Edit + Assistant */}
          <div className="flex items-center gap-2 shrink-0">

            {isOwner ? (
              <button
                type="button"
                onClick={() => {
                  setEditMode((v) => !v);
                  setSelectedImgEl(null);
                  setSelectedImgState(null);
                  setImgOverlayRect(null);
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-zinc-100 dark:bg-[#23242A] text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-[#2E3038] transition-colors cursor-pointer"
                title={editMode ? "Switch to Read Mode" : "Switch to Edit Mode"}
              >
                {editMode ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                <span>{editMode ? "Read" : "Edit"}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-zinc-100 dark:bg-[#23242A] text-xs font-medium text-zinc-600 dark:text-zinc-300">
                <Eye className="w-3.5 h-3.5" />
                Read
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowAssistant((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                showAssistant
                  ? "bg-zinc-950 dark:bg-white text-white dark:text-zinc-950"
                  : "bg-zinc-100 dark:bg-[#23242A] text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-[#2E3038]"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Assistant</span>
            </button>
          </div>
        </div>

        {/* Row 2: C.AI-Style Draggable + Wheel-Scrollable Toolbar with Smooth Gradient Edge Arrows */}
        {editMode && isOwner && (
          <div className="px-2 sm:px-3 pb-2" dir="ltr">
            <div className="relative rounded-full bg-zinc-100/95 dark:bg-[#1E1F24] overflow-hidden">
              {canScrollLeft && (
                <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-14 bg-gradient-to-r from-zinc-100 via-zinc-100/90 to-transparent dark:from-[#1E1F24] dark:via-[#1E1F24]/90 dark:to-transparent flex items-center justify-start pl-1">
                  <button
                    type="button"
                    onClick={() => scrollToolbarBy(-260)}
                    aria-label="Scroll toolbar left"
                    className="pointer-events-auto w-7 h-7 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div
                ref={toolbarRef}
                onScroll={refreshToolbarArrows}
                onWheel={handleToolbarWheel}
                onMouseDown={handleToolbarPointerDown}
                onMouseMove={handleToolbarPointerMove}
                onMouseUp={handleToolbarPointerUp}
                onMouseLeave={handleToolbarPointerUp}
                className="flex items-center gap-1 overflow-x-auto no-scrollbar px-2.5 py-1.5 cursor-grab active:cursor-grabbing select-none"
              >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExec("undo")}
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
                title="Undo"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExec("redo")}
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
                title="Redo"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>

              <span className="w-px h-4 bg-zinc-300 dark:bg-zinc-700 mx-1 shrink-0" />

              <select
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="h-7 px-2 rounded-full bg-white/80 dark:bg-[#282930] text-xs text-zinc-800 dark:text-zinc-200 shrink-0 cursor-pointer focus:outline-none"
                title="Page Zoom"
              >
                {[75, 90, 100, 115, 125, 150].map((z) => (
                  <option key={z} value={z} className="bg-white dark:bg-[#222328]">
                    {z}%
                  </option>
                ))}
              </select>

              <select
                defaultValue="P"
                onChange={(e) => {
                  runExec("formatBlock", e.target.value);
                  e.target.value = "P";
                }}
                className="h-7 px-2.5 rounded-full bg-white/80 dark:bg-[#282930] text-xs text-zinc-800 dark:text-zinc-200 shrink-0 cursor-pointer focus:outline-none"
                title="Text Style"
              >
                <option value="P" className="bg-white dark:bg-[#222328]">Normal</option>
                <option value="H1" className="bg-white dark:bg-[#222328]">Heading 1</option>
                <option value="H2" className="bg-white dark:bg-[#222328]">Heading 2</option>
                <option value="H3" className="bg-white dark:bg-[#222328]">Heading 3</option>
                <option value="BLOCKQUOTE" className="bg-white dark:bg-[#222328]">Quote</option>
              </select>

              <div className="flex items-center gap-1 shrink-0">
                <select
                  value={activeFont}
                  onMouseDown={saveSelection}
                  onChange={(e) => {
                    if (e.target.value === "__add_more__") {
                      setShowFontBrowser(true);
                      return;
                    }
                    applyInlineFontFamily(e.target.value);
                  }}
                  className="h-7 max-w-[145px] px-2.5 rounded-full bg-white/80 dark:bg-[#282930] text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer focus:outline-none"
                  title="Font Family"
                >
                  {availableFonts.map((f) => (
                    <option
                      key={f}
                      value={f}
                      style={{ fontFamily: `"${f}", sans-serif` }}
                      className="bg-white dark:bg-[#222328]"
                    >
                      {f}
                    </option>
                  ))}
                  <option value="__add_more__" className="bg-white dark:bg-[#222328] font-semibold">
                    + Add More Fonts...
                  </option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    saveSelection();
                    setShowFontBrowser(true);
                  }}
                  title="Browse & add Google Fonts"
                  className="w-7 h-7 rounded-full flex items-center justify-center bg-white/80 dark:bg-[#282930] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-0.5 rounded-full bg-white/80 dark:bg-[#282930] px-1 shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    saveSelection();
                  }}
                  onClick={() => applyFontSizePx(activeFontSize - 1, true)}
                  title="Decrease font size"
                  className="w-6 h-7 rounded-full flex items-center justify-center text-xs hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  −
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  value={fontSizeDraft}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    saveSelection();
                  }}
                  onFocus={() => {
                    saveSelection();
                    setFontSizeDraft(String(activeFontSize));
                  }}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^\d]/g, "").slice(0, 3);
                    setFontSizeDraft(cleaned);
                  }}
                  onBlur={() => {
                    const val = parseInt(fontSizeDraft, 10);
                    if (Number.isFinite(val) && val >= 8) {
                      applyFontSizePx(val, false);
                    } else {
                      setFontSizeDraft(String(activeFontSize));
                    }
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const val = parseInt(fontSizeDraft, 10);
                      if (Number.isFinite(val) && val >= 1) {
                        applyFontSizePx(val, true);
                      } else {
                        setFontSizeDraft(String(activeFontSize));
                      }
                    } else if (e.key === "Escape") {
                      setFontSizeDraft(String(activeFontSize));
                      editorRef.current?.focus();
                    }
                  }}
                  className="w-9 h-7 text-center text-xs font-mono-tabular bg-transparent text-zinc-900 dark:text-white focus:outline-none select-text"
                  aria-label="Font size"
                />
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    saveSelection();
                  }}
                  onClick={() => applyFontSizePx(activeFontSize + 1, true)}
                  title="Increase font size"
                  className="w-6 h-7 rounded-full flex items-center justify-center text-xs hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  +
                </button>
              </div>

              <span className="w-px h-4 bg-zinc-300 dark:bg-zinc-700 mx-1 shrink-0" />

              {[
                { cmd: "bold", icon: Bold, label: "Bold" },
                { cmd: "italic", icon: Italic, label: "Italic" },
                { cmd: "underline", icon: Underline, label: "Underline" },
                { cmd: "strikeThrough", icon: Strikethrough, label: "Strikethrough" },
              ].map(({ cmd, icon: Icon, label }) => (
                <button
                  key={cmd}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExec(cmd)}
                  title={label}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}

              {/* Google Docs–style Text Color Button with live underline bar */}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveSelection();
                }}
                onClick={() => {
                  setCustomHexDraft(activeTextColor);
                  setOpenPopover(openPopover === "textColor" ? null : "textColor");
                }}
                title="Text Color"
                className={`w-8 h-7 rounded-full flex flex-col items-center justify-center hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer ${
                  openPopover === "textColor" ? "bg-zinc-200 dark:bg-zinc-700" : ""
                }`}
              >
                <span className="text-[12px] font-bold leading-none text-zinc-900 dark:text-white">
                  A
                </span>
                <span
                  className="w-3.5 h-[3px] rounded-full mt-0.5 ring-1 ring-black/10"
                  style={{ backgroundColor: activeTextColor }}
                />
              </button>

              {/* Highlight Color Button with live underline bar */}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveSelection();
                }}
                onClick={() => {
                  setCustomHexDraft(activeHighlightColor);
                  setOpenPopover(openPopover === "highlight" ? null : "highlight");
                }}
                title="Highlight Color"
                className={`w-8 h-7 rounded-full flex flex-col items-center justify-center hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer ${
                  openPopover === "highlight" ? "bg-zinc-200 dark:bg-zinc-700" : ""
                }`}
              >
                <Highlighter className="w-3 h-3 text-zinc-800 dark:text-zinc-200" />
                <span
                  className="w-3.5 h-[3px] rounded-full mt-0.5 ring-1 ring-black/10"
                  style={{ backgroundColor: activeHighlightColor }}
                />
              </button>

              <span className="w-px h-4 bg-zinc-300 dark:bg-zinc-700 mx-1 shrink-0" />

              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveSelection();
                }}
                onClick={() => setOpenPopover(openPopover === "link" ? null : "link")}
                title="Insert Link"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveSelection();
                }}
                onClick={() => imageInputRef.current?.click()}
                title="Insert Image"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
              </button>

              <span className="w-px h-4 bg-zinc-300 dark:bg-zinc-700 mx-1 shrink-0" />

              {(
                [
                  { align: "left", icon: AlignLeft, label: "Align Left (selected line)" },
                  { align: "center", icon: AlignCenter, label: "Align Center (selected line)" },
                  { align: "right", icon: AlignRight, label: "Align Right (selected line)" },
                  { align: "justify", icon: AlignJustify, label: "Justify (selected line)" },
                ] as const
              ).map(({ align, icon: Icon, label }) => (
                <button
                  key={align}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    saveSelection();
                  }}
                  onClick={() => applyAlignment(align)}
                  title={label}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExec("outdent")}
                title="Decrease Indent"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <IndentDecrease className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExec("indent")}
                title="Increase Indent"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <IndentIncrease className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => void handleToggleTabDirection()}
                title={`Toggle RTL / LTR (${effectiveDir.toUpperCase()})`}
                className="h-7 px-2.5 rounded-full flex items-center gap-1 text-[11px] font-semibold bg-white/80 dark:bg-[#282930] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <Languages className="w-3 h-3" />
                {effectiveDir.toUpperCase()}
              </button>

              <button
                type="button"
                onClick={() => setOpenPopover(openPopover === "lineSpacing" ? null : "lineSpacing")}
                title="Line Spacing"
                className="h-7 px-2.5 rounded-full text-[11px] font-medium bg-white/80 dark:bg-[#282930] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                {activeLineSpacing}×
              </button>

              <span className="w-px h-4 bg-zinc-300 dark:bg-zinc-700 mx-1 shrink-0" />

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExec("insertUnorderedList")}
                title="Bullet List"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExec("insertOrderedList")}
                title="Numbered List"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExec("formatBlock", "BLOCKQUOTE")}
                title="Quote"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <Quote className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertHtmlAtCursor(`<hr class="uw-scene-break" /><p></p>`)}
                title="Insert Scene Break"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() =>
                  insertHtmlAtCursor(
                    `<div class="uw-page-break" contenteditable="false">— Page Break —</div><p></p>`,
                  )
                }
                title="Insert Page Break"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <SeparatorHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExec("removeFormat")}
                title="Clear Formatting"
                className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
              </div>

              {canScrollRight && (
                <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-14 bg-gradient-to-l from-zinc-100 via-zinc-100/90 to-transparent dark:from-[#1E1F24] dark:via-[#1E1F24]/90 dark:to-transparent flex items-center justify-end pr-1">
                  <button
                    type="button"
                    onClick={() => scrollToolbarBy(260)}
                    aria-label="Scroll toolbar right"
                    className="pointer-events-auto w-7 h-7 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Popovers: Google Docs–style Full 80-Color Palette for Text Color & Highlight */}
        {(openPopover === "textColor" || openPopover === "highlight") && (() => {
          const isText = openPopover === "textColor";
          const current = isText ? activeTextColor : activeHighlightColor;
          const pickerRef = isText ? customColorInputRef : customHighlightInputRef;
          return (
            <div
              dir="ltr"
              onMouseDown={(e) => e.stopPropagation()}
              className="absolute left-3 sm:left-4 top-full mt-1 z-50 w-[264px] rounded-2xl bg-white dark:bg-[#1E1F24] shadow-2xl p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                  {isText ? "Text Color" : "Highlight Color"}
                </span>
                {!isText && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      applyColor("highlight", "transparent");
                      setOpenPopover(null);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Eraser className="w-3 h-3" />
                    None
                  </button>
                )}
              </div>

              {/* 10 × 8 Harmonic Color Grid */}
              <div className="space-y-1">
                {GOOGLE_DOCS_COLORS.map((row, rIdx) => (
                  <div key={rIdx} className="grid grid-cols-10 gap-1">
                    {row.map((hex) => {
                      const isSelected = current.toUpperCase() === hex.toUpperCase();
                      return (
                        <button
                          key={`${rIdx}_${hex}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            applyColor(isText ? "text" : "highlight", hex);
                            setOpenPopover(null);
                          }}
                          title={hex}
                          className={`w-5 h-5 rounded-[5px] transition-transform hover:scale-125 cursor-pointer ring-1 ring-black/10 dark:ring-white/15 flex items-center justify-center ${
                            isSelected ? "ring-2 ring-blue-500 scale-110 z-10" : ""
                          }`}
                          style={{ backgroundColor: hex }}
                        >
                          {isSelected && (
                            <Check
                              className={`w-3 h-3 ${
                                rIdx === 0 && (hex === "#FFFFFF" || hex === "#F3F3F3" || hex === "#EFEFEF" || hex === "#D9D9D9")
                                  ? "text-zinc-900"
                                  : rIdx <= 2
                                    ? "text-zinc-900"
                                    : "text-white"
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* Custom Hex Input + Custom Picker & Copy Color Buttons */}
              <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-700/60 space-y-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-6 h-6 rounded-md shrink-0 ring-1 ring-black/15"
                    style={{ backgroundColor: customHexDraft }}
                  />
                  <input
                    type="text"
                    value={customHexDraft}
                    onChange={(e) => setCustomHexDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && /^#[0-9a-fA-F]{6}$/.test(customHexDraft.trim())) {
                        applyColor(isText ? "text" : "highlight", customHexDraft.trim());
                        setOpenPopover(null);
                      }
                    }}
                    placeholder="#000000"
                    className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-zinc-100 dark:bg-[#2A2B33] text-[11px] font-mono uppercase text-zinc-900 dark:text-white focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    ref={pickerRef}
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(current) ? current : "#111827"}
                    onChange={(e) => applyColor(isText ? "text" : "highlight", e.target.value)}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={() => pickerRef.current?.click()}
                    className="flex-1 h-8 rounded-lg bg-zinc-100 dark:bg-[#2A2B33] hover:bg-zinc-200 dark:hover:bg-[#34353F] text-[11px] font-medium text-zinc-800 dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    Custom
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyColorHex(customHexDraft)}
                    className="flex-1 h-8 rounded-lg bg-zinc-100 dark:bg-[#2A2B33] hover:bg-zinc-200 dark:hover:bg-[#34353F] text-[11px] font-medium text-zinc-800 dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleEyedropper(isText ? "text" : "highlight")}
                    title="Pick color from screen"
                    aria-label="Pick color from screen"
                    className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#2A2B33] hover:bg-zinc-200 dark:hover:bg-[#34353F] text-zinc-800 dark:text-zinc-100 inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  >
                    <Pipette className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {openPopover === "lineSpacing" && (
          <div className="px-4 py-2 bg-zinc-50 dark:bg-[#1E1F24] flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-zinc-500 me-2">Line spacing:</span>
            {LINE_SPACINGS.map((ls) => (
              <button
                key={ls.value}
                type="button"
                onClick={() => applyLineSpacing(ls.value)}
                className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer ${
                  activeLineSpacing === ls.value
                    ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                    : "bg-zinc-200/70 dark:bg-[#2A2B33] text-zinc-700 dark:text-zinc-300"
                }`}
              >
                {ls.label}
              </button>
            ))}
          </div>
        )}

        {openPopover === "link" && (
          <form
            onSubmit={handleInsertLink}
            className="px-4 py-2.5 bg-zinc-50 dark:bg-[#1E1F24] flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              placeholder="Link label (optional)"
              className="px-3 py-1.5 rounded-full bg-white dark:bg-[#282930] text-xs focus:outline-none"
            />
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://example.com"
              autoFocus
              className="flex-1 min-w-[180px] px-3 py-1.5 rounded-full bg-white dark:bg-[#282930] text-xs focus:outline-none"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold cursor-pointer"
            >
              Insert
            </button>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="px-2.5 py-1.5 rounded-full text-xs text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
          </form>
        )}

        {openPopover === "pageSetup" && isOwner && (
          <div className="px-4 py-2.5 bg-zinc-50 dark:bg-[#1E1F24] flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2">
              <span className="text-zinc-500">Page:</span>
              <select
                value={pdf.pageSize}
                onChange={(e) => void updatePageSetting({ pageSize: e.target.value as PageSize })}
                className="px-2.5 py-1 rounded-full bg-white dark:bg-[#282930]"
              >
                {(Object.keys(PAGE_DIMENSIONS_MM) as PageSize[]).map((s) => (
                  <option key={s} value={s}>{PAGE_DIMENSIONS_MM[s].label}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-zinc-500">Margins:</span>
              <select
                value={pdf.margins}
                onChange={(e) => void updatePageSetting({ margins: e.target.value as PageMargins })}
                className="px-2.5 py-1 rounded-full bg-white dark:bg-[#282930]"
              >
                {(Object.keys(PAGE_MARGINS_PX) as PageMargins[]).map((m) => (
                  <option key={m} value={m}>{PAGE_MARGINS_PX[m].label}</option>
                ))}
              </select>
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-zinc-500">Paper:</span>
              {(Object.keys(PAGE_COLORS) as PageColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => void updatePageSetting({ pageColor: c })}
                  title={PAGE_COLORS[c].label}
                  className={`w-6 h-6 rounded-full cursor-pointer ring-1 ring-black/15 ${
                    pdf.pageColor === c ? "ring-2 ring-zinc-950 dark:ring-white scale-110" : ""
                  }`}
                  style={{ backgroundColor: PAGE_COLORS[c].bg }}
                />
              ))}
            </div>
            <label className="flex items-center gap-2">
              <span className="text-zinc-500">Lang:</span>
              <select
                value={pdf.language}
                onChange={(e) => void updatePageSetting({ language: e.target.value })}
                className="px-2.5 py-1 rounded-full bg-white dark:bg-[#282930]"
              >
                {SUPPORTED_LANGUAGES.slice(0, 12).map((l) => (
                  <option key={l.code} value={l.code}>{l.name}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="ms-auto px-3 py-1 rounded-full bg-zinc-200 dark:bg-zinc-800 cursor-pointer"
            >
              Done
            </button>
          </div>
        )}

        {/* Freedom-First Image Toolbar (Smooth Width Slider + 8-Direction Position Dropdown + Free Move) */}
        {selectedImgState && editMode && isOwner && (
          <div className="px-3 sm:px-4 py-2 bg-zinc-50 dark:bg-[#1C1E24] flex flex-wrap items-center gap-2.5 text-xs relative">
            {/* 8-Direction Position Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowPosMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 font-semibold cursor-pointer"
              >
                <Move className="w-3 h-3" />
                <span>
                  {selectedImgState.pos === "free"
                    ? "Free Move"
                    : POSITION_GRID.find((p) => p.id === selectedImgState.pos)?.label || "Position"}
                </span>
                <ChevronDown className="w-3 h-3" />
              </button>

              {showPosMenu && (
                <div className="absolute top-full start-0 mt-2 z-50 w-52 rounded-2xl bg-white dark:bg-[#222328] shadow-2xl p-3 space-y-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Page Position (8 directions)
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {POSITION_GRID.map((p) => {
                      const active = selectedImgState.pos === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          title={p.label}
                          onClick={() => {
                            updateSelectedImage({ pos: p.id });
                            setShowPosMenu(false);
                          }}
                          className={`h-8 rounded-lg flex items-center justify-center text-sm font-semibold transition-colors cursor-pointer ${
                            active
                              ? "bg-zinc-950 dark:bg-white text-white dark:text-zinc-950"
                              : "bg-zinc-100 dark:bg-[#2C2D35] text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-[#383942]"
                          }`}
                        >
                          {p.arrow}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      updateSelectedImage({ pos: "free" });
                      setShowPosMenu(false);
                      onToast("Free Move enabled — drag the image handle anywhere on the page.", "info");
                    }}
                    className={`w-full h-8 rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer ${
                      selectedImgState.pos === "free"
                        ? "bg-blue-600 text-white"
                        : "bg-zinc-100 dark:bg-[#2C2D35] text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-[#383942]"
                    }`}
                  >
                    <Move className="w-3.5 h-3.5" />
                    Free Move Anywhere
                  </button>
                </div>
              )}
            </div>

            {/* Smooth Size Slider */}
            <div className="flex items-center gap-2 px-2.5 h-7 rounded-full bg-zinc-200/70 dark:bg-[#282930]">
              <span className="text-[11px] text-zinc-500">Size</span>
              <input
                type="range"
                min={10}
                max={100}
                value={selectedImgState.widthPct}
                onChange={(e) => updateSelectedImage({ widthPct: Number(e.target.value) })}
                className="w-24 accent-zinc-950 dark:accent-white cursor-pointer"
              />
              <span className="font-mono-tabular text-[11px] w-8 text-end">
                {selectedImgState.widthPct}%
              </span>
            </div>

            <select
              value={selectedImgState.filter}
              onChange={(e) =>
                updateSelectedImage({
                  filter: e.target.value as SelectedImageState["filter"],
                })
              }
              className="h-7 px-2.5 rounded-full bg-zinc-200/70 dark:bg-[#282930] cursor-pointer focus:outline-none"
            >
              <option value="none">Original</option>
              <option value="grayscale">Grayscale</option>
              <option value="sepia">Sepia</option>
              <option value="contrast">Crisp</option>
              <option value="soft">Soft</option>
            </select>

            <select
              value={selectedImgState.borderRadius}
              onChange={(e) => updateSelectedImage({ borderRadius: Number(e.target.value) })}
              className="h-7 px-2.5 rounded-full bg-zinc-200/70 dark:bg-[#282930] cursor-pointer focus:outline-none"
            >
              <option value={0}>Sharp</option>
              <option value={8}>Rounded</option>
              <option value={22}>Soft</option>
            </select>

            <button
              type="button"
              onClick={() => updateSelectedImage({ rotate: (selectedImgState.rotate - 90) % 360 })}
              className="w-7 h-7 rounded-full bg-zinc-200/70 dark:bg-[#282930] flex items-center justify-center cursor-pointer"
              title="Rotate Left"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updateSelectedImage({ rotate: (selectedImgState.rotate + 90) % 360 })}
              className="w-7 h-7 rounded-full bg-zinc-200/70 dark:bg-[#282930] flex items-center justify-center cursor-pointer"
              title="Rotate Right"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>

            <input
              type="text"
              value={selectedImgState.caption}
              onChange={(e) => updateSelectedImage({ caption: e.target.value })}
              placeholder="Caption..."
              className="w-32 h-7 px-3 rounded-full bg-zinc-200/70 dark:bg-[#282930] text-xs focus:outline-none"
            />

            <button
              type="button"
              onClick={() => {
                replaceImgTargetRef.current = selectedImgEl;
                replaceImageInputRef.current?.click();
              }}
              className="h-7 px-3 rounded-full bg-zinc-200/70 dark:bg-[#282930] hover:bg-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
            >
              Replace
            </button>
            <button
              type="button"
              onClick={deleteSelectedImage}
              className="h-7 px-3 rounded-full bg-red-600 text-white hover:bg-red-700 cursor-pointer"
            >
              Delete
            </button>
          </div>
        )}

        {/* Find & Replace Bar */}
        {showFindBar && (
          <div className="px-4 py-2 bg-zinc-50 dark:bg-[#1E1F24] flex flex-wrap items-center gap-2 text-xs">
            <Search className="w-3.5 h-3.5 text-zinc-400" />
            <input
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Find..."
              autoFocus
              className="px-3 py-1.5 rounded-full bg-white dark:bg-[#282930] focus:outline-none"
            />
            <input
              type="text"
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="Replace with..."
              className="px-3 py-1.5 rounded-full bg-white dark:bg-[#282930] focus:outline-none"
            />
            <span className="text-zinc-500">{findMatchesCount} matches</span>
            {editMode && isOwner && (
              <button
                type="button"
                onClick={handleReplaceAll}
                className="px-3 py-1.5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 font-semibold cursor-pointer"
              >
                Replace All
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowFindBar(false)}
              className="ms-auto w-7 h-7 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Main 3-Pane Workspace: Document Tabs | Pages Canvas | AI Assistant */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Left: Document Tabs Tree (Drag & Drop + NO bottom + Add Tab button!) */}
        {showTabsSidebar && (
          <aside
            dir="ltr"
            className="w-56 sm:w-64 shrink-0 bg-white dark:bg-[#16161A] flex flex-col border-r border-zinc-200/60 dark:border-zinc-800/60"
          >
            <div className="px-3.5 h-11 flex items-center justify-between shrink-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Document Tabs
              </span>
              <div className="flex items-center gap-1">
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => void handleAddTab("")}
                    title="Add new tab"
                    className="w-6 h-6 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#23242A] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowTabsSidebar(false)}
                  title="Hide tabs"
                  className="w-6 h-6 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-[#23242A] cursor-pointer"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-4 space-y-0.5 sidebar-scroll">
              {loadingTabs ? (
                <div className="py-8 flex justify-center">
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                </div>
              ) : (
                tabTree.map((node) => renderTabNode(node))
              )}
            </div>
          </aside>
        )}

        {/* Center: True Google Docs Separated Pages Canvas + Optional Ruler */}
        <div
          ref={canvasScrollRef}
          onScroll={handleCanvasScroll}
          className="flex-1 min-w-0 overflow-y-auto px-3 sm:px-8 py-6 relative sidebar-scroll"
        >
          {paginationCss && !pageless && <style>{paginationCss}</style>}

          {/* Top sticky bar inside canvas: Top-Left reopen Tabs button + Top-Right floating "2 of 4" */}
          <div
            dir="ltr"
            className="pointer-events-none sticky top-2 z-30 flex items-center justify-between gap-2 min-h-[28px]"
          >
            <div>
              {!showTabsSidebar && (
                <button
                  type="button"
                  onClick={() => setShowTabsSidebar(true)}
                  className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#222328] shadow-md text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
                >
                  <PanelLeftOpen className="w-3.5 h-3.5" />
                  <span>{strings.tabs}</span>
                </button>
              )}
            </div>

            {!pageless && !loadingTabs && activeTab && (
              <div
                className={`px-3 py-1 rounded-full bg-zinc-900/85 dark:bg-zinc-950/90 text-white text-[11px] font-medium font-mono-tabular shadow-lg backdrop-blur-sm transition-opacity duration-200 ${
                  showPageBadge ? "opacity-100" : "opacity-0"
                }`}
              >
                {currentPage} of {pageCountVisual}
              </div>
            )}
          </div>

          {/* Optional Horizontal Ruler */}
          {showRuler && !pageless && (
            <div
              className="mx-auto mb-3 h-7 rounded-md bg-white/95 dark:bg-[#1E1F24] shadow-sm flex items-end relative overflow-hidden select-none"
              style={{ width: `${pageDims.pxWidth}px`, maxWidth: "100%" }}
              dir="ltr"
            >
              <div
                className="absolute inset-y-0 left-0 bg-zinc-400/15"
                style={{ width: `${Math.min(pageMargin.x, 48)}px` }}
              />
              <div
                className="absolute inset-y-0 right-0 bg-zinc-400/15"
                style={{ width: `${Math.min(pageMargin.x, 48)}px` }}
              />
              {Array.from({ length: rulerCmCount + 1 }).map((_, cm) => (
                <div
                  key={cm}
                  className="absolute bottom-0 flex flex-col items-center"
                  style={{ left: `${cm * 37.8}px` }}
                >
                  <span className="text-[9px] font-mono text-zinc-400 mb-0.5 leading-none">
                    {cm}
                  </span>
                  <span className="w-px h-2 bg-zinc-400/70" />
                </div>
              ))}
            </div>
          )}

          {nearLimit && (
            <div className="max-w-3xl mx-auto mb-4 px-4 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-200">
              This tab is nearing its storage limit. Split new scenes or images into a sub-document tab.
            </div>
          )}

          {loadingTabs || !activeTab ? (
            <div className="h-64 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
            </div>
          ) : (
            <div
              className="mx-auto transition-transform origin-top -mt-4"
              style={{
                width: pageless ? "min(100%, 920px)" : `${pageDims.pxWidth}px`,
                maxWidth: "100%",
                transform: zoom === 100 ? undefined : `scale(${zoom / 100})`,
                marginBottom: zoom > 100 ? `${(zoom - 100) * 6}px` : undefined,
              }}
            >
              {/* Separated Google Docs Paper Stack */}
              <div
                ref={pageSheetRef}
                dir={effectiveDir}
                className={`relative transition-colors ${
                  pageless ? "bg-white dark:bg-[#191A1F] shadow-md rounded-sm" : ""
                }`}
                style={{
                  minHeight: pageless
                    ? "78vh"
                    : `${pageCountVisual * pageDims.pxHeight + (pageCountVisual - 1) * PAGE_GAP}px`,
                  padding: `${pageMargin.top}px ${Math.min(pageMargin.x, 48)}px ${pageMargin.bottom}px`,
                }}
              >
                {/* Individual real paper cards behind content */}
                {!pageless &&
                  Array.from({ length: pageCountVisual }).map((_, idx) => (
                    <div
                      key={idx}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 rounded-sm shadow-xl z-0"
                      style={{
                        top: `${idx * (pageDims.pxHeight + PAGE_GAP)}px`,
                        height: `${pageDims.pxHeight}px`,
                        backgroundColor: pagePalette.bg,
                      }}
                    >
                      {pdf.showPageNumbers !== false && (
                        <span
                          className="absolute bottom-4 left-1/2 -translate-x-1/2 text-[10px] font-mono-tabular opacity-45 select-none"
                          style={{ color: pagePalette.muted }}
                        >
                          {idx + 1}
                        </span>
                      )}
                    </div>
                  ))}

                {/* Interactive Image Drag / Resize Overlay */}
                {imgOverlayRect && selectedImgState && editMode && isOwner && (
                  <div
                    className="pointer-events-none absolute z-30 rounded-sm ring-2 ring-blue-500"
                    style={{
                      left: `${imgOverlayRect.left}px`,
                      top: `${imgOverlayRect.top}px`,
                      width: `${imgOverlayRect.width}px`,
                      height: `${imgOverlayRect.height}px`,
                    }}
                  >
                    <button
                      type="button"
                      onMouseDown={startImageFreeMoveDrag}
                      title="Drag to move image freely"
                      className="pointer-events-auto absolute -top-3.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-semibold shadow-md cursor-move"
                    >
                      <Move className="w-2.5 h-2.5" />
                      Drag
                    </button>

                    <button
                      type="button"
                      onMouseDown={startImageResizeDrag}
                      title="Drag to resize image"
                      aria-label="Resize image"
                      className="pointer-events-auto absolute -bottom-2 -end-2 w-4 h-4 rounded-full bg-blue-600 ring-2 ring-white shadow-md cursor-nwse-resize"
                    />
                  </div>
                )}

                {/* Story Canvas (free blank page — no forced Chapter Title header) */}
                <div
                  ref={editorRef}
                  contentEditable={editMode && isOwner}
                  suppressContentEditableWarning
                  onInput={handleEditorInput}
                  onKeyDown={handleEditorKeyDown}
                  onMouseUp={saveSelection}
                  onKeyUp={saveSelection}
                  onClick={handleEditorClick}
                  data-placeholder={
                    effectiveDir === "rtl"
                      ? "ابدأ كتابة قصتك هنا..."
                      : "Start writing your story here..."
                  }
                  className={`uw-doc-content ${!pageless ? "uw-paginated-editor" : ""} relative z-10 min-h-[55vh] text-base focus:outline-none ${
                    pdf.indentParagraphs ? "uw-doc-indent" : ""
                  }`}
                  style={{
                    lineHeight: activeLineSpacing,
                    color: pageless ? undefined : pagePalette.text,
                  }}
                />
              </div>

              {/* Prev / Next Tab Navigation */}
              {orderedTabs.length > 1 && (
                <div className="flex items-center justify-between mt-5 gap-3">
                  {(() => {
                    const idx = orderedTabs.findIndex((t) => t.id === activeTab.id);
                    const prevTab = idx > 0 ? orderedTabs[idx - 1] : null;
                    const nextTab =
                      idx >= 0 && idx < orderedTabs.length - 1 ? orderedTabs[idx + 1] : null;
                    return (
                      <>
                        <button
                          type="button"
                          disabled={!prevTab}
                          onClick={() => prevTab && void handleSwitchTab(prevTab.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white dark:bg-[#1E1F24] shadow-sm text-xs font-medium text-zinc-700 dark:text-zinc-200 disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                          <span className="max-w-[140px] truncate">{prevTab?.title || "Previous"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={!nextTab}
                          onClick={() => nextTab && void handleSwitchTab(nextTab.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white dark:bg-[#1E1F24] shadow-sm text-xs font-medium text-zinc-700 dark:text-zinc-200 disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <span className="max-w-[140px] truncate">{nextTab?.title || "Next"}</span>
                          <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                        </button>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Docked AI Assistant Side Panel */}
        <AssistantPanel
          open={showAssistant}
          pdf={pdf}
          activeTab={activeTab}
          allTabs={orderedTabs}
          canEdit={isOwner && editMode}
          onApplyTabUpdate={handleAssistantReplaceTab}
          onInsertHtml={handleAssistantInsertHtml}
          onOpenTab={(tabId) => void handleSwitchTab(tabId)}
          onTranslateAllTabs={handleTranslateAllTabs}
        />
      </div>

      {/* Clean Minimal Bottom Status Bar */}
      <footer className="shrink-0 h-8 px-4 bg-white dark:bg-[#16161A] flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
        <div className="flex items-center gap-3 overflow-hidden">
          <span className="font-mono-tabular whitespace-nowrap">
            {activeWordCount.toLocaleString()} {strings.words}
          </span>
          <span className="hidden sm:inline font-mono-tabular whitespace-nowrap">
            {activeCharCount.toLocaleString()} chars
          </span>
          <span className="hidden md:inline whitespace-nowrap">~{readingMinutes} min read</span>
          <span className="hidden md:inline whitespace-nowrap">
            {tabs.length} {strings.tabs}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {!pageless && (
            <span className="font-mono-tabular" dir="ltr">
              {currentPage} of {pageCountVisual}
            </span>
          )}
          <span className="uppercase font-mono">{pdf.pageSize}</span>
          <span className="uppercase font-mono">{effectiveDir}</span>
        </div>
      </footer>

      {/* Modals */}
      <FontBrowserModal
        open={showFontBrowser}
        onClose={() => setShowFontBrowser(false)}
        activeFonts={availableFonts}
        onAddFont={(family) => void handleAddFont(family)}
        onSelectFont={applyInlineFontFamily}
      />

      <ExportPdfModal
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
        pdf={pdf}
        tabs={tabs}
        currentTabId={activeTabId}
        strings={strings}
        onExportDone={(msg) => onToast(msg, "success")}
        onExportError={(msg) => onToast(msg, "error")}
      />

      <SharePdfModal
        open={showShareModal}
        onClose={() => setShowShareModal(false)}
        pdf={pdf}
        strings={strings}
        onSave={handleShareSave}
      />

      {showWordCountModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setShowWordCountModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1C1C20] p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
              Document Statistics
            </h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="p-3 rounded-xl bg-zinc-100 dark:bg-[#26272B]">
                <div className="text-xs text-zinc-500">Current tab words</div>
                <div className="text-lg font-bold font-mono-tabular">
                  {activeWordCount.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-100 dark:bg-[#26272B]">
                <div className="text-xs text-zinc-500">All tabs words</div>
                <div className="text-lg font-bold font-mono-tabular">
                  {totalWordCount.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-100 dark:bg-[#26272B]">
                <div className="text-xs text-zinc-500">Characters</div>
                <div className="text-lg font-bold font-mono-tabular">
                  {activeCharCount.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-100 dark:bg-[#26272B]">
                <div className="text-xs text-zinc-500">Reading time</div>
                <div className="text-lg font-bold font-mono-tabular">~{readingMinutes}m</div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowWordCountModal(false)}
                className="px-4 py-1.5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmTrashOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setConfirmTrashOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1C1C20] p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
              Move to Trash?
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              “{pdf.title}” will stay in Trash for 30 days before permanent deletion.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmTrashOpen(false)}
                className="px-4 py-1.5 rounded-full text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {strings.cancel}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmTrashOpen(false);
                  await flushSave();
                  await onMoveToTrash(pdf);
                  onBack();
                }}
                className="px-4 py-1.5 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer"
              >
                {strings.moveToTrash}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
