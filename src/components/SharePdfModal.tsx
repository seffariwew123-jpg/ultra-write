import React, { useEffect, useState } from "react";
import { Loader2, Share2, X } from "lucide-react";
import { PdfDocument, VisibilityMode } from "../types";
import { VisibilitySelector } from "./VisibilitySelector";
import { UiStrings } from "../i18n/languages";

interface SharePdfModalProps {
  open: boolean;
  pdf: PdfDocument;
  strings: UiStrings;
  onClose: () => void;
  onSave: (next: {
    visibility: VisibilityMode;
    allowedUids: string[];
    allowedUsernames: string[];
  }) => Promise<void>;
}

export const SharePdfModal: React.FC<SharePdfModalProps> = ({
  open,
  pdf,
  strings,
  onClose,
  onSave,
}) => {
  const [visibility, setVisibility] = useState<VisibilityMode>(pdf.visibility);
  const [allowedUids, setAllowedUids] = useState<string[]>(pdf.allowedUids || []);
  const [allowedUsernames, setAllowedUsernames] = useState<string[]>(pdf.allowedUsernames || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setVisibility(pdf.visibility);
    setAllowedUids(pdf.allowedUids || []);
    setAllowedUsernames(pdf.allowedUsernames || []);
    setError("");
  }, [open, pdf]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      await onSave({
        visibility,
        allowedUids: visibility === "selected" ? allowedUids : [],
        allowedUsernames: visibility === "selected" ? allowedUsernames : [],
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update sharing settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1C20] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-800 dark:text-zinc-100 shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                Share &amp; Visibility
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {pdf.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-200 text-xs px-3.5 py-2.5">
              {error}
            </div>
          )}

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

        <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#17171A] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            {strings.cancel}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save
          </button>
        </div>
      </div>
    </div>
  );
};
