import { useEffect, useRef, useState } from "react";
import {
  Eye,
  FilePlus2,
  FolderArchive,
  FolderOpen,
  FolderPlus,
  Loader2,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { StoryPdfEntry } from "../types";
import {
  extractPdfsFromDataTransfer,
  extractPdfsFromFolderFiles,
  extractPdfsFromSingleFiles,
  formatFileSize,
  unzipStoryZip,
} from "../services/storyTimeStorage";
import { PdfFileIcon } from "./PdfFileIcon";
import { StoryPdfReader } from "./StoryPdfReader";

interface CreateStoryModalProps {
  open: boolean;
  onClose: () => void;
  onFinish: (data: { title: string; files: StoryPdfEntry[] }) => Promise<void>;
}

export function CreateStoryModal({ open, onClose, onFinish }: CreateStoryModalProps) {
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<StoryPdfEntry[]>([]);
  const [lastSourceLabel, setLastSourceLabel] = useState("");
  const [processing, setProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState("Reading files...");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editPanelOpen, setEditPanelOpen] = useState(false);
  const [previewEntry, setPreviewEntry] = useState<StoryPdfEntry | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const zipInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setFiles([]);
    setLastSourceLabel("");
    setProcessing(false);
    setProcessingLabel("Reading files...");
    setSaving(false);
    setError(null);
    setEditPanelOpen(false);
    setPreviewEntry(null);
    setDragOver(false);
  }, [open]);

  useEffect(() => {
    if (!open || previewEntry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, previewEntry, onClose]);

  if (!open) return null;

  const totalSize = files.reduce((acc, f) => acc + f.size, 0);

  const appendEntries = (incoming: StoryPdfEntry[], suggestedName?: string) => {
    setFiles((prev) => {
      const merged = [...prev, ...incoming];
      merged.sort((a, b) =>
        a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }),
      );
      return merged;
    });
    if (suggestedName) {
      setTitle((cur) => (cur.trim() ? cur : suggestedName));
    }
  };

  const handleZipPicked = async (picked: File | null | undefined) => {
    if (!picked) return;
    setError(null);

    if (!picked.name.toLowerCase().endsWith(".zip")) {
      setError("Please select a valid .zip file.");
      if (zipInputRef.current) zipInputRef.current.value = "";
      return;
    }

    setProcessing(true);
    setProcessingLabel("Extracting ZIP archive...");
    try {
      const extracted = await unzipStoryZip(picked);
      appendEntries(extracted, picked.name.replace(/\.zip$/i, "").trim());
      setLastSourceLabel(picked.name);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "This ZIP file does not contain any PDF files.",
      );
    } finally {
      setProcessing(false);
      if (zipInputRef.current) zipInputRef.current.value = "";
    }
  };

  const handleFolderPicked = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setError(null);
    setProcessing(true);
    setProcessingLabel("Reading folder...");
    try {
      const { entries, folderName } = await extractPdfsFromFolderFiles(list);
      appendEntries(entries, folderName);
      setLastSourceLabel(folderName ? `Folder: ${folderName}` : "Folder");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "This folder does not contain any PDF files.",
      );
    } finally {
      setProcessing(false);
      if (folderInputRef.current) folderInputRef.current.value = "";
    }
  };

  const handlePdfPicked = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setError(null);
    setProcessing(true);
    setProcessingLabel("Adding PDF...");
    try {
      const extracted = await extractPdfsFromSingleFiles(list);
      const suggested =
        extracted.length === 1
          ? extracted[0].name.replace(/\.pdf$/i, "").trim()
          : "";
      appendEntries(extracted, suggested);
      setLastSourceLabel(
        extracted.length === 1 ? extracted[0].name : `${extracted.length} PDF files`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Please choose valid PDF files.",
      );
    } finally {
      setProcessing(false);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    setError(null);
    setProcessing(true);
    setProcessingLabel("Checking dropped items...");
    try {
      const { entries, suggestedName } = await extractPdfsFromDataTransfer(e.dataTransfer);
      appendEntries(entries, suggestedName);
      setLastSourceLabel(suggestedName || `${entries.length} PDF files`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No PDF files were found in the dropped item.",
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleDeleteEntry = (entryId: string) => {
    setFiles((prev) => {
      const next = prev.filter((f) => f.id !== entryId);
      if (previewEntry?.id === entryId) setPreviewEntry(null);
      return next;
    });
  };

  const handleFinish = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Please enter a story name.");
      return;
    }
    if (files.length === 0) {
      setError("Please add a PDF file, folder, or .zip archive containing PDF files.");
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onFinish({ title: cleanTitle, files });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this story.");
    } finally {
      setSaving(false);
    }
  };

  const folderInputProps = {
    webkitdirectory: "",
    directory: "",
  } as React.InputHTMLAttributes<HTMLInputElement>;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !saving) onClose();
        }}
      >
        <div
          className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-[#34353B] bg-white dark:bg-[#1C1D22] shadow-2xl overflow-hidden animate-modal-in flex flex-col max-h-[88vh]"
          role="dialog"
          aria-modal="true"
          aria-label="New Story"
        >
          {/* Header */}
          <div className="shrink-0 px-5 py-4 border-b border-zinc-100 dark:border-[#2A2B32] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-[#26272B] flex items-center justify-center shrink-0">
                <FolderArchive className="w-4 h-4 text-zinc-900 dark:text-white" />
              </div>
              <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white truncate">
                New Story
              </h2>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 min-h-0 overflow-y-auto sidebar-scroll p-5 space-y-4">
            {/* Story Name */}
            <div className="space-y-1.5">
              <label
                htmlFor="story-name-input"
                className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300"
              >
                Story Name
              </label>
              <input
                id="story-name-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter story name..."
                autoFocus
                className="w-full h-11 rounded-xl bg-zinc-100 dark:bg-[#26272B] border border-zinc-200 dark:border-[#34353B] px-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400/40"
              />
            </div>

            {/* Source Picker (PDF, Folder, or ZIP — mix & match!) */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                Add PDF, Folder, or ZIP
              </span>

              <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf,application/pdf"
                multiple
                className="hidden"
                onChange={(e) => void handlePdfPicked(e.target.files)}
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                className="hidden"
                {...folderInputProps}
                onChange={(e) => void handleFolderPicked(e.target.files)}
              />
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={(e) => void handleZipPicked(e.target.files?.[0])}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => void handleDrop(e)}
                className={`rounded-2xl border border-dashed p-5 text-center transition-colors ${
                  dragOver
                    ? "border-zinc-900 dark:border-white bg-zinc-100 dark:bg-[#2A2B33]"
                    : "border-zinc-300 dark:border-[#3A3B43] bg-zinc-50 dark:bg-[#222328]"
                }`}
              >
                {processing ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-3 text-zinc-500">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span className="text-xs font-medium">{processingLabel}</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-white dark:bg-[#2C2D34] border border-zinc-200 dark:border-[#3A3B43] flex items-center justify-center">
                      <Upload className="w-4 h-4 text-zinc-700 dark:text-zinc-200" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                        Drop PDF files, a folder, or a .zip archive
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        You can combine PDFs from multiple files, folders, or ZIPs
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => pdfInputRef.current?.click()}
                        className="h-9 px-3.5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>Browse PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => folderInputRef.current?.click()}
                        className="h-9 px-3.5 rounded-full bg-white dark:bg-[#2C2D34] border border-zinc-200 dark:border-[#3A3B43] text-zinc-900 dark:text-zinc-100 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-[#35363E] transition-colors inline-flex items-center gap-1.5"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                        <span>Browse Folder</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => zipInputRef.current?.click()}
                        className="h-9 px-3.5 rounded-full bg-white dark:bg-[#2C2D34] border border-zinc-200 dark:border-[#3A3B43] text-zinc-900 dark:text-zinc-100 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-[#35363E] transition-colors inline-flex items-center gap-1.5"
                      >
                        <FolderArchive className="w-3.5 h-3.5" />
                        <span>Browse ZIP</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Added Files Summary + Edit Button */}
            {files.length > 0 && (
              <div className="rounded-2xl bg-zinc-50 dark:bg-[#222328] border border-zinc-200/80 dark:border-[#34353B] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FolderOpen className="w-4 h-4 text-zinc-600 dark:text-zinc-300 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                        {files.length} {files.length === 1 ? "PDF file" : "PDF files"} added
                      </div>
                      <div className="text-[11px] font-mono-tabular text-zinc-500 truncate">
                        {formatFileSize(totalSize)}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setEditPanelOpen((v) => !v)}
                    className={`h-8 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                      editPanelOpen
                        ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                        : "bg-white dark:bg-[#2C2D34] border border-zinc-200 dark:border-[#3A3B43] text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#35363E]"
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                </div>

                {/* Scrollable list of files inside the story folder */}
                {editPanelOpen && (
                  <div className="border-t border-zinc-200/80 dark:border-[#34353B] pt-2.5 max-h-60 overflow-y-auto sidebar-scroll space-y-1 pe-1">
                    {files.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-white dark:bg-[#191A1F] border border-zinc-200/70 dark:border-[#2C2D34]"
                      >
                        <PdfFileIcon size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-zinc-950 dark:text-white truncate">
                            {entry.name}
                          </div>
                          <div className="text-[10px] font-mono-tabular text-zinc-500">
                            {formatFileSize(entry.size)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewEntry(entry)}
                            title="Preview PDF"
                            aria-label={`Preview ${entry.name}`}
                            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#2A2B33] transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(entry.id)}
                            title="Remove file"
                            aria-label={`Remove ${entry.name}`}
                            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl px-3.5 py-2.5">
                {error}
              </div>
            )}
          </div>

          {/* Footer: Cancel / Finish */}
          <div className="shrink-0 px-5 py-3.5 border-t border-zinc-100 dark:border-[#2A2B32] flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="h-9 px-4 rounded-full text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || processing || !title.trim() || files.length === 0}
              onClick={() => void handleFinish()}
              className="h-9 px-5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity inline-flex items-center gap-1.5"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Finish</span>
            </button>
          </div>
        </div>
      </div>

      {/* Read-only Single PDF Preview Overlay triggered by Eye icon */}
      {previewEntry && (
        <StoryPdfReader
          title={title.trim() || lastSourceLabel || previewEntry.name}
          files={[previewEntry]}
          initialFileId={previewEntry.id}
          isModalOverlay
          onClose={() => setPreviewEntry(null)}
        />
      )}
    </>
  );
}
