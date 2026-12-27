import { useState } from "react";
import { AlertTriangle, Check, Globe, Lock, Users, X } from "lucide-react";
import { lookupUsername } from "../services/storageService";
import { AccountPrivateSettings, VisibilityMode } from "../types";

interface VisibilitySelectorProps {
  visibility: VisibilityMode;
  allowedUids: string[];
  allowedUsernames: string[];
  account?: AccountPrivateSettings | null;
  onAccountUpdated?: (next: AccountPrivateSettings) => void;
  onChange: (next: {
    visibility: VisibilityMode;
    allowedUids: string[];
    allowedUsernames: string[];
  }) => void;
}

export function VisibilitySelector({
  visibility,
  allowedUids,
  allowedUsernames,
  onChange,
}: VisibilitySelectorProps) {
  const [usernameInput, setUsernameInput] = useState("");
  const [lookupStatus, setLookupStatus] = useState<
    "idle" | "not_found" | "found_warning" | "checking"
  >("idle");
  const [pendingUser, setPendingUser] = useState<{ uid: string; username: string } | null>(
    null,
  );

  const handleCheckUsername = async () => {
    const clean = usernameInput.trim().replace(/^@/, "");
    if (!clean) return;
    setLookupStatus("checking");
    const found = await lookupUsername(clean);
    if (!found) {
      setPendingUser(null);
      setLookupStatus("not_found");
      return;
    }
    setPendingUser(found);
    setLookupStatus("found_warning");
  };

  const handleConfirmAdd = () => {
    if (!pendingUser) return;
    if (!allowedUids.includes(pendingUser.uid)) {
      onChange({
        visibility: "selected",
        allowedUids: [...allowedUids, pendingUser.uid],
        allowedUsernames: [...allowedUsernames, pendingUser.username],
      });
    }
    setUsernameInput("");
    setPendingUser(null);
    setLookupStatus("idle");
  };

  const removeUser = (idx: number) => {
    onChange({
      visibility,
      allowedUids: allowedUids.filter((_, i) => i !== idx),
      allowedUsernames: allowedUsernames.filter((_, i) => i !== idx),
    });
  };

  const options: Array<{ id: VisibilityMode; label: string; icon: typeof Lock }> = [
    { id: "private", label: "Private", icon: Lock },
    { id: "public", label: "Public", icon: Globe },
    { id: "selected", label: "Selected", icon: Users },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = visibility === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                onChange({ visibility: opt.id, allowedUids, allowedUsernames })
              }
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition-colors ${
                active
                  ? "bg-zinc-950 dark:bg-white text-white dark:text-black"
                  : "bg-zinc-200/80 dark:bg-[#18181B] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300/80 dark:hover:bg-[#313237]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {visibility === "selected" && (
        <div className="bg-zinc-100 dark:bg-[#18181B] rounded-xl p-4 space-y-3">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Selected is private — only people you add by <span className="font-mono">@username</span> can access it.
          </p>

          <div className="flex gap-2">
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => {
                setUsernameInput(e.target.value);
                setLookupStatus("idle");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (lookupStatus === "found_warning") {
                    handleConfirmAdd();
                  } else {
                    handleCheckUsername();
                  }
                }
              }}
              placeholder="Type @username..."
              className="flex-1 bg-white dark:bg-[#26272B] rounded-lg px-3 py-2 text-xs text-zinc-950 dark:text-white focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCheckUsername}
              className="px-3 py-2 text-xs font-medium bg-zinc-950 dark:bg-white text-white dark:text-[#121212] rounded-lg hover:opacity-90"
            >
              {lookupStatus === "checking" ? "..." : "Check"}
            </button>
          </div>

          {lookupStatus === "not_found" && (
            <p className="text-xs text-red-600 dark:text-red-400">
              No user exists with that username.
            </p>
          )}

          {lookupStatus === "found_warning" && pendingUser && (
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg p-3 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  User <strong>@{pendingUser.username}</strong> exists. Press Enter or click Confirm to grant access.
                </span>
              </div>
              <button
                type="button"
                onClick={handleConfirmAdd}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-zinc-950 dark:bg-white text-white dark:text-black rounded-lg hover:opacity-90"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirm & Add @{pendingUser.username}</span>
              </button>
            </div>
          )}

          {allowedUsernames.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {allowedUsernames.map((uname, idx) => (
                <div
                  key={uname}
                  className="inline-flex items-center gap-1.5 text-xs bg-white dark:bg-[#26272B] px-2.5 py-1 rounded-lg text-zinc-800 dark:text-zinc-200"
                >
                  <span>@{uname}</span>
                  <button
                    type="button"
                    onClick={() => removeUser(idx)}
                    className="text-zinc-400 hover:text-red-500"
                    aria-label={`Remove ${uname}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
