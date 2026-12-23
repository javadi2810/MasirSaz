'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Monitor,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Star,
  Tablet,
} from 'lucide-react';
import type {
  AISettings,
  BrowserTestReport,
  ChatAttachment,
  PriorityLevel,
  ProjectData,
} from '@/types';
import { runBrowserTestApi, type SuggestedReviewIssue } from '@/lib/api';
import { extractFilesFromClipboard, readFilesAsAttachments } from '@/lib/attachments';
import { CopyButton } from '@/components/CopyButton';
import {
  AttachmentButton,
  AttachmentPreviewStrip,
} from '@/components/ChatAttachmentBar';

interface BrowserTestSectionProps {
  project: ProjectData;
  settings: AISettings;
  onSaveBrowserTest: (report: BrowserTestReport, liveUrl: string) => void;
  onAddReviewIssue: (issue: SuggestedReviewIssue) => void;
}

const VIEWPORTS: Array<{
  id: 'mobile' | 'tablet' | 'desktop';
  label: string;
  widthClass: string;
  heightClass: string;
  icon: typeof Smartphone;
}> = [
  {
    id: 'mobile',
    label: 'موبایل (۳۹۰)',
    widthClass: 'w-full max-w-[390px]',
    heightClass: 'h-[560px]',
    icon: Smartphone,
  },
  {
    id: 'tablet',
    label: 'تبلت (۷۶۸)',
    widthClass: 'w-full max-w-[768px]',
    heightClass: 'h-[560px]',
    icon: Tablet,
  },
  {
    id: 'desktop',
    label: 'دسکتاپ',
    widthClass: 'w-full',
    heightClass: 'h-[560px]',
    icon: Monitor,
  },
];

