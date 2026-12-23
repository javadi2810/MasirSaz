'use client';

import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Lightbulb,
  Plus,
  Star,
  TrendingUp,
} from 'lucide-react';
import type {
  AuditSuggestedIdea,
  PriorityLevel,
  ProjectAudit,
} from '../types';
import { SectionHelpButton } from './SectionHelpButton';

interface FinalAuditCardProps {
  audit: ProjectAudit;
  latestCommit?: string;
  currentRepoId?: string;
  existingIdeaTitles: Set<string>;
  onAddIdea: (idea: AuditSuggestedIdea) => void;
}

const PRIORITY_LABEL: Record<PriorityLevel, { label: string; cls: string }> = {
  critical: { label: 'بحرانی', cls: 'text-red-600 dark:text-red-400' },
  high: { label: 'مهم', cls: 'text-amber-700 dark:text-amber-400' },
  medium: { label: 'متوسط', cls: 'text-amber-600 dark:text-amber-500' },
  low: { label: 'بعداً', cls: 'text-slate-500 dark:text-slate-400' },
};

function StarRow({ score, size = 'sm' }: { score: number; size?: 'sm' | 'lg' }) {
  const cls = size === 'lg' ? 'w-5 h-5' : 'w-3.5 h-3.5';
  const rounded = Math.round(score);
  return (
    <div className="inline-flex items-center gap-0.5" dir="ltr" aria-label={`${score} از 5 ستاره`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${cls} ${
            n <= rounded
              ? 'fill-amber-400 text-amber-400'
              : 'text-slate-300 dark:text-slate-700'
          }`}
        />
      ))}
    </div>
  );
}

export function FinalAuditCard({
  audit,
  latestCommit,
  currentRepoId,
  existingIdeaTitles,
  onAddIdea,
}: FinalAuditCardProps) {
  const verdictColor =
    audit.verdict === 'ready'
      ? 'text-emerald-700 dark:text-emerald-400'
      : audit.verdict === 'almost_ready'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-red-600 dark:text-red-400';

  const verdictBorder =
    audit.verdict === 'ready'
      ? 'border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/15'
      : audit.verdict === 'almost_ready'
      ? 'border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15'
      : 'border-red-500/35 bg-red-50/35 dark:bg-red-950/15';

  const isSynced =
    Boolean(latestCommit && audit.commitHash === latestCommit) &&
    (!audit.repoId || !currentRepoId || audit.repoId === currentRepoId);

  return (
    <section
      className={`rounded-xl border p-6 space-y-6 bg-white dark:bg-[#18181b] ${verdictBorder}`}
    >
      {/* Header + Overall Stars */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)]">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Award className={`w-5 h-5 shrink-0 ${verdictColor}`} />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
              نتیجه ممیزی نهایی و تکمیل پروژه
            </h2>
            <SectionHelpButton sectionId="review_audit" size="xs" />
          </div>
          <div className={`text-sm font-semibold ${verdictColor}`}>
            {audit.verdictLabel}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            <span>
              تاریخ بررسی: {new Date(audit.auditedAt).toLocaleDateString('fa-IR')}
            </span>
            {audit.commitHash && (
              <>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="font-mono">
                  commit {audit.commitHash}
                </span>
              </>
            )}
            {isSynced && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  همگام با آخرین کلون
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col items-start md:items-end gap-1 shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {audit.overallScore.toFixed(1)}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">/ ۵</span>
          </div>
          <StarRow score={audit.overallScore} size="lg" />
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            امتیاز کلی آمادگی پروژه
          </span>
        </div>
      </div>

      {/* Executive Summary */}
      {audit.summary && (
        <p className="text-sm text-slate-700 dark:text-slate-200 leading-8">
          {audit.summary}
        </p>
      )}

      {/* 6-Dimension Star Ratings */}
      {audit.scores && audit.scores.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            امتیازدهی ستاره‌ای از همه زاویه‌ها
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {audit.scores.map((dim) => (
              <div
                key={dim.id}
                className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white/80 dark:bg-white/[0.03] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {dim.label}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                    {dim.score}/5
                  </span>
                </div>
                <StarRow score={dim.score} />
                {dim.reason && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
                    {dim.reason}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Monetization & Business Readiness */}
      {audit.monetizationNotes && (
        <div className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/80 dark:bg-white/[0.03] p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>ارزیابی درآمدزایی و مدل کسب‌وکار</span>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-7">
            {audit.monetizationNotes}
          </p>
        </div>
      )}

      {/* Missing Items */}
      {audit.missingItems && audit.missingItems.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-[rgba(244,244,245,0.08)]">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            چیزهایی که هنوز کم داری ({audit.missingItems.length} مورد)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {audit.missingItems.map((item, idx) => {
              const p = PRIORITY_LABEL[item.priority] || PRIORITY_LABEL.medium;
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white/80 dark:bg-white/[0.03] p-3.5 space-y-1"
                >
                  <div className="flex items-center gap-x-2 text-[11px]">
                    <span className={`font-semibold ${p.cls}`}>{p.label}</span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="text-slate-500 dark:text-slate-400">{item.category}</span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {item.title}
                  </div>
                  {item.whyNeeded && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
                      {item.whyNeeded}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Weaknesses across every angle */}
      {audit.weaknesses && audit.weaknesses.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-[rgba(244,244,245,0.08)]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>ضعف‌های پروژه از هر لحاظ ({audit.weaknesses.length} مورد)</span>
          </div>
          <div className="space-y-2.5">
            {audit.weaknesses.map((w, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white/80 dark:bg-white/[0.03] p-3.5 space-y-1.5 text-xs leading-6"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {w.area}: <span className="font-medium text-slate-700 dark:text-slate-200">{w.problem}</span>
                </div>
                {w.impact && (
                  <div className="text-slate-600 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">اثر: </span>
                    {w.impact}
                  </div>
                )}
                {w.fix && (
                  <div className="text-emerald-700 dark:text-emerald-400">
                    <span className="font-medium">راه‌حل: </span>
                    {w.fix}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Suggested New Ideas with 1-click promote */}
      {audit.suggestedIdeas && audit.suggestedIdeas.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-[rgba(244,244,245,0.08)]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-500">
            <Lightbulb className="w-4 h-4 shrink-0" />
            <span>ایده‌های جدید پیشنهادی برای بهتر و پردرآمدتر شدن سایت</span>
          </div>
          <div className="space-y-2.5">
            {audit.suggestedIdeas.map((idea, idx) => {
              const p = PRIORITY_LABEL[idea.priority] || PRIORITY_LABEL.medium;
              const alreadyAdded = existingIdeaTitles.has(idea.title.trim().toLowerCase());
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white/80 dark:bg-white/[0.03] p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-x-2 text-[11px]">
                      <span className={`font-semibold ${p.cls}`}>{p.label}</span>
                      {idea.impact && (
                        <>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="text-slate-500 dark:text-slate-400">{idea.impact}</span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {idea.title}
                    </div>
                    {idea.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-6">
                        {idea.description}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => onAddIdea(idea)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium shrink-0 whitespace-nowrap transition-colors ${
                      alreadyAdded
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 cursor-default'
                        : 'bg-amber-500 hover:bg-amber-400 text-[#121214] font-semibold cursor-pointer'
                    }`}
                  >
                    {alreadyAdded ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>به ایده‌ها اضافه شد</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>افزودن به ایده‌ها</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {audit.referencedFiles && audit.referencedFiles.length > 0 && (
        <div dir="ltr" className="text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1">
          Audited files: {audit.referencedFiles.slice(0, 10).join(' · ')}
        </div>
      )}
    </section>
  );
}
