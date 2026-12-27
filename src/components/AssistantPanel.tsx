import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  FileText,
  History,
  Languages,
  Loader2,
  MessageSquare,
  Plus,
  Sparkles,
  Square,
  SquarePen,
  Trash2,
  Wand2,
  XCircle,
} from "lucide-react";
import {
  getAssistantEndpoint,
  getAssistantUnavailableMessage,
  isAssistantConfigured,
} from "../services/assistantClient";
import { PdfDocument, PdfTab } from "../types";

export type TaskStepStatus = "pending" | "active" | "done" | "error" | "stopped";

export interface TaskTabStep {
  id: string;
  title: string;
  status: TaskStepStatus;
  error?: string;
  progressText?: string;
}

export interface TranslateAllResult {
  completed: number;
  total: number;
  stopped: boolean;
  failed: number;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  action?: "reply" | "replace_tab" | "insert_text" | "translate_tab" | "translate_all";
  updatedHtml?: string;
  updatedTitle?: string;
  targetLanguage?: string;
  targetLangCode?: string;
  targetTabTitle?: string;
  targetTabId?: string;
  targetTabIndex?: number;
  applied?: boolean;
  stopped?: boolean;
  isError?: boolean;
  taskLabel?: string;
  taskState?: "running" | "done" | "stopped" | "error";
  taskSteps?: TaskTabStep[];
  timestamp?: number;
}

interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

interface AssistantPanelProps {
  open: boolean;
  pdf: PdfDocument;
  activeTab: PdfTab | null;
  allTabs: PdfTab[];
  canEdit: boolean;
  onApplyTabUpdate: (html: string, title?: string) => void;
  onInsertHtml: (html: string) => void;
  onOpenTab?: (tabId: string) => void;
  onTranslateAllTabs: (
    targetLanguage: string,
    langCode?: string,
    options?: {
      signal?: AbortSignal;
      onlyTabIds?: string[];
      skipTabIds?: string[];
      onProgress?: (steps: TaskTabStep[], activeIndex: number) => void;
    },
  ) => Promise<TranslateAllResult>;
}

const MAX_THREADS_PER_PROJECT = 30;

function historyStorageKey(pdfId: string): string {
  return `ultrawrite_ai_history_${pdfId}`;
}

function loadProjectThreads(pdfId: string): ChatThread[] {
  try {
    const raw = window.localStorage.getItem(historyStorageKey(pdfId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (t): t is ChatThread =>
          Boolean(t) &&
          typeof t === "object" &&
          typeof (t as ChatThread).id === "string" &&
          typeof (t as ChatThread).title === "string" &&
          Array.isArray((t as ChatThread).messages),
      )
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_THREADS_PER_PROJECT);
  } catch {
    return [];
  }
}

function saveProjectThreads(pdfId: string, threads: ChatThread[]): void {
  try {
    const trimmed = threads.slice(0, MAX_THREADS_PER_PROJECT).map((t) => ({
      ...t,
      // Strip heavy base64 images from persisted history so localStorage stays compact
      messages: t.messages.map((m) => ({
        ...m,
        updatedHtml:
          m.updatedHtml && m.updatedHtml.length > 150000 ? undefined : m.updatedHtml,
      })),
    }));
    window.localStorage.setItem(historyStorageKey(pdfId), JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors gracefully
  }
}

function formatThreadTime(ms: number): string {
  const diff = Date.now() - ms;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function formatMsgTime(ms?: number): string {
  if (!ms) return "";
  return new Date(ms).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: string }).name;
  return name === "AbortError";
}

/**
 * Strip heavy base64 data URIs before sending HTML to the server,
 * returning exact restore map so images survive proofreading & translation untouched.
 */
export function stripImagesForAi(html: string): {
  cleanHtml: string;
  images: Map<string, string>;
} {
  const images = new Map<string, string>();
  let idx = 0;
  let cleanHtml = (html || "").replace(
    /<img\b[^>]*\bdata-uw-asset=['"][^'"]+['"][^>]*>/gi,
    (fullTag) => {
      const token = `[[UW_IMG_${idx}]]`;
      idx += 1;
      images.set(token, fullTag);
      return token;
    },
  );
  cleanHtml = cleanHtml.replace(
    /src=['"](data:image\/[^'"]+)['"]/gi,
    (_match, dataUri: string) => {
      const token = `[[UW_IMG_${idx}]]`;
      idx += 1;
      images.set(token, dataUri);
      return `src="${token}"`;
    },
  );
  return { cleanHtml, images };
}

export function restoreImagesFromAi(html: string, images: Map<string, string>): string {
  let out = html || "";
  images.forEach((dataUri, token) => {
    out = out.split(token).join(dataUri);
  });
  return out;
}

