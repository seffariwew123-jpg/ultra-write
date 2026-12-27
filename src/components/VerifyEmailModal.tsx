import { useEffect, useState } from "react";
import { Loader2, Mail, ShieldCheck, X } from "lucide-react";
import {
  reloadAndCheckEmailVerified,
  sendFirebaseVerificationEmail,
} from "../firebase";

interface VerifyEmailModalProps {
  open: boolean;
  email: string;
  onClose: () => void;
  onVerified: () => Promise<void>;
}

export function VerifyEmailModal({
  open,
  email,
  onClose,
  onVerified,
}: VerifyEmailModalProps) {
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNotice(null);
    setSent(false);
  }, [open]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  if (!open) return null;

  const handleSendLink = async () => {
    if (!email) {
      setError("No email address found for your account.");
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await sendFirebaseVerificationEmail();
      setSent(true);
      setCooldown(30);
      setNotice(
        `We sent a verification link to ${email}. Open your inbox or spam folder, click the link, then tap "I've Verified".`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not send verification email right now. Please try again shortly.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerified = async () => {
    setError(null);
    setBusy(true);
    try {
      const verified = await reloadAndCheckEmailVerified();
      if (!verified) {
        setError("Your email is not verified yet. Please click the link we sent to your inbox first.");
        return;
      }
      await onVerified();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check verification status.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-backdrop-in">
      <div className="w-full max-w-sm bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-[#2C2C32] rounded-2xl p-6 space-y-5 shadow-2xl animate-modal-in">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-zinc-950 dark:text-white" />
            <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
              Verify Your Email
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#26272B] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
          Send a Firebase verification link to{" "}
          <strong className="text-zinc-950 dark:text-white">{email}</strong> to verify your account permanently.
        </p>

        {error && (
          <div className="bg-red-950/40 text-red-200 text-xs rounded-xl px-3.5 py-2.5">
            {error}
          </div>
        )}

        {notice && (
          <div className="bg-zinc-100 dark:bg-[#26272B] text-zinc-800 dark:text-zinc-200 text-xs rounded-xl px-3.5 py-2.5 leading-relaxed">
            {notice}
          </div>
        )}

        {!sent ? (
          <button
            type="button"
            disabled={busy}
            onClick={handleSendLink}
            className="w-full h-11 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-sm font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity flex items-center justify-center gap-2"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            <span>Send Verification Link</span>
          </button>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleCheckVerified}
              className="w-full h-11 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-black text-sm font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity flex items-center justify-center gap-2"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span>I&apos;ve Verified</span>
            </button>
            <div className="flex items-center justify-end">
              <button
                type="button"
                disabled={busy || cooldown > 0}
                onClick={handleSendLink}
                className="text-xs text-zinc-600 dark:text-zinc-300 hover:underline disabled:text-zinc-500 font-mono-tabular"
              >
                {cooldown > 0 ? `Resend (${cooldown}s)` : "Resend link"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
