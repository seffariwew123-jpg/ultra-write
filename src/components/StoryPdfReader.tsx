import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { StoryPdfEntry } from "../types";
import {
  clearStoryLineBookmark,
  clearStoryRecentPage,
  formatFileSize,
  getStoryFileProgress,
  saveStoryLineBookmark,
  saveStoryRecentPage,
  StoryLineBookmark,
} from "../services/storyTimeStorage";
import { PdfFileIcon } from "./PdfFileIcon";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

const PAGE_GAP = 24;
const PADDING_Y = 28;
const THUMB_SLOT_HEIGHT = 138;
const THUMB_TARGET_WIDTH = 136;
const MAX_THUMB_CACHE = 80;
const MAIN_OVERSCAN = 1;
const THUMB_OVERSCAN = 3;
const MAX_CSS_HEIGHT = 12_000_000;

interface PageSizeMeta {
  width: number;
  height: number;
}

/** Simple bounded LRU cache for tiny rendered thumbnail data URLs */
class ThumbCache {
  private map = new Map<string, string>();
  constructor(private maxSize: number) {}

  get(key: string): string | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: string, val: string): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, val);
    if (this.map.size > this.maxSize) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
  }

  clear(): void {
    this.map.clear();
  }
}

/** Global concurrency limiter so rapid scrolling never jams the PDF.js worker */
class RenderLimiter {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(private maxConcurrent: number) {}

  acquire(signal: { cancelled: boolean }): Promise<boolean> {
    if (signal.cancelled) return Promise.resolve(false);
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const run = () => {
        if (signal.cancelled) {
          resolve(false);
          this.drain();
          return;
        }
        this.active += 1;
        resolve(true);
      };
      this.queue.push(run);
    });
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
    this.drain();
  }

  private drain(): void {
    while (this.active < this.maxConcurrent && this.queue.length > 0) {
      const next = this.queue.shift();
      next?.();
    }
  }

  clear(): void {
    const pending = this.queue.splice(0, this.queue.length);
    for (const run of pending) run();
  }
}

function clearCanvasMemory(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
  canvas.style.width = "0px";
  canvas.style.height = "0px";
}

interface VirtualPageProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  topPx: number;
  widthPx: number;
  heightPx: number;
  zoom: number;
  renderReady: boolean;
  limiter: RenderLimiter;
  markLineMode: boolean;
  lineBookmarkYRatio: number | null;
  onMeasure: (pageNumber: number, size: PageSizeMeta) => void;
  onPlaceLineBookmark: (pageNumber: number, yRatio: number) => void;
  onClearLineBookmark: () => void;
}

const VirtualPdfPage = React.memo(function VirtualPdfPage({
  pdfDoc,
  pageNumber,
  topPx,
  widthPx,
  heightPx,
  zoom,
  renderReady,
  limiter,
  markLineMode,
  lineBookmarkYRatio,
  onMeasure,
  onPlaceLineBookmark,
  onClearLineBookmark,
}: VirtualPageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    setRendered(false);
  }, [zoom, pdfDoc, pageNumber]);

  useEffect(() => {
    if (!renderReady) return;
    const signal = { cancelled: false };
    let renderTask: pdfjsLib.RenderTask | null = null;
    let released = false;

    const run = async () => {
      const acquired = await limiter.acquire(signal);
      if (!acquired || signal.cancelled) return;

      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (signal.cancelled) return;

        const unitVp = page.getViewport({ scale: 1 });
        onMeasure(pageNumber, { width: unitVp.width, height: unitVp.height });

        const baseVp = page.getViewport({ scale: zoom });
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const renderVp = page.getViewport({ scale: zoom * dpr });

        const canvas = canvasRef.current;
        if (!canvas || signal.cancelled) return;
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) return;

        canvas.width = Math.max(1, Math.floor(renderVp.width));
        canvas.height = Math.max(1, Math.floor(renderVp.height));
        canvas.style.width = `${Math.max(1, Math.floor(baseVp.width))}px`;
        canvas.style.height = `${Math.max(1, Math.floor(baseVp.height))}px`;

        renderTask = page.render({
          canvasContext: ctx,
          viewport: renderVp,
          canvas,
        });
        await renderTask.promise;
        if (!signal.cancelled) setRendered(true);
      } catch (err) {
        if ((err as { name?: string })?.name !== "RenderingCancelledException") {
          // Ignore cancelled renders during rapid scrolling / zoom
        }
      } finally {
        if (!released) {
          released = true;
          limiter.release();
        }
      }
    };

    void run();

    return () => {
      signal.cancelled = true;
      renderTask?.cancel();
      clearCanvasMemory(canvasRef.current);
    };
  }, [pdfDoc, pageNumber, zoom, renderReady, limiter, onMeasure]);

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!markLineMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = (e.clientY - rect.top) / rect.height;
    onPlaceLineBookmark(pageNumber, Math.max(0.01, Math.min(0.99, ratio)));
  };

  return (
    <div
      onClick={handlePageClick}
      style={{
        position: "absolute",
        top: `${topPx}px`,
        left: "50%",
        transform: "translateX(-50%)",
        width: `${widthPx}px`,
        height: `${heightPx}px`,
      }}
      className={`bg-white rounded-sm shadow-[0_8px_28px_rgba(0,0,0,0.2)] overflow-hidden flex items-center justify-center will-change-transform ${
        markLineMode ? "cursor-crosshair ring-1 ring-red-400/50" : ""
      }`}
    >
      <canvas
        ref={canvasRef}
        className={`block max-w-none transition-opacity duration-150 ${
          rendered ? "opacity-100" : "opacity-0"
        } ${markLineMode ? "pointer-events-none" : ""}`}
      />
      {!rendered && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white text-zinc-400">
          {renderReady && <Loader2 className="w-5 h-5 animate-spin opacity-60" />}
          <span className="text-xs font-mono-tabular font-medium">Page {pageNumber}</span>
        </div>
      )}
      {lineBookmarkYRatio !== null && (
        <div
          style={{ top: `${lineBookmarkYRatio * 100}%` }}
          className="absolute inset-x-0 -translate-y-1/2 z-10 flex items-center pointer-events-none"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-sm shrink-0 -ms-1" />
          <div className="flex-1 border-t-2 border-red-500 shadow-[0_0_6px_rgba(239,68,68,0.45)]" />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClearLineBookmark();
            }}
            aria-label="Remove red line bookmark"
            title="Remove red line bookmark"
            className="pointer-events-auto me-1.5 w-5 h-5 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center shadow-sm transition-colors shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
      <span className="pointer-events-none absolute bottom-2 right-3 text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-black/45 text-white opacity-70">
        {pageNumber}
      </span>
    </div>
  );
});

