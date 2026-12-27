export function PdfFileIcon({
  size = "md",
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dims =
    size === "sm"
      ? "w-7 h-8"
      : size === "lg"
        ? "w-12 h-14"
        : "w-9 h-11";
  const labelSize =
    size === "sm"
      ? "text-[7px]"
      : size === "lg"
        ? "text-[10px]"
        : "text-[8px]";

  return (
    <div
      className={`relative ${dims} shrink-0 rounded-md bg-zinc-200/80 dark:bg-[#222329] flex flex-col items-center justify-end overflow-hidden select-none ${className}`}
      aria-hidden="true"
    >
      {/* Folded top-end corner */}
      <span className="absolute top-0 end-0 w-2.5 h-2.5 bg-zinc-300/70 dark:bg-zinc-700/80 rounded-bl-[4px]" />
      {/* Faint document lines */}
      <div className="w-full px-1.5 mb-auto mt-2.5 space-y-1 opacity-45">
        <div className="h-[2px] w-3/4 rounded-full bg-zinc-500 dark:bg-zinc-400" />
        <div className="h-[2px] w-full rounded-full bg-zinc-500 dark:bg-zinc-400" />
        {size !== "sm" && (
          <div className="h-[2px] w-2/3 rounded-full bg-zinc-500 dark:bg-zinc-400" />
        )}
      </div>
      {/* Crisp white PDF label on dark monochrome footer */}
      <div
        className={`w-full py-0.5 text-center font-mono font-bold tracking-wider bg-zinc-900 dark:bg-zinc-950 text-white ${labelSize}`}
      >
        PDF
      </div>
    </div>
  );
}
