'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export function Modal({ open, onClose, title, subtitle, wide, children, footer }: {
  open: boolean; onClose: () => void; title: string; subtitle?: string; wide?: boolean;
  children: React.ReactNode; footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className={`w-full ${wide ? 'max-w-5xl' : 'max-w-3xl'} max-h-[94vh] flex flex-col rounded-2xl bg-[#F8FAFC] shadow-2xl border border-slate-300 overflow-hidden`}>
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#EDF0F4] px-5 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-800">{title}</h2>
            {subtitle && <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} aria-label="닫기" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 text-xl font-bold">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
        {footer && <div className="border-t border-slate-200 bg-[#EDF0F4] px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState<{ msg: string; error: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((msg: string, error = false) => {
    setToast({ msg, error });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  const node = toast ? (
    <div role="status" className={`fixed top-20 right-5 z-[60] max-w-[90vw] rounded-xl px-4 py-3 text-sm font-bold shadow-xl border ${toast.error ? 'bg-rose-700 text-white border-rose-500' : 'bg-slate-900/95 text-white border-slate-700'}`}>
      {toast.msg}
    </div>
  ) : null;
  return { show, node };
}

export const inputCls = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-bold text-slate-800 focus:border-slate-700 focus:outline-none';