interface VirtualThumbProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  docKey: string;
  pageNumber: number;
  topPx: number;
  active: boolean;
  isRecent: boolean;
  hasLineBookmark: boolean;
  thumbCache: ThumbCache;
  thumbLimiter: RenderLimiter;
  onClick: (pageNum: number) => void;
  onClearRecent: () => void;
}

const VirtualPdfThumb = React.memo(function VirtualPdfThumb({
  pdfDoc,
  docKey,
  pageNumber,
  topPx,
  active,
  isRecent,
  hasLineBookmark,
  thumbCache,
  thumbLimiter,
  onClick,
  onClearRecent,
}: VirtualThumbProps) {
  const cacheKey = `${docKey}:${pageNumber}`;
  const [dataUrl, setDataUrl] = useState<string | null>(() => thumbCache.get(cacheKey) || null);

  useEffect(() => {
    const cached = thumbCache.get(cacheKey);
    if (cached) {
      setDataUrl(cached);
      return;
    }
    setDataUrl(null);
    const signal = { cancelled: false };
    let renderTask: pdfjsLib.RenderTask | null = null;
    let timer = window.setTimeout(async () => {
      const acquired = await thumbLimiter.acquire(signal);
      if (!acquired || signal.cancelled) return;
      let offscreen: HTMLCanvasElement | null = null;
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (signal.cancelled) return;
        const unit = page.getViewport({ scale: 1 });
        const scale = Math.max(0.08, Math.min(0.32, THUMB_TARGET_WIDTH / (unit.width || 600)));
        const vp = page.getViewport({ scale });

        offscreen = document.createElement("canvas");
        offscreen.width = Math.max(1, Math.floor(vp.width));
        offscreen.height = Math.max(1, Math.floor(vp.height));
        const ctx = offscreen.getContext("2d", { alpha: false });
        if (!ctx || signal.cancelled) return;

        renderTask = page.render({ canvasContext: ctx, viewport: vp, canvas: offscreen });
        await renderTask.promise;
        if (signal.cancelled) return;

        const url = offscreen.toDataURL("image/jpeg", 0.72);
        thumbCache.set(cacheKey, url);
        if (!signal.cancelled) setDataUrl(url);
      } catch {
        // Ignore cancelled thumbnail render
      } finally {
        clearCanvasMemory(offscreen);
        offscreen = null;
        thumbLimiter.release();
      }
    }, 90);

    return () => {
      window.clearTimeout(timer);
      signal.cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, cacheKey, pageNumber, thumbCache, thumbLimiter]);

  return (
    <div
      style={{
        position: "absolute",
        top: `${topPx}px`,
        left: "8px",
        right: "8px",
        height: `${THUMB_SLOT_HEIGHT - 6}px`,
      }}
      className="relative"
    >
      <button
        type="button"
        onClick={() => onClick(pageNumber)}
        className={`w-full h-full p-2 rounded-xl flex flex-col items-center justify-center gap-1.5 transition-colors ${
          active
            ? "bg-zinc-200 dark:bg-[#2A2B33] text-zinc-950 dark:text-white"
            : "hover:bg-zinc-100 dark:hover:bg-[#23242A] text-zinc-500"
        }`}
      >
        <div
          className={`relative w-[86px] h-[100px] rounded-md overflow-hidden bg-white shadow-sm flex items-center justify-center ${
            isRecent
              ? "border-2 border-blue-500 ring-2 ring-blue-500/35"
              : active
                ? "border border-zinc-900 dark:border-white"
                : "border border-zinc-200 dark:border-zinc-700"
          }`}
        >
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={`Page ${pageNumber}`}
              decoding="async"
              className="w-full h-full object-contain block"
            />
          ) : (
            <span className="text-[10px] font-mono-tabular text-zinc-400">{pageNumber}</span>
          )}
          {hasLineBookmark && (
            <span
              title="Line bookmark"
              className="absolute top-1 left-1 w-2.5 h-2.5 rounded-full bg-red-500 ring-1 ring-white shadow-sm"
            />
          )}
        </div>
        <span
          className={`text-[11px] font-mono-tabular font-medium leading-none ${
            isRecent ? "text-blue-600 dark:text-blue-400 font-semibold" : ""
          }`}
        >
          {pageNumber}
        </span>
      </button>

      {isRecent && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClearRecent();
          }}
          aria-label="Remove recent page marker"
          title="Remove recent page marker"
          className="absolute top-1.5 right-3 z-10 w-5 h-5 rounded-full bg-blue-500 hover:bg-blue-600 text-white flex items-center justify-center shadow-sm transition-colors"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
});

