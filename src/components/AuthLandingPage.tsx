import { useState } from "react";
import { UserProfile } from "../types";
import { AuthModal, ULTRA_BRAND_LOGO } from "./AuthModal";
import { LegalView } from "./LegalView";

interface AuthLandingPageProps {
  initialMode?: "signin" | "login";
  forceOnboardingProfile?: UserProfile | null;
  forceOnboardingProvider?: "google" | "email";
  onSuccess: () => void;
  onProfileCompleted?: (next: UserProfile) => void;
}

export function AuthLandingPage({
  initialMode = "login",
  forceOnboardingProfile,
  forceOnboardingProvider = "google",
  onSuccess,
  onProfileCompleted,
}: AuthLandingPageProps) {
  const [legalMode, setLegalMode] = useState<"privacy" | "terms" | null>(null);

  return (
    <div className="min-h-screen w-full relative overflow-hidden flex flex-col justify-between bg-[#F4F4F5] dark:bg-[#0C0C0E] text-zinc-950 dark:text-white">
      {/* Atmospheric Animated Brand Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      >
        <div
          className="absolute inset-0 opacity-[0.35] dark:opacity-[0.18]"
          style={{
            backgroundImage:
              "radial-gradient(currentColor 0.8px, transparent 0.8px)",
            backgroundSize: "28px 28px",
          }}
        />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] sm:w-[760px] sm:h-[760px] rounded-full bg-zinc-400/20 dark:bg-white/[0.045] blur-[120px]" />
        <div className="absolute left-1/2 top-1/2 w-[520px] h-[520px] sm:w-[760px] sm:h-[760px] rounded-full border border-zinc-900/[0.06] dark:border-white/[0.05] animate-logo-orbit" />

        <img
          src={ULTRA_BRAND_LOGO}
          alt=""
          className="absolute left-[6%] top-[14%] w-48 sm:w-72 aspect-square object-contain uw-logo-mark animate-logo-roam-1 will-change-transform"
        />
        <img
          src={ULTRA_BRAND_LOGO}
          alt=""
          className="absolute right-[4%] bottom-[12%] w-60 sm:w-96 aspect-square object-contain uw-logo-mark animate-logo-roam-2 will-change-transform"
        />
        <img
          src={ULTRA_BRAND_LOGO}
          alt=""
          className="absolute left-[46%] top-[6%] w-36 sm:w-56 aspect-square object-contain uw-logo-mark animate-logo-roam-3 will-change-transform"
        />
      </div>

      {/* Top-Left Brand Lockup */}
      <header className="relative z-10 w-full px-5 sm:px-8 pt-5 sm:pt-7 flex items-center justify-start" dir="ltr">
        <button
          type="button"
          onClick={() => setLegalMode(null)}
          className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 rounded-lg"
        >
          <span className="inline-flex w-8 h-8 sm:w-9 sm:h-9 items-center justify-center overflow-hidden shrink-0">
            <img
              src={ULTRA_BRAND_LOGO}
              alt="ULTRAWRITE logo"
              className="w-full h-full object-contain uw-logo-mark"
            />
          </span>
          <span className="font-display font-bold text-lg sm:text-xl tracking-tight text-zinc-950 dark:text-white">
            ULTRAWRITE
          </span>
        </button>
      </header>

      {/* Centered Auth Card */}
      <main className="relative z-10 flex-1 w-full flex items-center justify-center px-4 py-8 sm:py-10">
        {legalMode ? (
          <div className="w-full max-w-3xl max-h-[75vh] overflow-y-auto rounded-2xl shadow-2xl bg-white/95 dark:bg-[#16161A]/95 backdrop-blur-xl">
            <LegalView
              mode={legalMode}
              onBack={() => setLegalMode(null)}
              onSwitchMode={(m) => setLegalMode(m)}
            />
          </div>
        ) : (
          <div className="w-full flex flex-col items-center animate-view-in">
            <AuthModal
              open
              variant="page"
              initialMode={initialMode}
              forceOnboardingProfile={forceOnboardingProfile}
              forceOnboardingProvider={forceOnboardingProvider}
              onClose={() => {}}
              onSuccess={onSuccess}
              onProfileCompleted={onProfileCompleted}
            />
          </div>
        )}
      </main>

      {/* Bottom Legal Footer */}
      <footer className="relative z-10 w-full px-5 sm:px-8 pb-5 sm:pb-6 flex items-center justify-center">
        <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
          <button
            type="button"
            onClick={() => setLegalMode("privacy")}
            className={`hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap ${
              legalMode === "privacy" ? "text-zinc-950 dark:text-white underline underline-offset-4" : ""
            }`}
          >
            Privacy Policy
          </button>
          <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-600">
            ·
          </span>
          <button
            type="button"
            onClick={() => setLegalMode("terms")}
            className={`hover:text-zinc-950 dark:hover:text-white transition-colors whitespace-nowrap ${
              legalMode === "terms" ? "text-zinc-950 dark:text-white underline underline-offset-4" : ""
            }`}
          >
            Terms of Service
          </button>
        </div>
      </footer>
    </div>
  );
}
