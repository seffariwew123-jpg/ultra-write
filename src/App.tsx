import { useCallback, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, X } from "lucide-react";
import { auth } from "./firebase";
import { getLanguageMeta, getUiStrings } from "./i18n/languages";
import { loadGoogleFonts } from "./data/fonts";
import { downloadPdfFile } from "./services/pdfExportService";
import {
  clearAllTrash,
  createPdfDocument,
  duplicatePdfDocument,
  ensureUserProfile,
  fetchMyPdfs,
  fetchPdfTabs,
  fetchPublicPdfs,
  fetchSelectedPdfsForMe,
  importPdfDocument,
  movePdfToTrash,
  permanentlyDeletePdf,
  restoreDeletedAccount,
  restorePdfFromTrash,
  saveAccountPreferences,
  scheduleAccountDeletion,
  updatePdfMeta,
} from "./services/storageService";
import { ExtractedPdfResult } from "./services/pdfImportService";
import {
  deleteImportedAssetsByPdf,
  saveImportedAssets,
} from "./services/importedAssetsStorage";
import {
  buildStoryFromEntries,
  deleteStory,
  deleteStoryProgress,
  downloadStoryAsZip,
  duplicateStory,
  listStories,
  saveStory,
  touchStoryOpened,
} from "./services/storyTimeStorage";
import {
  AccountPrivateSettings,
  AppView,
  PdfDocument,
  StoryPdfEntry,
  StoryTimeItem,
  ThemePreference,
  UserProfile,
  VisibilityMode,
} from "./types";
import { AuthLandingPage } from "./components/AuthLandingPage";
import { CreatePdfModal } from "./components/CreatePdfModal";
import { CreateStoryModal } from "./components/CreateStoryModal";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ImportPdfModal } from "./components/ImportPdfModal";
import { LegalView } from "./components/LegalView";
import { PdfEditorView } from "./components/PdfEditorView";
import {
  HomeView,
  PdfLibraryView,
  TrashView,
} from "./components/PdfCollectionViews";
import { SettingsView } from "./components/SettingsView";
import { SidebarLayout } from "./components/SidebarLayout";
import { StoryPdfReader } from "./components/StoryPdfReader";
import { StoryTimeView } from "./components/StoryTimeView";

const THEME_KEY = "ultrawrite_theme";
const LANG_KEY = "ultrawrite_lang";
const FONTS_KEY = "ultrawrite_custom_fonts";

interface ToastItem {
  id: number;
  message: string;
  tone: "info" | "success" | "error";
}

function resolveInitialTheme(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light" || saved === "system") return saved;
  } catch {
    // ignore storage errors
  }
  return "dark";
}

function resolveInitialLang(): string {
  try {
    return localStorage.getItem(LANG_KEY) || "en";
  } catch {
    return "en";
  }
}

