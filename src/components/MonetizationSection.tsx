'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Check,
  ChevronDown,
  ChevronUp,
  GitCommitHorizontal,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldAlert,
  Star,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  AISettings,
  AuditSuggestedIdea,
  ChatMessage,
  MonetizationAnalysis,
  PriorityLevel,
  ProjectData,
} from '@/types';
import { analyzeMonetizationApi } from '@/lib/api';
import { CopyButton } from '@/components/CopyButton';
import { MonetizationChatSection } from '@/components/MonetizationChatSection';

interface MonetizationSectionProps {
  project: ProjectData;
  settings: AISettings;
  existingIdeaTitles: Set<string>;
  syncingAfterPull: boolean;
  onSyncAfterPull: () => void;
  onSaveMonetization: (analysis: MonetizationAnalysis) => void;
  onToggleStepDone: (stepId: string) => void;
  onUpdateMonetizationChat: (messages: ChatMessage[]) => void;
  onAddSuggestedIdea: (idea: AuditSuggestedIdea) => void;
  onGoToRepo: () => void;
}

const FIT_META = {
  best: {
    label: 'بهترین گزینه',
    className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  good: {
    label: 'مناسب',
    className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25',
  },
  later: {
    label: 'در آینده',
    className: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
  },
};

const RISK_META = {
  high: {
    label: 'پرریسک',
    cardClass: 'border-red-200 dark:border-red-900/70 bg-red-50/40 dark:bg-red-950/15',
    badgeClass: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
  },
  medium: {
    label: 'ریسک متوسط',
    cardClass: 'border-amber-200 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/15',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  low: {
    label: 'کم‌ریسک / سودآور',
    cardClass: 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/35 dark:bg-emerald-950/15',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
};

const EFFORT_LABEL = {
  low: 'زحمت کم',
  medium: 'زحمت متوسط',
  high: 'زحمت بالا',
};

const PRIORITY_META: Record<PriorityLevel, { label: string; className: string }> = {
  critical: { label: 'بحرانی', className: 'text-red-600 dark:text-red-400' },
  high: { label: 'بالا', className: 'text-amber-700 dark:text-amber-400' },
  medium: { label: 'متوسط', className: 'text-amber-600 dark:text-amber-500' },
  low: { label: 'کم', className: 'text-slate-500 dark:text-slate-400' },
};

const VERDICT_STYLE = {
  high: 'border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-200',
  medium: 'border-amber-500/35 bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-200',
  low: 'border-red-500/35 bg-red-50/70 dark:bg-red-950/25 text-red-800 dark:text-red-200',
};

type StepFilter = 'all' | 'open' | 'critical' | 'done';

export function MonetizationSection({
  project,
  settings,
  existingIdeaTitles,
  syncingAfterPull,
  onSyncAfterPull,
  onSaveMonetization,
  onToggleStepDone,
  onUpdateMonetizationChat,
  onAddSuggestedIdea,
  onGoToRepo,
}: MonetizationSectionProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expandedPromptIdx, setExpandedPromptIdx] = useState<number | null>(null);
  const [stepFilter, setStepFilter] = useState<StepFilter>('all');
  const [expandedStepIds, setExpandedStepIds] = useState<Record<string, boolean>>(() => {
    const firstOpen = project.review?.monetization?.actionPlan?.find((s) => !s.done)?.id;
    return firstOpen ? { [firstOpen]: true } : {};
  });
  const [focusTopic, setFocusTopic] = useState('');
  const [draftSeed, setDraftSeed] = useState<{ id: number; text: string } | null>(null);

  const analysis = project.review?.monetization || null;

  const stepCounts = useMemo(() => {
    const list = analysis?.actionPlan || [];
    const done = list.filter((s) => s.done).length;
    const open = list.length - done;
    const critical = list.filter(
      (s) => !s.done && (s.priority === 'critical' || s.priority === 'high')
    ).length;
    const percent = list.length === 0 ? 0 : Math.round((done / list.length) * 100);
    return { total: list.length, open, done, critical, percent };
  }, [analysis?.actionPlan]);

  const filteredSteps = useMemo(() => {
    const list = analysis?.actionPlan || [];
    return list
      .map((step, originalIndex) => ({ step, originalIndex }))
      .filter(({ step }) => {
        if (stepFilter === 'open') return !step.done;
        if (stepFilter === 'done') return step.done;
        if (stepFilter === 'critical')
          return !step.done && (step.priority === 'critical' || step.priority === 'high');
        return true;
      });
  }, [analysis?.actionPlan, stepFilter]);

  const toggleStepExpand = (id: string) => {
    setExpandedStepIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const discussTopic = (topic: string, starterQuestion: string) => {
    setFocusTopic(topic);
    setDraftSeed({ id: Date.now(), text: starterQuestion });
    document
      .getElementById('monetization-chat-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleAnalyze = async () => {
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      const res = await analyzeMonetizationApi({
        settings,
        projectName: project.name,
        ideas: project.ideas,
        ideaItems: project.ideaItems,
        roadmap: project.roadmap,
        review: project.review,
        repoId: project.repoId || '',
      });
      onSaveMonetization(res.analysis);
      const firstStepId = (res.analysis.actionPlan || []).find((s) => !s.done)?.id;
      if (firstStepId) {
        setExpandedStepIds({ [firstStepId]: true });
      }
      setStepFilter('all');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تحلیل پتانسیل درآمدزایی.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60 dark:bg-[#121214]/40">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Banknote className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                تحلیل پتانسیل پول‌سازی و درآمدزایی
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
              تبدیل یک وب‌سایت عادی به محصول واقعی درآمدزا: بررسی صادقانه کد و ایده‌های خودت، هشدار ریسک، مدل درآمد، نقشه اقدام و گفتگوی تخصصی روی هر بخش.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!project.repoId && (
              <button
                type="button"
                onClick={onGoToRepo}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-[rgba(244,244,245,0.1)] text-[11px] sm:text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap shrink-0"
              >
                اتصال ریپازیتوری
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleAnalyze()}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : analysis ? (
                <RefreshCw className="w-4 h-4" />
              ) : (
                <TrendingUp className="w-4 h-4" />
              )}
              <span>
                {loading
                  ? 'در حال تحلیل کسب‌وکار و ایده‌ها...'
                  : analysis
                  ? 'تحلیل مجدد درآمدزایی'
                  : 'آیا این پروژه پول‌ساز است؟'}
              </span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-5 sm:space-y-6">
          {!project.repoId && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 px-3.5 py-2.5 text-[11.5px] leading-6 text-amber-800 dark:text-amber-200">
              ریپازیتوری به این پروژه متصل نیست؛ تحلیل بر اساس نام پروژه، ایده‌ها و نقشه راه انجام می‌شود. برای بررسی دقیق‌تر از روی کد، می‌توانید ریپازیتوری را متصل کنید.
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs leading-6 text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {loading && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-50/60 dark:bg-emerald-950/25 px-4 py-4 flex items-center gap-3 text-xs leading-6 text-emerald-800 dark:text-emerald-200">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                در حال بررسی {project.repoId ? 'کد واقعی ریپازیتوری، ' : ''}ایده‌ها و مدل‌های درآمدزایی... معمولاً ۱۵ تا ۳۰ ثانیه زمان می‌برد.
              </span>
            </div>
          )}

          {!analysis && !loading ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-[rgba(244,244,245,0.08)] p-6 sm:p-8 text-center space-y-2.5">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                هنوز تحلیل درآمدزایی برای «{project.name}» اجرا نشده است.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-6 max-w-xl mx-auto">
                با زدن دکمه بالا، هوش مصنوعی {project.repoId ? 'کد واقعی ریپازیتوری و ' : ''}همه ایده‌های ثبت‌شده‌ات را بررسی می‌کند، اگر ایده‌ای پرریسک باشد صریح هشدار می‌دهد و یک برنامه واقعی برای رسیدن به درآمد می‌سازد.
              </p>
            </div>
          ) : !analysis ? null : (
            <div className="space-y-6">
              {/* Verdict banner */}
              <div className={`rounded-xl border p-4 space-y-2.5 ${VERDICT_STYLE[analysis.verdict] || VERDICT_STYLE.medium}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-sm">{analysis.verdictLabel}</div>
                  <div className="flex items-center gap-3 text-xs font-semibold tabular-nums">
                    {analysis.commitHash && (
                      <code dir="ltr" className="text-[11px] font-mono opacity-80">
                        {analysis.commitHash}
                      </code>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Star className="w-4 h-4 fill-current" />
                      <span>{analysis.score} از ۵</span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        discussTopic(
                          'ارزیابی کلی پول‌سازی',
                          'با توجه به نتیجه کلی تحلیل، صادقانه بگو الان روی چه چیزی تمرکز کنم تا زودتر به اولین درآمد برسم؟'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-current/25 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-medium cursor-pointer"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>گفتگو</span>
                    </button>
                  </div>
                </div>
                <p className="text-sm leading-7 text-slate-800 dark:text-slate-100">
                  {analysis.summary}
                </p>
              </div>

              {/* Risk critique of user's own ideas */}
              {analysis.ideaEvaluations && analysis.ideaEvaluations.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>نقد و ریسک‌سنجی ایده‌های خودت</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        discussTopic(
                          'ریسک‌سنجی ایده‌های من',
                          'کدام یک از ایده‌هایی که ثبت کرده‌ام را الان بهتر است حذف یا متوقف کنم و جایش چه کار کنم؟'
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>گفتگو درباره ایده‌ها</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {analysis.ideaEvaluations.map((ev, idx) => {
                      const rm = RISK_META[ev.riskLevel] || RISK_META.medium;
                      return (
                        <div
                          key={idx}
                          className={`rounded-xl border p-4 space-y-2 ${rm.cardClass}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {ev.ideaTitle}
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${rm.badgeClass}`}
                            >
                              {ev.verdict || rm.label}
                            </span>
                          </div>
                          <p className="text-xs leading-6 text-slate-700 dark:text-slate-300">
                            {ev.reason}
                          </p>
                          {ev.betterAlternative && (
                            <p className="text-xs leading-6 text-amber-700 dark:text-amber-400 pt-1.5 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.06)]">
                              <strong>پیشنهاد بهتر:</strong> {ev.betterAlternative}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              discussTopic(
                                `ایده: ${ev.ideaTitle}`,
                                `درباره ایده «${ev.ideaTitle}» دقیق‌تر توضیح بده چرا این ارزیابی را دادی و بهترین نسخه اجرایی کم‌ریسک آن چیست؟`
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>گفتگو درباره این ایده</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Target Customers & Blockers */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {(analysis.targetCustomers || []).length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/60 dark:bg-[#121214]/40 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                        <Users className="w-4 h-4 text-amber-600 dark:text-amber-500" />
                        <span>چه کسانی حاضرند پول بدهند؟</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          discussTopic(
                            'مشتریان هدف پرداخت‌کننده',
                            'چطور دقیقاً به این مشتریان هدف برسم و اولین ۱۰ کاربر پرداخت‌کننده را پیدا کنم؟'
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>گفتگو</span>
                      </button>
                    </div>
                    <ul className="space-y-1.5 text-xs leading-6 text-slate-700 dark:text-slate-300 list-disc pr-5">
                      {analysis.targetCustomers.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {(analysis.blockers || []).length > 0 && (
                  <div className="rounded-xl border border-red-200/80 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/15 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-red-700 dark:text-red-400">
                        <AlertCircle className="w-4 h-4" />
                        <span>چرا الان هنوز نمی‌شود از آن پول درآورد؟</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          discussTopic(
                            'موانع فعلی درآمدزایی',
                            'کدام یک از این موانع را اول برطرف کنم و برای برطرف کردنش دقیقاً چکار کنم؟'
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-red-600/80 dark:text-red-300/80 hover:text-red-700 cursor-pointer"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>گفتگو</span>
                      </button>
                    </div>
                    <ul className="space-y-1.5 text-xs leading-6 text-slate-700 dark:text-slate-300 list-disc pr-5">
                      {analysis.blockers.map((b, idx) => (
                        <li key={idx}>{b}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Revenue Models */}
              {(analysis.revenueModels || []).length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>مدل‌های درآمدزایی پیشنهادی</span>
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {analysis.revenueModels.map((model, idx) => {
                      const fit = FIT_META[model.fitLevel] || FIT_META.good;
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/50 dark:bg-[#121214]/40 p-4 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {model.title}
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold shrink-0 ${fit.className}`}
                            >
                              {fit.label}
                            </span>
                          </div>
                          <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
                            {model.howItWorks}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.08)] text-[11px] text-slate-500 dark:text-slate-400">
                            <span>
                              قیمت پیشنهادی:{' '}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {model.priceRange}
                              </strong>
                            </span>
                            <div className="flex items-center gap-3">
                              <span>{EFFORT_LABEL[model.effort] || 'زحمت متوسط'}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  discussTopic(
                                    `مدل درآمدی: ${model.title}`,
                                    `دقیقاً توضیح بده چطور مدل «${model.title}» را روی همین کد پیاده‌سازی کنم و چه صفحه‌ها/تغییراتی لازم دارد؟`
                                  )
                                }
                                className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                              >
                                <MessageSquare className="w-3 h-3" />
                                <span>گفتگو</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Monetization Roadmap Checklist (with prompts, commits, and Pull auto-check) */}
              {(analysis.actionPlan || []).length > 0 && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        نقشه راه رسیدن به سایت پول‌ساز و درآمدزا
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        هر گام با تیک خالی شروع می‌شود؛ پرامپت را کپی کن، بعد از انجام کار کامیت اختصاصی‌اش را بزن و بعد از هر Pull، هوش مصنوعی گام‌های انجام‌شده را خودکار تیک می‌زند.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        disabled={syncingAfterPull || !project.repoId}
                        onClick={onSyncAfterPull}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        {syncingAfterPull ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>بررسی تیک‌ها بعد از Pull</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          discussTopic(
                            'نقشه اقدام درآمدزایی',
                            'این نقشه اقدام را بر اساس زمان محدود من به یک برنامه دقیق ۷ روزه قابل اجرا تبدیل کن.'
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>گفتگو درباره نقشه</span>
                      </button>
                    </div>
                  </div>

                  {/* Progress bar + Filter tabs */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/70 dark:bg-[#121214]/40 px-4 py-3">
                    <div className="flex-1 min-w-[200px] space-y-1.5">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {stepCounts.done} از {stepCounts.total} گام انجام شده
                        </span>
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          {stepCounts.percent}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                          style={{ width: `${stepCounts.percent}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#121214] border border-slate-200/70 dark:border-[rgba(244,244,245,0.08)] w-full md:w-auto">
                      {(
                        [
                          { id: 'all', label: `همه (${stepCounts.total})` },
                          { id: 'open', label: `مانده (${stepCounts.open})` },
                          { id: 'critical', label: `مهم (${stepCounts.critical})` },
                          { id: 'done', label: `انجام‌شده (${stepCounts.done})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStepFilter(tab.id)}
                          className={`px-2.5 py-1.5 sm:py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums text-center ${
                            stepFilter === tab.id
                              ? 'bg-white dark:bg-white/[0.06] text-slate-900 dark:text-slate-100 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredSteps.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-[rgba(244,244,245,0.1)] py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      گامی در این فیلتر وجود ندارد.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredSteps.map(({ step, originalIndex }) => {
                        const pri = PRIORITY_META[step.priority] || PRIORITY_META.medium;
                        const isDone = Boolean(step.done);
                        const isExpanded = Boolean(expandedStepIds[step.id]);
                        const stepPrompt =
                          step.prompt ||
                          `در پروژه «${project.name}» این گام از نقشه راه درآمدزایی را پیاده‌سازی کن:\nهدف: ${step.step}\nجزئیات: ${step.detail}`;
                        const stepCommit =
                          step.commitMessage ||
                          `feat(monetization): complete step ${originalIndex + 1}`;

                        return (
                          <article
                            key={step.id}
                            className={`rounded-xl border transition-colors ${
                              isDone
                                ? 'border-emerald-500/35 bg-emerald-50/45 dark:bg-emerald-950/12'
                                : 'border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b]'
                            }`}
                          >
                            <div className="flex items-start gap-3 p-4">
                              <button
                                type="button"
                                onClick={() => onToggleStepDone(step.id)}
                                aria-label={
                                  isDone
                                    ? 'بازگشایی گام درآمدزایی'
                                    : 'علامت زدن گام به عنوان انجام‌شده'
                                }
                                className={`mt-0.5 w-6 h-6 rounded-md flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                                  isDone
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-slate-300 dark:border-slate-600 hover:border-emerald-500 text-transparent'
                                }`}
                              >
                                <Check className="w-4 h-4" />
                              </button>

                              <div
                                className="flex-1 min-w-0 cursor-pointer"
                                onClick={() => toggleStepExpand(step.id)}
                              >
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] mb-1">
                                  <span
                                    className={`font-semibold ${
                                      isDone ? 'text-emerald-700 dark:text-emerald-400' : pri.className
                                    }`}
                                  >
                                    {isDone ? 'انجام شد' : `اولویت ${pri.label}`}
                                  </span>
                                  {step.timeframe && (
                                    <>
                                      <span className="text-slate-400" aria-hidden="true">·</span>
                                      <span className="text-slate-500 dark:text-slate-400">
                                        {step.timeframe}
                                      </span>
                                    </>
                                  )}
                                  {step.autoChecked && isDone && (
                                    <>
                                      <span className="text-slate-400" aria-hidden="true">·</span>
                                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                        تیک خودکار بعد از Pull
                                      </span>
                                    </>
                                  )}
                                  {step.resolvedCommit && (
                                    <>
                                      <span className="text-slate-400" aria-hidden="true">·</span>
                                      <span dir="ltr" className="font-mono text-emerald-700 dark:text-emerald-400">
                                        {step.resolvedCommit}
                                      </span>
                                    </>
                                  )}
                                </div>

                                <h4
                                  className={`text-sm font-semibold leading-6 ${
                                    isDone
                                      ? 'line-through text-slate-500 dark:text-slate-400'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {originalIndex + 1}. {step.step}
                                </h4>

                                <p className="text-xs text-slate-600 dark:text-slate-400 leading-6 mt-1">
                                  {step.detail}
                                </p>

                                {isDone && step.autoNote && (
                                  <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1.5 leading-6">
                                    تأیید هوش مصنوعی: {step.autoNote}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <CopyButton
                                  text={stepPrompt}
                                  label="پرامپت"
                                  variant="primary"
                                  className="hidden sm:inline-flex"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    discussTopic(
                                      `گام نقشه پول‌سازی: ${step.step}`,
                                      `گام «${step.step}» را دقیق‌تر بشکاف و نکات کلیدی اجرایش روی همین پروژه را بگو.`
                                    )
                                  }
                                  title="گفتگو درباره این گام با AI"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-xs text-slate-700 dark:text-slate-200 hover:border-emerald-500/60 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span className="hidden md:inline">گفتگو</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleStepExpand(step.id)}
                                  aria-label={isExpanded ? 'بستن جزئیات' : 'باز کردن جزئیات'}
                                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-4 h-4" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="px-4 pb-4 pt-3 border-t border-slate-200/80 dark:border-[rgba(244,244,245,0.08)] space-y-4">
                                {step.targetFiles && step.targetFiles.length > 0 && (
                                  <div
                                    dir="ltr"
                                    className="text-[11px] font-mono text-slate-500 dark:text-slate-400"
                                  >
                                    Files: {step.targetFiles.join(' · ')}
                                  </div>
                                )}

                                <div className="space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                      پرامپت حرفه‌ای اجرای این گام
                                    </span>
                                    <CopyButton
                                      text={stepPrompt}
                                      label="کپی پرامپت"
                                      variant="primary"
                                    />
                                  </div>
                                  <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 text-xs leading-6 overflow-x-auto whitespace-pre-wrap font-sans border border-slate-800">
                                    {stepPrompt}
                                  </pre>
                                </div>

                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.06)]">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <GitCommitHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    <div className="min-w-0">
                                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                                        کامیت مخصوص وقتی این گام انجام شد:
                                      </span>
                                      <code
                                        dir="ltr"
                                        className="text-xs font-mono text-slate-800 dark:text-slate-200 block truncate"
                                      >
                                        {stepCommit}
                                      </code>
                                    </div>
                                  </div>
                                  <CopyButton text={stepCommit} label="کپی متن کامیت" />
                                </div>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Practical Money-Making Ideas */}
              {(analysis.practicalIdeas || []).length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    ایده‌های کاربردی برای پول‌ساز کردن همین سایت
                  </h3>
                  <div className="space-y-2.5">
                    {analysis.practicalIdeas.map((idea, idx) => {
                      const alreadyAdded = existingIdeaTitles.has(idea.title.trim().toLowerCase());
                      const pri = PRIORITY_META[idea.priority] || PRIORITY_META.medium;
                      const promptOpen = expandedPromptIdx === idx;
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/50 dark:bg-[#121214]/35 p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {idea.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                اثر: {idea.expectedImpact} ·{' '}
                                <span className={pri.className}>اولویت {pri.label}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                              <button
                                type="button"
                                onClick={() =>
                                  discussTopic(
                                    `ایده پول‌ساز: ${idea.title}`,
                                    `درباره ایده پول‌ساز «${idea.title}» بیشتر توضیح بده؛ مزایا، معایب، ریسک و بهترین روش اجرای آن در همین پروژه چیست؟`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                              >
                                <MessageSquare className="w-3 h-3" />
                                <span>گفتگو</span>
                              </button>
                              {idea.prompt && (
                                <button
                                  type="button"
                                  onClick={() => setExpandedPromptIdx(promptOpen ? null : idx)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                                >
                                  {promptOpen ? 'بستن پرامپت' : 'مشاهده پرامپت'}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={alreadyAdded}
                                onClick={() =>
                                  onAddSuggestedIdea({
                                    title: idea.title,
                                    description: `${idea.description}\n\nاثر مورد انتظار: ${idea.expectedImpact}${idea.prompt ? `\n\nپرامپت پیشنهادی:\n${idea.prompt}` : ''}`,
                                    impact: idea.expectedImpact,
                                    priority: idea.priority,
                                  })
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                                  alreadyAdded
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 cursor-default'
                                    : 'bg-amber-500 hover:bg-amber-400 text-[#121214] font-semibold'
                                }`}
                              >
                                {alreadyAdded ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>در ایده‌ها ثبت شد</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>افزودن به ایده‌ها</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <p className="text-xs leading-6 text-slate-700 dark:text-slate-300">
                            {idea.description}
                          </p>

                          {promptOpen && idea.prompt && (
                            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[rgba(244,244,245,0.08)]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  پرامپت آماده پیاده‌سازی این قابلیت
                                </span>
                                <CopyButton text={idea.prompt} label="کپی پرامپت" variant="primary" />
                              </div>
                              <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 text-xs leading-6 overflow-x-auto whitespace-pre-wrap font-sans border border-slate-800">
                                {idea.prompt}
                              </pre>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <MonetizationChatSection
        project={project}
        settings={settings}
        focusTopic={focusTopic}
        draftSeed={draftSeed}
        onClearFocusTopic={() => setFocusTopic('')}
        onUpdateChat={onUpdateMonetizationChat}
      />
    </div>
  );
}
