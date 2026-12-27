import { ArrowLeft } from "lucide-react";

interface LegalViewProps {
  mode: "privacy" | "terms";
  onBack: () => void;
  onSwitchMode?: (mode: "privacy" | "terms") => void;
}

export function LegalView({ mode, onBack }: LegalViewProps) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6 animate-view-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-zinc-950 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
      </div>

      {mode === "privacy" ? (
        <article className="bg-white dark:bg-[#26272B] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1 border-b border-zinc-200 dark:border-[#34353B] pb-5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white">
              Privacy Policy
            </h1>
            <p className="text-xs text-zinc-500 font-mono-tabular">
              ULTRAWRITE · Effective December 2026
            </p>
          </div>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              1. Account &amp; Profile Information
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              When you sign in to ULTRAWRITE, we store your authentication record and profile information (display name, unique username, avatar, and language/theme preferences) in Firebase Authentication and Cloud Firestore so your PDF documents stay synced across sessions.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              2. Your PDFs, Nested Tabs &amp; Images
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Every PDF project, chapter tab, nested sub-document, font selection, and embedded image you add is stored securely in Firestore under your account. Images are compressed in your browser before saving to keep documents fast.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              3. Visibility Controls (Private, Public &amp; Selected)
            </h2>
            <ul className="list-disc ps-5 text-sm text-zinc-600 dark:text-zinc-400 space-y-1.5 leading-relaxed">
              <li><strong className="text-zinc-900 dark:text-zinc-200">Private:</strong> Only you can view, edit, or export this PDF.</li>
              <li><strong className="text-zinc-900 dark:text-zinc-200">Selected:</strong> Only you and specific @usernames you explicitly add can read or download this PDF.</li>
              <li><strong className="text-zinc-900 dark:text-zinc-200">Public:</strong> Appears in PDF Library for authenticated users to read and download as PDF.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              4. Trash &amp; 30-Day Retention
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Deleted PDFs are moved to your private Trash and hidden from PDF Library immediately. Items remain in Trash for 30 days so you can restore them anytime, after which they are permanently removed. You may also clear Trash manually at any time.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              5. Account Deletion
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              You may schedule account deletion from Settings. Accounts enter a 30-day recovery window before permanent removal.
            </p>
          </section>
        </article>
      ) : (
        <article className="bg-white dark:bg-[#26272B] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-1 border-b border-zinc-200 dark:border-[#34353B] pb-5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white">
              Terms of Service
            </h1>
            <p className="text-xs text-zinc-500 font-mono-tabular">
              ULTRAWRITE · Effective December 2026
            </p>
          </div>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              1. Ownership of Your Writing
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              You retain full ownership of all stories, books, chapters, and PDFs you write on ULTRAWRITE. Sharing a document as Public or Selected grants authorized users read and PDF download access inside the platform.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              2. Responsible Use
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Do not upload unlawful, malicious, or copyrighted material you do not have permission to share publicly. You are responsible for keeping your login credentials secure.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              3. Export &amp; Fonts
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              ULTRAWRITE loads optional typography from Google Fonts when selected inside the editor and renders PDF exports locally in your browser.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-zinc-950 dark:text-white">
              4. Availability &amp; Updates
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              ULTRAWRITE is provided on an &quot;as-is&quot; basis. Always export backup copies of critical manuscripts periodically.
            </p>
          </section>
        </article>
      )}
    </div>
  );
}
