import { useEffect, useRef, useState } from "react";
import { ArrowDownAZ, ArrowUpZA, Check, ChevronDown, Clock } from "lucide-react";
import { UiStrings } from "../i18n/languages";
import { SortMode } from "../types";

interface SortDropdownProps {
  value: SortMode;
  onChange: (next: SortMode) => void;
  strings: UiStrings;
  ariaLabel?: string;
}

export function SortDropdown({
  value,
  onChange,
  strings,
  ariaLabel = "Sort items",
}: SortDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const options: Array<{ mode: SortMode; label: string; icon: typeof Clock }> = [
    { mode: "last_opened", label: strings.sortLastOpened, icon: Clock },
    { mode: "alpha_asc", label: strings.sortAZ, icon: ArrowDownAZ },
    { mode: "alpha_desc", label: strings.sortZA, icon: ArrowUpZA },
  ];

  const active = options.find((opt) => opt.mode === value) || options[0];
  const ActiveIcon = active.icon;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`h-10 rounded-full bg-white dark:bg-[#26272B] border px-3.5 text-xs font-semibold text-zinc-950 dark:text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
          open
            ? "border-zinc-400 dark:border-zinc-500"
            : "border-zinc-200 dark:border-[#34353B] hover:border-zinc-300 dark:hover:border-zinc-500"
        }`}
      >
        <ActiveIcon className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
        <span>{active.label}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute top-full end-0 mt-2 min-w-[11.5rem] bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-[#2C2C32] rounded-2xl shadow-2xl p-1.5 space-y-0.5 z-50 animate-modal-in"
        >
          {options.map((opt) => {
            const Icon = opt.icon;
            const selected = opt.mode === value;
            return (
              <button
                key={opt.mode}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(opt.mode);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                  selected
                    ? "bg-zinc-100 dark:bg-[#26272B] text-zinc-950 dark:text-white font-semibold"
                    : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100/80 dark:hover:bg-[#26272B]/70 hover:text-zinc-950 dark:hover:text-white font-medium"
                }`}
              >
                <span className="inline-flex items-center gap-2 whitespace-nowrap">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      selected ? "text-zinc-950 dark:text-white" : "text-zinc-400"
                    }`}
                  />
                  <span>{opt.label}</span>
                </span>
                {selected && (
                  <Check className="w-3.5 h-3.5 text-zinc-950 dark:text-white shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
