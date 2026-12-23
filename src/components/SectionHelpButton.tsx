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
    ? 'text-emerald-700/80 dark:text-[#00d294]/80 hover:text-emerald-800 dark:hover:text-[#00d294] hover:bg-emerald-500/15 dark:hover:bg-[#00d294]/15'
    : 'text-zinc-400 dark:text-[#a1a1aa] hover:text-emerald-700 dark:hover:text-[#00d294] hover:bg-emerald-50 dark:hover:bg-[#00d294]/10';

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
            <div className="relative z-10 w-full max-w-md rounded-[20px] border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] shadow-2xl overflow-hidden">
              <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-zinc-200 dark:border-white/[0.08]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <HelpCircle className="w-5 h-5 text-emerald-600 dark:text-[#00d294] shrink-0" />
                  <h2
                    id={`help-title-${sectionId}`}
                    className="text-base font-bold text-zinc-950 dark:text-[#f4f4f5] truncate"
                  >
                    {info.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="بستن راهنما"
                  className="p-1.5 -ml-1.5 rounded-xl text-zinc-500 hover:text-zinc-800 dark:text-[#a1a1aa] dark:hover:text-[#f4f4f5] hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-4 space-y-4 text-sm">
                <p className="text-zinc-700 dark:text-zinc-300 leading-7">
                  {info.summary}
                </p>

                {info.steps.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-zinc-500 dark:text-[#a1a1aa]">
                      چطور از این قسمت استفاده کنم؟
                    </div>
                    <ul className="space-y-2 text-xs text-zinc-700 dark:text-zinc-300 leading-6">
                      {info.steps.map((step, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-lg bg-emerald-500/10 dark:bg-[#00d294]/10 border border-emerald-500/25 dark:border-[#00d294]/30 text-emerald-700 dark:text-[#00d294] font-mono text-[11px] font-semibold shrink-0 tabular-nums">
                            {i + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {info.tip && (
                  <div className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200 dark:border-white/[0.08] px-3.5 py-2.5 text-xs text-zinc-600 dark:text-[#a1a1aa] leading-6">
                    <span className="font-semibold text-zinc-800 dark:text-[#f4f4f5]">
                      نکته:{' '}
                    </span>
                    {info.tip}
                  </div>
                )}
              </div>

              <div className="px-5 py-3 border-t border-zinc-200 dark:border-white/[0.08] flex justify-end bg-zinc-50/70 dark:bg-[#09090b]">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-white dark:text-[#09090b] text-xs font-semibold cursor-pointer transition-opacity"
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
