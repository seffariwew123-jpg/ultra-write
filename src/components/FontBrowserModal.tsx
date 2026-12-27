import React, { useEffect, useMemo, useState } from "react";
import { Check, Plus, Search, Type, X } from "lucide-react";
import { FontOption, GOOGLE_FONTS_CATALOG, loadGoogleFont } from "../data/fonts";

interface FontBrowserModalProps {
  open: boolean;
  onClose: () => void;
  activeFonts: string[];
  onAddFont: (family: string) => void;
  onSelectFont: (family: string) => void;
}

const CATEGORIES: Array<{ id: "all" | FontOption["category"]; label: string }> = [
  { id: "all", label: "All" },
  { id: "arabic", label: "Arabic" },
  { id: "serif", label: "Serif" },
  { id: "sans", label: "Sans" },
  { id: "display", label: "Display" },
  { id: "handwriting", label: "Handwriting" },
  { id: "mono", label: "Mono" },
];

export const FontBrowserModal: React.FC<FontBrowserModalProps> = ({
  open,
  onClose,
  activeFonts,
  onAddFont,
  onSelectFont,
}) => {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<"all" | FontOption["category"]>("all");
  const [customName, setCustomName] = useState("");
  const [customError, setCustomError] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GOOGLE_FONTS_CATALOG.filter((f) => {
      if (category !== "all" && f.category !== category) return false;
      if (!q) return true;
      return f.family.toLowerCase().includes(q) || f.category.toLowerCase().includes(q);
    });
  }, [search, category]);

  useEffect(() => {
    if (!open) return;
    filtered.slice(0, 28).forEach((f) => loadGoogleFont(f.family));
  }, [open, filtered]);

  if (!open) return null;

  const activeSet = new Set(activeFonts.map((f) => f.toLowerCase()));

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customName.trim().replace(/\s+/g, " ");
    if (!cleaned || cleaned.length < 2) {
      setCustomError("Enter a valid Google Font name.");
      return;
    }
    if (cleaned.length > 60) {
      setCustomError("Font name is too long.");
      return;
    }
    setCustomError("");
    loadGoogleFont(cleaned);
    onAddFont(cleaned);
    onSelectFont(cleaned);
    setCustomName("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1C20] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-800 dark:text-zinc-100">
              <Type className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                More Google Fonts
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Add story &amp; book fonts to your document toolbar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 space-y-3 bg-zinc-50/70 dark:bg-[#17171A]">
          <div className="relative">
            <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Google Fonts (e.g. Amiri, Crimson, Cinzel)..."
              className="w-full ps-9 pe-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#26272B] text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-400/40"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                      : "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300/70 dark:hover:bg-zinc-700"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleAddCustom} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={customName}
              onChange={(e) => {
                setCustomName(e.target.value);
                if (customError) setCustomError("");
              }}
              placeholder="Or type any Google Font name (e.g. Noto Serif Arabic)..."
              className="flex-1 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#26272B] text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-400/40"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Custom Font
            </button>
          </form>
          {customError && <p className="text-xs text-red-500">{customError}</p>}
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map((font) => {
            const added = activeSet.has(font.family.toLowerCase());
            return (
              <div
                key={font.family}
                className="flex flex-col justify-between gap-2 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-[#26272B]/60 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-zinc-900 dark:text-white">
                      {font.family}
                    </div>
                    <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                      {font.category}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        loadGoogleFont(font.family);
                        if (!added) onAddFont(font.family);
                        onSelectFont(font.family);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-[11px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      Use
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        loadGoogleFont(font.family);
                        onAddFont(font.family);
                      }}
                      disabled={added}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center border transition-colors ${
                        added
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500 cursor-default"
                          : "border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      }`}
                      title={added ? "Already in font list" : "Add to font list"}
                    >
                      {added ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <p
                  className="text-base text-zinc-800 dark:text-zinc-200 leading-relaxed truncate"
                  style={{ fontFamily: `"${font.family}", sans-serif` }}
                >
                  {font.sample}
                </p>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="col-span-full py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No catalog match. Use the box above to load any font directly from Google Fonts.
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-zinc-200 dark:border-zinc-800 flex justify-end bg-zinc-50/70 dark:bg-[#17171A]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-sm font-medium hover:bg-zinc-300 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
