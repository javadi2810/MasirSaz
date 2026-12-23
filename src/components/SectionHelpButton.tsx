'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, X } from 'lucide-react';
import { SECTION_HELP, type SectionHelpId } from '@/lib/sectionHelp';

interface SectionHelpButtonProps {
  sectionId: SectionHelpId;
  label?: string;
  size?: 'xs' | 'sm';
  className?: string;
  onDarkActive?: boolean;
}

export function SectionHelpButton({
  sectionId,
  label,
  size = 'xs',
  className = '',
  onDarkActive = false,
}: SectionHelpButtonProps) {
  const [open, setOpen] = useState(false);
  const info = SECTION_HELP[sectionId];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!info) return null;

  const iconClass = size === 'sm' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const btnPadding = label
    ? 'px-2.5 py-1.5 gap-1.5 text-xs font-medium'
    : size === 'sm'
    ? 'p-1.5'
    : 'p-1';

  const toneClass = onDarkActive
    ? 'text-slate-300 dark:text-slate-600 hover:text-white dark:hover:text-slate-900 hover:bg-white/10 dark:hover:bg-slate-900/10'
    : 'text-slate-400 dark:text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40';

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        title={`این قسمت چیکار می‌کند؟ (${info.title})`}
        aria-label={`راهنمای بخش ${info.title}`}
        className={`inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap ${btnPadding} ${toneClass} ${className}`}
      >
        <HelpCircle className={iconClass} />
        {label && <span>{label}</span>}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`help-title-${sectionId}`}
            dir="rtl"
          >
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F141F] shadow-2xl overflow-hidden">
              <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5 min-w-0">
                  <HelpCircle className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <h2
                    id={`help-title-${sectionId}`}
                    className="text-base font-bold text-slate-900 dark:text-slate-50 truncate"
                  >
                    {info.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="بستن راهنما"
                  className="p-1.5 -ml-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-4 space-y-4 text-sm">
                <p className="text-slate-700 dark:text-slate-300 leading-7">
                  {info.summary}
                </p>

                {info.steps.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      چطور از این قسمت استفاده کنم؟
                    </div>
                    <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-6">
                      {info.steps.map((step, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-mono text-[11px] font-semibold shrink-0 tabular-nums">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {info.tip && (
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400 leading-6">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      نکته:{' '}
                    </span>
                    {info.tip}
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end bg-slate-50/70 dark:bg-[#0D111A]">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-medium cursor-pointer transition-colors"
                >
                  متوجه شدم
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
