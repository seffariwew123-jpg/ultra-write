import { useEffect, useRef, useState } from "react";
import ultraWriteLogoUrl from "../assets/ultrawrite-logo.png";
import { ArrowLeft, Check, KeyRound, Loader2, Lock, Mail, ShieldCheck, X } from "lucide-react";
import {
  attachPasswordToCurrentUser,
  formatAuthError,
  sendResetEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
} from "../firebase";
import {
  fetchAuthConfig,
  sendVerificationCode,
  verifyEmailCode,
} from "../services/authApi";
import { completeUserOnboarding, ensureUserProfile } from "../services/storageService";
import { UserProfile } from "../types";
import {
  DISPLAY_NAME_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  getDisplayNameLength,
  parseDobAndComputeAge,
  validateDisplayNameInput,
  validateUsernameInput,
} from "../utils/moderation";

const DOB_MONTHS = [
  { value: "01", label: "01 - Jan" },
  { value: "02", label: "02 - Feb" },
  { value: "03", label: "03 - Mar" },
  { value: "04", label: "04 - Apr" },
  { value: "05", label: "05 - May" },
  { value: "06", label: "06 - Jun" },
  { value: "07", label: "07 - Jul" },
  { value: "08", label: "08 - Aug" },
  { value: "09", label: "09 - Sep" },
  { value: "10", label: "10 - Oct" },
  { value: "11", label: "11 - Nov" },
  { value: "12", label: "12 - Dec" },
];

function getDaysInMonth(yearStr: string, monthStr: string): number {
  const m = Number(monthStr);
  if (!m || m < 1 || m > 12) return 31;
  const y = Number(yearStr) || 2000; // Default leap-friendly year before user picks year
  return new Date(y, m, 0).getDate();
}

export const ULTRA_BRAND_LOGO = ultraWriteLogoUrl;

interface AuthModalProps {
  open: boolean;
  variant?: "modal" | "page";
  initialMode?: "signin" | "login";
  forceOnboardingProfile?: UserProfile | null;
  forceOnboardingProvider?: "google" | "email";
  onClose: () => void;
  onSuccess: () => void;
  onProfileCompleted?: (next: UserProfile) => void;
}

type AuthStep =
  | "choose"
  | "verify_code"
  | "forgot_password"
  | "forgot_verify"
  | "onboarding";

