"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { clsx } from "clsx";

/** Says which data did not load, so a failure is never read as "no records". Renders nothing when all loaded. */
export default function LoadErrorNotice({
  failed,
  onRetry,
  retrying = false,
  detail = "What you see here may be incomplete.",
  className,
}: {
  failed: string[];
  onRetry: () => void;
  retrying?: boolean;
  detail?: string;
  className?: string;
}) {
  if (failed.length === 0) return null;
  return (
    <div
      role="alert"
      className={clsx(
        "flex flex-wrap items-center gap-3 px-4 py-3 rounded-xl border text-xs print:hidden",
        "bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-300",
        className,
      )}
    >
      <AlertTriangle size={16} className="shrink-0" />
      <p className="flex-1 min-w-[200px]">
        <span className="font-bold">Could not load: {failed.join(", ")}.</span> {detail}
      </p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60 cursor-pointer"
      >
        <RefreshCw size={12} className={clsx(retrying && "animate-spin")} />
        {retrying ? "Retrying..." : "Retry"}
      </button>
    </div>
  );
}