const SEVERITY_STYLE: Record<PriorityLevel, { label: string; cls: string }> = {
  critical: { label: 'بحرانی', cls: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30' },
  high: { label: 'بالا', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30' },
  medium: { label: 'متوسط', cls: 'bg-emerald-500/12 text-emerald-700 dark:text-[#00d294] border-emerald-500/30' },
  low: { label: 'کم', cls: 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-500/25' },
};

function normalizePreviewUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

export function BrowserTestSection({
  project,
  settings,
  onSaveBrowserTest,
  onAddReviewIssue,
}: BrowserTestSectionProps) {
  const report = project.review?.browserTest || null;
  const [urlInput, setUrlInput] = useState(
    project.review?.liveUrl || report?.url || ''
  );
  const [previewUrl, setPreviewUrl] = useState(
    normalizePreviewUrl(project.review?.liveUrl || report?.url || '')
  );
  const [previewKey, setPreviewKey] = useState(0);
  const [viewport, setViewport] = useState<'mobile' | 'tablet' | 'desktop'>(
    report?.viewport || 'mobile'
  );
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [addedTitles, setAddedTitles] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const nextUrl = project.review?.liveUrl || project.review?.browserTest?.url || '';
    setUrlInput(nextUrl);
    setPreviewUrl(normalizePreviewUrl(nextUrl));
    setCheckedSteps({});
    setAddedTitles({});
  }, [project.id]);

  const activeViewportMeta =
    VIEWPORTS.find((v) => v.id === viewport) || VIEWPORTS[0];

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = extractFilesFromClipboard(e.clipboardData);
    if (pasted.length === 0) return;
    e.preventDefault();
    const { attachments: nextAtts, errors } = await readFilesAsAttachments(
      pasted,
      attachments.length
    );
    if (errors.length > 0) setError(errors[0]);
    if (nextAtts.length > 0) setAttachments((prev) => [...prev, ...nextAtts]);
  };

  const handleRunTest = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const normalized = normalizePreviewUrl(urlInput);
    if (!normalized) {
      setError('لطفاً یک آدرس وب‌سایت معتبر وارد کنید (مثال: https://your-site.com).');
      return;
    }
    setUrlInput(normalized);
    setPreviewUrl(normalized);
    setPreviewKey((k) => k + 1);
    setLoading(true);
    setError('');
    try {
      const res = await runBrowserTestApi({
        settings,
        projectName: project.name,
        url: normalized,
        viewport,
        notes,
        repoId: project.repoId,
        attachments,
      });
      onSaveBrowserTest(res.report, normalized);
      setCheckedSteps({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در اجرای تست زنده مرورگر.');
    } finally {
      setLoading(false);
    }
  };

  const probe = report?.probe || null;
  const brokenAssets = (probe?.assetChecks || []).filter((a) => !a.ok);

  return (
    <div className="space-y-5">
      {/* Input & Run Card */}
      <form
        onSubmit={(e) => void handleRunTest(e)}
        className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-4 sm:p-5 space-y-4"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-emerald-600 dark:text-[#00d294] shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              تست زنده روی مرورگر و تحلیل هوشمند
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
            آدرس نسخه زنده پروژه‌تان را وارد کنید تا سرور واقعاً وضعیت HTTP، فایل‌های JS/CSS/Manifest، هدرهای امنیتی، دکمه‌ها و لینک‌های HTML را چک کند؛ می‌توانید اسکرین‌شات صفحه را هم پیوست کنید تا هوش مصنوعی ظاهر موبایل و دسکتاپ را همراه با کد کامل مخزن بررسی کند.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            dir="ltr"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://your-project-url.com"
            className="flex-1 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3.5 py-2.5 text-base sm:text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-50 text-white dark:text-[#09090b] text-sm font-semibold transition-opacity cursor-pointer whitespace-nowrap shrink-0"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Globe className="w-4 h-4" />
            )}
            <span>{loading ? 'در حال تست...' : 'تست زنده و تحلیل هوشمند'}</span>
          </button>
        </div>

        {/* Viewport selector + optional notes/screenshot */}
        <div className="flex flex-col md:flex-row md:items-start gap-3">
          <div className="flex-1 space-y-2">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onPaste={(e) => void handlePaste(e)}
              rows={2}
              placeholder="اختیاری: بنویس کدام دکمه یا صفحه کار نمی‌کند (می‌توانی اسکرین‌شات را هم Paste کنی یا پیوست بزنی)..."
              className="w-full rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3.5 py-2.5 text-base sm:text-xs text-slate-900 dark:text-slate-100 leading-6 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
            />
            {attachments.length > 0 && (
              <AttachmentPreviewStrip
                attachments={attachments}
                onRemove={(id) =>
                  setAttachments((prev) => prev.filter((a) => a.id !== id))
                }
              />
            )}
          </div>

          <div className="flex flex-row md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#09090b]">
              {VIEWPORTS.map((vp) => {
                const Icon = vp.icon;
                const active = viewport === vp.id;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    onClick={() => setViewport(vp.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">{vp.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                اسکرین‌شات:
              </span>
              <AttachmentButton
                existingCount={attachments.length}
                disabled={loading}
                onAdd={(next) => setAttachments((prev) => [...prev, ...next])}
                onError={(msg) => setError(msg)}
                className="h-[38px] w-[38px]"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs leading-6 text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
      </form>

      {/* Live Probe Metrics */}
      {probe && (
        <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-[#00d294]" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                نتیجه واقعی تست سرور روی نسخه زنده
              </h3>
            </div>
            <span dir="ltr" className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {new Date(probe.probedAt).toLocaleString('fa-IR')}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#09090b] p-3 space-y-1">
              <div className="text-slate-500 dark:text-slate-400">وضعیت HTTP</div>
              <div
                className={`font-mono font-bold text-sm tabular-nums ${
                  probe.ok
                    ? 'text-emerald-600 dark:text-[#00d294]'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {probe.status} {probe.isHttps ? '· HTTPS' : '· HTTP'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#09090b] p-3 space-y-1">
              <div className="text-slate-500 dark:text-slate-400">زمان پاسخ</div>
              <div className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                {probe.latencyMs} ms
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#09090b] p-3 space-y-1">
              <div className="text-slate-500 dark:text-slate-400">دکمه‌ها / لینک‌ها</div>
              <div className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                {probe.dom.buttonCount} / {probe.dom.linkCount}
              </div>
              {(probe.dom.emptyButtons > 0 || probe.dom.deadLinks > 0) && (
                <div className="text-[10.5px] text-amber-600 dark:text-amber-300 tabular-nums">
                  {probe.dom.emptyButtons} بی‌برچسب · {probe.dom.deadLinks} لینک #
                </div>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#09090b] p-3 space-y-1">
              <div className="text-slate-500 dark:text-slate-400">فایل‌های بررسی‌شده</div>
              <div
                className={`font-mono font-bold text-sm tabular-nums ${
                  brokenAssets.length === 0
                    ? 'text-emerald-600 dark:text-[#00d294]'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {probe.assetChecks.length - brokenAssets.length}/{probe.assetChecks.length} سالم
              </div>
            </div>
          </div>

          {probe.hints.length > 0 && (
            <ul className="space-y-1.5 text-xs text-amber-800 dark:text-amber-200 bg-amber-50/70 dark:bg-amber-950/25 border border-amber-400/40 rounded-xl p-3">
              {probe.hints.map((hint, idx) => (
                <li key={idx} className="flex items-start gap-2 leading-6">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-1" />
                  <span>{hint}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* AI Report */}
      {report && (
        <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-4 sm:p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/[0.08]">
            <div className="space-y-1">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                گزارش تست مرورگر هوش مصنوعی
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {report.usedRepoContext ? 'تحلیل‌شده با کد کامل مخزن' : 'تحلیل‌شده بر اساس نسخه زنده'}
                {report.hasScreenshot ? ' + بررسی تصویر صفحه' : ''}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/10 dark:bg-[#00d294]/10 border border-emerald-500/30 dark:border-[#00d294]/30 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-[#00d294] tabular-nums">
              <Star className="w-3.5 h-3.5 fill-current" />
              <span>{report.score} از ۵</span>
            </div>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-200 leading-7">
            {report.summary}
          </p>

          {report.workingWell.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-emerald-700 dark:text-[#00d294]">
                مواردی که سالم تأیید شدند
              </h4>
              <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                {report.workingWell.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 leading-6">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0 mt-1" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {report.manualChecklist.length > 0 && (
            <div className="space-y-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#09090b]/60 p-3.5">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                چک‌لیست تست دستی در پیش‌نمایش زنده
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                موارد تعاملی سمت مرورگر را در کادر پیش‌نمایش پایین کلیک و تیک بزنید:
              </p>
              <ul className="space-y-2">
                {report.manualChecklist.map((step, idx) => {
                  const checked = Boolean(checkedSteps[idx]);
                  return (
                    <li key={idx}>
                      <button
                        type="button"
                        onClick={() =>
                          setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                        className="w-full flex items-start gap-2.5 text-right text-xs text-slate-700 dark:text-slate-300 leading-6 cursor-pointer"
                      >
                        <span
                          className={`mt-1 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-emerald-600 dark:bg-[#00d294] border-emerald-600 dark:border-[#00d294] text-white dark:text-[#09090b]'
                              : 'border-slate-300 dark:border-white/[0.2]'
                          }`}
                        >
                          {checked && <CheckCircle2 className="w-3 h-3" />}
                        </span>
                        <span className={checked ? 'line-through opacity-60' : ''}>
                          {step}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {report.issues.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                ایرادات پیدا شده ({report.issues.length})
              </h4>
              {report.issues.map((issue, idx) => {
                const sev = SEVERITY_STYLE[issue.severity] || SEVERITY_STYLE.medium;
                const alreadyAdded = Boolean(addedTitles[issue.title]);
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#09090b] p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {issue.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                          <span className={`px-2 py-0.5 rounded-md border font-semibold ${sev.cls}`}>
                            {sev.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300">
                            {issue.category}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {issue.prompt && (
                          <CopyButton text={issue.prompt} label="کپی پرامپت" />
                        )}
                        <button
                          type="button"
                          disabled={alreadyAdded}
                          onClick={() => {
                            onAddReviewIssue({
                              title: issue.title,
                              severity: issue.severity,
                              category: issue.category,
                              whyProblem: issue.whyProblem,
                              solution: issue.solution,
                              targetFiles: issue.targetFiles || [],
                              prompt: issue.prompt || '',
                              commitMessage: issue.commitMessage || 'fix: browser qa issue',
                            });
                            setAddedTitles((prev) => ({ ...prev, [issue.title]: true }));
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-[#00d294] hover:bg-emerald-500/20 disabled:opacity-50 text-xs font-medium cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{alreadyAdded ? 'اضافه شد' : 'افزودن به ایرادات'}</span>
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-6">
                      <strong className="text-slate-800 dark:text-slate-100">دلیل:</strong>{' '}
                      {issue.whyProblem}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-6">
                      <strong className="text-slate-800 dark:text-slate-100">راه‌حل:</strong>{' '}
                      {issue.solution}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Responsive Interactive Preview Frame */}
      {previewUrl && (
        <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#09090b]/50">
            <div className="flex items-center gap-2 min-w-0">
              <span dir="ltr" className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate max-w-[260px] sm:max-w-md">
                {previewUrl}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewKey((k) => k + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#18181b] text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>بارگذاری مجدد</span>
              </button>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#18181b] text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>تب جدید</span>
              </a>
            </div>
          </div>

          {probe && !probe.canEmbedInIframe ? (
            <div className="p-6 text-center space-y-2 text-xs text-slate-600 dark:text-slate-400">
              <p>
                این وب‌سایت به‌دلیل تنظیمات امنیتی مرورگر اجازه نمایش داخل کادر (iframe) را نمی‌دهد.
              </p>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>بازکردن سایت در تب جدید و تست دستی</span>
              </a>
            </div>
          ) : (
            <div className="p-3 sm:p-5 bg-slate-100 dark:bg-[#09090b] flex justify-center overflow-x-auto">
              <div
                className={`${activeViewportMeta.widthClass} ${activeViewportMeta.heightClass} rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white overflow-hidden shadow-sm transition-all`}
              >
                <iframe
                  key={`${previewUrl}:${previewKey}`}
                  src={previewUrl}
                  title={`پیش‌نمایش زنده ${project.name}`}
                  className="w-full h-full border-0"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                />
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
