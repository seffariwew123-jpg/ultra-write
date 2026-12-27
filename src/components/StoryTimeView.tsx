import { useMemo, useState } from "react";
import {
  BookOpen,
  Copy,
  Download,
  ExternalLink,
  FolderArchive,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { UiStrings } from "../i18n/languages";
import { formatRelativeDate } from "../services/storageService";
import { formatFileSize } from "../services/storyTimeStorage";
import { SortMode, StoryTimeItem, ViewLayout } from "../types";
import { SortDropdown } from "./SortDropdown";

interface StoryTimeViewProps {
  stories: StoryTimeItem[];
  loading: boolean;
  searchQuery?: string;
  strings: UiStrings;
  downloadingId: string | null;
  onOpenNew: () => void;
  onOpenStory: (story: StoryTimeItem) => void;
  onDownloadStory: (story: StoryTimeItem) => void;
  onDuplicateStory: (story: StoryTimeItem) => void;
  onDeleteStory: (story: StoryTimeItem) => Promise<void>;
}

export function StoryTimeView({
  stories,
  loading,
  searchQuery = "",
  strings,
  downloadingId,
  onOpenNew,
  onOpenStory,
  onDownloadStory,
  onDuplicateStory,
  onDeleteStory,
}: StoryTimeViewProps) {
  const [viewLayout, setViewLayout] = useState<ViewLayout>("grid");
  const [sortMode, setSortMode] = useState<SortMode>("last_opened");
  const [confirmDelete, setConfirmDelete] = useState<StoryTimeItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const visibleStories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? stories.filter(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.files.some((f) => f.name.toLowerCase().includes(q)),
        )
      : stories;

    return [...filtered].sort((a, b) => {
      if (sortMode === "alpha_asc") return a.title.localeCompare(b.title);
      if (sortMode === "alpha_desc") return b.title.localeCompare(a.title);
      return (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0);
    });
  }, [stories, searchQuery, sortMode]);

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await onDeleteStory(confirmDelete);
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 space-y-6 animate-view-in">
      {/* Header matching HomeView */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
            {strings.storyTime}
          </h1>
          <p className="text-xs text-zinc-500 mt-1 font-mono-tabular">
            {stories.length} {stories.length === 1 ? "story" : "stories"}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNew}
          className="h-10 px-5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-sm font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{strings.newBtn}</span>
        </button>
      </div>

      {/* Toolbar: Grid / List + Sort dropdown */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="flex items-center gap-2 shrink-0">
          <div
            className="inline-flex items-center p-1 rounded-full bg-white dark:bg-[#26272B] border border-zinc-200 dark:border-[#34353B]"
            role="group"
            aria-label="View layout"
          >
            <button
              type="button"
              onClick={() => setViewLayout("grid")}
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
              onClick={() => setViewLayout("list")}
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
            onChange={setSortMode}
            strings={strings}
            ariaLabel="Sort stories"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-32 rounded-2xl bg-zinc-200/70 dark:bg-[#26272B] animate-pulse"
            />
          ))}
        </div>
      ) : visibleStories.length === 0 ? (
        <div className="bg-white dark:bg-[#26272B] rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-[#1A1B20] mx-auto flex items-center justify-center">
            <BookOpen className="w-6 h-6 text-zinc-700 dark:text-zinc-200" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
              {searchQuery.trim() ? "No matching stories" : "Add your first story"}
            </h2>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto">
              {searchQuery.trim()
                ? "Try another search term or clear your filter."
                : "Import a .zip archive of PDFs, manage its files, and read them anytime."}
            </p>
          </div>
          {!searchQuery.trim() && (
            <button
              type="button"
              onClick={onOpenNew}
              className="h-10 px-6 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>{strings.newBtn}</span>
            </button>
          )}
        </div>
      ) : viewLayout === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleStories.map((story) => (
            <div
              key={story.id}
              className="group bg-white dark:bg-[#26272B] border border-zinc-200/80 dark:border-[#34353B] rounded-2xl p-4 flex flex-col gap-3 hover:border-zinc-400 dark:hover:border-zinc-500 transition-colors"
            >
              <button
                type="button"
                onClick={() => onOpenStory(story)}
                className="flex items-start gap-3.5 text-start w-full min-w-0"
              >
                <div className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-[#1A1B20] border border-zinc-200/80 dark:border-[#34353B] flex items-center justify-center shrink-0">
                  <FolderArchive className="w-5 h-5 text-zinc-900 dark:text-white" />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
                    {story.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                    <span>{formatRelativeDate(story.lastOpenedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {story.fileCount} {story.fileCount === 1 ? "PDF" : "PDFs"}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono-tabular text-zinc-500">
                    {formatFileSize(story.totalSize)}
                  </div>
                </div>
              </button>

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-zinc-100 dark:border-[#34353B]">
                <button
                  type="button"
                  onClick={() => onOpenStory(story)}
                  className="h-8 px-3 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-[#18181B] text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-[#323339] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{strings.open}</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={downloadingId === story.id}
                    onClick={() => onDownloadStory(story)}
                    title="Download ZIP"
                    aria-label={`Download ${story.title}`}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-[#18181B] hover:text-zinc-950 dark:hover:text-white transition-colors disabled:opacity-50"
                  >
                    {downloadingId === story.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateStory(story)}
                    title={strings.duplicate}
                    aria-label={`Duplicate ${story.title}`}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-[#18181B] hover:text-zinc-950 dark:hover:text-white transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(story)}
                    title="Delete"
                    aria-label={`Delete ${story.title}`}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {visibleStories.map((story) => (
            <div
              key={story.id}
              className="bg-white dark:bg-[#26272B] border border-zinc-200/80 dark:border-[#34353B] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 hover:border-zinc-400 dark:hover:border-zinc-500 transition-colors"
            >
              <button
                type="button"
                onClick={() => onOpenStory(story)}
                className="flex items-center gap-3.5 text-start flex-1 min-w-0"
              >
                <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-[#1A1B20] border border-zinc-200/80 dark:border-[#34353B] flex items-center justify-center shrink-0">
                  <FolderArchive className="w-4.5 h-4.5 text-zinc-900 dark:text-white" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
                    {story.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 font-mono-tabular">
                    <span>{formatRelativeDate(story.lastOpenedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {story.fileCount} {story.fileCount === 1 ? "PDF" : "PDFs"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatFileSize(story.totalSize)}</span>
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={downloadingId === story.id}
                  onClick={() => onDownloadStory(story)}
                  title="Download ZIP"
                  aria-label={`Download ${story.title}`}
                  className="h-8 px-3 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-[#18181B] text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-[#323339] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {downloadingId === story.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden md:inline">Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateStory(story)}
                  title={strings.duplicate}
                  aria-label={`Duplicate ${story.title}`}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-[#18181B] hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(story)}
                  title="Delete"
                  aria-label={`Delete ${story.title}`}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Delete Confirmation Modal (no window.confirm) */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !deleting) setConfirmDelete(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-[#34353B] bg-white dark:bg-[#1C1D22] p-5 shadow-2xl space-y-4 animate-modal-in">
            <div className="space-y-1.5">
              <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                Delete story?
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                "{confirmDelete.title}" and all {confirmDelete.fileCount} extracted PDF files will
                be removed permanently.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="h-9 px-4 rounded-full text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#26272B]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="h-9 px-4 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
