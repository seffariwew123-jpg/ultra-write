import { useEffect, useRef, useState } from "react";
import { Loader2, Upload, X } from "lucide-react";
import { ExtractedPdfResult, extractEditableContentFromPdf } from "../services/pdfImportService";
import { formatFileSize } from "../services/storyTimeStorage";
import { VisibilityMode } from "../types";
import { PdfFileIcon } from "./PdfFileIcon";

interface ImportPdfModalProps {
  open: boolean;
  onClose: () => void;
  onFinish: (data: {
    title: string;
    visibility: VisibilityMode;
    extracted: ExtractedPdfResult;
  }) => Promise<void>;
}

export function ImportPdfModal({ open, onClose, onFinish }: ImportPdfModalProps) {
  const [title, setTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [visibility, setVisibility] = useState<VisibilityMode>("private");
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; status?: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setSelectedFile(null);
    setVisibility("private");
    setExtracting(false);
    setSaving(false);
    setProgress(null);
    setDragOver(false);
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open || extracting || saving) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, extracting, saving, onClose]);

  if (!open) return null;

  const busy = extracting || saving;

  const handleFilePicked = (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setError("Please select a valid .pdf file.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.pdf$/i, "").trim());
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleImport = async () => {
    if (!selectedFile) {
      setError("Please choose a PDF file to import.");
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Please enter a PDF name.");
      return;
    }

    setError(null);
    setExtracting(true);
    setProgress({ current: 0, total: 1 });

    let extracted: ExtractedPdfResult;
    try {
      extracted = await extractEditableContentFromPdf(selectedFile, (current, total, status) => {
        setProgress({ current, total, status });
      });
    } catch (err) {
      setExtracting(false);
      setProgress(null);
      setError(err instanceof Error ? err.message : "Could not read this PDF file.");
      return;
    }

    setExtracting(false);
    setSaving(true);
    try {
      await onFinish({ title: cleanTitle, visibility, extracted });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save imported PDF.");
    } finally {
      setSaving(false);
      setProgress(null);
    }
  };

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-[#34353B] bg-white dark:bg-[#1C1D22] shadow-2xl overflow-hidden animate-modal-in flex flex-col"
        role="dialog"
        aria-modal="true"
        aria-label="Import PDF"
      >
        <div className="px-5 py-4 border-b border-zinc-100 dark:border-[#2A2B32] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <PdfFileIcon size="sm" />
            <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white truncate">
              Import PDF
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="import-pdf-title"
              className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300"
            >
              PDF Name
            </label>
            <input
              id="import-pdf-title"
              type="text"
              value={title}
              disabled={busy}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter PDF name..."
              className="w-full h-11 rounded-xl bg-zinc-100 dark:bg-[#26272B] border border-zinc-200 dark:border-[#34353B] px-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400/40"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              PDF File (.pdf only)
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => handleFilePicked(e.target.files?.[0])}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy) setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (!busy) handleFilePicked(e.dataTransfer.files?.[0]);
              }}
              className={`rounded-2xl border border-dashed p-5 text-center transition-colors ${
                dragOver
                  ? "border-zinc-900 dark:border-white bg-zinc-100 dark:bg-[#2A2B33]"
                  : "border-zinc-300 dark:border-[#3A3B43] bg-zinc-50 dark:bg-[#222328]"
              }`}
            >
              {busy ? (
                <div className="space-y-2.5 py-1">
                  <div className="flex items-center justify-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-200">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {saving
                        ? "Saving to your library..."
                        : progress?.status ||
                          `Reading page (${progress?.current || 0}/${progress?.total || 0})...`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-[#34353B] overflow-hidden">
                    <div
                      className="h-full bg-zinc-950 dark:bg-white transition-all duration-150"
                      style={{ width: `${saving ? 100 : pct}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2.5">
                  <div className="w-10 h-10 rounded-full bg-white dark:bg-[#2C2D34] border border-zinc-200 dark:border-[#3A3B43] flex items-center justify-center">
                    <Upload className="w-4 h-4 text-zinc-700 dark:text-zinc-200" />
                  </div>
                  {selectedFile ? (
                    <div className="space-y-0.5 max-w-full">
                      <p className="text-xs font-semibold text-zinc-900 dark:text-white truncate px-2">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-zinc-500">
                        {formatFileSize(selectedFile.size)}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300">
                      Drop a .pdf file here or browse
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-4 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 transition-opacity"
                  >
                    {selectedFile ? "Change File" : "Browse PDF"}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
              Visibility
            </span>
            <div className="inline-flex items-center p-1 rounded-full bg-zinc-100 dark:bg-[#26272B] border border-zinc-200 dark:border-[#34353B]">
              {(["private", "public"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  disabled={busy}
                  onClick={() => setVisibility(v)}
                  className={`h-7 px-3 rounded-full text-[11px] font-semibold capitalize transition-colors ${
                    visibility === v
                      ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                      : "text-zinc-500 hover:text-zinc-950 dark:hover:text-white"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-zinc-100 dark:border-[#2A2B32] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="h-9 px-4 rounded-full text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !selectedFile || !title.trim()}
            onClick={() => void handleImport()}
            className="h-9 px-5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity inline-flex items-center gap-1.5"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Import</span>
          </button>
        </div>
      </div>
    </div>
  );
}
