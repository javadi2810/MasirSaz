'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  API_KEY_GUIDES,
  COMMON_TROUBLESHOOTING,
  type ApiKeyGuideEntry,
  type GuideProviderId,
} from '@/lib/apiKeyGuide';
import type { PersonalAIProvider } from '@/lib/aiKeyConfig';

interface ApiKeyGuideModalProps {
  open: boolean;
  onClose: () => void;
  initialProvider?: GuideProviderId;
  onApplyPreset: (preset: {
    provider: PersonalAIProvider;
    model?: string;
    baseUrl?: string;
  }) => void;
}

const BADGE_TONE_CLASSES: Record<ApiKeyGuideEntry['badgeTone'], string> = {
  emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  indigo: 'border-amber-500/30 bg-amber-500/10 text-emerald-700 dark:text-[#00d294]',
  amber: 'border-amber-500/30 bg-amber-500/10 text-emerald-700 dark:text-[#00d294]',
  slate: 'border-slate-300 dark:border-white/[0.1] bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300',
};

export function ApiKeyGuideModal({
  open,
  onClose,
  initialProvider = 'gemini',
  onApplyPreset,
}: ApiKeyGuideModalProps) {
  const [selectedId, setSelectedId] = useState<GuideProviderId>(initialProvider);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showTroubleshooting, setShowTroubleshooting] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedId(initialProvider);
      setShowTroubleshooting(false);
    }
  }, [open, initialProvider]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const activeGuide =
    API_KEY_GUIDES.find((g) => g.id === selectedId) || API_KEY_GUIDES[0];

  const handleCopy = async (fieldId: string, value: string) => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedField(fieldId);
      window.setTimeout(() => setCopiedField(null), 1800);
    }
  };

  const toggleStep = (guideId: string, stepIdx: number) => {
    const key = `${guideId}:${stepIdx}`;
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const completedCount = activeGuide.steps.filter(
    (_, idx) => checkedSteps[`${activeGuide.id}:${idx}`]
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-key-guide-title"
    >
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-white/[0.03]">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] font-semibold flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="api-key-guide-title"
                className="text-[13.5px] sm:text-lg font-bold text-slate-900 dark:text-slate-50 leading-snug"
              >
                راهنمای مرحله‌به‌مرحله دریافت و ست کردن کلید API
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-5">
                انتخاب سرویس، لینک رسمی ساخت کلید، پیشوند و مدل پیشنهادی و روش ذخیره در MasirSaz
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن راهنمای کلید API"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Provider Tabs */}
        <div
          role="tablist"
          aria-label="سرویس‌های هوش مصنوعی"
          className="px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-1.5 overflow-x-auto shrink-0"
        >
          {API_KEY_GUIDES.map((guide) => {
            const active = !showTroubleshooting && selectedId === guide.id;
            return (
              <button
                key={guide.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedId(guide.id);
                  setShowTroubleshooting(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <span>{guide.shortLabel}</span>
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={showTroubleshooting}
            onClick={() => setShowTroubleshooting(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showTroubleshooting
                ? 'bg-amber-600 text-white'
                : 'text-emerald-700 dark:text-[#00d294] hover:bg-emerald-50 dark:hover:bg-amber-950/40'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>رفع مشکلات رایج</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5 text-[12.5px] sm:text-sm leading-6 sm:leading-7 text-slate-700 dark:text-slate-300">
          {showTroubleshooting ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/30 bg-emerald-50/70 dark:bg-amber-950/20 p-4 space-y-1">
                <h3 className="text-sm font-bold text-amber-800 dark:text-amber-300">
                  اگر کلید API ست نمی‌شود یا خطا می‌دهد، این موارد را چک کنید
                </h3>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-6">
                  بیشتر خطاها به دلیل انتخاب سرویس اشتباه، کپی شدن فاصله/نیم‌فاصله اضافه یا نبود اعتبار Billing رخ می‌دهند.
                </p>
              </div>
              <div className="space-y-3">
                {COMMON_TROUBLESHOOTING.map((item) => (
                  <div
                    key={item.title}
                    className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#09090b]/40 p-4 space-y-1.5"
                  >
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </h4>
                    <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                      {item.solution}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Provider overview card */}
              <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] p-3.5 sm:p-5 space-y-3 sm:space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-4">
                  <div className="space-y-1.5 min-w-0 sm:flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[14.5px] sm:text-base font-bold text-slate-900 dark:text-slate-50">
                        {activeGuide.name}
                      </h3>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${BADGE_TONE_CLASSES[activeGuide.badgeTone]}`}
                      >
                        {activeGuide.badge}
                      </span>
                    </div>
                    <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                      {activeGuide.summary}
                    </p>
                  </div>

                  <a
                    href={activeGuide.portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto px-3.5 py-2 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-white dark:text-[#09090b] font-semibold text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{activeGuide.portalLabel}</span>
                  </a>
                </div>

                {/* Technical details strip */}
                <div
                  className={`grid grid-cols-1 gap-2.5 pt-1 ${
                    activeGuide.baseUrl
                      ? 'sm:grid-cols-2 lg:grid-cols-3'
                      : activeGuide.recommendedModel
                      ? 'sm:grid-cols-2'
                      : 'sm:grid-cols-1'
                  }`}
                >
                  <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#09090b]/60 px-3 py-2 space-y-0.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      شروع / فرمت کلید
                    </div>
                    <div
                      dir="ltr"
                      className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate"
                    >
                      {activeGuide.keyPrefix}
                    </div>
                  </div>

                  {activeGuide.baseUrl && (
                    <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#09090b]/60 px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          آدرس Base URL
                        </div>
                        <div
                          dir="ltr"
                          className="text-xs font-mono text-slate-900 dark:text-slate-100 truncate"
                        >
                          {activeGuide.baseUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy('baseUrl', activeGuide.baseUrl!)}
                        aria-label="کپی Base URL"
                        className="p-1.5 rounded-md text-slate-500 hover:text-emerald-600 dark:hover:text-[#00d294] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
                      >
                        {copiedField === 'baseUrl' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}

                  {activeGuide.recommendedModel && (
                    <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#09090b]/60 px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          مدل پیشنهادی
                        </div>
                        <div
                          dir="ltr"
                          className="text-xs font-mono text-slate-900 dark:text-slate-100 truncate"
                        >
                          {activeGuide.recommendedModel}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy('model', activeGuide.recommendedModel!)}
                        aria-label="کپی نام مدل"
                        className="p-1.5 rounded-md text-slate-500 hover:text-emerald-600 dark:hover:text-[#00d294] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
                      >
                        {copiedField === 'model' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Copyable portal URL row */}
                <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 dark:border-white/[0.1] bg-white/70 dark:bg-[#09090b]/40 px-3 py-1.5 text-xs">
                  <span dir="ltr" className="font-mono text-slate-600 dark:text-slate-300 truncate">
                    {activeGuide.portalUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy('portalUrl', activeGuide.portalUrl)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-[#00d294] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedField === 'portalUrl' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>کپی لینک</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Step-by-step interactive walkthrough */}
              <div className="space-y-3">
                <div className="flex items-start sm:items-center justify-between gap-3">
                  <h4 className="text-[12.5px] sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                    مراحل دریافت و فعال‌سازی (روی هر مرحله بزن تا تیک بخورد)
                  </h4>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0 pt-0.5 sm:pt-0">
                    {completedCount} از {activeGuide.steps.length} مرحله
                  </span>
                </div>

                <div className="space-y-2 sm:space-y-2.5">
                  {activeGuide.steps.map((step, idx) => {
                    const isDone = Boolean(checkedSteps[`${activeGuide.id}:${idx}`]);
                    return (
                      <button
                        key={`${activeGuide.id}-${idx}`}
                        type="button"
                        onClick={() => toggleStep(activeGuide.id, idx)}
                        className={`w-full text-right rounded-xl border p-3 sm:p-4 transition-colors flex items-start gap-2.5 sm:gap-3 cursor-pointer ${
                          isDone
                            ? 'border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20'
                            : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#09090b]/40 hover:border-[#00d294]/40'
                        }`}
                      >
                        <div
                          className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-[11px] sm:text-xs font-bold shrink-0 mt-0.5 transition-colors ${
                            isDone
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                          }`}
                        >
                          {isDone ? <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : idx + 1}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                          <div
                            className={`text-[12.5px] sm:text-sm font-semibold ${
                              isDone
                                ? 'text-emerald-800 dark:text-emerald-300 line-through'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {step.title}
                          </div>
                          <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                            {step.detail}
                          </p>
                          {step.hint && (
                            <p className="text-[11px] text-emerald-700 dark:text-[#00d294] flex items-center gap-1 pt-0.5">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>{step.hint}</span>
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tips */}
              {activeGuide.tips.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#09090b]/40 p-4 space-y-1.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    نکات مهم
                  </div>
                  <ul className="space-y-1 list-disc pr-5 text-xs text-slate-600 dark:text-slate-300 leading-6">
                    {activeGuide.tips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>کلیدها فقط در مرورگر خودتان ذخیره می‌شوند.</span>
          </div>
          <div className="flex items-center gap-2">
            {!showTroubleshooting && activeGuide.targetProvider && (
              <button
                type="button"
                onClick={() => {
                  onApplyPreset({
                    provider: activeGuide.targetProvider!,
                    model: activeGuide.recommendedModel,
                    baseUrl: activeGuide.baseUrl,
                  });
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-white dark:text-[#09090b] font-semibold text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>اعمال تنظیمات {activeGuide.shortLabel} در صفحه</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
            >
              بستن
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