interface StoryPdfReaderProps {
  storyId?: string;
  title: string;
  files: StoryPdfEntry[];
  initialFileId?: string;
  isModalOverlay?: boolean;
  onClose: () => void;
  onDownloadZip?: () => void;
  downloading?: boolean;
}

export function StoryPdfReader({
  storyId,
  title,
  files,
  initialFileId,
  isModalOverlay = false,
  onClose,
  onDownloadZip,
  downloading = false,
}: StoryPdfReaderProps) {
  const [selectedId, setSelectedId] = useState<string>(
    () => initialFileId || files[0]?.id || "",
  );
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInputDraft, setPageInputDraft] = useState("1");
  const [isEditingPageInput, setIsEditingPageInput] = useState(false);

  const [defaultSize, setDefaultSize] = useState<PageSizeMeta>({ width: 595, height: 842 });
  const [sizeOverrides, setSizeOverrides] = useState<Record<number, PageSizeMeta>>({});
  const sizeOverridesRef = useRef<Map<number, PageSizeMeta>>(new Map());

  const [loadingDoc, setLoadingDoc] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1.05);
  const [renderZoom, setRenderZoom] = useState(1.05);
  const [sidebarOpen, setSidebarOpen] = useState(
    () => (typeof window !== "undefined" ? window.innerWidth >= 768 : true),
  );
  const [sidebarTab, setSidebarTab] = useState<"pages" | "files">(
    files.length > 1 ? "files" : "pages",
  );

  // Scroll & viewport metrics for virtualization
  const scrollRootRef = useRef<HTMLDivElement | null>(null);
  const thumbScrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(800);
  const [thumbScrollTop, setThumbScrollTop] = useState(0);
  const [thumbViewportH, setThumbViewportH] = useState(600);
  const [isRapidScrolling, setIsRapidScrolling] = useState(false);

  const mainScrollRafRef = useRef<number | null>(null);
  const thumbScrollRafRef = useRef<number | null>(null);
  const lastScrollTopRef = useRef(0);
  const settleTimerRef = useRef<number | null>(null);
  const zoomTimerRef = useRef<number | null>(null);

  const mainLimiterRef = useRef<RenderLimiter>(new RenderLimiter(2));
  const thumbLimiterRef = useRef<RenderLimiter>(new RenderLimiter(1));
  const thumbCacheRef = useRef<ThumbCache>(new ThumbCache(MAX_THUMB_CACHE));

  const activeFile = files.find((f) => f.id === selectedId) || files[0] || null;
  const activeIndex = activeFile ? files.findIndex((f) => f.id === activeFile.id) : -1;

  // Reading progress: blue recent page marker (auto-saved) + red manual line bookmark
  const [recentPage, setRecentPage] = useState<number | null>(null);
  const [lineBookmark, setLineBookmark] = useState<StoryLineBookmark | null>(null);
  const [markLineMode, setMarkLineMode] = useState(false);

  const currentPageRef = useRef(1);
  const pageCountRef = useRef(0);
  const activeFileIdRef = useRef<string>("");
  const storyIdRef = useRef<string | undefined>(storyId);
  const recentClearedRef = useRef(false);
  const clearedOnPageRef = useRef<number | null>(null);
  const recentSaveTimerRef = useRef<number | null>(null);
  const pendingJumpRef = useRef<{ page: number; yRatio?: number } | null>(null);
  const readyForAutoSaveRef = useRef(false);

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);
  useEffect(() => {
    pageCountRef.current = pageCount;
  }, [pageCount]);
  useEffect(() => {
    activeFileIdRef.current = activeFile?.id || "";
  }, [activeFile?.id]);
  useEffect(() => {
    storyIdRef.current = storyId;
  }, [storyId]);

  const flushRecentSave = useCallback(() => {
    const sid = storyIdRef.current;
    const fid = activeFileIdRef.current;
    if (!sid || !fid || !readyForAutoSaveRef.current || pageCountRef.current <= 0) return;
    if (recentClearedRef.current) return;
    const pg = Math.max(1, Math.min(pageCountRef.current, currentPageRef.current));
    saveStoryRecentPage(sid, fid, pg);
    setRecentPage(pg);
  }, []);

  const handleClose = useCallback(() => {
    if (recentSaveTimerRef.current !== null) {
      window.clearTimeout(recentSaveTimerRef.current);
      recentSaveTimerRef.current = null;
    }
    flushRecentSave();
    onClose();
  }, [flushRecentSave, onClose]);

  const handleClearRecentMarker = useCallback(() => {
    if (recentSaveTimerRef.current !== null) {
      window.clearTimeout(recentSaveTimerRef.current);
      recentSaveTimerRef.current = null;
    }
    recentClearedRef.current = true;
    clearedOnPageRef.current = currentPageRef.current;
    setRecentPage(null);
    if (storyIdRef.current && activeFileIdRef.current) {
      clearStoryRecentPage(storyIdRef.current, activeFileIdRef.current);
    }
  }, []);

  const handlePlaceLineBookmark = useCallback((pageNum: number, yRatio: number) => {
    const sid = storyIdRef.current || "";
    const fid = activeFileIdRef.current || "";
    const saved = saveStoryLineBookmark(sid, fid, pageNum, yRatio);
    setLineBookmark(saved);
    setMarkLineMode(false);
  }, []);

  const handleClearLineBookmark = useCallback(() => {
    setLineBookmark(null);
    if (storyIdRef.current && activeFileIdRef.current) {
      clearStoryLineBookmark(storyIdRef.current, activeFileIdRef.current);
    }
  }, []);

  // Load saved progress whenever switching story/file
  useEffect(() => {
    recentClearedRef.current = false;
    clearedOnPageRef.current = null;
    readyForAutoSaveRef.current = false;
    setMarkLineMode(false);
    if (recentSaveTimerRef.current !== null) {
      window.clearTimeout(recentSaveTimerRef.current);
      recentSaveTimerRef.current = null;
    }
    if (!storyId || !activeFile?.id) {
      setRecentPage(null);
      setLineBookmark(null);
      pendingJumpRef.current = null;
      return;
    }
    const saved = getStoryFileProgress(storyId, activeFile.id);
    setRecentPage(saved?.recentPage ?? null);
    setLineBookmark(saved?.lineBookmark ?? null);
    if (saved?.lineBookmark) {
      pendingJumpRef.current = {
        page: saved.lineBookmark.page,
        yRatio: saved.lineBookmark.yRatio,
      };
    } else if (saved?.recentPage && saved.recentPage > 1) {
      pendingJumpRef.current = { page: saved.recentPage };
    } else {
      pendingJumpRef.current = null;
    }
  }, [storyId, activeFile?.id]);

  // Persist immediately on sudden close, tab switch, refresh, or unmount
  useEffect(() => {
    const saveNow = () => {
      const sid = storyIdRef.current;
      const fid = activeFileIdRef.current;
      if (!sid || !fid || !readyForAutoSaveRef.current || pageCountRef.current <= 0) return;
      if (recentClearedRef.current) return;
      const pg = Math.max(1, Math.min(pageCountRef.current, currentPageRef.current));
      saveStoryRecentPage(sid, fid, pg);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saveNow();
    };
    window.addEventListener("pagehide", saveNow);
    window.addEventListener("beforeunload", saveNow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", saveNow);
      window.removeEventListener("beforeunload", saveNow);
      document.removeEventListener("visibilitychange", onVisibility);
      saveNow();
    };
  }, []);

  // Keep input draft synced when scrolling
  useEffect(() => {
    if (!isEditingPageInput) {
      setPageInputDraft(String(currentPage));
    }
  }, [currentPage, isEditingPageInput]);

  // Debounce canvas re-render zoom so clicking +/- feels instant
  useEffect(() => {
    if (zoomTimerRef.current) window.clearTimeout(zoomTimerRef.current);
    zoomTimerRef.current = window.setTimeout(() => {
      setRenderZoom(zoom);
    }, 110);
    return () => {
      if (zoomTimerRef.current) window.clearTimeout(zoomTimerRef.current);
    };
  }, [zoom]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (markLineMode) {
          setMarkLineMode(false);
        } else {
          handleClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleClose, markLineMode]);

  // Track viewport heights cleanly
  useEffect(() => {
    const measure = () => {
      if (scrollRootRef.current) setViewportH(scrollRootRef.current.clientHeight || 800);
      if (thumbScrollRef.current) setThumbViewportH(thumbScrollRef.current.clientHeight || 600);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [sidebarOpen, sidebarTab]);

  // Load PDF document once per selected file with lightweight options for 1000+ page PDFs
  useEffect(() => {
    if (!activeFile) return;
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    mainLimiterRef.current.clear();
    thumbLimiterRef.current.clear();
    thumbCacheRef.current.clear();
    sizeOverridesRef.current.clear();
    setSizeOverrides({});

    const load = async () => {
      setLoadingDoc(true);
      setLoadError(null);
      setPdfDoc(null);
      setPageCount(0);
      setCurrentPage(1);
      setScrollTop(0);
      setThumbScrollTop(0);
      if (scrollRootRef.current) scrollRootRef.current.scrollTop = 0;
      if (thumbScrollRef.current) thumbScrollRef.current.scrollTop = 0;

      try {
        // Clone buffer once so PDF.js worker transfer never detaches stored ArrayBuffer
        const safeBytes = new Uint8Array(activeFile.data.slice(0));
        loadingTask = pdfjsLib.getDocument({
          data: safeBytes,
          disableAutoFetch: true,
          disableStream: false,
          enableXfa: false,
          useSystemFonts: true,
        });
        const loadedDoc = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }
        const firstPage = await loadedDoc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        if (!cancelled) {
          setDefaultSize({
            width: Math.max(120, vp.width || 595),
            height: Math.max(120, vp.height || 842),
          });
          setPageCount(loadedDoc.numPages);
          setPdfDoc(loadedDoc);
          if (scrollRootRef.current) {
            setViewportH(scrollRootRef.current.clientHeight || 800);
          }
        }
      } catch {
        if (!cancelled) {
          setLoadError("Could not preview this PDF file. It may be corrupted or encrypted.");
        }
      } finally {
        if (!cancelled) setLoadingDoc(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
      mainLimiterRef.current.clear();
      thumbLimiterRef.current.clear();
      thumbCacheRef.current.clear();
      if (loadingTask) void loadingTask.destroy();
    };
  }, [activeFile]);

  const handleMeasurePage = useCallback(
    (pageNumber: number, size: PageSizeMeta) => {
      const prev = sizeOverridesRef.current.get(pageNumber);
      const dw = Math.abs(size.width - defaultSize.width);
      const dh = Math.abs(size.height - defaultSize.height);
      if (dw < 2 && dh < 2) return;
      if (prev && Math.abs(prev.width - size.width) < 2 && Math.abs(prev.height - size.height) < 2) {
        return;
      }
      sizeOverridesRef.current.set(pageNumber, size);
      setSizeOverrides((cur) => ({ ...cur, [pageNumber]: size }));
    },
    [defaultSize.width, defaultSize.height],
  );

  // Compute fast O(1)/O(N-sparse) vertical layout with safe CSS height compression only above 12M px
  const layout = useMemo(() => {
    const baseW = Math.round(defaultSize.width * zoom);
    const baseH = Math.round(defaultSize.height * zoom);
    const hasOverrides = Object.keys(sizeOverrides).length > 0;

    const rawStride = baseH + PAGE_GAP;
    const rawTotal = pageCount > 0 ? pageCount * rawStride - PAGE_GAP + PADDING_Y * 2 : 0;
    const compression = rawTotal > MAX_CSS_HEIGHT ? MAX_CSS_HEIGHT / rawTotal : 1;

    if (!hasOverrides) {
      const stride = rawStride * compression;
      const totalHeight = Math.max(0, Math.min(MAX_CSS_HEIGHT, rawTotal));
      return {
        uniform: true,
        stride,
        baseW,
        baseH,
        compression,
        totalHeight,
        offsets: null as Float64Array | null,
      };
    }

    const offsets = new Float64Array(pageCount + 1);
    let y = PADDING_Y;
    for (let p = 1; p <= pageCount; p += 1) {
      offsets[p - 1] = y;
      const override = sizeOverrides[p];
      const h = override ? Math.round(override.height * zoom) : baseH;
      y += h + PAGE_GAP;
    }
    offsets[pageCount] = Math.max(PADDING_Y, y - PAGE_GAP + PADDING_Y);
    return {
      uniform: false,
      stride: rawStride,
      baseW,
      baseH,
      compression,
      totalHeight: offsets[pageCount],
      offsets,
    };
  }, [defaultSize.width, defaultSize.height, zoom, pageCount, sizeOverrides]);

  const getPageTop = useCallback(
    (pageNum: number) => {
      if (layout.uniform || !layout.offsets) {
        return PADDING_Y * layout.compression + (pageNum - 1) * layout.stride;
      }
      return layout.offsets[pageNum - 1];
    },
    [layout],
  );

  const findPageAtY = useCallback(
    (y: number): number => {
      if (pageCount <= 1) return 1;
      if (layout.uniform || !layout.offsets) {
        const idx = Math.floor(Math.max(0, y - PADDING_Y * layout.compression) / layout.stride) + 1;
        return Math.max(1, Math.min(pageCount, idx));
      }
      // Binary search for variable-size PDFs
      let lo = 0;
      let hi = pageCount - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (layout.offsets[mid] <= y) lo = mid;
        else hi = mid - 1;
      }
      return lo + 1;
    },
    [layout, pageCount],
  );

  // Visible main page window (ONLY 3–5 DOM nodes mounted even for 5,000+ pages!)
  const visiblePages = useMemo(() => {
    if (!pdfDoc || pageCount === 0) return [];
    const start = Math.max(1, findPageAtY(scrollTop) - MAIN_OVERSCAN);
    const end = Math.min(pageCount, findPageAtY(scrollTop + viewportH) + MAIN_OVERSCAN);
    const list: Array<{ pageNum: number; topPx: number; widthPx: number; heightPx: number }> = [];
    for (let p = start; p <= end; p += 1) {
      const ov = sizeOverrides[p];
      list.push({
        pageNum: p,
        topPx: Math.round(getPageTop(p)),
        widthPx: ov ? Math.round(ov.width * zoom) : layout.baseW,
        heightPx: ov ? Math.round(ov.height * zoom) : layout.baseH,
      });
    }
    return list;
  }, [pdfDoc, pageCount, scrollTop, viewportH, findPageAtY, getPageTop, layout.baseW, layout.baseH, sizeOverrides, zoom]);

  // Visible sidebar thumbnails (ONLY ~10–16 DOM nodes mounted even for 5,000+ pages!)
  const visibleThumbs = useMemo(() => {
    if (!pdfDoc || pageCount === 0 || !sidebarOpen || (files.length > 1 && sidebarTab !== "pages")) {
      return [];
    }
    const start = Math.max(1, Math.floor(thumbScrollTop / THUMB_SLOT_HEIGHT) + 1 - THUMB_OVERSCAN);
    const end = Math.min(
      pageCount,
      Math.ceil((thumbScrollTop + thumbViewportH) / THUMB_SLOT_HEIGHT) + THUMB_OVERSCAN,
    );
    const items: Array<{ pageNum: number; topPx: number }> = [];
    for (let p = start; p <= end; p += 1) {
      items.push({ pageNum: p, topPx: (p - 1) * THUMB_SLOT_HEIGHT + 8 });
    }
    return items;
  }, [pdfDoc, pageCount, sidebarOpen, files.length, sidebarTab, thumbScrollTop, thumbViewportH]);

  const handleMainScroll = useCallback(() => {
    const scroller = scrollRootRef.current;
    if (!scroller) return;

    if (mainScrollRafRef.current !== null) return;
    mainScrollRafRef.current = window.requestAnimationFrame(() => {
      mainScrollRafRef.current = null;
      const top = scroller.scrollTop;
      const delta = Math.abs(top - lastScrollTopRef.current);
      lastScrollTopRef.current = top;
      const vh = scroller.clientHeight || 800;
      setScrollTop(top);
      setViewportH((prev) => (prev === vh ? prev : vh));

      const midPage = findPageAtY(top + vh * 0.35);
      setCurrentPage((prev) => (prev === midPage ? prev : midPage));

      // Pause heavy canvas draws only while flinging huge distances (e.g., scrollbar drag across 500 pages)
      if (delta > 2600) {
        setIsRapidScrolling(true);
        if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = window.setTimeout(() => {
          setIsRapidScrolling(false);
        }, 120);
      } else if (isRapidScrolling) {
        if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = window.setTimeout(() => {
          setIsRapidScrolling(false);
        }, 90);
      }
    });
  }, [findPageAtY, isRapidScrolling]);

  const handleThumbScroll = useCallback(() => {
    const scroller = thumbScrollRef.current;
    if (!scroller) return;
    if (thumbScrollRafRef.current !== null) return;
    thumbScrollRafRef.current = window.requestAnimationFrame(() => {
      thumbScrollRafRef.current = null;
      setThumbScrollTop(scroller.scrollTop);
      setThumbViewportH(scroller.clientHeight || 600);
    });
  }, []);

  // Perform one-shot initial jump to saved red line bookmark or blue recent page
  useEffect(() => {
    if (!pdfDoc || pageCount <= 0) return;
    const target = pendingJumpRef.current;
    if (!target) {
      readyForAutoSaveRef.current = true;
      return;
    }
    pendingJumpRef.current = null;
    const clampedPage = Math.max(1, Math.min(pageCount, Math.round(target.page)));
    const pageH = sizeOverrides[clampedPage]
      ? Math.round(sizeOverrides[clampedPage].height * zoom)
      : layout.baseH;
    const extraOffset =
      target.yRatio !== undefined
        ? Math.max(0, Math.round(pageH * target.yRatio - viewportH * 0.3))
        : -16;
    const targetTop = Math.max(0, getPageTop(clampedPage) + extraOffset);

    window.requestAnimationFrame(() => {
      const scroller = scrollRootRef.current;
      if (scroller) {
        lastScrollTopRef.current = targetTop;
        scroller.scrollTop = targetTop;
        setScrollTop(targetTop);
      }
      setCurrentPage(clampedPage);
      setPageInputDraft(String(clampedPage));
      currentPageRef.current = clampedPage;
      // Keep target thumbnail visible if Pages tab is active
      const thumbEl = thumbScrollRef.current;
      if (thumbEl && sidebarOpen && (files.length === 1 || sidebarTab === "pages")) {
        const thumbTop = (clampedPage - 1) * THUMB_SLOT_HEIGHT;
        const next = Math.max(0, thumbTop - thumbEl.clientHeight / 2 + THUMB_SLOT_HEIGHT / 2);
        thumbEl.scrollTop = next;
        setThumbScrollTop(next);
      }
      readyForAutoSaveRef.current = true;
    });
  }, [pdfDoc, pageCount, getPageTop, layout.baseH, sizeOverrides, zoom, viewportH, sidebarOpen, files.length, sidebarTab]);

  // Debounced auto-save whenever current page changes after initial load
  useEffect(() => {
    if (!storyId || !activeFile?.id || !readyForAutoSaveRef.current || pageCount <= 0) return;
    if (recentClearedRef.current) {
      if (clearedOnPageRef.current !== null && currentPage !== clearedOnPageRef.current) {
        recentClearedRef.current = false;
        clearedOnPageRef.current = null;
      } else {
        return;
      }
    }
    if (recentSaveTimerRef.current !== null) {
      window.clearTimeout(recentSaveTimerRef.current);
    }
    recentSaveTimerRef.current = window.setTimeout(() => {
      recentSaveTimerRef.current = null;
      flushRecentSave();
    }, 220);
  }, [currentPage, storyId, activeFile?.id, pageCount, flushRecentSave]);

  useEffect(() => {
    return () => {
      if (mainScrollRafRef.current !== null) window.cancelAnimationFrame(mainScrollRafRef.current);
      if (thumbScrollRafRef.current !== null) window.cancelAnimationFrame(thumbScrollRafRef.current);
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
      if (zoomTimerRef.current !== null) window.clearTimeout(zoomTimerRef.current);
      if (recentSaveTimerRef.current !== null) window.clearTimeout(recentSaveTimerRef.current);
    };
  }, []);

  const jumpToPage = useCallback(
    (pageNum: number) => {
      const clamped = Math.max(1, Math.min(pageCount || 1, Math.round(pageNum)));
      setCurrentPage(clamped);
      setPageInputDraft(String(clamped));
      const scroller = scrollRootRef.current;
      if (scroller) {
        const targetTop = Math.max(0, getPageTop(clamped) - 16);
        lastScrollTopRef.current = targetTop;
        scroller.scrollTop = targetTop;
        setScrollTop(targetTop);
        setIsRapidScrolling(false);
      }
      // Keep active thumbnail visible in sidebar
      const thumbEl = thumbScrollRef.current;
      if (thumbEl && sidebarOpen && (files.length === 1 || sidebarTab === "pages")) {
        const thumbTop = (clamped - 1) * THUMB_SLOT_HEIGHT;
        const viewTop = thumbEl.scrollTop;
        const viewBot = viewTop + thumbEl.clientHeight;
        if (thumbTop < viewTop || thumbTop + THUMB_SLOT_HEIGHT > viewBot) {
          const next = Math.max(0, thumbTop - thumbEl.clientHeight / 2 + THUMB_SLOT_HEIGHT / 2);
          thumbEl.scrollTop = next;
          setThumbScrollTop(next);
        }
      }
    },
    [pageCount, getPageTop, sidebarOpen, files.length, sidebarTab],
  );

  const commitPageInput = () => {
    setIsEditingPageInput(false);
    const parsed = parseInt(pageInputDraft.trim(), 10);
    if (Number.isFinite(parsed)) {
      jumpToPage(parsed);
    } else {
      setPageInputDraft(String(currentPage));
    }
  };

  const handleSelectFile = (entry: StoryPdfEntry) => {
    if (entry.id === activeFile?.id) return;
    if (recentSaveTimerRef.current !== null) {
      window.clearTimeout(recentSaveTimerRef.current);
      recentSaveTimerRef.current = null;
    }
    flushRecentSave();
    setSelectedId(entry.id);
  };

  const renderReady = !isRapidScrolling && Math.abs(renderZoom - zoom) < 0.001;

  return (
    <div
      className={`${
        isModalOverlay ? "fixed inset-0 z-[90]" : "fixed inset-0 z-50"
      } flex flex-col bg-[#ECECEF] dark:bg-[#141418] text-zinc-950 dark:text-white`}
      dir="ltr"
    >
      {/* Top Minimal Read-Only Bar */}
      <header className="shrink-0 h-14 px-3 sm:px-4 bg-white dark:bg-[#1A1B20] border-b border-zinc-200 dark:border-[#2A2B32] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleClose}
            className="h-9 px-3 rounded-full flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#2A2B33] transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
            aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#2A2B33] transition-colors shrink-0"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeftOpen className="w-4 h-4" />
            )}
          </button>

          <div className="min-w-0 flex items-center gap-2 ps-1">
            <PdfFileIcon size="sm" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                {activeFile ? activeFile.name : title}
              </div>
              {files.length > 1 && (
                <div className="text-[11px] text-zinc-500 truncate">
                  {title} · {activeIndex + 1} / {files.length}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Center/Right Controls: Direct Page Jump, Zoom, Download */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {pageCount > 0 && (
            <div className="flex items-center gap-1 px-2 h-8 rounded-full bg-zinc-100 dark:bg-[#26272B] text-xs font-mono-tabular text-zinc-700 dark:text-zinc-200">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => jumpToPage(currentPage - 1)}
                className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-[#34353C] disabled:opacity-35"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <input
                type="text"
                inputMode="numeric"
                value={pageInputDraft}
                aria-label="Go to page"
                onFocus={(e) => {
                  setIsEditingPageInput(true);
                  e.currentTarget.select();
                }}
                onChange={(e) => setPageInputDraft(e.target.value.replace(/[^\d]/g, ""))}
                onBlur={commitPageInput}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  } else if (e.key === "Escape") {
                    setIsEditingPageInput(false);
                    setPageInputDraft(String(currentPage));
                    e.currentTarget.blur();
                  }
                }}
                className="w-11 h-6 rounded bg-white dark:bg-[#1A1B20] border border-zinc-200 dark:border-[#3A3B43] text-center text-[11px] font-mono-tabular text-zinc-950 dark:text-white focus:outline-none focus:ring-1 focus:ring-zinc-400"
              />
              <span className="text-[11px] text-zinc-500 pe-0.5 whitespace-nowrap">
                / {pageCount}
              </span>
              <button
                type="button"
                disabled={currentPage >= pageCount}
                onClick={() => jumpToPage(currentPage + 1)}
                className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-[#34353C] disabled:opacity-35"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {storyId && pageCount > 0 && (
            <button
              type="button"
              onClick={() => setMarkLineMode((v) => !v)}
              aria-label={markLineMode ? "Cancel line bookmark" : "Mark a line with red bookmark"}
              title={markLineMode ? "Click any line (Esc to cancel)" : "Mark a line"}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                markLineMode
                  ? "bg-red-500 text-white shadow-sm"
                  : "bg-zinc-100 dark:bg-[#26272B] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-[#34353C]"
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" fill={lineBookmark ? "currentColor" : "none"} />
            </button>
          )}

          <div className="hidden sm:flex items-center gap-0.5 px-1 h-8 rounded-full bg-zinc-100 dark:bg-[#26272B]">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
              aria-label="Zoom out"
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-[#34353C]"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono-tabular w-10 text-center text-zinc-700 dark:text-zinc-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.15).toFixed(2)))}
              aria-label="Zoom in"
              className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-[#34353C]"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {onDownloadZip && (
            <button
              type="button"
              disabled={downloading}
              onClick={onDownloadZip}
              className="h-8 px-3 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">Download</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Body: Virtualized Side Panel + Virtualized Canvas Area */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {sidebarOpen && (
          <aside className="w-56 sm:w-64 shrink-0 bg-white dark:bg-[#18191E] border-r border-zinc-200 dark:border-[#2A2B32] flex flex-col min-h-0">
            {files.length > 1 && (
              <div className="shrink-0 p-2 border-b border-zinc-200 dark:border-[#2A2B32] grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => setSidebarTab("files")}
                  className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                    sidebarTab === "files"
                      ? "bg-zinc-200 dark:bg-[#2A2B33] text-zinc-950 dark:text-white"
                      : "text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
                  }`}
                >
                  Files ({files.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab("pages")}
                  className={`h-8 rounded-lg text-xs font-semibold transition-colors ${
                    sidebarTab === "pages"
                      ? "bg-zinc-200 dark:bg-[#2A2B33] text-zinc-950 dark:text-white"
                      : "text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
                  }`}
                >
                  Pages ({pageCount})
                </button>
              </div>
            )}

            {files.length === 1 && (
              <div className="shrink-0 px-3 py-2.5 border-b border-zinc-200 dark:border-[#2A2B32] flex items-center justify-between text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                <span>Pages</span>
                <span className="font-mono-tabular text-zinc-500">{pageCount}</span>
              </div>
            )}

            <div
              ref={thumbScrollRef}
              onScroll={handleThumbScroll}
              className="flex-1 min-h-0 overflow-y-auto sidebar-scroll relative"
            >
              {sidebarTab === "files" && files.length > 1 ? (
                <div className="p-2 space-y-1">
                  {files.map((entry) => {
                    const active = entry.id === activeFile?.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleSelectFile(entry)}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors ${
                          active
                            ? "bg-zinc-200 dark:bg-[#2A2B33] text-zinc-950 dark:text-white"
                            : "hover:bg-zinc-100 dark:hover:bg-[#23242A] text-zinc-700 dark:text-zinc-300"
                        }`}
                      >
                        <FileText className="w-4 h-4 shrink-0 text-zinc-500" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium truncate">{entry.name}</div>
                          <div className="text-[10px] font-mono-tabular text-zinc-500">
                            {formatFileSize(entry.size)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : pdfDoc && pageCount > 0 ? (
                <div
                  style={{
                    position: "relative",
                    height: `${pageCount * THUMB_SLOT_HEIGHT + 16}px`,
                    width: "100%",
                  }}
                >
                  {visibleThumbs.map((item) => (
                    <VirtualPdfThumb
                      key={item.pageNum}
                      pdfDoc={pdfDoc}
                      docKey={activeFile?.id || "doc"}
                      pageNumber={item.pageNum}
                      topPx={item.topPx}
                      active={item.pageNum === currentPage}
                      isRecent={Boolean(storyId && recentPage === item.pageNum)}
                      hasLineBookmark={Boolean(storyId && lineBookmark?.page === item.pageNum)}
                      thumbCache={thumbCacheRef.current}
                      thumbLimiter={thumbLimiterRef.current}
                      onClick={jumpToPage}
                      onClearRecent={handleClearRecentMarker}
                    />
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-zinc-500">
                  {loadingDoc ? "Loading pages..." : "No pages"}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Virtualized Scrollable Read-Only PDF Pages */}
        <div
          ref={scrollRootRef}
          onScroll={handleMainScroll}
          className="relative flex-1 min-w-0 overflow-auto sidebar-scroll px-4 sm:px-8"
        >
          {loadingDoc ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center gap-3 text-zinc-500">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="text-xs font-medium">Opening PDF...</span>
            </div>
          ) : loadError ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center gap-2 text-center px-4">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">{loadError}</p>
            </div>
          ) : pdfDoc && pageCount > 0 ? (
            <div
              style={{
                position: "relative",
                height: `${Math.round(layout.totalHeight)}px`,
                minWidth: `${layout.baseW + 32}px`,
                margin: "0 auto",
              }}
            >
              {visiblePages.map((p) => (
                <VirtualPdfPage
                  key={`${activeFile?.id}_${p.pageNum}`}
                  pdfDoc={pdfDoc}
                  pageNumber={p.pageNum}
                  topPx={p.topPx}
                  widthPx={p.widthPx}
                  heightPx={p.heightPx}
                  zoom={renderZoom}
                  renderReady={renderReady}
                  limiter={mainLimiterRef.current}
                  markLineMode={markLineMode}
                  lineBookmarkYRatio={
                    lineBookmark && lineBookmark.page === p.pageNum ? lineBookmark.yRatio : null
                  }
                  onMeasure={handleMeasurePage}
                  onPlaceLineBookmark={handlePlaceLineBookmark}
                  onClearLineBookmark={handleClearLineBookmark}
                />
              ))}
            </div>
          ) : null}

          {/* Floating Page Counter Badge */}
          {pageCount > 0 && (
            <div className="fixed bottom-5 right-5 z-20 px-3 py-1.5 rounded-full bg-zinc-950/85 dark:bg-white/90 text-white dark:text-black text-[11px] font-mono-tabular font-semibold shadow-lg pointer-events-none">
              {currentPage} of {pageCount}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
