"use client";
import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clsx } from "clsx";

interface Props {
  anchor: HTMLElement;
  onClose: () => void;
  /** The panel is as wide as its anchor, within these limits. */
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  className?: string;
  children: ReactNode;
}

const GAP = 4;
const EDGE = 16;

/** A panel that stays attached to its anchor while the page scrolls, and opens upward when there is no room below. */
export default function AnchoredDropdown({ anchor, onClose, minWidth, maxWidth, maxHeight, className, children }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [place, setPlace] = useState<{ left: number; width: number; maxHeight: number; top?: number; bottom?: number } | null>(null);

  useLayoutEffect(() => {
    const update = () => {
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, minWidth), maxWidth, window.innerWidth - EDGE * 2);
      const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - width - EDGE));
      const below = window.innerHeight - rect.bottom - GAP - EDGE;
      const above = rect.top - GAP - EDGE;
      const upward = below < Math.min(maxHeight, 240) && above > below;
      setPlace({
        left, width,
        maxHeight: Math.max(120, Math.min(maxHeight, upward ? above : below)),
        ...(upward ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
      });
    };
    update();
    // Capture: the page scrolls inside a container, not the window.
    const onScroll = (e: Event) => { if (!panelRef.current?.contains(e.target as Node)) update(); };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(anchor);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, [anchor, minWidth, maxWidth, maxHeight]);

  useEffect(() => {
    const onOutside = (e: Event) => {
      const target = e.target as Node;
      if (!anchor.contains(target) && !panelRef.current?.contains(target)) closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("focusin", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("focusin", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={panelRef}
      className={clsx("bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-xl shadow-2xl", className)}
      style={{ position: "fixed", zIndex: 9999, visibility: place ? "visible" : "hidden", ...place }}
    >
      {children}
    </div>,
    document.body
  );
}
