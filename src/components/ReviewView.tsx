'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Banknote,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitCommitHorizontal,
  Globe,
  Loader2,
  MessageSquare,
  MoreVertical,
  RefreshCw,
  ScanSearch,
  Server,
  Trash2,
} from 'lucide-react';
import type {
  AISettings,
  AuditSuggestedIdea,
  BackendAnalysis,
  BrowserTestReport,
  ChatMessage,
  IssueItem,
  MonetizationAnalysis,
  PriorityLevel,
  ProjectData,
} from '@/types';
import type { SuggestedReviewIssue } from '@/lib/api';
import { CopyButton } from '@/components/CopyButton';
import { SectionHelpButton } from '@/components/SectionHelpButton';
import { FinalAuditCard } from '@/components/FinalAuditCard';
import { MonetizationSection } from '@/components/MonetizationSection';
import { BackendConnectionsSection } from '@/components/BackendConnectionsSection';
import { BrowserTestSection } from '@/components/BrowserTestSection';
import { ReviewChatSection } from '@/components/ReviewChatSection';

interface ReviewViewProps {
  project: ProjectData;
  settings: AISettings;
  reviewLoading: boolean;
  reviewError: string;
  auditLoading: boolean;
  auditError: string;
  syncingAfterPull: boolean;
  onSyncAfterPull: () => void;
  onRunReview: () => void;
  onRunFinalAudit: () => void;
  onAddSuggestedIdea: (idea: AuditSuggestedIdea) => void;
  onSaveMonetization: (analysis: MonetizationAnalysis) => void;
  onToggleMonetizationStepDone: (stepId: string) => void;
  onSaveBackendAnalysis: (analysis: BackendAnalysis) => void;
  onSaveBrowserTest: (report: BrowserTestReport, liveUrl: string) => void;
  onToggleBackendSectionDone: (sectionId: string) => void;
  onUpdateMonetizationChat: (messages: ChatMessage[]) => void;
  onUpdateReviewChat: (messages: ChatMessage[]) => void;
  onAddReviewIssue: (issue: SuggestedReviewIssue) => void;
  onToggleIssueResolved: (issueId: string) => void;
  onDeleteIssue: (issueId: string) => void;
  onOpenIssueChat: (issue: IssueItem) => void;
  onGoToRepo: () => void;
}

type IssueFilter = 'all' | 'open' | 'critical' | 'resolved';
type ReviewSubTab = 'architecture' | 'browser' | 'backend' | 'monetization';

const SEVERITY_META: Record<PriorityLevel, { label: string; textClass: string }> = {
  critical: { label: 'بحرانی', textClass: 'text-red-600 dark:text-red-400' },
  high: { label: 'بالا', textClass: 'text-emerald-700 dark:text-[#00d294]' },
  medium: { label: 'متوسط', textClass: 'text-emerald-600 dark:text-[#00d294]' },
  low: { label: 'کم', textClass: 'text-slate-500 dark:text-slate-400' },
};

