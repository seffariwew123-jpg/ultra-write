import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  Home,
  Library,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  Shield,
  Trash2,
  X,
} from "lucide-react";
import { UiStrings } from "../i18n/languages";
import { AppView, PdfDocument, UserProfile } from "../types";
import { ULTRA_BRAND_LOGO } from "./AuthModal";
import { PdfFileIcon } from "./PdfFileIcon";
import { VisibilityBadge } from "./VisibilityBadge";

interface SidebarLayoutProps {
  activeView: AppView;
  profile: UserProfile | null;
  recentPdfs: PdfDocument[];
  searchablePdfs?: PdfDocument[];
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  trashCount: number;
  strings: UiStrings;
  onNavigate: (view: AppView) => void;
  onOpenCreate: () => void;
  onOpenPdf: (pdf: PdfDocument) => void;
  onSignOut: () => void;
  drawerOpen: boolean;
  onDrawerOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}

export function SidebarLayout({
  activeView,
  profile,
  recentPdfs,
  searchablePdfs,
  searchQuery,
  onSearchChange,
  trashCount,
  strings,
  onNavigate,
  onOpenCreate,
  onOpenPdf,
  onSignOut,
  drawerOpen,
  onDrawerOpenChange,
  children,
}: SidebarLayoutProps) {
  const [recentOpen, setRecentOpen] = useState(true);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [localTopSearch, setLocalTopSearch] = useState("");
  const topSearch = searchQuery !== undefined ? searchQuery : localTopSearch;
  const setTopSearch = (val: string) => {
    if (onSearchChange) onSearchChange(val);
    else setLocalTopSearch(val);
  };
  const [topSearchOpen, setTopSearchOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [policiesOpen, setPoliciesOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const accountWrapRef = useRef<HTMLDivElement>(null);
  const topSearchWrapRef = useRef<HTMLDivElement>(null);

  const isEditorView = activeView === "editor";

  useEffect(() => {
    setAvatarFailed(false);
  }, [profile?.avatarUrl]);

  useEffect(() => {
    if (!accountMenuOpen && !topSearchOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (accountWrapRef.current && !accountWrapRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
        setPoliciesOpen(false);
      }
      if (topSearchWrapRef.current && !topSearchWrapRef.current.contains(e.target as Node)) {
        setTopSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [accountMenuOpen, topSearchOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDrawerOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, onDrawerOpenChange]);

  const closeSidebar = () => {
    setAccountMenuOpen(false);
    setPoliciesOpen(false);
    onDrawerOpenChange(false);
  };

  const handleNav = (view: AppView) => {
    closeSidebar();
    onNavigate(view);
  };

  const q = sidebarSearch.trim().toLowerCase();
  const filteredRecent = recentPdfs
    .filter((p) => !p.isTrashed)
    .filter((p) => !q || p.title.toLowerCase().includes(q))
    .slice(0, 20);

  const navItems: Array<{ id: AppView; label: string; icon: typeof Home; count?: number }> = [
    { id: "home", label: strings.home, icon: Home },
    { id: "library", label: strings.pdfLibrary, icon: Library },
    { id: "storytime", label: strings.storyTime, icon: BookOpen },
    { id: "trash", label: strings.trash, icon: Trash2, count: trashCount },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white dark:bg-[#131316]">
      {/* Fixed top section */}
      <div className="shrink-0 px-4 pt-4 pb-2 space-y-4">
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => handleNav("home")}
            className="flex items-center gap-2 text-left whitespace-nowrap shrink-0"
            dir="ltr"
          >
            <span className="inline-flex w-7 h-7 items-center justify-center overflow-hidden shrink-0">
              <img
                src={ULTRA_BRAND_LOGO}
                alt="ULTRAWRITE"
                className="w-full h-full object-contain uw-logo-mark"
              />
            </span>
            <span className="font-display font-bold text-base tracking-tight text-zinc-950 dark:text-white">
              ULTRAWRITE
            </span>
          </button>

          <button
            type="button"
            onClick={closeSidebar}
            className="w-8 h-8 flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white rounded-full hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors shrink-0"
            aria-label="Close sidebar"
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-180" />
          </button>
        </div>

        {/* Centered Pill Create+ Button (opens Create PDF Modal in center of screen) */}
        <div className="flex justify-center">
          <button
            type="button"
            dir="ltr"
            onClick={() => {
              closeSidebar();
              onOpenCreate();
            }}
            className="w-[78%] h-10 flex items-center justify-center gap-2 px-5 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-sm font-semibold hover:opacity-90 transition-all active:scale-[0.98]"
          >
            <span>{strings.create}</span>
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Primary Nav: Home / PDF Library / Story Time / Trash */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full h-10 flex items-center justify-between gap-2 px-3 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-zinc-200 dark:bg-[#26272B] text-zinc-950 dark:text-white"
                    : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#26272B]/70 hover:text-zinc-950 dark:hover:text-white"
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 text-zinc-900 dark:text-white shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === "number" && item.count > 0 && (
                  <span className="text-[11px] font-mono-tabular text-zinc-500 dark:text-zinc-400 shrink-0">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-1.5">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-zinc-400 absolute start-3.5 pointer-events-none" />
              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search recent PDFs..."
                aria-label="Search recent PDFs"
                className="w-full h-9 rounded-full bg-zinc-100 dark:bg-[#26272B] ps-9 pe-8 text-xs text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400/40"
              />
              {sidebarSearch && (
                <button
                  type="button"
                  onClick={() => setSidebarSearch("")}
                  aria-label="Clear search"
                  className="absolute end-2.5 p-0.5 rounded-full text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </nav>
      </div>

      {/* Scrollable Recent PDFs Section */}
      <div className="flex-1 min-h-0 flex flex-col px-4 pt-2 pb-2">
        <div className="px-2 pb-1.5 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setRecentOpen((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-200 transition-colors"
          >
            <span>{strings.recent}</span>
            {recentOpen || q ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
            )}
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto sidebar-scroll pe-1">
          {(recentOpen || q) &&
            (filteredRecent.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-zinc-500">{strings.noRecent}</p>
            ) : (
              <div className="space-y-0.5 pb-2">
                {filteredRecent.map((pdf) => (
                  <button
                    key={pdf.id}
                    type="button"
                    onClick={() => {
                      closeSidebar();
                      onOpenPdf(pdf);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors text-start"
                  >
                    <PdfFileIcon size="sm" />
                    <span className="flex-1 min-w-0 text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {pdf.title}
                    </span>
                    <VisibilityBadge visibility={pdf.visibility} compact />
                  </button>
                ))}
              </div>
            ))}
        </div>
      </div>

      {/* Bottom Flush Account Strip (3 menu buttons: Settings, Policies, Log Out) */}
      <div
        ref={accountWrapRef}
        className="relative shrink-0 w-full border-t border-zinc-200 dark:border-[#242429] bg-zinc-50 dark:bg-[#131316]"
      >
        {profile && (
          <>
            {accountMenuOpen && (
              <div className="absolute bottom-full mb-2 inset-x-2.5 z-50 bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-[#2C2C32] rounded-2xl shadow-2xl p-1.5 space-y-0.5 animate-modal-in">
                <button
                  type="button"
                  onClick={() => handleNav("settings")}
                  className="w-full h-9 flex items-center gap-2.5 px-3 rounded-xl text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors text-start"
                >
                  <Settings className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <span>{strings.settings}</span>
                </button>

                <div
                  className="relative"
                  onMouseEnter={() => setPoliciesOpen(true)}
                  onMouseLeave={() => setPoliciesOpen(false)}
                >
                  <button
                    type="button"
                    onClick={() => setPoliciesOpen((v) => !v)}
                    className={`w-full h-9 flex items-center justify-between gap-2 px-3 rounded-xl text-xs font-semibold transition-colors text-start ${
                      policiesOpen
                        ? "bg-zinc-100 dark:bg-[#26272B] text-zinc-950 dark:text-white"
                        : "text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-[#26272B]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Shield className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                      <span>{strings.policies}</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-500 shrink-0 rtl:rotate-180" />
                  </button>

                  {policiesOpen && (
                    <div className="mt-1 lg:mt-0 lg:absolute lg:start-full lg:bottom-0 lg:ms-2 lg:w-48 bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-[#2C2C32] rounded-2xl shadow-2xl p-1.5 space-y-0.5 z-50 animate-modal-in">
                      <button
                        type="button"
                        onClick={() => handleNav("privacy")}
                        className="w-full h-9 flex items-center gap-2.5 px-3 rounded-xl text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors text-start"
                      >
                        <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <span>{strings.privacyPolicy}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNav("terms")}
                        className="w-full h-9 flex items-center gap-2.5 px-3 rounded-xl text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors text-start"
                      >
                        <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                        <span>{strings.termsOfService}</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    closeSidebar();
                    onSignOut();
                  }}
                  className="w-full h-9 flex items-center gap-2.5 px-3 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors text-start"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>{strings.logOut}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setAccountMenuOpen((v) => !v);
                setPoliciesOpen(false);
              }}
              aria-expanded={accountMenuOpen}
              className={`w-full px-4 py-3.5 flex items-center gap-3 transition-colors text-start ${
                accountMenuOpen
                  ? "bg-zinc-200/70 dark:bg-[#26272B]"
                  : "hover:bg-zinc-100 dark:hover:bg-[#1D1E22]"
              }`}
            >
              {profile.avatarUrl && !avatarFailed ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-10 h-10 rounded-full object-cover shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-sm font-bold flex items-center justify-center shrink-0">
                  {profile.displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                  {profile.displayName}
                </div>
                <div className="text-xs text-zinc-500 truncate">@{profile.username}</div>
              </div>
              <ChevronUp
                className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200 ${
                  accountMenuOpen ? "rotate-180" : "rotate-0"
                }`}
              />
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F4F5] dark:bg-[#18181B] text-zinc-950 dark:text-white relative">
      {/* Overlay Drawer */}
      <div
        className={`fixed inset-0 z-50 flex transition-opacity duration-200 ${
          drawerOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        aria-hidden={!drawerOpen}
      >
        <div
          className="fixed inset-0 bg-black/65 backdrop-blur-xs transition-opacity duration-200"
          onClick={closeSidebar}
        />
        <aside
          className={`relative w-72 max-w-[82vw] border-e border-zinc-200 dark:border-[#242429] h-full z-10 shadow-2xl transform transition-transform duration-250 ease-out ${
            drawerOpen
              ? "translate-x-0"
              : "-translate-x-full rtl:translate-x-full"
          }`}
        >
          {renderSidebarContent()}
        </aside>
      </div>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {!isEditorView && (
          <header className="sticky top-0 z-30 bg-[#F4F4F5]/90 dark:bg-[#18181B]/90 backdrop-blur-md px-4 py-3 lg:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => onDrawerOpenChange(true)}
                aria-label="Open menu"
                className="w-10 h-10 -ms-1 flex items-center justify-center rounded-full text-zinc-700 dark:text-white hover:bg-zinc-200 dark:hover:bg-[#26272B] transition-colors shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => handleNav("home")}
                className="flex items-center gap-2 whitespace-nowrap shrink-0"
                dir="ltr"
              >
                <img
                  src={ULTRA_BRAND_LOGO}
                  alt="ULTRAWRITE"
                  className="w-6 h-6 object-contain uw-logo-mark"
                />
                <span className="font-display font-bold text-sm sm:text-base tracking-tight text-zinc-950 dark:text-white">
                  ULTRAWRITE
                </span>
              </button>
            </div>

            <div ref={topSearchWrapRef} className="relative w-full max-w-[220px] sm:max-w-xs">
              <Search className="w-4 h-4 text-zinc-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={topSearch}
                onFocus={() => setTopSearchOpen(true)}
                onChange={(e) => {
                  setTopSearch(e.target.value);
                  setTopSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setTopSearchOpen(false);
                    e.currentTarget.blur();
                  }
                }}
                placeholder={activeView === "storytime" ? "Search stories..." : strings.searchPdfs}
                aria-label={strings.search}
                className="w-full h-9 rounded-full bg-white dark:bg-[#26272B] border border-zinc-200 dark:border-[#34353B] ps-9 pe-8 text-xs sm:text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400/35"
              />
              {topSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setTopSearch("");
                    setTopSearchOpen(false);
                  }}
                  aria-label="Clear search"
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {activeView !== "storytime" && topSearchOpen && topSearch.trim().length > 0 && (() => {
                const pool = searchablePdfs && searchablePdfs.length > 0 ? searchablePdfs : recentPdfs;
                const needle = topSearch.trim().toLowerCase();
                const unique = new Map<string, PdfDocument>();
                for (const item of pool) {
                  if (item.isTrashed) continue;
                  if (
                    item.title.toLowerCase().includes(needle) ||
                    item.ownerUsername.toLowerCase().includes(needle) ||
                    item.ownerName.toLowerCase().includes(needle)
                  ) {
                    unique.set(item.id, item);
                  }
                }
                const matches = Array.from(unique.values()).slice(0, 8);
                return (
                  <div className="absolute top-full end-0 mt-2 w-72 sm:w-80 max-h-80 overflow-y-auto rounded-2xl border border-zinc-200 dark:border-[#34353B] bg-white dark:bg-[#1E1F23] shadow-2xl p-1.5 z-50">
                    {matches.length === 0 ? (
                      <div className="px-3 py-4 text-center text-xs text-zinc-500">
                        No matching PDFs
                      </div>
                    ) : (
                      matches.map((pdf) => (
                        <button
                          key={pdf.id}
                          type="button"
                          onClick={() => {
                            setTopSearchOpen(false);
                            setTopSearch("");
                            onOpenPdf(pdf);
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-[#2A2B31] text-start transition-colors cursor-pointer"
                        >
                          <PdfFileIcon size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                              {pdf.title}
                            </div>
                            <div className="text-[11px] text-zinc-500 truncate">
                              @{pdf.ownerUsername}
                            </div>
                          </div>
                          <VisibilityBadge visibility={pdf.visibility} compact />
                        </button>
                      ))
                    )}
                  </div>
                );
              })()}
            </div>
          </header>
        )}

        <main className="flex-1 min-h-0 flex flex-col">{children}</main>
      </div>
    </div>
  );
}
