import React, { useState } from "react";
import { BookOpen, Download, FileText, Layers, Loader2, Printer, X } from "lucide-react";
import { PageColor, PageSize, PdfDocument, PdfTab } from "../types";
import {
  downloadPdfFile,
  PAGE_COLORS,
  PAGE_DIMENSIONS_MM,
  printVectorPdf,
} from "../services/pdfExportService";
import { UiStrings } from "../i18n/languages";

interface ExportPdfModalProps {
  open: boolean;
  onClose: () => void;
  pdf: PdfDocument;
  tabs: PdfTab[];
  currentTabId: string | null;
  strings: UiStrings;
  onExportDone?: (message: string) => void;
  onExportError?: (message: string) => void;
}

export const ExportPdfModal: React.FC<ExportPdfModalProps> = ({
  open,
  onClose,
  pdf,
  tabs,
  currentTabId,
  strings,
  onExportDone,
  onExportError,
}) => {
  const [scope, setScope] = useState<"current" | "all">("all");
  const [pageSize, setPageSize] = useState<PageSize>(pdf.pageSize || "a4");
  const [pageColor, setPageColor] = useState<PageColor>(pdf.pageColor || "white");
  const [includeCoverPage, setIncludeCoverPage] = useState(true);
  const [includeToc, setIncludeToc] = useState(tabs.length > 1);
  const [includePageNumbers, setIncludePageNumbers] = useState(pdf.showPageNumbers ?? true);
  const [pageBreakBetweenTabs, setPageBreakBetweenTabs] = useState(true);
  const [exporting, setExporting] = useState(false);

  if (!open) return null;

  const currentTabTitle = tabs.find((t) => t.id === currentTabId)?.title || "Current Tab";

  const handleDownload = async () => {
    setExporting(true);
    try {
      await downloadPdfFile(pdf, tabs, currentTabId, {
        scope,
        pageSize,
        pageColor,
        includeCoverPage,
        includeToc: scope === "all" && includeToc,
        includePageNumbers,
        pageBreakBetweenTabs,
      });
      onExportDone?.("PDF downloaded.");
      onClose();
    } catch (err) {
      onExportError?.(err instanceof Error ? err.message : "Failed to export PDF.");
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () => {
    printVectorPdf(pdf, tabs, currentTabId, {
      scope,
      pageSize,
      pageColor,
      includeCoverPage,
      includeToc: scope === "all" && includeToc,
      includePageNumbers,
      pageBreakBetweenTabs,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1C20] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-800 dark:text-zinc-100">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                {strings.exportPdf}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[300px]">
                {pdf.title}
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

        <div className="p-5 space-y-5">
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Export Scope
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setScope("current")}
                className={`p-3 rounded-xl border text-start transition-colors cursor-pointer ${
                  scope === "current"
                    ? "border-zinc-900 dark:border-white bg-zinc-900/5 dark:bg-white/10"
                    : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600"
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
                  <FileText className="w-4 h-4 shrink-0" />
                  {strings.currentTab}
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  {currentTabTitle}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setScope("all")}
                className={`p-3 rounded-xl border text-start transition-colors cursor-pointer ${
                  scope === "all"
                    ? "border-zinc-900 dark:border-white bg-zinc-900/5 dark:bg-white/10"
                    : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600"
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
                  <Layers className="w-4 h-4 shrink-0" />
                  {strings.allDocuments}
                </div>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {tabs.length} merged {strings.tabs}
                </p>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Page Size
              </label>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as PageSize)}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#26272B] text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-400/40"
              >
                {(Object.keys(PAGE_DIMENSIONS_MM) as PageSize[]).map((size) => (
                  <option key={size} value={size}>
                    {PAGE_DIMENSIONS_MM[size].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Page Theme
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(Object.keys(PAGE_COLORS) as PageColor[]).map((c) => {
                  const active = pageColor === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setPageColor(c)}
                      title={PAGE_COLORS[c].label}
                      className={`h-9 rounded-lg border text-[10px] font-medium transition-all cursor-pointer flex items-center justify-center ${
                        active
                          ? "ring-2 ring-zinc-900 dark:ring-white border-transparent"
                          : "border-zinc-300 dark:border-zinc-700"
                      }`}
                      style={{
                        backgroundColor: PAGE_COLORS[c].bg,
                        color: PAGE_COLORS[c].text,
                      }}
                    >
                      {c === "white" ? "W" : c === "paper" ? "P" : c === "sepia" ? "S" : "D"}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center justify-between gap-3 text-sm text-zinc-700 dark:text-zinc-200 cursor-pointer">
              <span className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-zinc-400" />
                Include Cover Page
              </span>
              <input
                type="checkbox"
                checked={includeCoverPage}
                onChange={(e) => setIncludeCoverPage(e.target.checked)}
                className="w-4 h-4 accent-zinc-900 dark:accent-white"
              />
            </label>

            {scope === "all" && tabs.length > 1 && (
              <>
                <label className="flex items-center justify-between gap-3 text-sm text-zinc-700 dark:text-zinc-200 cursor-pointer">
                  <span>Include Table of Contents</span>
                  <input
                    type="checkbox"
                    checked={includeToc}
                    onChange={(e) => setIncludeToc(e.target.checked)}
                    className="w-4 h-4 accent-zinc-900 dark:accent-white"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-sm text-zinc-700 dark:text-zinc-200 cursor-pointer">
                  <span>Start each document on a new page</span>
                  <input
                    type="checkbox"
                    checked={pageBreakBetweenTabs}
                    onChange={(e) => setPageBreakBetweenTabs(e.target.checked)}
                    className="w-4 h-4 accent-zinc-900 dark:accent-white"
                  />
                </label>
              </>
            )}

            <label className="flex items-center justify-between gap-3 text-sm text-zinc-700 dark:text-zinc-200 cursor-pointer">
              <span>Show Page Numbers</span>
              <input
                type="checkbox"
                checked={includePageNumbers}
                onChange={(e) => setIncludePageNumbers(e.target.checked)}
                className="w-4 h-4 accent-zinc-900 dark:accent-white"
              />
            </label>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#17171A] flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            {strings.cancel}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#26272B] text-zinc-900 dark:text-white text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            Vector Print PDF
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
          >
            {exporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            {exporting ? "Exporting..." : "Download .pdf"}
          </button>
        </div>
      </div>
    </div>
  );
};