const SEVERITY_ORDER: Record<PriorityLevel, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export function ReviewView({
  project,
  settings,
  reviewLoading,
  reviewError,
  auditLoading,
  auditError,
  syncingAfterPull,
  onSyncAfterPull,
  onRunReview,
  onRunFinalAudit,
  onAddSuggestedIdea,
  onSaveMonetization,
  onToggleMonetizationStepDone,
  onSaveBackendAnalysis,
  onSaveBrowserTest,
  onToggleBackendSectionDone,
  onUpdateMonetizationChat,
  onUpdateReviewChat,
  onAddReviewIssue,
  onToggleIssueResolved,
  onDeleteIssue,
  onOpenIssueChat,
  onGoToRepo,
}: ReviewViewProps) {
  const [subTab, setSubTab] = useState<ReviewSubTab>('architecture');
  const [filter, setFilter] = useState<IssueFilter>('all');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const firstOpen = project.review?.issues?.find((i) => i.status === 'open')?.id;
    return firstOpen ? { [firstOpen]: true } : {};
  });

  const review = project.review || { critique: null, issues: [] };
  const critique = review.critique;
  const audit = review.audit || null;
  const issues = review.issues || [];
  const existingIdeaTitles = useMemo(
    () => new Set((project.ideaItems || []).map((i) => i.title.trim().toLowerCase())),
    [project.ideaItems]
  );
  const latestCommit = project.repoMeta?.commits?.[0]?.hash || '';
  const reviewedCommit = review.lastReviewedCommit || critique?.commitHash || '';
  const isDifferentRepo = Boolean(
    project.repoId && review.lastReviewedRepoId && review.lastReviewedRepoId !== project.repoId
  );
  const isOutdated = Boolean(
    critique &&
      project.repoId &&
      (isDifferentRepo || (latestCommit && reviewedCommit !== latestCommit))
  );
  const isUpToDate = Boolean(
    critique &&
      project.repoId &&
      !isDifferentRepo &&
      latestCommit &&
      reviewedCommit === latestCommit
  );

  const counts = useMemo(() => {
    const open = issues.filter((i) => i.status === 'open').length;
    const resolved = issues.filter((i) => i.status === 'resolved').length;
    const critical = issues.filter(
      (i) => i.status === 'open' && (i.severity === 'critical' || i.severity === 'high')
    ).length;
    return { total: issues.length, open, resolved, critical };
  }, [issues]);

  const filteredIssues = useMemo(() => {
    return [...issues]
      .filter((i) => {
        if (filter === 'open') return i.status === 'open';
        if (filter === 'resolved') return i.status === 'resolved';
        if (filter === 'critical')
          return i.status === 'open' && (i.severity === 'critical' || i.severity === 'high');
        return true;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
      });
  }, [issues, filter]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-5 sm:space-y-8">
      {/* Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-snug">
              نقد کامل پروژه و ایرادات
            </h1>
            <SectionHelpButton sectionId="review" size="sm" />
          </div>
          <p className="text-[12.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-6 sm:leading-7">
            نقد و بررسی همیشه هم‌زمان بر اساس کد واقعی ریپازیتوری، تمام ایده‌ها، نقشه راه، بخش درآمدزایی و نقدهای طراحی و کل بخش‌های سایت انجام می‌شود؛ سپس همه ایرادات با راه‌حل، پرامپت آماده کپی و کامیت لیست می‌شوند.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full md:w-auto relative">
          {/* Desktop actions */}
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              disabled={
                syncingAfterPull ||
                (subTab === 'monetization' && !(review.monetization?.actionPlan?.length))
              }
              onClick={() => (project.repoId ? onSyncAfterPull() : onGoToRepo())}
              title={!project.repoId ? 'برای این بررسی ابتدا ریپازیتوری را کلون کنید' : undefined}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              {syncingAfterPull ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>
                {!project.repoId
                  ? 'اتصال ریپو برای بررسی تغییرات'
                  : subTab === 'monetization'
                  ? 'بررسی تیک‌های پول‌سازی بعد از Pull'
                  : 'چک حل شدن ایرادات بعد از Pull'}
              </span>
            </button>

            {subTab === 'architecture' && (
              <button
                type="button"
                disabled={auditLoading}
                onClick={() => (project.repoId ? onRunFinalAudit() : onGoToRepo())}
                title={!project.repoId ? 'برای ممیزی کامل ابتدا ریپازیتوری را کلون کنید' : undefined}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 text-xs font-medium text-white dark:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
              >
                {auditLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Award className="w-3.5 h-3.5" />
                )}
                <span>{auditLoading ? 'در حال ممیزی...' : 'آیا پروژه‌ام تکمیل شده؟'}</span>
              </button>
            )}
          </div>

          {/* Primary action (visible on mobile & desktop) */}
          {subTab === 'architecture' ? (
            <button
              type="button"
              disabled={reviewLoading}
              onClick={() => (project.repoId ? onRunReview() : onGoToRepo())}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-50 text-xs font-semibold text-white dark:text-[#09090b] cursor-pointer whitespace-nowrap shrink-0"
            >
              {reviewLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ScanSearch className="w-3.5 h-3.5" />
              )}
              <span>
                {project.repoId
                  ? reviewLoading
                    ? 'در حال بررسی...'
                    : 'نقد و بررسی کامل کد'
                  : 'کلون ریپازیتوری'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={
                syncingAfterPull ||
                (subTab === 'monetization' && !(review.monetization?.actionPlan?.length))
              }
              onClick={() => (project.repoId ? onSyncAfterPull() : onGoToRepo())}
              className="sm:hidden flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#18181b] disabled:opacity-50 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              {syncingAfterPull ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>
                {!project.repoId ? 'کلون ریپازیتوری' : 'چک تغییرات بعد از Pull'}
              </span>
            </button>
          )}

          {/* Mobile 3-dot overflow menu for architecture tab */}
          {subTab === 'architecture' && (
            <div className="sm:hidden relative shrink-0">
              <button
                type="button"
                onClick={() => setHeaderMenuOpen((v) => !v)}
                aria-label="گزینه‌های بیشتر نقد و بررسی"
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#18181b] text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <MoreVertical className="w-4 h-4" />
              </button>
              {headerMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setHeaderMenuOpen(false)}
                  />
                  <div className="absolute left-0 top-11 z-40 w-56 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#18181b] shadow-xl py-1.5 overflow-hidden">
                    <button
                      type="button"
                      disabled={auditLoading}
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        if (project.repoId) onRunFinalAudit();
                        else onGoToRepo();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45 text-right cursor-pointer"
                    >
                      {auditLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-[#00d294]" />
                      ) : (
                        <Award className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00d294]" />
                      )}
                      <span>آیا پروژه‌ام تکمیل شده؟</span>
                    </button>
                    <button
                      type="button"
                      disabled={syncingAfterPull}
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        if (project.repoId) onSyncAfterPull();
                        else onGoToRepo();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45 text-right cursor-pointer"
                    >
                      {syncingAfterPull ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {project.repoId ? 'چک حل شدن ایرادات بعد از Pull' : 'اتصال ریپازیتوری'}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Single-row swipeable sub-tab bar on mobile, wrapped row on desktop */}
      <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 sm:gap-2 p-1.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] overflow-x-auto snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => setSubTab('architecture')}
          className={`shrink-0 snap-start sm:flex-1 sm:min-w-[180px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            subTab === 'architecture'
              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
          }`}
        >
          <ScanSearch className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="sm:hidden">نقد و معماری</span>
          <span className="hidden sm:inline">نقد کلی و تحلیل معماری پروژه</span>
          {counts.open > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                subTab === 'architecture'
                  ? 'bg-white/20 dark:bg-[#09090b]/15 text-current'
                  : 'bg-red-500/12 text-red-600 dark:text-red-400'
              }`}
            >
              {counts.open}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('browser')}
          className={`shrink-0 snap-start sm:flex-1 sm:min-w-[150px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            subTab === 'browser'
              ? 'bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
          }`}
        >
          <Globe className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span>تست مرورگر</span>
          {review.browserTest && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                subTab === 'browser'
                  ? 'bg-black/15 text-current'
                  : 'bg-emerald-500/12 text-emerald-700 dark:text-[#00d294]'
              }`}
            >
              {review.browserTest.score}/۵
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('backend')}
          className={`shrink-0 snap-start sm:flex-1 sm:min-w-[160px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            subTab === 'backend'
              ? 'bg-sky-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
          }`}
        >
          <Server className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="sm:hidden">بک‌اند</span>
          <span className="hidden sm:inline">بک‌اند و اتصال بخش‌ها</span>
          {(() => {
            const disconnected = (review.backendAnalysis?.sections || []).filter(
              (s) => s.status !== 'connected' && !s.done
            ).length;
            if (disconnected === 0) return null;
            return (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                  subTab === 'backend'
                    ? 'bg-white/25 text-white'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                }`}
              >
                {disconnected}
              </span>
            );
          })()}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('monetization')}
          className={`shrink-0 snap-start sm:flex-1 sm:min-w-[170px] inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            subTab === 'monetization'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
          }`}
        >
          <Banknote className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="sm:hidden">درآمدزایی</span>
          <span className="hidden sm:inline">تحلیل پتانسیل پول‌سازی و درآمدزایی</span>
          {review.monetization && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                subTab === 'monetization'
                  ? 'bg-white/20 text-white'
                  : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {review.monetization.score}/۵
            </span>
          )}
          {(() => {
            const openSteps = (review.monetization?.actionPlan || []).filter((s) => !s.done).length;
            if (openSteps === 0) return null;
            return (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                  subTab === 'monetization'
                    ? 'bg-white/25 text-white'
                    : 'bg-amber-500/15 text-emerald-700 dark:text-[#00d294]'
                }`}
              >
                {openSteps}
              </span>
            );
          })()}
        </button>
      </div>

      {subTab === 'browser' ? (
        <BrowserTestSection
          project={project}
          settings={settings}
          onSaveBrowserTest={onSaveBrowserTest}
          onAddReviewIssue={onAddReviewIssue}
        />
      ) : subTab === 'backend' ? (
        <BackendConnectionsSection
          project={project}
          settings={settings}
          onSaveBackendAnalysis={onSaveBackendAnalysis}
          onToggleSectionDone={onToggleBackendSectionDone}
          onGoToRepo={onGoToRepo}
        />
      ) : subTab === 'monetization' ? (
        <MonetizationSection
          project={project}
          settings={settings}
          existingIdeaTitles={existingIdeaTitles}
          syncingAfterPull={syncingAfterPull}
          onSyncAfterPull={onSyncAfterPull}
          onSaveMonetization={onSaveMonetization}
          onToggleStepDone={onToggleMonetizationStepDone}
          onUpdateMonetizationChat={onUpdateMonetizationChat}
          onAddSuggestedIdea={onAddSuggestedIdea}
          onGoToRepo={onGoToRepo}
        />
      ) : (
        <>

      {auditError && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {auditError}
        </div>
      )}

      {auditLoading && (
        <div className="rounded-xl border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#18181b] px-4 py-3 flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-amber-500 shrink-0" />
          <span>
            در حال بررسی کامل کل ایده‌ها، کد واقعی، امنیت، سئو و درآمدزایی و امتیازدهی ستاره‌ای...
          </span>
        </div>
      )}

      {audit && (
        <FinalAuditCard
          audit={audit}
          latestCommit={latestCommit}
          currentRepoId={project.repoId}
          existingIdeaTitles={existingIdeaTitles}
          onAddIdea={onAddSuggestedIdea}
        />
      )}

      {reviewError && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {reviewError}
        </div>
      )}

      {reviewLoading && (
        <div className="rounded-xl border border-amber-500/40 bg-emerald-50/70 dark:bg-[#00d294]/[0.06] px-4 py-3 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>
            در حال به‌روزرسانی نقد و بررسی با آخرین کلون
            {latestCommit ? (
              <span dir="ltr" className="font-mono mr-1">
                ({latestCommit})
              </span>
            ) : null}
            ...
          </span>
        </div>
      )}

      {!reviewLoading && isOutdated && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isDifferentRepo
              ? 'border-red-500/40 bg-red-50/80 dark:bg-red-950/30'
              : 'border-amber-500/40 bg-emerald-50/80 dark:bg-amber-950/25'
          }`}
        >
          <div
            className={`flex items-start gap-2 text-xs leading-6 ${
              isDifferentRepo
                ? 'text-red-800 dark:text-red-200'
                : 'text-amber-800 dark:text-amber-200'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {isDifferentRepo
                ? `هشدار ایزولاسیون: این نقد مربوط به ریپازیتوری دیگری است (${review.lastReviewedRepoId}) و به ریپازیتوری فعال (${project.repoMeta ? `${project.repoMeta.owner}/${project.repoMeta.repo}` : project.repoId}) تعلق ندارد. برای دریافت نقد دقیق این مخزن، دوباره بررسی را اجرا کنید.`
                : `این نقد برای کامیت قبلی (${reviewedCommit || 'نامشخص'}) است؛ آخرین کلون روی کامیت ${latestCommit} قرار دارد.`}
            </span>
          </div>
          <button
            type="button"
            onClick={onRunReview}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
              isDifferentRepo
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'bg-amber-600 hover:bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b]'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isDifferentRepo ? 'نقد دوباره همین ریپازیتوری' : 'به‌روزرسانی با آخرین کلون'}</span>
          </button>
        </div>
      )}

      {/* Critique Section — shown BEFORE the issues list as requested */}
      {critique ? (
        <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-4 sm:p-6 space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 sm:pb-4 border-b border-slate-200 dark:border-white/[0.08]">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[14px] sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                  نقد کلی و تحلیل معماری پروژه
                </h2>
                <SectionHelpButton sectionId="review_critique" size="xs" />
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  آخرین بررسی:{' '}
                  {new Date(critique.reviewedAt).toLocaleDateString('fa-IR')}
                </span>
                {reviewedCommit && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      dir="ltr"
                      className={`inline-flex items-center gap-1 font-mono ${
                        isUpToDate
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : ''
                      }`}
                    >
                      {isUpToDate && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      )}
                      commit {reviewedCommit}
                    </span>
                  </>
                )}
                {isUpToDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                      همگام با آخرین کلون
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
              <span>{counts.open} ایراد باز</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="text-emerald-700 dark:text-emerald-400">{counts.resolved} حل‌شده</span>
            </div>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-200 leading-8">
            {critique.overview}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                نقاط قوت واقعی
              </h3>
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-7">
                {(critique.strengths || []).map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1.5" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-emerald-700 dark:text-[#00d294]">
                نقاط ضعف و دلایل مشکل
              </h3>
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 leading-7">
                {(critique.weaknesses || []).map((w, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0 mt-1.5" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {critique.architectureNotes && (
            <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08] space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                تحلیل ساختار کد و نحوه بهبود
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-7">
                {critique.architectureNotes}
              </p>
            </div>
          )}

          {critique.nextPriority && (
            <div className="rounded-lg bg-slate-50 dark:bg-[#09090b] border border-slate-200 dark:border-white/[0.08] px-4 py-3 text-sm text-slate-800 dark:text-slate-200 leading-7">
              <span className="font-semibold text-emerald-600 dark:text-[#00d294]">
                اولویت اول همین الان:{' '}
              </span>
              {critique.nextPriority}
            </div>
          )}

          {critique.referencedFiles && critique.referencedFiles.length > 0 && (
            <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/80 dark:bg-[#09090b]/60 px-3 py-2 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="font-medium tabular-nums">
                  پوشش واقعی کد: {critique.referencedFiles.length} فایل
                  {project.repoMeta?.fileCount ? ` از ${project.repoMeta.fileCount} فایل` : ''}
                  {project.repoMeta ? ` · مخزن ${project.repoMeta.owner}/${project.repoMeta.repo}` : ''}
                </span>
              </div>
              <div dir="ltr" className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-words leading-5">
                {critique.referencedFiles.slice(0, 14).join(' · ')}
                {critique.referencedFiles.length > 14 ? ` · +${critique.referencedFiles.length - 14} more` : ''}
              </div>
            </div>
          )}
        </section>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/[0.1] py-9 sm:py-14 px-4 sm:px-6 text-center space-y-2">
          <p className="text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300">
            هنوز نقد کامل کد روی این پروژه اجرا نشده است.
          </p>
          <p className="text-[11.5px] sm:text-xs text-slate-500 dark:text-slate-400 leading-6">
            بعد از کلون کردن ریپازیتوری، روی «نقد و بررسی کامل کد» کلیک کن تا هوش مصنوعی کل پروژه را موشکافی کند.
          </p>
        </div>
      )}

      {/* Issues list */}
      <section className="space-y-3 sm:space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[14px] sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
              فهرست ایرادات، راه‌حل‌ها و پرامپت‌های رفع مشکل
            </h2>
            <SectionHelpButton sectionId="review_issues" size="xs" />
          </div>

          <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#09090b] border border-slate-200/70 dark:border-white/[0.08] w-full sm:w-auto sm:self-start">
            {(
              [
                { id: 'all', label: `همه (${counts.total})` },
                { id: 'open', label: `باز (${counts.open})` },
                { id: 'critical', label: `مهم (${counts.critical})` },
                { id: 'resolved', label: `حله (${counts.resolved})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-1.5 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums text-center ${
                  filter === tab.id
                    ? 'bg-white dark:bg-white/[0.06] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredIssues.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/[0.1] py-8 sm:py-12 px-4 sm:px-6 text-center text-[12.5px] sm:text-sm text-slate-500 dark:text-slate-400">
            ایرادی در این فیلتر ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredIssues.map((issue) => {
              const isResolved = issue.status === 'resolved';
              const isExpanded = Boolean(expandedIds[issue.id]);
              const sev = SEVERITY_META[issue.severity] || SEVERITY_META.medium;

              return (
                <article
                  key={issue.id}
                  className={`rounded-xl border transition-colors ${
                    isResolved
                      ? 'border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/10'
                      : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b]'
                  }`}
                >
                  <div className="flex items-start gap-3 p-4">
                    <button
                      type="button"
                      onClick={() => onToggleIssueResolved(issue.id)}
                      aria-label={isResolved ? 'بازگشایی ایراد' : 'علامت زدن به عنوان حل‌شده'}
                      className={`mt-0.5 w-6 h-6 rounded-md flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                        isResolved
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 hover:border-[#00d294] text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </button>

                    <div
                      className="flex-1 min-w-0 cursor-pointer"
                      onClick={() => toggleExpand(issue.id)}
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mb-1">
                        <span className={`font-semibold ${isResolved ? 'text-emerald-700 dark:text-emerald-400' : sev.textClass}`}>
                          {isResolved ? 'حله' : sev.label}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-500 dark:text-slate-400">{issue.category}</span>
                        {issue.resolvedCommit && (
                          <>
                            <span className="text-slate-400" aria-hidden="true">·</span>
                            <span dir="ltr" className="font-mono text-emerald-700 dark:text-emerald-400">
                              {issue.resolvedCommit}
                            </span>
                          </>
                        )}
                      </div>

                      <h3
                        className={`text-sm font-semibold leading-6 ${
                          isResolved
                            ? 'line-through text-slate-500 dark:text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {issue.title}
                      </h3>

                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-6 mt-1">
                        {issue.whyProblem}
                      </p>

                      {isResolved && issue.resolvedNote && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1.5 leading-6">
                          تأیید هوش مصنوعی: {issue.resolvedNote}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <CopyButton
                        text={issue.prompt}
                        label="پرامپت"
                        variant="primary"
                        className="hidden sm:inline-flex"
                      />
                      <button
                        type="button"
                        onClick={() => onOpenIssueChat(issue)}
                        title="گفتگو درباره این ایراد با AI"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-slate-200 hover:border-[#00d294]/60 hover:text-emerald-600 dark:hover:text-[#00d294] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">گفتگو</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleExpand(issue.id)}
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
                    <div className="px-4 pb-4 pt-3 border-t border-slate-200/80 dark:border-white/[0.08] space-y-4">
                      <div className="space-y-1.5">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          راه‌حل پیشنهادی
                        </span>
                        <p className="text-sm text-slate-700 dark:text-slate-300 leading-7">
                          {issue.solution}
                        </p>
                      </div>

                      {issue.targetFiles.length > 0 && (
                        <div
                          dir="ltr"
                          className="text-[11px] font-mono text-slate-500 dark:text-slate-400"
                        >
                          Files: {issue.targetFiles.join(' · ')}
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            پرامپت حرفه‌ای رفع این ایراد
                          </span>
                          <CopyButton text={issue.prompt} label="کپی پرامپت" variant="primary" />
                        </div>
                        <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 text-xs leading-6 overflow-x-auto whitespace-pre-wrap font-sans border border-slate-800">
                          {issue.prompt}
                        </pre>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                        <div className="flex items-center gap-2 min-w-0">
                          <GitCommitHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
                          <code
                            dir="ltr"
                            className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate"
                          >
                            {issue.commitMessage}
                          </code>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          <CopyButton text={issue.commitMessage} label="کپی متن کامیت" />
                          <button
                            type="button"
                            onClick={() => onDeleteIssue(issue.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ReviewChatSection
        project={project}
        settings={settings}
        onUpdateReviewChat={onUpdateReviewChat}
        onAddIssue={onAddReviewIssue}
      />
        </>
      )}
    </div>
  );
}