function resolveInitialFonts(): string[] {
  try {
    const raw = localStorage.getItem(FONTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [authResolved, setAuthResolved] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [account, setAccount] = useState<AccountPrivateSettings | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const [themePreference, setThemePreference] = useState<ThemePreference>(resolveInitialTheme);
  const [language, setLanguage] = useState<string>(resolveInitialLang);
  const [customFonts, setCustomFonts] = useState<string[]>(resolveInitialFonts);

  const [activeView, setActiveView] = useState<AppView>("home");
  const [prevView, setPrevView] = useState<AppView>("home");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");

  const [myPdfs, setMyPdfs] = useState<PdfDocument[]>([]);
  const [publicPdfs, setPublicPdfs] = useState<PdfDocument[]>([]);
  const [selectedPdfs, setSelectedPdfs] = useState<PdfDocument[]>([]);
  const [loadingMyPdfs, setLoadingMyPdfs] = useState(false);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [activePdf, setActivePdf] = useState<PdfDocument | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [restoringAccount, setRestoringAccount] = useState(false);

  const [stories, setStories] = useState<StoryTimeItem[]>([]);
  const [loadingStories, setLoadingStories] = useState(false);
  const [createStoryOpen, setCreateStoryOpen] = useState(false);
  const [activeStory, setActiveStory] = useState<StoryTimeItem | null>(null);
  const [downloadingStoryId, setDownloadingStoryId] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastItem | null>(null);

  const showToast = useCallback(
    (message: string, tone: "info" | "success" | "error" = "info") => {
      const id = Date.now() + Math.random();
      setToast({ id, message, tone });
      window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, 3600);
    },
    [],
  );

  // Sync theme to document root
  useEffect(() => {
    const apply = () => {
      const prefersDark =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-color-scheme: dark)").matches;
      const isDark =
        themePreference === "dark" || (themePreference === "system" && prefersDark);
      document.documentElement.classList.toggle("dark", isDark);
    };
    apply();
    try {
      localStorage.setItem(THEME_KEY, themePreference);
    } catch {
      // ignore
    }
    if (themePreference !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => apply();
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [themePreference]);

  // Sync language & RTL/LTR direction
  useEffect(() => {
    const meta = getLanguageMeta(language);
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.dir;
    try {
      localStorage.setItem(LANG_KEY, meta.code);
    } catch {
      // ignore
    }
  }, [language]);

  // Load saved custom Google Fonts
  useEffect(() => {
    if (customFonts.length > 0) loadGoogleFonts(customFonts);
    try {
      localStorage.setItem(FONTS_KEY, JSON.stringify(customFonts.slice(0, 30)));
    } catch {
      // ignore
    }
  }, [customFonts]);

  const strings = useMemo(() => getUiStrings(language), [language]);

  // Auth listener
  const loadWorkspace = useCallback(
    async (uid: string) => {
      setLoadingMyPdfs(true);
      setLoadingLibrary(true);
      try {
        const mine = await fetchMyPdfs(uid);
        setMyPdfs(mine);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Could not load your PDFs.",
          "error",
        );
      } finally {
        setLoadingMyPdfs(false);
      }

      try {
        const [pub, sel] = await Promise.allSettled([
          fetchPublicPdfs(),
          fetchSelectedPdfsForMe(uid),
        ]);
        if (pub.status === "fulfilled") setPublicPdfs(pub.value);
        if (sel.status === "fulfilled") setSelectedPdfs(sel.value);
      } finally {
        setLoadingLibrary(false);
      }

      setLoadingStories(true);
      try {
        const localStories = await listStories(uid);
        setStories(localStories);
      } catch {
        setStories([]);
      } finally {
        setLoadingStories(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
        setAccount(null);
        setNeedsOnboarding(false);
        setMyPdfs([]);
        setPublicPdfs([]);
        setSelectedPdfs([]);
        setStories([]);
        setActiveStory(null);
        setActivePdf(null);
        setActiveView("home");
        setAuthResolved(true);
        return;
      }

      try {
        const { profile: p, account: a, needsOnboarding: needs } =
          await ensureUserProfile(nextUser);
        setProfile(p);
        setAccount(a);
        setNeedsOnboarding(needs);
        if (a.theme === "dark" || a.theme === "light" || a.theme === "system") {
          setThemePreference(a.theme);
        }
        if (a.language) setLanguage(a.language);
        if (Array.isArray(a.customFonts) && a.customFonts.length > 0) {
          setCustomFonts((prev) => Array.from(new Set([...prev, ...a.customFonts!])));
        }
        if (!needs && !(a.deletionDueAt > 0)) {
          await loadWorkspace(nextUser.uid);
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Could not initialize your account.",
          "error",
        );
      } finally {
        setAuthResolved(true);
      }
    });
    return () => unsub();
  }, [loadWorkspace, showToast]);

  const navigate = (view: AppView) => {
    if (view !== activeView && activeView !== "privacy" && activeView !== "terms") {
      setPrevView(activeView);
    }
    if (view !== "editor") {
      setActivePdf(null);
    }
    setActiveView(view);
    if (view === "library" && user) {
      setLoadingLibrary(true);
      Promise.allSettled([fetchPublicPdfs(), fetchSelectedPdfsForMe(user.uid)])
        .then(([pub, sel]) => {
          if (pub.status === "fulfilled") setPublicPdfs(pub.value);
          if (sel.status === "fulfilled") setSelectedPdfs(sel.value);
        })
        .finally(() => setLoadingLibrary(false));
    }
  };

  const handleSignOut = async () => {
    setDrawerOpen(false);
    await signOut(auth);
  };

  const handleChangeTheme = async (next: ThemePreference) => {
    setThemePreference(next);
    if (user && account) {
      setAccount({ ...account, theme: next });
      await saveAccountPreferences(user.uid, { theme: next }).catch(() => {});
    }
  };

  const handleChangeLanguage = async (langCode: string) => {
    setLanguage(langCode);
    if (user && account) {
      setAccount({ ...account, language: langCode });
      await saveAccountPreferences(user.uid, { language: langCode }).catch(() => {});
    }
  };

  const handleAddCustomFont = useCallback(
    (family: string) => {
      const clean = family.trim();
      if (!clean) return;
      setCustomFonts((prev) => {
        if (prev.some((f) => f.toLowerCase() === clean.toLowerCase())) return prev;
        const next = [...prev, clean].slice(-30);
        if (user) {
          void saveAccountPreferences(user.uid, { customFonts: next }).catch(() => {});
        }
        return next;
      });
    },
    [user],
  );

  const handleCreatePdf = async (data: {
    title: string;
    visibility: VisibilityMode;
    allowedUids: string[];
    allowedUsernames: string[];
  }) => {
    if (!profile) return;
    const { pdf } = await createPdfDocument({
      profile,
      title: data.title,
      visibility: data.visibility,
      allowedUids: data.allowedUids,
      allowedUsernames: data.allowedUsernames,
      language,
    });
    setMyPdfs((prev) => [pdf, ...prev]);
    if (pdf.visibility === "public") {
      setPublicPdfs((prev) => [pdf, ...prev]);
    }
    setActivePdf(pdf);
    setPrevView("home");
    setActiveView("editor");
    showToast(`Created "${pdf.title}".`, "success");
  };

  const handleImportPdf = async (data: {
    title: string;
    visibility: VisibilityMode;
    extracted: ExtractedPdfResult;
  }) => {
    if (!profile) return;
    const pdf = await importPdfDocument({
      profile,
      title: data.title,
      visibility: data.visibility,
      language: data.extracted.dir === "rtl" ? "ar" : language,
      chunks: data.extracted.chunks,
    });
    if (data.extracted.usedFonts?.length > 0) {
      loadGoogleFonts(data.extracted.usedFonts);
      data.extracted.usedFonts.forEach((font) => handleAddCustomFont(font));
    }
    if (data.extracted.assets.length > 0) {
      try {
        await saveImportedAssets(
          data.extracted.assets.map((asset) => ({ ...asset, pdfId: pdf.id })),
          { ownerId: profile.uid },
        );
      } catch {
        // Non-fatal: text document is already saved in Firestore
      }
    }
    setMyPdfs((prev) => [pdf, ...prev]);
    if (pdf.visibility === "public") {
      setPublicPdfs((prev) => [pdf, ...prev]);
    }
    setActivePdf(pdf);
    setPrevView("home");
    setActiveView("editor");
    const imgNote =
      data.extracted.imageCount > 0
        ? `, ${data.extracted.imageCount} images`
        : "";
    showToast(
      data.extracted.truncated
        ? `Imported first ${data.extracted.importedPages} of ${data.extracted.totalPages} pages${imgNote}.`
        : `Imported "${pdf.title}" (${data.extracted.importedPages} pages${imgNote}).`,
      "success",
    );
  };

  const handleOpenPdf = (pdf: PdfDocument) => {
    const now = Date.now();
    const updated: PdfDocument = { ...pdf, lastOpenedAt: now };
    setActivePdf(updated);
    setPrevView(activeView === "editor" ? prevView : activeView);
    setActiveView("editor");
    if (user && pdf.ownerId === user.uid) {
      setMyPdfs((prev) => prev.map((p) => (p.id === pdf.id ? updated : p)));
      void updatePdfMeta(pdf.id, { lastOpenedAt: now }).catch(() => {});
    }
  };

  const handleUpdatePdf = useCallback((next: PdfDocument) => {
    setActivePdf((cur) => (cur?.id === next.id ? next : cur));
    setMyPdfs((prev) => prev.map((p) => (p.id === next.id ? next : p)));
    setPublicPdfs((prev) => {
      const exists = prev.some((p) => p.id === next.id);
      if (next.visibility === "public" && !next.isTrashed) {
        return exists
          ? prev.map((p) => (p.id === next.id ? next : p))
          : [next, ...prev];
      }
      return prev.filter((p) => p.id !== next.id);
    });
    setSelectedPdfs((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  }, []);

  const handleDownloadPdf = async (pdf: PdfDocument) => {
    setDownloadingId(pdf.id);
    try {
      const tabs = await fetchPdfTabs(pdf.id);
      await downloadPdfFile(pdf, tabs, null, {
        scope: "all",
        pageSize: pdf.pageSize || "a4",
        pageColor: pdf.pageColor || "white",
        includeCoverPage: true,
        includeToc: tabs.length > 1,
        includePageNumbers: pdf.showPageNumbers ?? true,
        pageBreakBetweenTabs: true,
      });
      showToast(`Downloaded "${pdf.title}.pdf".`, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not download PDF.",
        "error",
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDuplicatePdf = async (pdf: PdfDocument) => {
    if (!profile) return;
    try {
      const copy = await duplicatePdfDocument(pdf, profile);
      setMyPdfs((prev) => [copy, ...prev]);
      showToast(`Duplicated "${pdf.title}".`, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not duplicate PDF.",
        "error",
      );
    }
  };

  const handleMoveToTrash = async (pdf: PdfDocument) => {
    try {
      const { deletedAt, purgeAt } = await movePdfToTrash(pdf.id);
      setMyPdfs((prev) =>
        prev.map((p) =>
          p.id === pdf.id ? { ...p, isTrashed: true, deletedAt, purgeAt } : p,
        ),
      );
      setPublicPdfs((prev) => prev.filter((p) => p.id !== pdf.id));
      setSelectedPdfs((prev) => prev.filter((p) => p.id !== pdf.id));
      showToast(`Moved "${pdf.title}" to Trash.`, "info");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not move PDF to Trash.",
        "error",
      );
    }
  };

  const handleRestorePdf = async (pdf: PdfDocument) => {
    try {
      await restorePdfFromTrash(pdf.id);
      const restored: PdfDocument = {
        ...pdf,
        isTrashed: false,
        deletedAt: 0,
        purgeAt: 0,
      };
      setMyPdfs((prev) => prev.map((p) => (p.id === pdf.id ? restored : p)));
      if (restored.visibility === "public") {
        setPublicPdfs((prev) => [restored, ...prev.filter((p) => p.id !== restored.id)]);
      }
      showToast(`Restored "${pdf.title}".`, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not restore PDF.",
        "error",
      );
    }
  };

  const handleDeleteForever = async (pdf: PdfDocument) => {
    try {
      await permanentlyDeletePdf(pdf.id);
      void deleteImportedAssetsByPdf(pdf.id).catch(() => {});
      setMyPdfs((prev) => prev.filter((p) => p.id !== pdf.id));
      showToast(`Permanently deleted "${pdf.title}".`, "info");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not delete PDF.",
        "error",
      );
    }
  };

  const handleClearAllTrash = async () => {
    try {
      await clearAllTrash(myPdfs);
      setMyPdfs((prev) => prev.filter((p) => !p.isTrashed));
      showToast("Trash cleared.", "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not clear Trash.",
        "error",
      );
    }
  };

  const handleScheduleDeletion = async () => {
    if (!user || !account) return;
    const { scheduledAt, dueAt } = await scheduleAccountDeletion(user.uid);
    setAccount({ ...account, deletionScheduledAt: scheduledAt, deletionDueAt: dueAt });
  };

  const handleRestoreAccount = async () => {
    if (!user || !account) return;
    setRestoringAccount(true);
    try {
      await restoreDeletedAccount(user.uid);
      setAccount({ ...account, deletionScheduledAt: 0, deletionDueAt: 0 });
      await loadWorkspace(user.uid);
      showToast("Account restored.", "success");
    } finally {
      setRestoringAccount(false);
    }
  };

  const handleCreateStory = async (data: { title: string; files: StoryPdfEntry[] }) => {
    if (!user) return;
    const item = buildStoryFromEntries({
      ownerId: user.uid,
      title: data.title,
      files: data.files,
    });
    await saveStory(item);
    setStories((prev) => [item, ...prev]);
    showToast(`Added "${item.title}".`, "success");
  };

  const handleOpenStory = (story: StoryTimeItem) => {
    setActiveStory(story);
    void touchStoryOpened(story)
      .then((updated) => {
        setStories((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      })
      .catch(() => {});
  };

  const handleDownloadStory = async (story: StoryTimeItem) => {
    setDownloadingStoryId(story.id);
    try {
      await downloadStoryAsZip(story);
      showToast(`Downloaded "${story.title}.zip".`, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not download story ZIP.",
        "error",
      );
    } finally {
      setDownloadingStoryId(null);
    }
  };

  const handleDuplicateStory = async (story: StoryTimeItem) => {
    try {
      const copy = await duplicateStory(story);
      setStories((prev) => [copy, ...prev]);
      showToast(`Duplicated "${story.title}".`, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not duplicate story.",
        "error",
      );
    }
  };

  const handleDeleteStory = async (story: StoryTimeItem) => {
    try {
      await deleteStory(story.id);
      deleteStoryProgress(story.id);
      setStories((prev) => prev.filter((s) => s.id !== story.id));
      setActiveStory((cur) => (cur?.id === story.id ? null : cur));
      showToast(`Deleted "${story.title}".`, "info");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not delete story.",
        "error",
      );
    }
  };

  const recentPdfs = useMemo(
    () =>
      [...myPdfs]
        .filter((p) => !p.isTrashed)
        .sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0)),
    [myPdfs],
  );

  const trashCount = useMemo(
    () => myPdfs.filter((p) => p.isTrashed).length,
    [myPdfs],
  );

  if (!authResolved) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#F4F4F5] dark:bg-[#18181B]">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-500 dark:text-zinc-400" />
      </div>
    );
  }

  // Signed-out or incomplete onboarding
  if (!user || !profile || needsOnboarding) {
    return (
      <ErrorBoundary>
        <AuthLandingPage
          forceOnboardingProfile={user && needsOnboarding ? profile : null}
          forceOnboardingProvider={
            user?.providerData?.some((p) => p.providerId === "google.com")
              ? "google"
              : "email"
          }
          onSuccess={() => {
            if (user) {
              setNeedsOnboarding(false);
              void loadWorkspace(user.uid);
            }
          }}
          onProfileCompleted={(nextProfile) => {
            setProfile(nextProfile);
            setNeedsOnboarding(false);
            if (user) void loadWorkspace(user.uid);
          }}
        />
      </ErrorBoundary>
    );
  }

  // Pending 30-day account deletion recovery gate
  if (account && account.deletionDueAt > 0) {
    const daysRemaining = Math.max(
      1,
      Math.ceil((account.deletionDueAt - Date.now()) / (24 * 60 * 60 * 1000)),
    );
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#F4F4F5] dark:bg-[#121215]">
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#1C1C20] p-6 space-y-5 shadow-xl text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 mx-auto flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-zinc-900 dark:text-white">
              Account Scheduled for Deletion
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Your ULTRAWRITE account will be permanently removed in{" "}
              <strong className="text-zinc-900 dark:text-white">{daysRemaining} days</strong>.
              You can restore it now or sign out.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={restoringAccount}
              onClick={() => void handleRestoreAccount()}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-sm font-semibold hover:opacity-90 cursor-pointer disabled:opacity-60"
            >
              {restoringAccount ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RotateCcw className="w-4 h-4" />
              )}
              Restore Account
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="py-2.5 px-4 rounded-xl border border-zinc-300 dark:border-zinc-700 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              {strings.logOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <SidebarLayout
        activeView={activeView}
        profile={profile}
        recentPdfs={recentPdfs}
        searchablePdfs={[...myPdfs, ...publicPdfs, ...selectedPdfs]}
        searchQuery={globalSearch}
        onSearchChange={setGlobalSearch}
        trashCount={trashCount}
        strings={strings}
        onNavigate={navigate}
        onOpenCreate={() => setCreateOpen(true)}
        onOpenPdf={handleOpenPdf}
        onSignOut={() => void handleSignOut()}
        drawerOpen={drawerOpen}
        onDrawerOpenChange={setDrawerOpen}
      >
        {activeView === "home" && (
          <HomeView
            pdfs={myPdfs}
            loading={loadingMyPdfs}
            searchQuery={globalSearch}
            strings={strings}
            downloadingId={downloadingId}
            onOpenCreate={() => setCreateOpen(true)}
            onOpenImport={() => setImportOpen(true)}
            onOpenPdf={handleOpenPdf}
            onDownloadPdf={(pdf) => void handleDownloadPdf(pdf)}
            onDuplicatePdf={(pdf) => void handleDuplicatePdf(pdf)}
            onMoveToTrash={(pdf) => void handleMoveToTrash(pdf)}
          />
        )}

        {activeView === "library" && (
          <PdfLibraryView
            currentUid={user.uid}
            publicPdfs={publicPdfs}
            selectedPdfs={selectedPdfs}
            loading={loadingLibrary}
            searchQuery={globalSearch}
            strings={strings}
            downloadingId={downloadingId}
            onOpenPdf={handleOpenPdf}
            onDownloadPdf={(pdf) => void handleDownloadPdf(pdf)}
          />
        )}

        {activeView === "storytime" && (
          <StoryTimeView
            stories={stories}
            loading={loadingStories}
            searchQuery={globalSearch}
            strings={strings}
            downloadingId={downloadingStoryId}
            onOpenNew={() => setCreateStoryOpen(true)}
            onOpenStory={handleOpenStory}
            onDownloadStory={(story) => void handleDownloadStory(story)}
            onDuplicateStory={(story) => void handleDuplicateStory(story)}
            onDeleteStory={handleDeleteStory}
          />
        )}

        {activeView === "trash" && (
          <TrashView
            pdfs={myPdfs}
            strings={strings}
            onRestore={(pdf) => void handleRestorePdf(pdf)}
            onDeleteForever={(pdf) => void handleDeleteForever(pdf)}
            onClearAll={handleClearAllTrash}
          />
        )}

        {activeView === "settings" && account && (
          <SettingsView
            account={account}
            themePreference={themePreference}
            userEmail={user.email}
            strings={strings}
            onChangeTheme={handleChangeTheme}
            onChangeLanguage={handleChangeLanguage}
            onScheduleDeletion={handleScheduleDeletion}
            onSignOut={handleSignOut}
          />
        )}

        {(activeView === "privacy" || activeView === "terms") && (
          <LegalView
            mode={activeView}
            onBack={() => setActiveView(prevView || "home")}
            onSwitchMode={(m) => setActiveView(m)}
          />
        )}

        {activeView === "editor" && activePdf && (
          <PdfEditorView
            pdf={activePdf}
            isOwner={activePdf.ownerId === user.uid}
            customFonts={customFonts}
            strings={strings}
            onBack={() => navigate(prevView === "editor" ? "home" : prevView)}
            onUpdatePdf={handleUpdatePdf}
            onAddCustomFont={handleAddCustomFont}
            onMoveToTrash={handleMoveToTrash}
            onDuplicatePdf={handleDuplicatePdf}
            onToast={showToast}
          />
        )}
      </SidebarLayout>

      <CreatePdfModal
        open={createOpen}
        strings={strings}
        onClose={() => setCreateOpen(false)}
        onFinish={handleCreatePdf}
      />

      <ImportPdfModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onFinish={handleImportPdf}
      />

      <CreateStoryModal
        open={createStoryOpen}
        onClose={() => setCreateStoryOpen(false)}
        onFinish={handleCreateStory}
      />

      {activeStory && (
        <StoryPdfReader
          storyId={activeStory.id}
          title={activeStory.title}
          files={activeStory.files}
          onClose={() => setActiveStory(null)}
          onDownloadZip={() => void handleDownloadStory(activeStory)}
          downloading={downloadingStoryId === activeStory.id}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[100] px-4 py-2.5 rounded-full shadow-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#222328] text-xs font-medium text-zinc-900 dark:text-white flex items-center gap-2 max-w-[90vw] animate-view-in">
          {toast.tone === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : toast.tone === "error" ? (
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
          ) : null}
          <span className="truncate">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer ms-1"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </ErrorBoundary>
  );
}