/** Infer a concise activity label for single-request chat/edit calls. */
function inferWorkingLabel(prompt: string, tabTitle: string): string {
  const lower = prompt.toLowerCase();
  const target = tabTitle ? `“${tabTitle}”` : "current tab";
  if (/ترجم|translate|tradui/.test(lower)) {
    return `Translating ${target}`;
  }
  if (/صحح|تدقيق|proofread|grammar|fix spelling/.test(lower)) {
    return `Proofreading ${target}`;
  }
  if (/لخص|ملخص|summar|résum/.test(lower)) {
    return `Summarizing ${target}`;
  }
  if (/عدل|اكتب|rewrite|edit|improve|حسن|صغ/.test(lower)) {
    return `Editing ${target}`;
  }
  return `Working on ${target}`;
}

interface TaskProgressCardProps {
  label: string;
  state: "running" | "done" | "stopped" | "error";
  steps: TaskTabStep[];
  onStop?: () => void;
}

const TaskProgressCard: React.FC<TaskProgressCardProps> = ({
  label,
  state,
  steps,
  onStop,
}) => {
  const doneCount = steps.filter((s) => s.status === "done").length;
  const failedCount = steps.filter((s) => s.status === "error").length;
  const totalCount = steps.length || 1;
  const percent = Math.round(((doneCount + failedCount) / totalCount) * 100);
  const isRunning = state === "running";

  const statusText =
    state === "running"
      ? `${doneCount} / ${totalCount}`
      : state === "done"
        ? `${doneCount} / ${totalCount} done`
        : state === "stopped"
          ? `Stopped · ${doneCount} / ${totalCount}`
          : `${doneCount} / ${totalCount} · ${failedCount} failed`;

  return (
    <div className="w-full rounded-xl border border-zinc-200/85 dark:border-zinc-800 bg-zinc-50/90 dark:bg-[#1B1C22] overflow-hidden uw-msg-in">
      {/* Header */}
      <div className="px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isRunning ? (
            <Loader2 className="w-3.5 h-3.5 text-zinc-900 dark:text-zinc-100 animate-spin shrink-0" />
          ) : state === "done" ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 uw-check-pop" />
          ) : state === "stopped" ? (
            <Square className="w-3 h-3 text-amber-600 dark:text-amber-400 fill-current shrink-0" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
          )}
          <span
            dir="auto"
            className="text-[12px] font-semibold text-zinc-900 dark:text-zinc-100 truncate"
          >
            {label}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400">
            {statusText}
          </span>
          {isRunning && onStop && (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop"
              title="Stop"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-[10px] font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-red-50 hover:border-red-300 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:border-red-800 dark:hover:text-red-300 transition-colors cursor-pointer"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              Stop
            </button>
          )}
        </div>
      </div>

      {/* Thin Animated Progress Track */}
      <div className="h-[2px] w-full bg-zinc-200/80 dark:bg-zinc-800/90 overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ease-out ${
            state === "done"
              ? "bg-emerald-500"
              : state === "stopped"
                ? "bg-amber-500"
                : state === "error"
                  ? "bg-red-500"
                  : "bg-zinc-900 dark:bg-zinc-100 uw-ai-shimmer"
          }`}
          style={{
            width: `${isRunning ? Math.max(percent, 6) : percent}%`,
          }}
        />
      </div>

      {/* Per-tab Step Rows */}
      <ul className="max-h-56 overflow-y-auto divide-y divide-zinc-200/55 dark:divide-zinc-800/55 sidebar-scroll">
        {steps.map((step) => {
          const isStepActive = step.status === "active";
          const isStepDone = step.status === "done";
          const isStepError = step.status === "error";
          const isStepStopped = step.status === "stopped";

          return (
            <li
              key={step.id}
              className={`px-3 py-2 flex items-start gap-2.5 text-[12px] transition-colors ${
                isStepActive
                  ? "bg-white dark:bg-[#23252C] uw-ai-shimmer"
                  : isStepDone
                    ? "bg-transparent"
                    : "opacity-75"
              }`}
            >
              <span className="shrink-0 w-4 h-4 mt-0.5 flex items-center justify-center">
                {isStepDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 uw-check-pop" />
                ) : isStepActive ? (
                  <Loader2 className="w-3.5 h-3.5 text-zinc-900 dark:text-zinc-100 animate-spin" />
                ) : isStepError ? (
                  <XCircle className="w-3.5 h-3.5 text-red-500" />
                ) : isStepStopped ? (
                  <Square className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 fill-current" />
                ) : (
                  <Circle className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-600" />
                )}
              </span>

              <div className="flex-1 min-w-0">
                <span
                  dir="auto"
                  className={`block truncate ${
                    isStepActive
                      ? "font-semibold text-zinc-950 dark:text-white"
                      : isStepDone
                        ? "font-medium text-zinc-800 dark:text-zinc-200"
                        : isStepError
                          ? "font-medium text-red-600 dark:text-red-400"
                          : "text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  {step.title}
                </span>
                {isStepError && step.error && (
                  <span
                    dir="auto"
                    className="block mt-0.5 text-[10px] leading-snug text-red-500/90 dark:text-red-400/90 line-clamp-2"
                  >
                    {step.error}
                  </span>
                )}
              </div>

              <span
                className={`shrink-0 mt-0.5 text-[10px] font-medium ${
                  isStepDone
                    ? "text-emerald-600 dark:text-emerald-400"
                    : isStepActive
                      ? "text-zinc-700 dark:text-zinc-300 font-mono-tabular"
                      : isStepError
                        ? "text-red-500"
                        : isStepStopped
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-zinc-400 dark:text-zinc-500"
                }`}
              >
                {isStepDone
                  ? "Done"
                  : isStepActive
                    ? step.progressText
                      ? `Working ${step.progressText}`
                      : "Working..."
                    : isStepError
                      ? "Failed"
                      : isStepStopped
                        ? "Stopped"
                        : "Queued"}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  open,
  pdf,
  activeTab,
  allTabs,
  canEdit,
  onApplyTabUpdate,
  onInsertHtml,
  onOpenTab,
  onTranslateAllTabs,
}) => {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [translatingAll, setTranslatingAll] = useState(false);
  const [liveLabel, setLiveLabel] = useState("");
  const [liveSteps, setLiveSteps] = useState<TaskTabStep[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const translatingMsgIdRef = useRef<string | null>(null);
  const activeThreadIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);

  const isBusy = sending || translatingAll;

  // Auto-resize composer textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [input]);

  // Cancel any in-flight request when switching PDF or unmounting
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [pdf.id]);

  // Load this project's isolated chat history whenever pdf.id changes
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setTranslatingAll(false);
    setLiveLabel("");
    setLiveSteps([]);
    const loaded = loadProjectThreads(pdf.id);
    setThreads(loaded);
    setActiveThreadId(null);
    setMessages([]);
    setShowHistory(false);
    setInput("");
  }, [pdf.id]);

  useEffect(() => {
    if (!showHistory) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, sending, liveSteps, open, showHistory]);

  const persistMessages = useCallback(
    (threadId: string, nextMessages: ChatMessage[], firstUserPrompt?: string) => {
      const now = Date.now();
      setThreads((prev) => {
        const exists = prev.find((t) => t.id === threadId);
        let updated: ChatThread[];
        if (exists) {
          updated = prev.map((t) =>
            t.id === threadId
              ? { ...t, messages: nextMessages, updatedAt: now }
              : t,
          );
        } else {
          const title = (firstUserPrompt || nextMessages[0]?.content || "New Chat")
            .trim()
            .slice(0, 60);
          updated = [
            { id: threadId, title, messages: nextMessages, updatedAt: now },
            ...prev,
          ];
        }
        updated.sort((a, b) => b.updatedAt - a.updatedAt);
        saveProjectThreads(pdf.id, updated);
        return updated;
      });
    },
    [pdf.id],
  );

  const quickPrompts = useMemo(() => {
    const items: Array<{ label: string; prompt: string; icon: "translate" | "proof" | "summary" }> = [
      {
        label:
          allTabs.length > 1
            ? `Translate all ${allTabs.length} tabs to Arabic`
            : "Translate this tab to Arabic",
        prompt:
          allTabs.length > 1
            ? "Translate all tabs in this PDF to Arabic"
            : "Translate this tab to Arabic",
        icon: "translate",
      },
      {
        label: "Proofread current tab",
        prompt: "Proofread and fix grammar in the current tab",
        icon: "proof",
      },
      {
        label: "Summarize current tab",
        prompt: "Summarize the current tab clearly",
        icon: "summary",
      },
    ];
    return items;
  }, [allTabs.length]);

  if (!open) return null;

  const handleStop = () => {
    if (!abortRef.current) return;
    abortRef.current.abort();
    // Immediately reflect stopped status in live UI
    setLiveSteps((prev) =>
      prev.map((step) => (step.status === "active" ? { ...step, status: "stopped" } : step)),
    );
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === msg.id ? null : curr));
      }, 1500);
    } catch {
      // clipboard denied silently
    }
  };

  const startNewChat = () => {
    if (isBusy) handleStop();
    setActiveThreadId(null);
    setMessages([]);
    setShowHistory(false);
    setInput("");
  };

  const openThread = (thread: ChatThread) => {
    if (isBusy) handleStop();
    setActiveThreadId(thread.id);
    setMessages(thread.messages);
    setShowHistory(false);
  };

  const deleteThread = (threadId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setThreads((prev) => {
      const next = prev.filter((t) => t.id !== threadId);
      saveProjectThreads(pdf.id, next);
      return next;
    });
    if (activeThreadId === threadId) {
      setActiveThreadId(null);
      setMessages([]);
    }
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || isBusy) return;
    setInput("");
    setShowHistory(false);

    const threadId =
      activeThreadId ||
      `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (!activeThreadId) {
      setActiveThreadId(threadId);
    }

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: text,
      timestamp: Date.now(),
    };
    const withUser = [...messages, userMsg];
    setMessages(withUser);
    persistMessages(threadId, withUser, text);

    if (!isAssistantConfigured()) {
      const infoMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: "assistant",
        content: getAssistantUnavailableMessage(text),
        action: "reply",
        timestamp: Date.now(),
      };
      const withInfo = [...withUser, infoMsg];
      setMessages(withInfo);
      persistMessages(threadId, withInfo, text);
      return;
    }

    const controller = new AbortController();
    const myRunId = ++runIdRef.current;
    abortRef.current = controller;

    const currentTabTitle = activeTab?.title || "Current tab";
    setLiveLabel(inferWorkingLabel(text, activeTab?.title || ""));
    setLiveSteps([{ id: activeTab?.id || "tab", title: currentTabTitle, status: "active" }]);
    setSending(true);

    try {
      const { cleanHtml, images } = stripImagesForAi(activeTab?.contentHtml || "");
      const res = await fetch(getAssistantEndpoint(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: text,
          pdfTitle: pdf.title,
          pdfLanguage: pdf.language,
          tabTitle: activeTab?.title || "",
          tabHtml: cleanHtml,
          tabCount: allTabs.length,
          tabTitles: allTabs.slice(0, 80).map((t) => t.title),
          activeTabIndex: Math.max(
            0,
            allTabs.findIndex((t) => t.id === activeTab?.id),
          ),
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        reply?: string;
        action?: ChatMessage["action"];
        updatedHtml?: string;
        updatedTitle?: string;
        targetTabIndex?: number;
        targetLanguage?: string;
        targetLangCode?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "Assistant request failed.");
      }

      const restoredHtml = data.updatedHtml
        ? restoreImagesFromAi(data.updatedHtml, images)
        : undefined;

      const resolvedSingleTab =
        data.action === "translate_tab"
          ? typeof data.targetTabIndex === "number" &&
            data.targetTabIndex >= 0 &&
            data.targetTabIndex < allTabs.length
            ? allTabs[data.targetTabIndex]
            : activeTab
          : null;

      const shouldAutoTranslateSingle =
        canEdit &&
        data.action === "translate_tab" &&
        Boolean(data.targetLanguage) &&
        Boolean(resolvedSingleTab);

      const shouldAutoTranslateAll =
        canEdit &&
        data.action === "translate_all" &&
        Boolean(data.targetLanguage) &&
        allTabs.length > 0;

      const assistantMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: "assistant",
        content: data.reply || "Done.",
        action: data.action || "reply",
        updatedHtml: restoredHtml,
        updatedTitle: data.updatedTitle || undefined,
        targetLanguage: data.targetLanguage || undefined,
        targetLangCode: data.targetLangCode || undefined,
        targetTabTitle: resolvedSingleTab?.title || activeTab?.title || undefined,
        targetTabId: resolvedSingleTab?.id || undefined,
        targetTabIndex:
          typeof data.targetTabIndex === "number" ? data.targetTabIndex : undefined,
        timestamp: Date.now(),
      };
      const withReply = [...withUser, assistantMsg];
      setMessages(withReply);
      persistMessages(threadId, withReply);

      if (shouldAutoTranslateSingle && resolvedSingleTab) {
        if (runIdRef.current === myRunId) {
          abortRef.current = null;
          setSending(false);
          setLiveLabel("");
          setLiveSteps([]);
        }
        void runTranslateAll(assistantMsg, false, [resolvedSingleTab.id]);
        return;
      }

      if (shouldAutoTranslateAll) {
        if (runIdRef.current === myRunId) {
          abortRef.current = null;
          setSending(false);
          setLiveLabel("");
          setLiveSteps([]);
        }
        void runTranslateAll(assistantMsg, false);
        return;
      }
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) {
        const stoppedMsg: ChatMessage = {
          id: `s_${Date.now()}`,
          role: "assistant",
          content: "Stopped.",
          action: "reply",
          stopped: true,
          timestamp: Date.now(),
        };
        const withStopped = [...withUser, stoppedMsg];
        setMessages(withStopped);
        persistMessages(threadId, withStopped);
      } else {
        const errMsg: ChatMessage = {
          id: `e_${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? err.message
              : "Could not reach the assistant right now. Try again.",
          action: "reply",
          isError: true,
          timestamp: Date.now(),
        };
        const withErr = [...withUser, errMsg];
        setMessages(withErr);
        persistMessages(threadId, withErr);
      }
    } finally {
      if (runIdRef.current === myRunId) {
        abortRef.current = null;
        setSending(false);
        setLiveLabel("");
        setLiveSteps([]);
      }
    }
  };

  const markApplied = (msgId: string) => {
    setMessages((prev) => {
      const next = prev.map((m) => (m.id === msgId ? { ...m, applied: true } : m));
      if (activeThreadIdRef.current) persistMessages(activeThreadIdRef.current, next);
      return next;
    });
  };

  const handleApplyReplace = (msg: ChatMessage) => {
    if (!msg.updatedHtml || !canEdit) return;
    onApplyTabUpdate(msg.updatedHtml, msg.updatedTitle);
    markApplied(msg.id);
  };

  const handleApplyInsert = (msg: ChatMessage) => {
    if (!msg.updatedHtml || !canEdit) return;
    onInsertHtml(msg.updatedHtml);
    markApplied(msg.id);
  };

  const runTranslateAll = async (
    msg: ChatMessage,
    resumeRemaining: boolean,
    onlyTabIds?: string[],
  ) => {
    if (!msg.targetLanguage || !canEdit || translatingAll) return;

    const targetTabs =
      onlyTabIds && onlyTabIds.length > 0
        ? allTabs.filter((t) => onlyTabIds.includes(t.id))
        : allTabs;
    if (targetTabs.length === 0) return;

    const skipTabIds = resumeRemaining
      ? (msg.taskSteps || []).filter((s) => s.status === "done").map((s) => s.id)
      : [];
    const skipSet = new Set(skipTabIds);

    const controller = new AbortController();
    const myRunId = ++runIdRef.current;
    abortRef.current = controller;
    translatingMsgIdRef.current = msg.id;

    const label = `Translating to ${msg.targetLanguage}`;
    const initialSteps: TaskTabStep[] = targetTabs.map((t) => ({
      id: t.id,
      title: t.title,
      status: skipSet.has(t.id) ? "done" : "pending",
    }));

    setTranslatingAll(true);
    setLiveLabel(label);
    setLiveSteps(initialSteps);

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? {
              ...m,
              taskLabel: label,
              taskState: "running",
              taskSteps: initialSteps,
            }
          : m,
      ),
    );

    let latestSteps: TaskTabStep[] = initialSteps;

    try {
      const result = await onTranslateAllTabs(msg.targetLanguage, msg.targetLangCode, {
        signal: controller.signal,
        onlyTabIds,
        skipTabIds,
        onProgress: (steps) => {
          latestSteps = steps;
          setLiveSteps(steps);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id
                ? {
                    ...m,
                    taskLabel: label,
                    taskState: "running",
                    taskSteps: steps,
                  }
                : m,
            ),
          );
        },
      });

      const finalState: "done" | "stopped" | "error" = result.stopped
        ? "stopped"
        : result.failed > 0
          ? "error"
          : "done";

      const finalizedSteps: TaskTabStep[] = latestSteps.map((s) =>
        result.stopped && s.status === "active" ? { ...s, status: "stopped" } : s,
      );

      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                applied: !result.stopped && result.failed === 0 && result.total > 0,
                taskLabel: result.stopped
                  ? `Translation stopped (${msg.targetLanguage})`
                  : result.failed > 0
                    ? `Translated to ${msg.targetLanguage} (${result.failed} failed)`
                    : `Translated to ${msg.targetLanguage}`,
                taskState: finalState,
                taskSteps: finalizedSteps,
              }
            : m,
        );
        if (activeThreadIdRef.current) persistMessages(activeThreadIdRef.current, next);
        return next;
      });
    } catch {
      const nextState: "stopped" | "error" = controller.signal.aborted ? "stopped" : "error";
      const finalizedSteps: TaskTabStep[] = latestSteps.map((s) =>
        s.status === "active" ? { ...s, status: nextState } : s,
      );
      setMessages((prev) => {
        const next: ChatMessage[] = prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                taskLabel: controller.signal.aborted
                  ? `Translation stopped (${msg.targetLanguage})`
                  : `Translation failed (${msg.targetLanguage})`,
                taskState: nextState,
                taskSteps: finalizedSteps,
              }
            : m,
        );
        if (activeThreadIdRef.current) persistMessages(activeThreadIdRef.current, next);
        return next;
      });
    } finally {
      if (runIdRef.current === myRunId) {
        abortRef.current = null;
        translatingMsgIdRef.current = null;
        setTranslatingAll(false);
        setLiveLabel("");
        setLiveSteps([]);
      }
    }
  };

  return (
    <aside
      dir="ltr"
      className="w-[320px] sm:w-[370px] shrink-0 bg-white dark:bg-[#16161A] border-s border-zinc-200/70 dark:border-zinc-800/80 flex flex-col min-h-0"
    >
      {/* Header */}
      <div className="h-12 px-3.5 flex items-center justify-between gap-2 border-b border-zinc-200/60 dark:border-zinc-800/60 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-[13px] font-semibold text-zinc-950 dark:text-white tracking-tight shrink-0">
              {showHistory ? "History" : "Assistant"}
            </span>
            {!showHistory && activeTab && (
              <>
                <span className="text-zinc-300 dark:text-zinc-700 shrink-0">·</span>
                <span
                  dir="auto"
                  className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate"
                >
                  {activeTab.title}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            title={showHistory ? "Back to chat" : "Chat history"}
            aria-label={showHistory ? "Back to chat" : "Chat history"}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              showHistory
                ? "bg-zinc-950 text-white dark:bg-white dark:text-zinc-950"
                : "text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <History className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={startNewChat}
            title="New chat"
            aria-label="New chat"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <SquarePen className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body: History OR Conversation */}
      {showHistory ? (
        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-1.5 sidebar-scroll">
          {threads.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
              <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 flex items-center justify-center mb-3 text-zinc-400">
                <History className="w-5 h-5" />
              </div>
              <p className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                No conversations yet
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 max-w-[200px]">
                Saved chats for this document will appear here.
              </p>
            </div>
          ) : (
            threads.map((thread) => {
              const isActive = thread.id === activeThreadId;
              return (
                <div
                  key={thread.id}
                  onClick={() => openThread(thread)}
                  className={`group flex items-start gap-2.5 px-3 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                    isActive
                      ? "bg-zinc-950 border-zinc-950 text-white dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-950"
                      : "bg-transparent border-zinc-200/70 dark:border-zinc-800/80 hover:bg-zinc-50 dark:hover:bg-[#1F2026] text-zinc-800 dark:text-zinc-200"
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-60" />
                  <div className="flex-1 min-w-0">
                    <div dir="auto" className="text-[12px] font-medium truncate">
                      {thread.title}
                    </div>
                    <div
                      className={`text-[10px] mt-1 flex items-center gap-1.5 font-mono-tabular ${
                        isActive ? "opacity-75" : "text-zinc-500 dark:text-zinc-400"
                      }`}
                    >
                      <span>{thread.messages.length} msgs</span>
                      <span>·</span>
                      <span>{formatThreadTime(thread.updatedAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => deleteThread(thread.id, e)}
                    title="Delete chat"
                    aria-label="Delete chat"
                    className={`w-6 h-6 rounded-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0 ${
                      isActive
                        ? "hover:bg-white/20 dark:hover:bg-black/15"
                        : "hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 hover:text-red-500"
                    }`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-4 space-y-5 sidebar-scroll">
          {messages.length === 0 && !sending && (
            <div className="h-full flex flex-col justify-center px-1 py-6 select-none">
              <div className="mb-5">
                <div className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-[#22232A] border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center mb-3 text-zinc-900 dark:text-zinc-100">
                  <Sparkles className="w-4 h-4" />
                </div>
                <h3 className="text-[14px] font-semibold text-zinc-950 dark:text-white tracking-tight">
                  ULTRAWRITE Assistant
                </h3>
                <p className="text-[12px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                  Edit, proofread, summarize, or translate tabs with live step-by-step progress.
                </p>
              </div>

              <div className="space-y-1.5">
                {quickPrompts.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => void sendMessage(item.prompt)}
                    className="w-full text-start px-3 py-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 bg-zinc-50/60 dark:bg-[#1B1C22] hover:bg-zinc-100/80 dark:hover:bg-[#23252C] transition-colors flex items-center gap-2.5 cursor-pointer group"
                  >
                    <span className="text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-white transition-colors shrink-0">
                      {item.icon === "translate" ? (
                        <Languages className="w-3.5 h-3.5" />
                      ) : item.icon === "proof" ? (
                        <Wand2 className="w-3.5 h-3.5" />
                      ) : (
                        <FileText className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <span className="text-[12px] font-medium text-zinc-800 dark:text-zinc-200 truncate">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => {
            if (msg.role === "user") {
              return (
                <div key={msg.id} className="flex flex-col items-end gap-1 uw-msg-in">
                  <div
                    dir="auto"
                    className="max-w-[88%] rounded-2xl rounded-ee-md bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 px-3.5 py-2.5 text-[13px] leading-[1.6] whitespace-pre-wrap break-words"
                  >
                    {msg.content}
                  </div>
                  {msg.timestamp && (
                    <span className="text-[10px] font-mono-tabular text-zinc-400 dark:text-zinc-500 px-1">
                      {formatMsgTime(msg.timestamp)}
                    </span>
                  )}
                </div>
              );
            }

            // Quiet stopped note
            if (msg.stopped) {
              return (
                <div
                  key={msg.id}
                  className="flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-400 py-0.5 uw-msg-in"
                >
                  <Square className="w-2.5 h-2.5 fill-current shrink-0" />
                  <span>Stopped</span>
                  {msg.timestamp && (
                    <>
                      <span className="text-zinc-300 dark:text-zinc-700">·</span>
                      <span className="font-mono-tabular text-zinc-400 dark:text-zinc-500">
                        {formatMsgTime(msg.timestamp)}
                      </span>
                    </>
                  )}
                </div>
              );
            }

            const isThisTranslating =
              translatingAll && translatingMsgIdRef.current === msg.id;

            return (
              <div key={msg.id} className="group flex flex-col gap-2.5 uw-msg-in">
                {/* Editorial Assistant Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
                      Assistant
                    </span>
                    {msg.timestamp && (
                      <>
                        <span className="text-zinc-300 dark:text-zinc-700">·</span>
                        <span className="text-[10px] font-mono-tabular text-zinc-400 dark:text-zinc-500">
                          {formatMsgTime(msg.timestamp)}
                        </span>
                      </>
                    )}
                  </div>
                  {!msg.isError && msg.content && (
                    <button
                      type="button"
                      onClick={() => void handleCopyMessage(msg)}
                      aria-label="Copy message"
                      title="Copy"
                      className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  )}
                </div>

                {/* Assistant Text Body */}
                {msg.isError ? (
                  <div
                    dir="auto"
                    className="flex items-start gap-2 rounded-xl border border-red-200/80 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/25 px-3 py-2.5 text-[12px] leading-relaxed text-red-700 dark:text-red-300 whitespace-pre-wrap break-words"
                  >
                    <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <span className="flex-1 min-w-0">{msg.content}</span>
                  </div>
                ) : (
                  <div
                    dir="auto"
                    className="text-[13px] leading-[1.68] text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-words"
                  >
                    {msg.content}
                  </div>
                )}

                {/* Action Card: replace_tab */}
                {canEdit && msg.action === "replace_tab" && msg.updatedHtml && (
                  <div className="rounded-xl border border-zinc-200/85 dark:border-zinc-800 bg-zinc-50/80 dark:bg-[#1B1C22] p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 flex items-center justify-center shrink-0 text-zinc-700 dark:text-zinc-200">
                        <Wand2 className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[12px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          Updated tab ready
                        </div>
                        <div
                          dir="auto"
                          className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate"
                        >
                          {msg.updatedTitle || msg.targetTabTitle || activeTab?.title || "Current tab"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={msg.applied}
                      onClick={() => handleApplyReplace(msg)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 transition-colors cursor-pointer ${
                        msg.applied
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 cursor-default"
                          : "bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90"
                      }`}
                    >
                      {msg.applied ? (
                        <>
                          <Check className="w-3.5 h-3.5 uw-check-pop" />
                          Applied
                        </>
                      ) : (
                        "Apply"
                      )}
                    </button>
                  </div>
                )}

                {/* Action Card: insert_text */}
                {canEdit && msg.action === "insert_text" && msg.updatedHtml && (
                  <div className="rounded-xl border border-zinc-200/85 dark:border-zinc-800 bg-zinc-50/80 dark:bg-[#1B1C22] p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 flex items-center justify-center shrink-0 text-zinc-700 dark:text-zinc-200">
                        <Plus className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[12px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          Content ready to insert
                        </div>
                        <div
                          dir="auto"
                          className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate"
                        >
                          {msg.targetTabTitle || activeTab?.title || "Current tab"}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={msg.applied}
                      onClick={() => handleApplyInsert(msg)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 transition-colors cursor-pointer ${
                        msg.applied
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 cursor-default"
                          : "bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90"
                      }`}
                    >
                      {msg.applied ? (
                        <>
                          <Check className="w-3.5 h-3.5 uw-check-pop" />
                          Inserted
                        </>
                      ) : (
                        "Insert"
                      )}
                    </button>
                  </div>
                )}

                {/* Action Card: translate_tab / translate_all */}
                {canEdit &&
                  (msg.action === "translate_all" || msg.action === "translate_tab") &&
                  msg.targetLanguage && (() => {
                    const isSingle = msg.action === "translate_tab";
                    const targetTabObj = isSingle
                      ? (msg.targetTabId ? allTabs.find((t) => t.id === msg.targetTabId) : null) ||
                        (typeof msg.targetTabIndex === "number" ? allTabs[msg.targetTabIndex] : null)
                      : null;
                    const singleIds = isSingle && targetTabObj ? [targetTabObj.id] : undefined;

                    return (
                      <div className="space-y-2">
                        {!isThisTranslating && (
                          <div className="rounded-xl border border-zinc-200/85 dark:border-zinc-800 bg-zinc-50/80 dark:bg-[#1B1C22] p-3 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-7 h-7 rounded-lg bg-zinc-200/70 dark:bg-zinc-800 flex items-center justify-center shrink-0 text-zinc-700 dark:text-zinc-200">
                                <Languages className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-[12px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                  Translate → {msg.targetLanguage}
                                </div>
                                <div
                                  dir="auto"
                                  className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 truncate"
                                >
                                  {isSingle
                                    ? msg.targetTabTitle || targetTabObj?.title || "1 tab"
                                    : `${allTabs.length} ${allTabs.length === 1 ? "tab" : "tabs"}`}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isSingle &&
                                targetTabObj &&
                                targetTabObj.id !== activeTab?.id &&
                                onOpenTab && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenTab(targetTabObj.id)}
                                    className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                  >
                                    Open
                                  </button>
                                )}
                              <button
                                type="button"
                                disabled={msg.applied || isBusy}
                                onClick={() => {
                                  const hasDone = Boolean(
                                    msg.taskSteps?.some((s) => s.status === "done"),
                                  );
                                  const canResume =
                                    !isSingle &&
                                    hasDone &&
                                    (msg.taskState === "stopped" || msg.taskState === "error");
                                  void runTranslateAll(msg, canResume, singleIds);
                                }}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                                  msg.applied
                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 cursor-default"
                                    : "bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90"
                                }`}
                              >
                                {msg.applied ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 uw-check-pop" />
                                    Done
                                  </>
                                ) : !isSingle &&
                                  msg.taskSteps?.some((s) => s.status === "done") &&
                                  (msg.taskState === "stopped" || msg.taskState === "error") ? (
                                  msg.taskSteps?.some((s) => s.status === "error") &&
                                  !msg.taskSteps?.some((s) => s.status === "pending" || s.status === "stopped")
                                    ? "Retry failed"
                                    : "Resume"
                                ) : msg.taskState === "error" || msg.taskState === "stopped" ? (
                                  "Retry"
                                ) : (
                                  "Start"
                                )}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Persisted or live step-by-step tab tracker */}
                        {msg.taskSteps && msg.taskSteps.length > 0 && (
                          <TaskProgressCard
                            label={msg.taskLabel || `Translating to ${msg.targetLanguage}`}
                            state={msg.taskState || "running"}
                            steps={msg.taskSteps}
                            onStop={isThisTranslating ? handleStop : undefined}
                          />
                        )}
                      </div>
                    );
                  })()}

                {/* Subtle hairline separator between assistant turns */}
                <div className="h-px bg-zinc-100 dark:bg-zinc-800/60 mt-1" />
              </div>
            );
          })}

          {/* Live animated progress card for active single chat/edit request */}
          {sending && (
            <TaskProgressCard
              label={liveLabel || `Working on “${activeTab?.title || "Current tab"}”`}
              state="running"
              steps={
                liveSteps.length > 0
                  ? liveSteps
                  : [{ id: activeTab?.id || "tab", title: activeTab?.title || "Current tab", status: "active" }]
              }
              onStop={handleStop}
            />
          )}

          <div ref={endRef} />
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (isBusy) {
            handleStop();
          } else {
            void sendMessage(input);
          }
        }}
        className="p-3 border-t border-zinc-200/60 dark:border-zinc-800/60 shrink-0"
      >
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-[#1C1D22] focus-within:border-zinc-400 dark:focus-within:border-zinc-600 transition-colors px-3 pt-2.5 pb-2">
          <textarea
            ref={textareaRef}
            dir="auto"
            value={input}
            rows={1}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!isBusy) void sendMessage(input);
              }
            }}
            placeholder={
              translatingAll
                ? "Translating tabs... press Stop to cancel"
                : "Ask to edit, proofread, or translate..."
            }
            disabled={translatingAll}
            className="w-full min-h-[24px] max-h-32 resize-none bg-transparent text-[13px] text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none leading-relaxed disabled:opacity-60"
          />
          <div className="flex items-center justify-between gap-2 mt-1.5">
            <span
              dir="auto"
              className="text-[10px] text-zinc-400 dark:text-zinc-500 truncate"
            >
              {translatingAll
                ? "Working across tabs"
                : sending
                  ? "Generating response..."
                  : activeTab
                    ? activeTab.title
                    : "Enter to send"}
            </span>

            {isBusy ? (
              <button
                type="button"
                onClick={handleStop}
                aria-label="Stop"
                title="Stop generating"
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-red-600 text-white hover:bg-red-700 text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send"
                title="Send"
                className="w-7 h-7 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center shrink-0 hover:opacity-85 disabled:opacity-25 transition-opacity cursor-pointer"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </form>
    </aside>
  );
};
