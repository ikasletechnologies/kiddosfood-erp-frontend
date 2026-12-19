"use client";

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { clsx } from 'clsx';
import { isTopDialog, registerDialog, unregisterDialog } from './Modal';

interface SlideOverProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  size?: 'md' | 'lg' | 'xl';
}

const sizes = {
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
};

export function SlideOver({ isOpen, onClose, title, children, size = 'md' }: SlideOverProps) {
  const [mounted, setMounted] = useState(false);
  const dialogId = useRef(Symbol('slide-over'));
  const onCloseRef = useRef(onClose);

  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const id = dialogId.current;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopDialog(id)) onCloseRef.current();
    };

    registerDialog(id);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      unregisterDialog(id);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!mounted || !isOpen) return null;

  return createPortal(
    <>
      <div 
        className={clsx(
          "fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[60] transition-opacity duration-300",
          "opacity-100"
        )}
        onClick={onClose}
      />
      <div 
        role="dialog"
        aria-modal="true"
        aria-label={title || "Dialog"}
        className={clsx(
          "fixed top-0 right-0 h-full w-full max-w-full bg-white dark:bg-slate-900 shadow-2xl z-[60] transform transition-transform duration-300 ease-in-out flex flex-col border-l border-slate-100 dark:border-white/10 min-w-0",
          sizes[size],
          "translate-x-0"
        )}
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-100 dark:border-slate-800 gap-3">
          <h2 className="text-base sm:text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight truncate flex-1">{title}</h2>
          <button 
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 sm:p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors bg-slate-50 dark:bg-white/5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 shrink-0"
          >
            <X size={18} strokeWidth={2.5} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 min-w-0">
          {children}
        </div>
      </div>
    </>,
    document.body
  );
}
