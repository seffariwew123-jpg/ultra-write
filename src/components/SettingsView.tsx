import { useState } from "react";
import {
  AlertTriangle,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Trash2,
} from "lucide-react";
import { SUPPORTED_LANGUAGES, UiStrings } from "../i18n/languages";
import { AccountPrivateSettings, ThemePreference } from "../types";

interface SettingsViewProps {
  account: AccountPrivateSettings;
  themePreference: ThemePreference;
  userEmail: string | null;
  strings: UiStrings;
  onChangeTheme: (theme: ThemePreference) => Promise<void>;
  onChangeLanguage: (langCode: string) => Promise<void>;
  onScheduleDeletion: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SettingsView({
  account,
  themePreference,
  userEmail,
  strings,
  onChangeTheme,
  onChangeLanguage,
  onScheduleDeletion,
  onSignOut,
}: SettingsViewProps) {
  const [deleteStage, setDeleteStage] = useState<"idle" | "confirm">("idle");

  const handleStartDelete = () => {
    setDeleteStage("confirm");
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-5 animate-view-in">
      <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-white">
        {strings.settings}
      </h1>

      {/* Theme & Language */}
      <section className="bg-white dark:bg-[#26272B] rounded-2xl p-6 space-y-5">
        <div className="space-y-2.5">
          <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 block">
            {strings.theme}
          </label>
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onChangeTheme("dark")}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-full text-xs sm:text-sm font-medium transition-colors ${
                themePreference === "dark"
                  ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                  : "bg-zinc-100 dark:bg-[#18181B] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-[#323339]"
              }`}
            >
              <Moon className="w-4 h-4 shrink-0" />
              <span>{strings.dark}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme("light")}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-full text-xs sm:text-sm font-medium transition-colors ${
                themePreference === "light"
                  ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                  : "bg-zinc-100 dark:bg-[#18181B] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-[#323339]"
              }`}
            >
              <Sun className="w-4 h-4 shrink-0" />
              <span>{strings.light}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme("system")}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-full text-xs sm:text-sm font-medium transition-colors ${
                themePreference === "system"
                  ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                  : "bg-zinc-100 dark:bg-[#18181B] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-[#323339]"
              }`}
            >
              <Monitor className="w-4 h-4 shrink-0" />
              <span>{strings.system}</span>
            </button>
          </div>
        </div>

        <div className="space-y-2 pt-4 border-t border-zinc-200 dark:border-[#34353B]">
          <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 block">
            {strings.language}
          </label>
          <select
            value={account.language}
            onChange={(e) => onChangeLanguage(e.target.value)}
            className="w-full bg-zinc-100 dark:bg-[#18181B] rounded-xl px-3.5 py-2.5 text-sm text-zinc-950 dark:text-white focus:outline-none"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeName} ({lang.name})
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Delete Account */}
      <section className="bg-white dark:bg-[#26272B] rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-semibold text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{strings.deleteAccount}</span>
        </div>
        <p className="text-xs text-zinc-500 leading-relaxed">
          Deleting your account schedules a 30-day deactivation window before permanent removal. You can restore it by signing back in during those 30 days.
        </p>

        {deleteStage === "idle" && (
          <button
            type="button"
            onClick={handleStartDelete}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{strings.deleteAccount}</span>
          </button>
        )}

        {deleteStage === "confirm" && (
          <div className="flex flex-wrap items-center gap-2 pt-1 animate-modal-in">
            <button
              type="button"
              onClick={onScheduleDeletion}
              className="px-4 py-2 text-xs font-medium bg-red-600 text-white rounded-xl hover:bg-red-500"
            >
              Confirm 30-Day Deactivation
            </button>
            <button
              type="button"
              onClick={() => setDeleteStage("idle")}
              className="px-3 py-2 text-xs text-zinc-500"
            >
              {strings.cancel}
            </button>
          </div>
        )}
      </section>

      {/* Log Out */}
      <section className="bg-white dark:bg-[#26272B] rounded-2xl p-5 flex items-center justify-between gap-3 text-xs">
        <span className="text-zinc-500 dark:text-zinc-400 truncate">{userEmail || "Signed in"}</span>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black hover:opacity-90 shrink-0 transition-opacity"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{strings.logOut}</span>
        </button>
      </section>
    </div>
  );
}
