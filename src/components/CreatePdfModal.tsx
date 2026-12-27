import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { UiStrings } from "../i18n/languages";
import { VisibilityMode } from "../types";
import { PdfFileIcon } from "./PdfFileIcon";
import { VisibilitySelector } from "./VisibilitySelector";

interface CreatePdfModalProps {
  open: boolean;
  strings: UiStrings;
  onClose: () => void;
  onFinish: (data: {
    title: string;
    visibility: VisibilityMode;
    allowedUids: string[];
    allowedUsernames: string[];
  }) => Promise<void>;
}

export function CreatePdfModal({
  open,
  strings,
  onClose,
  onFinish,
}: CreatePdfModalProps) {
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState<VisibilityMode>("private");
  const [allowedUids, setAllowedUids] = useState<string[]>([]);
  const [allowedUsernames, setAllowedUsernames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setVisibility("private");
    setAllowedUids([]);
    setAllowedUsernames([]);
    setError(null);
    setBusy(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Please enter a name for your PDF.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onFinish({
        title: cleanTitle,
        visibility,
        allowedUids: visibility === "selected" ? allowedUids : [],
        allowedUsernames: visibility === "selected" ? allowedUsernames : [],
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create PDF right now.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-backdrop-in"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-[#2C2C32] rounded-2xl p-6 space-y-5 shadow-2xl animate-modal-in"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <PdfFileIcon size="sm" />
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white truncate">
              {strings.createPdf}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={strings.cancel}
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-200 text-xs rounded-xl px-3.5 py-2.5">
            {error}
          </div>
        )}

        <label className="space-y-1.5 block">
          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
            {strings.pdfName}
          </span>
          <input
            type="text"
            autoFocus
            required
            maxLength={140}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            placeholder="e.g. The Glass Kingdom — Book 1"
            className="w-full h-11 bg-zinc-100 dark:bg-[#26272B] rounded-xl px-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400/40"
          />
        </label>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 block">
            Visibility
          </span>
          <VisibilitySelector
            visibility={visibility}
            allowedUids={allowedUids}
            allowedUsernames={allowedUsernames}
            onChange={(next) => {
              setVisibility(next.visibility);
              setAllowedUids(next.allowedUids);
              setAllowedUsernames(next.allowedUsernames);
            }}
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="h-10 px-5 rounded-full text-xs font-semibold bg-zinc-200 dark:bg-[#26272B] text-zinc-900 dark:text-white hover:bg-zinc-300 dark:hover:bg-[#323339] transition-colors whitespace-nowrap"
          >
            {strings.cancel}
          </button>
          <button
            type="submit"
            disabled={busy || !title.trim()}
            className="h-10 px-6 rounded-full text-xs font-semibold bg-zinc-950 dark:bg-white text-white dark:text-black hover:opacity-90 disabled:opacity-50 transition-opacity inline-flex items-center gap-2 whitespace-nowrap"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{strings.finish}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