export function SixCharCodeInput({
  value,
  onChange,
  disabled,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  const handleChar = (idx: number, raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!clean) {
      const next = [...value];
      next[idx] = "";
      onChange(next);
      return;
    }
    if (clean.length > 1) {
      const next = [...value];
      for (let i = 0; i < 6; i += 1) {
        next[i] = clean[i] || next[i] || "";
      }
      onChange(next);
      const focusIdx = Math.min(5, clean.length - 1);
      refs.current[focusIdx]?.focus();
      return;
    }
    const next = [...value];
    next[idx] = clean;
    onChange(next);
    if (idx < 5) {
      refs.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !value[idx] && idx > 0) {
      refs.current[idx - 1]?.focus();
    }
  };

  return (
    <div className="grid grid-cols-6 gap-2" dir="ltr">
      {value.map((char, idx) => (
        <input
          key={idx}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          type="text"
          maxLength={6}
          disabled={disabled}
          value={char}
          onChange={(e) => handleChar(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          aria-label={`Verification character ${idx + 1}`}
          className="h-12 text-center font-mono text-lg font-bold uppercase bg-zinc-100 dark:bg-[#26272B] border border-transparent rounded-xl text-zinc-950 dark:text-white focus:outline-none focus:ring-1 focus:ring-white/40 transition-colors"
        />
      ))}
    </div>
  );
}

export function AuthModal({
  open,
  variant = "modal",
  initialMode = "signin",
  forceOnboardingProfile,
  forceOnboardingProvider = "google",
  onClose,
  onSuccess,
  onProfileCompleted,
}: AuthModalProps) {
  const [mode, setMode] = useState<"signin" | "login">(initialMode);
  const [step, setStep] = useState<AuthStep>(
    forceOnboardingProfile ? "onboarding" : "choose",
  );
  const [providerMethod, setProviderMethod] = useState<"google" | "email">(
    forceOnboardingProvider,
  );
  const [emailCodeEnabled, setEmailCodeEnabled] = useState(false);

  const [email, setEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [codeChars, setCodeChars] = useState<string[]>(["", "", "", "", "", ""]);
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Forgot Password flow state
  const [resetEmail, setResetEmail] = useState("");
  const [resetVerified, setResetVerified] = useState(false);

  const [pendingProfile, setPendingProfile] = useState<UserProfile | null>(
    forceOnboardingProfile || null,
  );

  // Onboarding fields
  const [username, setUsername] = useState(forceOnboardingProfile?.username || "");
  const [displayName, setDisplayName] = useState(forceOnboardingProfile?.displayName || "");
  const [birthDate, setBirthDate] = useState(forceOnboardingProfile?.birthDate || "");
  const [googlePassword, setGooglePassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreateAccountHint, setShowCreateAccountHint] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetchAuthConfig().then((cfg) => {
      if (active) setEmailCodeEnabled(cfg.emailCodeEnabled);
    });
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    setShowCreateAccountHint(false);
    if (forceOnboardingProfile) {
      setStep("onboarding");
      setProviderMethod(forceOnboardingProvider);
      setPendingProfile(forceOnboardingProfile);
      setUsername((forceOnboardingProfile.username || "").slice(0, USERNAME_MAX_LENGTH));
      setDisplayName((forceOnboardingProfile.displayName || "").slice(0, DISPLAY_NAME_MAX_LENGTH));
      setBirthDate(forceOnboardingProfile.birthDate || "");
    } else {
      setMode(initialMode);
      setStep("choose");
      setPendingProfile(null);
    }
  }, [open, initialMode, forceOnboardingProfile, forceOnboardingProvider]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [resendCooldown]);

  if (!open) return null;

  const activeStep: AuthStep =
    forceOnboardingProfile && step === "choose" ? "onboarding" : step;

  const isOnboardingLocked = activeStep === "onboarding";

  const resetModalState = () => {
    setStep("choose");
    setEmailPassword("");
    setCodeChars(["", "", "", "", "", ""]);
    setSentNotice(null);
    setResendCooldown(0);
    setResetVerified(false);
    setPendingProfile(null);
    setGooglePassword("");
    setBirthDate("");
    setError(null);
    setNotice(null);
    setShowCreateAccountHint(false);
  };

  const handleCloseModal = () => {
    if (isOnboardingLocked) return;
    resetModalState();
    onClose();
  };

  const requestCodeFor = async (targetEmail: string, purpose: "auth" | "reset_password" = "auth") => {
    const res = await sendVerificationCode(targetEmail, purpose);
    setCodeChars(["", "", "", "", "", ""]);
    setSentNotice(`We sent a 6-character code to ${targetEmail}. Check your inbox or spam folder.`);
    setResendCooldown(res.retryAfterSeconds || 30);
  };

  // 1. Google Sign-In / Log in
  const handleGoogleStart = async () => {
    setError(null);
    setNotice(null);
    setShowCreateAccountHint(false);
    setLoading(true);
    let signedInThisAttempt = false;
    try {
      const cred = await signInWithGoogle();
      signedInThisAttempt = true;
      const { profile: ensured, needsOnboarding } = await ensureUserProfile(cred.user);
      setProviderMethod("google");
      setEmail(cred.user.email || "");
      setPendingProfile(ensured);
      setUsername((ensured.username || "").slice(0, USERNAME_MAX_LENGTH));
      setDisplayName((ensured.displayName || "").slice(0, DISPLAY_NAME_MAX_LENGTH));
      setBirthDate(ensured.birthDate || "");

      if (needsOnboarding && ensured.onboardingCompleted === false) {
        setStep("onboarding");
      } else {
        resetModalState();
        onSuccess();
      }
    } catch (err) {
      if (signedInThisAttempt) {
        await signOutUser().catch(() => {});
      }
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  // 2. Email & Password Log in / Sign up
  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (!emailPassword || emailPassword.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setError(null);
    setNotice(null);
    setShowCreateAccountHint(false);
    setLoading(true);
    try {
      setProviderMethod("email");

      if (mode === "login") {
        const cred = await signInWithEmail(cleanEmail, emailPassword);
        const { profile: ensured, needsOnboarding } = await ensureUserProfile(cred.user);
        if (needsOnboarding && ensured.onboardingCompleted === false) {
          setPendingProfile(ensured);
          setUsername((ensured.username || "").slice(0, USERNAME_MAX_LENGTH));
          setDisplayName((ensured.displayName || "").slice(0, DISPLAY_NAME_MAX_LENGTH));
          setBirthDate(ensured.birthDate || "");
          setStep("onboarding");
        } else {
          resetModalState();
          onSuccess();
        }
        return;
      }

      // Sign up mode
      const cred = await signUpWithEmail(cleanEmail, emailPassword);
      const { profile: ensured } = await ensureUserProfile(cred.user);
      setPendingProfile(ensured);
      const prefix = cleanEmail.split("@")[0].replace(/[^a-zA-Z0-9_.]/g, "_").slice(0, USERNAME_MAX_LENGTH);
      setUsername(
        (ensured.username || (prefix.length >= 3 ? prefix.toLowerCase() : `${prefix}_u`)).slice(
          0,
          USERNAME_MAX_LENGTH,
        ),
      );
      setDisplayName((ensured.displayName || prefix || "Explorer").slice(0, DISPLAY_NAME_MAX_LENGTH));
      setBirthDate("");
      setStep("onboarding");
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code || "")
          : "";

      if (
        mode === "login" &&
        (code === "auth/user-not-found" ||
          code === "auth/invalid-credential" ||
          code === "auth/invalid-login-credentials")
      ) {
        setError(
          "You don't have an account with this email yet, or the password is incorrect. Please create an account first.",
        );
        setShowCreateAccountHint(true);
      } else {
        setError(formatAuthError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  // 2b. Open Forgot Password screen
  const handleOpenForgotPassword = () => {
    setError(null);
    setNotice(null);
    setShowCreateAccountHint(false);
    setResetEmail(email.trim());
    setResetVerified(false);
    setSentNotice(null);
    setCodeChars(["", "", "", "", "", ""]);
    setStep("forgot_password");
  };

  // 2c. Send code / reset link for Forgot Password
  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = resetEmail.trim();
    if (!target) {
      setError("Please enter your email address.");
      return;
    }
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (emailCodeEnabled) {
        await requestCodeFor(target, "reset_password");
        setStep("forgot_verify");
      } else {
        await sendResetEmail(target);
        setNotice(
          `We sent a password reset link to ${target}. Open your inbox or spam folder to set a new password.`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("503") || msg.toLowerCase().includes("not configured")) {
        try {
          await sendResetEmail(target);
          setNotice(
            `We sent a password reset link to ${target}. Open your inbox or spam folder to set a new password.`,
          );
          return;
        } catch (fallbackErr) {
          setError(formatAuthError(fallbackErr));
          return;
        }
      }
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = codeChars.join("");
    if (code.length < 6) {
      setError("Enter all 6 characters of the verification code.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await verifyEmailCode(resetEmail.trim(), "reset_password", code);
      await sendResetEmail(resetEmail.trim()).catch(() => {});
      setResetVerified(true);
      setNotice(
        `Email verified! A secure password reset link has been sent to ${resetEmail.trim()} so you can choose a new password.`,
      );
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  // 3. Complete Onboarding: Username (max 20) + Display Name (max 20) + DOB (YYYY/MM/DD) + Password (required ONLY for Google)
  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim().replace(/^@/, "");
    const cleanDisplay = displayName.trim();

    const [yPart, mPart, dPart] = birthDate.split("/");
    if (!cleanUser || !cleanDisplay || !yPart || !mPart || !dPart) {
      setError("All fields are required to finish setting up your profile.");
      return;
    }
    const unError = validateUsernameInput(cleanUser);
    if (unError) {
      setError(unError);
      return;
    }
    const dnError = validateDisplayNameInput(cleanDisplay);
    if (dnError) {
      setError(dnError);
      return;
    }
    const dobResult = parseDobAndComputeAge(birthDate);
    if ("error" in dobResult) {
      setError(dobResult.error);
      return;
    }
    if (providerMethod === "google") {
      if (!googlePassword || googlePassword.length < 6) {
        setError("Please create a password (at least 6 characters) to complete your account.");
        return;
      }
    }

    setError(null);
    setLoading(true);
    try {
      const targetProfile = pendingProfile || forceOnboardingProfile || null;
      if (!targetProfile) {
        throw new Error("Account session not ready. Please try signing in again.");
      }

      if (providerMethod === "google" && googlePassword) {
        await attachPasswordToCurrentUser(googlePassword);
      }

      const completed = await completeUserOnboarding(targetProfile, {
        username: cleanUser,
        displayName: cleanDisplay,
        age: dobResult.age,
        birthDate: dobResult.birthDate,
      });

      onProfileCompleted?.(completed);
      resetModalState();
      onSuccess();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const isPage = variant === "page";

  const card = (
    <div
      className={
        isPage
          ? "w-full max-w-[420px] bg-white/90 dark:bg-[#16161A]/88 backdrop-blur-xl border border-zinc-200/80 dark:border-white/[0.08] rounded-2xl p-6 sm:p-7 space-y-5 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.2)] dark:shadow-[0_24px_80px_-16px_rgba(0,0,0,0.75)]"
          : "w-full max-w-md bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-[#2C2C32] rounded-2xl p-6 space-y-5 shadow-2xl animate-modal-in"
      }
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {!isPage && (
            <span className="inline-flex w-8 h-8 items-center justify-center overflow-hidden shrink-0">
              <img
                src={ULTRA_BRAND_LOGO}
                alt="ULTRAWRITE"
                className="w-full h-full object-contain uw-logo-mark"
              />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white truncate tracking-tight">
              {activeStep === "choose"
                ? mode === "login"
                  ? "Welcome back"
                  : "Create your account"
                : activeStep === "forgot_password" || activeStep === "forgot_verify"
                  ? "Reset Password"
                  : activeStep === "verify_code"
                    ? "Verify Your Email"
                    : "Complete Your Profile"}
            </h2>
            {isPage && activeStep === "choose" && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {mode === "login"
                  ? "Log in to return to your PDFs and stories."
                  : "Sign in to write, organize, and export story PDFs."}
              </p>
            )}
          </div>
        </div>

        {/* Hide X close button in page mode or during mandatory Complete Your Profile step */}
        {!isPage && !isOnboardingLocked && (
          <button
            type="button"
            onClick={handleCloseModal}
            className="w-9 h-9 flex items-center justify-center text-zinc-500 hover:text-zinc-950 dark:hover:text-white rounded-full hover:bg-zinc-100 dark:hover:bg-[#26272B] transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-200 text-xs rounded-xl px-3.5 py-3 leading-relaxed space-y-2">
          <p>{error}</p>
          {showCreateAccountHint && (
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError(null);
                setShowCreateAccountHint(false);
              }}
              className="text-xs font-semibold text-red-800 dark:text-white underline underline-offset-2"
            >
              Create an account now
            </button>
          )}
        </div>
      )}

        {notice && (
          <div className="bg-zinc-100 dark:bg-[#26272B] text-zinc-800 dark:text-zinc-100 text-xs rounded-xl px-3.5 py-3 leading-relaxed">
            {notice}
          </div>
        )}

        {/* STEP 1: Log in / Sign in (Google + Email & Password) */}
        {activeStep === "choose" && (
          <div className="space-y-4">
            {/* Segmented Mode Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-zinc-100 dark:bg-[#131316]">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                  setNotice(null);
                  setShowCreateAccountHint(false);
                }}
                className={`h-9 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                  mode === "login"
                    ? "bg-zinc-900 dark:bg-white text-white dark:text-black"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                  setNotice(null);
                  setShowCreateAccountHint(false);
                }}
                className={`h-9 text-xs font-semibold rounded-full transition-colors whitespace-nowrap ${
                  mode === "signin"
                    ? "bg-zinc-900 dark:bg-white text-white dark:text-black"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                }`}
              >
                Sign in
              </button>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleStart}
              className="w-full h-11 px-4 text-sm font-semibold rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black hover:opacity-90 disabled:opacity-50 transition-opacity flex items-center justify-center gap-2.5"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.28-.96 2.36-2.04 3.09v2.57h3.3c1.93-1.78 3.04-4.4 3.04-7.5 0-.68-.06-1.34-.18-1.99Z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.57c-.91.61-2.08.98-3.46.98-2.66 0-4.92-1.8-5.73-4.22H3.03v2.65C4.71 19.71 8.17 22 12.17 22Z"
                  />
                  <path
                    fill="currentColor"
                    d="M6.44 13.72a5.98 5.98 0 0 1 0-3.82V7.25H3.03a9.97 9.97 0 0 0 0 9.12l3.41-2.65Z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 5.68c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.24 2.63 14.93 1.6 12.17 1.6 8.17 1.6 4.71 3.89 3.03 7.25l3.41 2.65c.81-2.42 3.07-4.22 5.73-4.22Z"
                  />
                </svg>
              )}
              <span>{mode === "login" ? "Log in with Google" : "Sign in with Google"}</span>
            </button>

            <div className="flex items-center gap-3 text-[11px] text-zinc-500">
              <div className="flex-1 h-px bg-zinc-200 dark:bg-[#26272B]" />
              <span>or</span>
              <div className="flex-1 h-px bg-zinc-200 dark:bg-[#26272B]" />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Email
                </span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-11 bg-zinc-100 dark:bg-[#26272B] rounded-xl px-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30"
                />
              </label>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-password-input"
                    className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    Password
                  </label>
                  {mode === "login" && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleOpenForgotPassword}
                      className="text-xs text-zinc-600 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white hover:underline disabled:opacity-50"
                    >
                      Forget Password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password-input"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  placeholder={mode === "login" ? "Your password" : "Create password (6+ characters)"}
                  className="w-full h-11 bg-zinc-100 dark:bg-[#26272B] rounded-xl px-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 px-4 text-sm font-semibold rounded-full bg-zinc-200 dark:bg-[#26272B] text-zinc-950 dark:text-white hover:bg-zinc-300 dark:hover:bg-[#323339] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 mt-1"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                <span>{mode === "login" ? "Log in with Email" : "Create Account with Email"}</span>
              </button>
            </form>
          </div>
        )}

        {/* FORGOT PASSWORD: Step 1 (Send Code / Link) */}
        {activeStep === "forgot_password" && (
          <form onSubmit={handleSendReset} className="space-y-4">
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Enter your account email and we will send a verification code so you can reset your password.
            </p>
            <input
              type="email"
              required
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full h-11 bg-zinc-100 dark:bg-[#26272B] rounded-xl px-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 px-4 text-sm font-semibold rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black hover:opacity-90 disabled:opacity-50 transition-opacity flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
              <span>{emailCodeEnabled ? "Send Verification Code" : "Send Reset Link"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setNotice(null);
                setStep("choose");
              }}
              className="w-full flex items-center justify-center gap-1.5 text-xs text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white py-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Log in</span>
            </button>
          </form>
        )}

        {/* FORGOT PASSWORD: Step 2 (6-Char Code Verification) */}
        {activeStep === "forgot_verify" && (
          <form onSubmit={handleVerifyResetCode} className="space-y-4">
            {sentNotice && (
              <div className="bg-zinc-100 dark:bg-[#26272B] text-zinc-800 dark:text-zinc-200 text-xs rounded-xl p-3">
                {sentNotice}
              </div>
            )}

            <SixCharCodeInput
              value={codeChars}
              onChange={setCodeChars}
              disabled={loading || resetVerified}
            />

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setStep("forgot_password");
                }}
                className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              {!resetVerified && (
                <button
                  type="button"
                  disabled={loading || resendCooldown > 0}
                  onClick={async () => {
                    setError(null);
                    setLoading(true);
                    try {
                      await requestCodeFor(resetEmail.trim(), "reset_password");
                    } catch (err) {
                      setError(formatAuthError(err));
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="text-zinc-900 dark:text-zinc-200 hover:underline disabled:text-zinc-500 disabled:no-underline font-mono-tabular"
                >
                  {resendCooldown > 0 ? `Resend (${resendCooldown}s)` : "Resend code"}
                </button>
              )}
            </div>

            {!resetVerified ? (
              <button
                type="submit"
                disabled={loading || codeChars.join("").length < 6}
                className="w-full h-11 px-4 text-sm font-semibold rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black hover:opacity-90 disabled:opacity-50 transition-opacity flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>Verify Code</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setStep("choose");
                  setMode("login");
                  setNotice(null);
                }}
                className="w-full h-11 px-4 text-sm font-semibold rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black hover:opacity-90 transition-opacity"
              >
                Return to Log in
              </button>
            )}
          </form>
        )}

        {/* STEP 3: Mandatory Complete Your Profile (NO X button) */}
        {activeStep === "onboarding" && (
          <form onSubmit={handleCompleteOnboarding} className="space-y-3.5">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Please complete every required field to continue.</span>
            </div>

            <label className="space-y-1 block">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-300">
                <span>Username *</span>
                <span
                  className={`font-mono-tabular ${
                    username.length > USERNAME_MAX_LENGTH ? "text-red-400" : "text-zinc-500"
                  }`}
                >
                  {username.length}/{USERNAME_MAX_LENGTH}
                </span>
              </div>
              <input
                type="text"
                required
                minLength={3}
                maxLength={USERNAME_MAX_LENGTH}
                value={username}
                onChange={(e) => setUsername(e.target.value.slice(0, USERNAME_MAX_LENGTH))}
                placeholder="e.g. eren_scout"
                className="w-full h-11 bg-zinc-100 dark:bg-[#26272B] rounded-xl px-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30"
              />
            </label>

            <label className="space-y-1 block">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-300">
                <span>Display Name *</span>
                <span
                  className={`font-mono-tabular ${
                    getDisplayNameLength(displayName) > DISPLAY_NAME_MAX_LENGTH
                      ? "text-red-400"
                      : "text-zinc-500"
                  }`}
                >
                  {getDisplayNameLength(displayName)}/{DISPLAY_NAME_MAX_LENGTH}
                </span>
              </div>
              <input
                type="text"
                required
                maxLength={DISPLAY_NAME_MAX_LENGTH}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value.slice(0, DISPLAY_NAME_MAX_LENGTH))}
                placeholder="Your visible name (max 20 chars)"
                className="w-full h-11 bg-zinc-100 dark:bg-[#26272B] rounded-xl px-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30"
              />
            </label>

            {(() => {
              const currentYear = new Date().getFullYear();
              const maxYear = currentYear - 13;
              const minYear = currentYear - 120;
              const yearOptions: string[] = [];
              for (let y = maxYear; y >= minYear; y -= 1) {
                yearOptions.push(String(y));
              }

              const parts = birthDate.split("/");
              const dobYear = /^\d{4}$/.test(parts[0] || "") ? parts[0] : "";
              const dobMonth = /^\d{2}$/.test(parts[1] || "") ? parts[1] : "";
              const maxDays = getDaysInMonth(dobYear, dobMonth);
              const rawDay = /^\d{2}$/.test(parts[2] || "") ? parts[2] : "";
              const dobDay =
                rawDay && Number(rawDay) >= 1 && Number(rawDay) <= maxDays ? rawDay : "";

              const dayOptions = Array.from({ length: maxDays }, (_, idx) =>
                String(idx + 1).padStart(2, "0"),
              );

              const updateDobPart = (part: "year" | "month" | "day", val: string) => {
                const nextYear = part === "year" ? val : dobYear;
                const nextMonth = part === "month" ? val : dobMonth;
                const nextMaxDays = getDaysInMonth(nextYear, nextMonth);
                let nextDay = part === "day" ? val : dobDay;
                if (nextDay && Number(nextDay) > nextMaxDays) {
                  nextDay = String(nextMaxDays).padStart(2, "0");
                }
                if (!nextYear && !nextMonth && !nextDay) {
                  setBirthDate("");
                } else {
                  setBirthDate(`${nextYear}/${nextMonth}/${nextDay}`);
                }
                setError(null);
              };

              const fullDob =
                dobYear && dobMonth && dobDay ? `${dobYear}/${dobMonth}/${dobDay}` : "";
              const liveDobCheck = fullDob ? parseDobAndComputeAge(fullDob) : null;

              const selectCls =
                "w-full h-11 bg-zinc-100 dark:bg-[#26272B] rounded-xl px-2.5 text-sm text-zinc-950 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#3B82F6] transition-colors cursor-pointer";

              return (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-300">
                    <span>Date of Birth *</span>
                    {liveDobCheck && !("error" in liveDobCheck) ? (
                      <span className="font-mono-tabular text-emerald-600 dark:text-emerald-400">
                        Age: {liveDobCheck.age}
                      </span>
                    ) : (
                      <span className="text-zinc-500">13+</span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      aria-label="Birth Year"
                      required
                      value={dobYear}
                      onChange={(e) => updateDobPart("year", e.target.value)}
                      className={selectCls}
                    >
                      <option value="">Year</option>
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Birth Month"
                      required
                      value={dobMonth}
                      onChange={(e) => updateDobPart("month", e.target.value)}
                      className={selectCls}
                    >
                      <option value="">Month</option>
                      {DOB_MONTHS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Birth Day"
                      required
                      value={dobDay}
                      onChange={(e) => updateDobPart("day", e.target.value)}
                      className={selectCls}
                    >
                      <option value="">Day</option>
                      {dayOptions.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  {liveDobCheck && "error" in liveDobCheck && (
                    <p className="text-[11px] text-red-500 dark:text-red-400">
                      {liveDobCheck.error}
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Password is REQUIRED and shown LAST ONLY for Google Sign-In */}
            {providerMethod === "google" && (
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-300">
                  Password *
                </span>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={googlePassword}
                  onChange={(e) => setGooglePassword(e.target.value)}
                  placeholder="Create a password (6+ characters)"
                  className="w-full h-11 bg-zinc-100 dark:bg-[#26272B] rounded-xl px-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/30"
                />
              </label>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 px-4 text-sm font-semibold rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black hover:opacity-90 disabled:opacity-50 transition-opacity flex items-center justify-center gap-2 mt-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>Complete Setup</span>
            </button>
          </form>
        )}
      </div>
  );

  if (isPage) return card;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-backdrop-in">
      {card}
    </div>
  );
}
