'use client';

import { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar' | 'card';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (variant === 'card') {
    if (isInstalled) {
      return (
        <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>اپلیکیشن نصب شده</span>
        </div>
      );
    }

    return (
      <>
        <button
          type="button"
          onClick={() => {
            if (isInstallable) {
              void install();
            } else {
              setShowGuide(true);
            }
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-white dark:text-[#09090b] font-semibold text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{isInstallable ? 'نصب اپلیکیشن MasirSaz' : 'راهنمای نصب روی دستگاه'}</span>
        </button>
        {showGuide && (
          <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
        )}
      </>
    );
  }

  // Hide compact header/sidebar prompts when already running in standalone mode
  if (isInstalled) return null;

  if (!isInstallable && !isIOS) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  if (variant === 'sidebar') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-xs font-medium text-white dark:text-[#09090b] font-semibold transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>نصب اپلیکیشن</span>
        </button>
        {showGuide && (
          <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
        )}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="نصب اپلیکیشن MasirSaz"
        title="نصب MasirSaz روی گوشی یا دسکتاپ"
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-emerald-200 dark:border-[#00d294]/25 bg-emerald-50/80 dark:bg-[#00d294]/10 hover:bg-emerald-100/80 dark:hover:bg-[#00d294]/15 text-emerald-700 dark:text-[#00d294] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden md:inline">نصب اپ</span>
      </button>
      {showGuide && (
        <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
      )}
    </>
  );
}

function InstallGuideModal({
  isIOS,
  onClose,
}: {
  isIOS: boolean;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="راهنمای نصب MasirSaz"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#18181b] p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-[#00d294]/10 text-emerald-600 dark:text-[#00d294] flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                نصب MasirSaz به‌صورت اپلیکیشن
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                اجرای تمام‌صفحه و سریع روی صفحه اصلی
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-6 list-decimal pr-5">
            <li>
              در نوار پایین یا بالای مرورگر Safari روی دکمه{' '}
              <strong className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100">
                <Share className="w-3.5 h-3.5 inline" /> Share
              </strong>{' '}
              بزن.
            </li>
            <li>
              به پایین اسکرول کن و گزینه{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                Add to Home Screen
              </strong>{' '}
              را انتخاب کن.
            </li>
            <li>
              در بالا روی{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">Add</strong>{' '}
              بزن تا آیکون MasirSaz کنار اپ‌های گوشیت قرار بگیرد.
            </li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-6 list-decimal pr-5">
            <li>
              برای نصب واقعی بین اپ‌ها (نه فقط میانبر صفحه اصلی)، سایت را مستقیماً در مرورگر{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">Chrome</strong>{' '}
              یا{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">Edge</strong>{' '}
              باز کن (نه مرورگر داخلی تلگرام/اینستاگرام).
            </li>
            <li>
              روی منوی سه‌نقطه مرورگر یا آیکون نصب در نوار آدرس بزن و گزینه{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                Install app / نصب برنامه
              </strong>{' '}
              را انتخاب کن تا کامل در لیست برنامه‌های گوشی (App Drawer) نصب شود.
            </li>
            <li>
              اگر فقط «Add to Home screen» نمایش داده شد، معمولاً باید چند ثانیه صبر کنی یا از آدرس مستقل (خارج از قاب پیش‌نمایش) نصب کنی.
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
        >
          متوجه شدم
        </button>
      </div>
    </div>
  );
}
