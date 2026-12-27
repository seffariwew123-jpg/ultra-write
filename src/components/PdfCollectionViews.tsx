import { useMemo, useState } from "react";
import {
  Copy,
  Download,
  ExternalLink,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { UiStrings } from "../i18n/languages";
import { formatRelativeDate, getDaysLeftInTrash } from "../services/storageService";
import { PdfDocument, SortMode, ViewLayout } from "../types";
import { PdfFileIcon } from "./PdfFileIcon";
import { SortDropdown } from "./SortDropdown";
import { VisibilityBadge } from "./VisibilityBadge";

function filterAndSortPdfs(
  items: PdfDocument[],
  search: string,
  sortMode: SortMode,
): PdfDocument[] {
  const q = search.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.ownerUsername.toLowerCase().includes(q) ||
          p.ownerName.toLowerCase().includes(q),
      )
    : items;

  return [...filtered].sort((a, b) => {
    if (sortMode === "alpha_asc") return a.title.localeCompare(b.title);
    if (sortMode === "alpha_desc") return b.title.localeCompare(a.title);
    return (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0);
  });
}

function CollectionToolbar({
  viewLayout,
  onViewLayoutChange,
  sortMode,
  onSortModeChange,
  strings,
}: {
  viewLayout: ViewLayout;
  onViewLayoutChange: (v: ViewLayout) => void;
  sortMode: SortMode;
  onSortModeChange: (v: SortMode) => void;
  strings: UiStrings;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {/* Grid / List toggle + Sort dropdown */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          className="inline-flex items-center p-1 rounded-full bg-white dark:bg-[#26272B] border border-zinc-200 dark:border-[#34353B]"
          role="group"
          aria-label="View layout"
        >
          <button
            type="button"
            onClick={() => onViewLayoutChange("grid")}
            title={strings.gridView}
            aria-label={strings.gridView}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
              viewLayout === "grid"
                ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                : "text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onViewLayoutChange("list")}
            title={strings.listView}
            aria-label={strings.listView}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
              viewLayout === "list"
                ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                : "text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
            }`}
          >
            <List className="w-4 h-4" />
          </button>
        </div>

        <SortDropdown
          value={sortMode}
          onChange={onSortModeChange}
          strings={strings}
          ariaLabel="Sort PDFs"
        />
      </div>
    </div>
  );
}

function PdfGridCard({
  pdf,
  isOwner,
  strings,
  downloadingId,
  onOpen,
  onDownload,
  onDuplicate,
  onTrash,
}: {
  pdf: PdfDocument;
  isOwner: boolean;
  strings: UiStrings;
  downloadingId: string | null;
  onOpen: () => void;
  onDownload: () => void;
  onDuplicate?: () => void;
  onTrash?: () => void;
}) {
  return (
    <div className="group bg-white dark:bg-[#26272B] border border-zinc-200/80 dark:border-[#34353B] rounded-2xl p-4 flex flex-col gap-3 hover:border-zinc-400 dark:hover:border-zinc-500 transition-colors">
      <button
        type="button"
        onClick={onOpen}
        className="flex items-start gap-3.5 text-start w-full min-w-0"
      >
        <PdfFileIcon size="md" />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
            {pdf.title}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
            <span>{formatRelativeDate(pdf.lastOpenedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {pdf.tabCount || 1} {strings.tabs}
            </span>
          </div>
          <div className="pt-0.5 flex items-center justify-between gap-2">
            <VisibilityBadge visibility={pdf.visibility} />
            {!isOwner && (
              <span className="text-[11px] text-zinc-500 truncate">@{pdf.ownerUsername}</span>
            )}
          </div>
        </div>
      </button>

      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-zinc-100 dark:border-[#34353B]">
        <button
          type="button"
          onClick={onOpen}
          className="h-8 px-3 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-[#18181B] text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-[#323339] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>{strings.open}</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={downloadingId === pdf.id}
            onClick={onDownload}
            title={strings.download}
            aria-label={strings.download}
            className="h-8 px-2.5 rounded-full text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#18181B] hover:text-zinc-950 dark:hover:text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            {downloadingId === pdf.id ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">PDF</span>
          </button>

          {isOwner && onDuplicate && (
            <button
              type="button"
              onClick={onDuplicate}
              title={strings.duplicate}
              aria-label={strings.duplicate}
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-[#18181B] hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          )}

          {isOwner && onTrash && (
            <button
              type="button"
              onClick={onTrash}
              title={strings.moveToTrash}
              aria-label={strings.moveToTrash}
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function PdfListRow({
  pdf,
  isOwner,
  strings,
  downloadingId,
  onOpen,
  onDownload,
  onDuplicate,
  onTrash,
}: {
  pdf: PdfDocument;
  isOwner: boolean;
  strings: UiStrings;
  downloadingId: string | null;
  onOpen: () => void;
  onDownload: () => void;
  onDuplicate?: () => void;
  onTrash?: () => void;
}) {
  return (
    <div className="bg-white dark:bg-[#26272B] border border-zinc-200/80 dark:border-[#34353B] rounded-xl px-3.5 py-2.5 flex items-center gap-3 hover:border-zinc-400 dark:hover:border-zinc-500 transition-colors">
      <button
        type="button"
        onClick={onOpen}
        className="flex-1 min-w-0 flex items-center gap-3 text-start"
      >
        <PdfFileIcon size="sm" />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
            {pdf.title}
          </div>
          <div className="text-[11px] text-zinc-500 flex items-center gap-2 font-mono-tabular">
            <span>{formatRelativeDate(pdf.lastOpenedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>{pdf.wordCount || 0} {strings.words}</span>
            {!isOwner && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">@{pdf.ownerUsername}</span>
              </>
            )}
          </div>
        </div>
      </button>

      <VisibilityBadge visibility={pdf.visibility} className="hidden sm:inline-flex" />

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={downloadingId === pdf.id}
          onClick={onDownload}
          className="h-8 px-3 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-[#18181B] text-zinc-900 dark:text-white hover:bg-zinc-200 dark:hover:bg-[#323339] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          {downloadingId === pdf.id ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span className="hidden md:inline">{strings.download}</span>
        </button>

        {isOwner && onDuplicate && (
          <button
            type="button"
            onClick={onDuplicate}
            title={strings.duplicate}
            aria-label={strings.duplicate}
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-[#18181B] hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
        )}

        {isOwner && onTrash && (
          <button
            type="button"
            onClick={onTrash}
            title={strings.moveToTrash}
            aria-label={strings.moveToTrash}
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

// ---------- HOME VIEW ----------
export function HomeView({
  pdfs,
  loading,
  searchQuery = "",
  strings,
  downloadingId,
  onOpenCreate,
  onOpenImport,
  onOpenPdf,
  onDownloadPdf,
  onDuplicatePdf,
  onMoveToTrash,
}: {
  pdfs: PdfDocument[];
  loading: boolean;
  searchQuery?: string;
  strings: UiStrings;
  downloadingId: string | null;
  onOpenCreate: () => void;
  onOpenImport: () => void;
  onOpenPdf: (pdf: PdfDocument) => void;
  onDownloadPdf: (pdf: PdfDocument) => void;
  onDuplicatePdf: (pdf: PdfDocument) => void;
  onMoveToTrash: (pdf: PdfDocument) => void;
}) {
  const [viewLayout, setViewLayout] = useState<ViewLayout>("grid");
  const [sortMode, setSortMode] = useState<SortMode>("last_opened");
  const search = searchQuery;

  const active = useMemo(
    () => filterAndSortPdfs(pdfs.filter((p) => !p.isTrashed), search, sortMode),
    [pdfs, search, sortMode],
  );

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 space-y-6 animate-view-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
            {strings.home}
          </h1>
          <p className="text-xs text-zinc-500 mt-1 font-mono-tabular">
            {pdfs.filter((p) => !p.isTrashed).length} PDFs
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenImport}
            className="h-10 px-4 rounded-full bg-white dark:bg-[#26272B] border border-zinc-200 dark:border-[#34353B] text-zinc-950 dark:text-white text-sm font-semibold hover:bg-zinc-100 dark:hover:bg-[#323339] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4" />
            <span>Import</span>
          </button>

          <button
            type="button"
            onClick={onOpenCreate}
            className="h-10 px-5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-sm font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{strings.newBtn}</span>
          </button>
        </div>
      </div>

      <CollectionToolbar
        viewLayout={viewLayout}
        onViewLayoutChange={setViewLayout}
        sortMode={sortMode}
        onSortModeChange={setSortMode}
        strings={strings}
      />

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-zinc-200/70 dark:bg-[#26272B] animate-pulse" />
          ))}
        </div>
      ) : active.length === 0 ? (
        <div className="bg-white dark:bg-[#26272B] rounded-2xl p-10 text-center space-y-4">
          <div className="flex justify-center">
            <PdfFileIcon size="lg" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
              {search ? "No matching PDFs" : "Create your first PDF"}
            </h2>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto">
              {search
                ? "Try another search term or clear your filter."
                : "Write stories, organize chapters into nested tabs, and export clean PDFs anytime."}
            </p>
          </div>
          {!search && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onOpenImport}
                className="h-10 px-5 rounded-full bg-white dark:bg-[#1C1D22] border border-zinc-200 dark:border-[#34353B] text-zinc-950 dark:text-white text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-[#2F3036] inline-flex items-center gap-2"
              >
                <Upload className="w-4 h-4" />
                <span>Import PDF</span>
              </button>
              <button
                type="button"
                onClick={onOpenCreate}
                className="h-10 px-6 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>{strings.newBtn}</span>
              </button>
            </div>
          )}
        </div>
      ) : viewLayout === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {active.map((pdf) => (
            <PdfGridCard
              key={pdf.id}
              pdf={pdf}
              isOwner
              strings={strings}
              downloadingId={downloadingId}
              onOpen={() => onOpenPdf(pdf)}
              onDownload={() => onDownloadPdf(pdf)}
              onDuplicate={() => onDuplicatePdf(pdf)}
              onTrash={() => onMoveToTrash(pdf)}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {active.map((pdf) => (
            <PdfListRow
              key={pdf.id}
              pdf={pdf}
              isOwner
              strings={strings}
              downloadingId={downloadingId}
              onOpen={() => onOpenPdf(pdf)}
              onDownload={() => onDownloadPdf(pdf)}
              onDuplicate={() => onDuplicatePdf(pdf)}
              onTrash={() => onMoveToTrash(pdf)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- PDF LIBRARY VIEW ----------
export function PdfLibraryView({
  currentUid,
  publicPdfs,
  selectedPdfs,
  loading,
  searchQuery = "",
  strings,
  downloadingId,
  onOpenPdf,
  onDownloadPdf,
}: {
  currentUid: string;
  publicPdfs: PdfDocument[];
  selectedPdfs: PdfDocument[];
  loading: boolean;
  searchQuery?: string;
  strings: UiStrings;
  downloadingId: string | null;
  onOpenPdf: (pdf: PdfDocument) => void;
  onDownloadPdf: (pdf: PdfDocument) => void;
}) {
  const [viewLayout, setViewLayout] = useState<ViewLayout>("grid");
  const [sortMode, setSortMode] = useState<SortMode>("last_opened");
  const [filter, setFilter] = useState<"all" | "public" | "selected">("all");
  const search = searchQuery;

  const combined = useMemo(() => {
    const byId = new Map<string, PdfDocument>();
    if (filter !== "selected") {
      for (const p of publicPdfs) if (!p.isTrashed) byId.set(p.id, p);
    }
    if (filter !== "public") {
      for (const p of selectedPdfs) if (!p.isTrashed) byId.set(p.id, p);
    }
    return filterAndSortPdfs(Array.from(byId.values()), search, sortMode);
  }, [publicPdfs, selectedPdfs, filter, search, sortMode]);

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 space-y-6 animate-view-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
            {strings.pdfLibrary}
          </h1>
          <p className="text-xs text-zinc-500 mt-1">
            Public PDFs and Selected PDFs shared with you.
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-full bg-white dark:bg-[#26272B] border border-zinc-200 dark:border-[#34353B]">
          {(["all", "public", "selected"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                filter === tab
                  ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                  : "text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
              }`}
            >
              {tab === "all"
                ? strings.all
                : tab === "public"
                  ? strings.visPublic
                  : strings.visSelected}
            </button>
          ))}
        </div>
      </div>

      <CollectionToolbar
        viewLayout={viewLayout}
        onViewLayoutChange={setViewLayout}
        sortMode={sortMode}
        onSortModeChange={setSortMode}
        strings={strings}
      />

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-zinc-200/70 dark:bg-[#26272B] animate-pulse" />
          ))}
        </div>
      ) : combined.length === 0 ? (
        <div className="bg-white dark:bg-[#26272B] rounded-2xl p-10 text-center space-y-3">
          <div className="flex justify-center">
            <PdfFileIcon size="lg" />
          </div>
          <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
            No shared PDFs yet
          </h2>
          <p className="text-xs text-zinc-500">
            PDFs marked Public or shared with your username appear here to read and download.
          </p>
        </div>
      ) : viewLayout === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {combined.map((pdf) => (
            <PdfGridCard
              key={pdf.id}
              pdf={pdf}
              isOwner={pdf.ownerId === currentUid}
              strings={strings}
              downloadingId={downloadingId}
              onOpen={() => onOpenPdf(pdf)}
              onDownload={() => onDownloadPdf(pdf)}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {combined.map((pdf) => (
            <PdfListRow
              key={pdf.id}
              pdf={pdf}
              isOwner={pdf.ownerId === currentUid}
              strings={strings}
              downloadingId={downloadingId}
              onOpen={() => onOpenPdf(pdf)}
              onDownload={() => onDownloadPdf(pdf)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- MY STUDIO VIEW ----------
export function MyStudioView({
  pdfs,
  searchQuery = "",
  strings,
  downloadingId,
  onOpenCreate,
  onOpenPdf,
  onDownloadPdf,
  onDuplicatePdf,
  onMoveToTrash,
  onRestorePdf,
}: {
  pdfs: PdfDocument[];
  searchQuery?: string;
  strings: UiStrings;
  downloadingId: string | null;
  onOpenCreate: () => void;
  onOpenPdf: (pdf: PdfDocument) => void;
  onDownloadPdf: (pdf: PdfDocument) => void;
  onDuplicatePdf: (pdf: PdfDocument) => void;
  onMoveToTrash: (pdf: PdfDocument) => void;
  onRestorePdf: (pdf: PdfDocument) => void;
}) {
  const [viewLayout, setViewLayout] = useState<ViewLayout>("list");
  const [sortMode, setSortMode] = useState<SortMode>("last_opened");
  const [filter, setFilter] = useState<"all" | "private" | "public" | "selected" | "trash">("all");
  const search = searchQuery;

  const stats = useMemo(() => {
    const active = pdfs.filter((p) => !p.isTrashed);
    return {
      total: active.length,
      privateCount: active.filter((p) => p.visibility === "private").length,
      publicCount: active.filter((p) => p.visibility === "public").length,
      selectedCount: active.filter((p) => p.visibility === "selected").length,
      trashedCount: pdfs.filter((p) => p.isTrashed).length,
      totalWords: active.reduce((acc, p) => acc + (p.wordCount || 0), 0),
    };
  }, [pdfs]);

  const filtered = useMemo(() => {
    const base =
      filter === "trash"
        ? pdfs.filter((p) => p.isTrashed)
        : filter === "all"
          ? pdfs.filter((p) => !p.isTrashed)
          : pdfs.filter((p) => !p.isTrashed && p.visibility === filter);
    return filterAndSortPdfs(base, search, sortMode);
  }, [pdfs, filter, search, sortMode]);

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 space-y-6 animate-view-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
            {strings.myStudio}
          </h1>
          <p className="text-xs text-zinc-500 mt-1 font-mono-tabular">
            {stats.total} PDFs · {stats.totalWords.toLocaleString()} {strings.words}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="h-10 px-5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-sm font-semibold hover:opacity-90 inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{strings.create}</span>
        </button>
      </div>

      {/* Studio Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: strings.all, val: stats.total },
          { label: strings.visPrivate, val: stats.privateCount },
          { label: strings.visPublic, val: stats.publicCount },
          { label: strings.visSelected, val: stats.selectedCount },
          { label: strings.trash, val: stats.trashedCount },
        ].map((s) => (
          <div
            key={s.label}
            className="bg-white dark:bg-[#26272B] border border-zinc-200/80 dark:border-[#34353B] rounded-2xl px-4 py-3"
          >
            <div className="text-[11px] text-zinc-500">{s.label}</div>
            <div className="text-xl font-display font-bold text-zinc-950 dark:text-white font-mono-tabular mt-0.5">
              {s.val}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(["all", "private", "public", "selected", "trash"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilter(t)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
              filter === t
                ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                : "bg-white dark:bg-[#26272B] text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white"
            }`}
          >
            {t === "all"
              ? strings.all
              : t === "private"
                ? strings.visPrivate
                : t === "public"
                  ? strings.visPublic
                  : t === "selected"
                    ? strings.visSelected
                    : strings.trash}
          </button>
        ))}
      </div>

      <CollectionToolbar
        viewLayout={viewLayout}
        onViewLayoutChange={setViewLayout}
        sortMode={sortMode}
        onSortModeChange={setSortMode}
        strings={strings}
      />

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#26272B] rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-zinc-950 dark:text-white">Nothing here yet</p>
          <p className="text-xs text-zinc-500">PDFs matching this filter will appear here.</p>
        </div>
      ) : filter === "trash" ? (
        <div className="space-y-2">
          {filtered.map((pdf) => (
            <div
              key={pdf.id}
              className="bg-white dark:bg-[#26272B] border border-zinc-200/80 dark:border-[#34353B] rounded-xl px-4 py-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <PdfFileIcon size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                    {pdf.title}
                  </div>
                  <div className="text-[11px] text-zinc-500 font-mono-tabular">
                    {getDaysLeftInTrash(pdf.purgeAt)} {strings.daysLeft}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRestorePdf(pdf)}
                className="h-8 px-3.5 rounded-full text-xs font-semibold bg-zinc-950 dark:bg-white text-white dark:text-black inline-flex items-center gap-1.5 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{strings.restore}</span>
              </button>
            </div>
          ))}
        </div>
      ) : viewLayout === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((pdf) => (
            <PdfGridCard
              key={pdf.id}
              pdf={pdf}
              isOwner
              strings={strings}
              downloadingId={downloadingId}
              onOpen={() => onOpenPdf(pdf)}
              onDownload={() => onDownloadPdf(pdf)}
              onDuplicate={() => onDuplicatePdf(pdf)}
              onTrash={() => onMoveToTrash(pdf)}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((pdf) => (
            <PdfListRow
              key={pdf.id}
              pdf={pdf}
              isOwner
              strings={strings}
              downloadingId={downloadingId}
              onOpen={() => onOpenPdf(pdf)}
              onDownload={() => onDownloadPdf(pdf)}
              onDuplicate={() => onDuplicatePdf(pdf)}
              onTrash={() => onMoveToTrash(pdf)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- TRASH VIEW ----------
export function TrashView({
  pdfs,
  strings,
  onRestore,
  onDeleteForever,
  onClearAll,
}: {
  pdfs: PdfDocument[];
  strings: UiStrings;
  onRestore: (pdf: PdfDocument) => void;
  onDeleteForever: (pdf: PdfDocument) => void;
  onClearAll: () => Promise<void>;
}) {
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmSingleId, setConfirmSingleId] = useState<string | null>(null);

  const trashed = useMemo(
    () =>
      pdfs
        .filter((p) => p.isTrashed)
        .sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0)),
    [pdfs],
  );

  const handleClear = async () => {
    setBusy(true);
    try {
      await onClearAll();
      setConfirmClearAll(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-7 space-y-6 animate-view-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
            {strings.trash}
          </h1>
          <p className="text-xs text-zinc-500 mt-1">{strings.trashNotice}</p>
        </div>

        {trashed.length > 0 && !confirmClearAll && (
          <button
            type="button"
            onClick={() => setConfirmClearAll(true)}
            className="h-9 px-4 rounded-full text-xs font-semibold border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{strings.clearAll}</span>
          </button>
        )}

        {confirmClearAll && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleClear}
              className="h-9 px-4 rounded-full text-xs font-semibold bg-red-600 text-white hover:bg-red-500 disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Confirm Clear All ({trashed.length})</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmClearAll(false)}
              className="h-9 px-3 text-xs text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
            >
              {strings.cancel}
            </button>
          </div>
        )}
      </div>

      {trashed.length === 0 ? (
        <div className="bg-white dark:bg-[#26272B] rounded-2xl p-12 text-center space-y-3">
          <Trash2 className="w-10 h-10 text-zinc-400 mx-auto" />
          <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
            {strings.emptyTrashTitle}
          </h2>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">{strings.emptyTrashDesc}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {trashed.map((pdf) => {
            const daysLeft = getDaysLeftInTrash(pdf.purgeAt);
            const isConfirming = confirmSingleId === pdf.id;
            return (
              <div
                key={pdf.id}
                className="bg-white dark:bg-[#26272B] border border-zinc-200/80 dark:border-[#34353B] rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <PdfFileIcon size="sm" className="opacity-70" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                      {pdf.title}
                    </div>
                    <div className="text-xs text-zinc-500 flex flex-wrap items-center gap-2 font-mono-tabular">
                      <span>Deleted {formatRelativeDate(pdf.deletedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={daysLeft <= 5 ? "text-red-500 font-semibold" : ""}>
                        {daysLeft} {strings.daysLeft}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestore(pdf)}
                    className="h-8 px-3.5 rounded-full text-xs font-semibold bg-zinc-950 dark:bg-white text-white dark:text-black hover:opacity-90 inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{strings.restore}</span>
                  </button>

                  {isConfirming ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmSingleId(null);
                          onDeleteForever(pdf);
                        }}
                        className="h-8 px-3 rounded-full text-xs font-semibold bg-red-600 text-white hover:bg-red-500"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmSingleId(null)}
                        className="text-xs text-zinc-500 px-1"
                      >
                        {strings.cancel}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmSingleId(pdf.id)}
                      className="h-8 px-3 rounded-full text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{strings.deleteForever}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
