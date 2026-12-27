import { Globe, Lock, Users } from "lucide-react";
import { VisibilityMode } from "../types";

export function VisibilityBadge({
  visibility,
  compact = false,
  className = "",
}: {
  visibility: VisibilityMode;
  compact?: boolean;
  className?: string;
}) {
  if (visibility === "private") {
    return (
      <span
        title="Private"
        className={`inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 shrink-0 ${className}`}
      >
        <Lock className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>Private</span>}
      </span>
    );
  }

  if (visibility === "selected") {
    return (
      <span
        title="Selected"
        className={`inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 shrink-0 ${className}`}
      >
        <Users className="w-3.5 h-3.5 shrink-0" />
        {!compact && <span>Selected</span>}
      </span>
    );
  }

  return (
    <span
      title="Public"
      className={`inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0 ${className}`}
    >
      <Globe className="w-3.5 h-3.5 shrink-0" />
      {!compact && <span>Public</span>}
    </span>
  );
}
