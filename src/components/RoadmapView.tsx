'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  GitCommitHorizontal,
  Lightbulb,
  Loader2,
  MessageSquare,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { GoalItem, PriorityLevel, ProjectData, RoadmapPhase, StageItem } from '../types';
import {
  exportProjectToMarkdown,
  getRoadmapStats,
  normalizeIdeaNumbers,
  resolveStageIdeas,
} from '../lib/storage';
import { CopyButton } from './CopyButton';
import { GoalsPanel } from './GoalsPanel';
import { SectionHelpButton } from './SectionHelpButton';

interface RoadmapViewProps {
  project: ProjectData;
  syncingAfterPull: boolean;
  onSyncAfterPull: () => void;
  onToggleStageDone: (phaseId: string, stageId: string) => void;
  onOpenRefine: (phase: RoadmapPhase, stage: StageItem) => void;
  onOpenEditStage: (phase: RoadmapPhase, stage: StageItem | null) => void;
  onDeleteStage: (phaseId: string, stageId: string) => void;
  onAddPhase: () => void;
  onUpdateGoals?: (goals: GoalItem[]) => void;
  onAddIdeaForGoal?: (
    goalId: string,
    title: string,
    description: string,
    priority: PriorityLevel
  ) => void;
  generatingRoadmap?: boolean;
  onGenerateRoadmapFromGoals?: (mode: 'create' | 'update') => void;
  initialIdeaFilter?: number | null;
  onClearInitialIdeaFilter?: () => void;
  onJumpToIdea?: (ideaId: string) => void;
  onGoToIdeas?: () => void;
  linkingIdeas?: boolean;
  onAutoLinkIdeas?: () => void;
}

const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  critical: 'بحرانی',
  high: 'بالا',
  medium: 'متوسط',
  low: 'کم',
};

type StatusFilter = 'all' | 'pending' | 'done';

export function RoadmapView({
  project,
  syncingAfterPull,
  onSyncAfterPull,
  onToggleStageDone,
  onOpenRefine,
  onOpenEditStage,
  onDeleteStage,
  onAddPhase,
  onUpdateGoals,
  onAddIdeaForGoal,
  generatingRoadmap = false,
  onGenerateRoadmapFromGoals,
  initialIdeaFilter,
  onClearInitialIdeaFilter,
  onJumpToIdea,
  onGoToIdeas,
  linkingIdeas = false,
  onAutoLinkIdeas,
}: RoadmapViewProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [ideaFilter, setIdeaFilter] = useState<number | 'all' | 'unlinked'>('all');
  const [search, setSearch] = useState('');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const first = project.roadmap.phases[0]?.stages[0]?.id;
    return first ? { [first]: true } : {};
  });

  const ideaItems = useMemo(() => {
    return normalizeIdeaNumbers(project.ideaItems || []).sort(
      (a, b) => (a.number || 0) - (b.number || 0)
    );
  }, [project.ideaItems]);

  const allStages = useMemo(
    () => (project.roadmap.phases || []).flatMap((ph) => ph.stages || []),
    [project.roadmap.phases]
  );

  const { stageCountsByIdea, linkedStageTotal, unlinkedStageTotal } = useMemo(() => {
    const counts = new Map<number, number>();
    let linkedCount = 0;
    let unlinkedCount = 0;
    for (const phase of project.roadmap.phases || []) {
      for (const stage of phase.stages || []) {
        const linked = resolveStageIdeas(stage, ideaItems);
        if (linked.length > 0) {
          linkedCount += 1;
          for (const l of linked) {
            counts.set(l.number, (counts.get(l.number) || 0) + 1);
          }
        } else {
          unlinkedCount += 1;
        }
      }
    }
    return {
      stageCountsByIdea: counts,
      linkedStageTotal: linkedCount,
      unlinkedStageTotal: unlinkedCount,
    };
  }, [project.roadmap.phases, ideaItems]);

  const selectedIdeaObj = useMemo(() => {
    if (typeof ideaFilter !== 'number') return null;
    return ideaItems.find((i) => i.number === ideaFilter) || null;
  }, [ideaFilter, ideaItems]);

  useEffect(() => {
    if (typeof initialIdeaFilter === 'number' && initialIdeaFilter > 0) {
      setIdeaFilter(initialIdeaFilter);
      setFilter('all');
      onClearInitialIdeaFilter?.();
    }
  }, [initialIdeaFilter, onClearInitialIdeaFilter]);

  const stats = useMemo(() => getRoadmapStats(project.roadmap), [project.roadmap]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredPhases = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qNum = q.replace(/^#/, '').replace(/^ایده\s*/, '').trim();
    return project.roadmap.phases
      .map((phase) => {
        const stages = phase.stages.filter((s) => {
          if (filter === 'done' && !s.done) return false;
          if (filter === 'pending' && s.done) return false;
          const linked = resolveStageIdeas(s, ideaItems);
          if (ideaFilter === 'unlinked' && linked.length > 0) {
            return false;
          }
          if (typeof ideaFilter === 'number' && !linked.some((l) => l.number === ideaFilter)) {
            return false;
          }
          if (!q) return true;
          return (
            s.title.toLowerCase().includes(q) ||
            s.description.toLowerCase().includes(q) ||
            s.commitMessage.toLowerCase().includes(q) ||
            s.targetFiles.some((f) => f.toLowerCase().includes(q)) ||
            linked.some(
              (l) =>
                String(l.number) === qNum ||
                `#${l.number}`.includes(q) ||
                (l.title || '').toLowerCase().includes(q)
            )
          );
        });
        return { ...phase, stages };
      })
      .filter((p) => (filter === 'all' && ideaFilter === 'all' && !q ? true : p.stages.length > 0));
  }, [project.roadmap.phases, filter, ideaFilter, search, ideaItems]);

  const handleDownloadMarkdown = () => {
    const md = exportProjectToMarkdown(project);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'roadmap'}-roadmap.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 sm:space-y-8">
      {/* Top hero summary & progress */}
      <section className="space-y-4 sm:space-y-6">
        <div className="rounded-[20px] border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-4 sm:p-8 space-y-4 sm:space-y-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-3.5 sm:gap-4">
            <div className="space-y-1 max-w-3xl">
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-[1.8rem] font-bold text-zinc-950 dark:text-[#f4f4f5] tracking-tight leading-snug">
                  نقشه راه {project.name}
                </h1>
                <span className="hidden sm:inline-flex">
                  <SectionHelpButton sectionId="roadmap" size="sm" />
                </span>
              </div>
              {project.roadmap.summary && (
                <p className="text-[12.5px] sm:text-sm text-zinc-600 dark:text-[#a1a1aa] leading-6 sm:leading-7">
                  {project.roadmap.summary}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0 w-full md:w-auto relative">
              <button
                type="button"
                onClick={onAddPhase}
                className="flex-1 sm:flex-initial sm:order-3 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-xs font-semibold text-white dark:text-[#09090b] transition-opacity cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>فاز جدید</span>
              </button>

              {/* Desktop secondary buttons */}
              <div className="hidden sm:flex items-center gap-2 sm:order-1">
                {project.repoId && (
                  <button
                    type="button"
                    disabled={syncingAfterPull}
                    onClick={onSyncAfterPull}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-transparent text-xs font-semibold text-zinc-700 dark:text-[#f4f4f5] hover:bg-zinc-50 dark:hover:bg-white/[0.05] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {syncingAfterPull ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>تیک خودکار از گیت‌هاب</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-transparent text-xs font-semibold text-zinc-700 dark:text-[#f4f4f5] hover:bg-zinc-50 dark:hover:bg-white/[0.05] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>خروجی Markdown</span>
                </button>
              </div>

              {/* Mobile 3-dot overflow menu */}
              <div className="sm:hidden relative shrink-0">
                <button
                  type="button"
                  onClick={() => setHeaderMenuOpen((v) => !v)}
                  aria-label="گزینه‌های بیشتر نقشه راه"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-transparent text-zinc-700 dark:text-[#f4f4f5] hover:bg-zinc-50 dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
                {headerMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setHeaderMenuOpen(false)}
                    />
                    <div className="absolute left-0 top-12 z-40 w-52 rounded-xl border border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#18181b] shadow-xl py-1.5 overflow-hidden">
                      {project.repoId && (
                        <button
                          type="button"
                          disabled={syncingAfterPull}
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            onSyncAfterPull();
                          }}
                          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-zinc-800 dark:text-[#f4f4f5] hover:bg-zinc-50 dark:hover:bg-white/[0.06] disabled:opacity-45 text-right cursor-pointer"
                        >
                          {syncingAfterPull ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-[#00d294]" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00d294]" />
                          )}
                          <span>تیک خودکار از گیت‌هاب</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          handleDownloadMarkdown();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-zinc-800 dark:text-[#f4f4f5] hover:bg-zinc-50 dark:hover:bg-white/[0.06] text-right cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>خروجی Markdown</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-100 dark:border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between gap-2 text-[13px] sm:text-sm">
              <div className="flex items-center gap-2 text-zinc-500 dark:text-[#a1a1aa] flex-wrap">
                <span className="font-semibold font-mono text-zinc-900 dark:text-[#f4f4f5] tabular-nums">
                  {stats.done} از {stats.total}
                </span>
                <span>مرحله انجام شده</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {project.roadmap.phases.length} فاز
                </span>
              </div>
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-[#00d294] shrink-0">
                {stats.percent}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-zinc-100 dark:bg-white/[0.05] overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 dark:bg-[#00d294] transition-all duration-300"
                style={{ width: `${stats.percent}%` }}
              />
            </div>
          </div>
        </div>

        {onUpdateGoals && (
          <GoalsPanel
            goals={project.goals || []}
            ideas={ideaItems}
            stages={allStages}
            onChangeGoals={onUpdateGoals}
            onAddIdeaForGoal={onAddIdeaForGoal}
            compact
            collapsible
            defaultOpen={stats.total === 0}
            hasRepo={Boolean(project.repoId)}
            hasRoadmap={stats.total > 0}
            generating={generatingRoadmap}
            onGenerateFromGoals={onGenerateRoadmapFromGoals}
          />
        )}
      </section>

      {/* Filter & search toolbar (hidden when roadmap has 0 stages to reduce mobile clutter) */}
      {stats.total > 0 && (
      <section className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#18181b] border border-zinc-200 dark:border-white/[0.08] w-full sm:w-auto sm:self-start max-w-full overflow-x-auto">
          {(
            [
              { id: 'all', label: `همه (${stats.total})` },
              { id: 'pending', label: `باقی‌مانده (${stats.total - stats.done})` },
              { id: 'done', label: `انجام‌شده (${stats.done})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums text-center ${
                filter === item.id
                  ? 'bg-white dark:bg-white/[0.08] text-zinc-950 dark:text-[#f4f4f5] font-semibold shadow-sm'
                  : 'text-zinc-600 dark:text-[#a1a1aa] hover:text-zinc-900 dark:hover:text-[#f4f4f5]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 sm:justify-end">
          {ideaItems.length > 0 && (
            <select
              value={
                ideaFilter === 'all'
                  ? 'all'
                  : ideaFilter === 'unlinked'
                  ? 'unlinked'
                  : String(ideaFilter)
              }
              onChange={(e) => {
                const v = e.target.value;
                setIdeaFilter(
                  v === 'all' ? 'all' : v === 'unlinked' ? 'unlinked' : Number(v)
                );
              }}
              aria-label="فیلتر بر اساس ایده"
              className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] px-3.5 py-2.5 text-base sm:text-xs text-zinc-800 dark:text-[#f4f4f5] focus:outline-none focus:border-[#00d294] sm:max-w-[260px]"
            >
              <option value="all">همه ایده‌ها ({stats.total} مرحله)</option>
              {ideaItems.map((idea) => {
                const cnt = stageCountsByIdea.get(idea.number || 0) || 0;
                return (
                  <option key={idea.id} value={String(idea.number || 0)}>
                    ایده #{idea.number}: {idea.title} ({cnt > 0 ? `${cnt} مرحله` : 'بدون مرحله'})
                  </option>
                );
              })}
              {unlinkedStageTotal > 0 && (
                <option value="unlinked">
                  بدون ایده مرتبط ({unlinkedStageTotal} مرحله)
                </option>
              )}
            </select>
          )}
          <div className="relative flex-1 sm:max-w-[300px]">
            <Search className="w-4 h-4 text-zinc-400 dark:text-[#a1a1aa] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جست‌وجو در مراحل، ایده (#2)، فایل..."
              className="w-full rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] pr-10 pl-4 py-2.5 text-base sm:text-[13px] text-zinc-900 dark:text-[#f4f4f5] placeholder:text-zinc-400 dark:placeholder:text-[#a1a1aa]/70 focus:outline-none focus:border-[#00d294]"
            />
          </div>
        </div>
      </section>
      )}

      {/* Auto-link banner for existing roadmaps generated before idea linking */}
      {ideaItems.length > 0 && stats.total > 0 && linkedStageTotal === 0 && onAutoLinkIdeas && (
        <section className="rounded-[20px] border border-emerald-500/30 dark:border-[#00d294]/30 bg-emerald-50/60 dark:bg-[#00d294]/[0.06] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-zinc-700 dark:text-zinc-200 leading-6">
            مراحل فعلی نقشه راه قبل از شماره‌گذاری ایده‌ها ساخته شده‌اند، برای همین هنوز به شماره ایده‌ها متصل نیستند و فیلتر ایده نتیجه‌ای نشان نمی‌دهد.
          </p>
          <button
            type="button"
            disabled={linkingIdeas}
            onClick={onAutoLinkIdeas}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-55 text-white dark:text-[#09090b] text-xs font-semibold transition-opacity cursor-pointer whitespace-nowrap shrink-0"
          >
            {linkingIdeas ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>اتصال خودکار مراحل به ایده‌ها</span>
          </button>
        </section>
      )}

      {/* Phases & stages */}
      {filteredPhases.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-zinc-300 dark:border-white/[0.08] bg-white dark:bg-[#18181b] py-9 sm:py-16 px-5 sm:px-8 text-center flex flex-col items-center gap-3">
          <p className="text-[14.5px] sm:text-[15px] font-semibold text-zinc-900 dark:text-[#f4f4f5] leading-6">
            {stats.total === 0
              ? `هنوز نقشه راهی برای «${project.name}» ساخته نشده است.`
              : typeof ideaFilter === 'number'
              ? `هنوز هیچ مرحله‌ای به ایده #${ideaFilter}${selectedIdeaObj ? ` (${selectedIdeaObj.title})` : ''} متصل نشده است.`
              : 'هیچ مرحله‌ای با این فیلتر پیدا نشد.'}
          </p>
          <p className="text-[12px] sm:text-[12.5px] text-zinc-500 dark:text-[#a1a1aa] leading-relaxed max-w-[450px] mx-auto">
            {stats.total === 0
              ? project.repoMeta
                ? `این پروژه به ریپازیتوری ${project.repoMeta.owner}/${project.repoMeta.repo} متصل است. برای شروع، به تب «ایده‌ها» برو و نقشه راه را بساز.`
                : 'برای شروع، ابتدا ریپازیتوری را کلون کن یا از تب «ایده‌ها» نقشه راه جدید بساز.'
              : typeof ideaFilter === 'number' && stats.total > 0
              ? 'می‌توانی با یک کلیک مراحل فعلی نقشه راه را به ایده‌ها متصل کنی یا از «ویرایش دستی» هر مرحله، ایده را تیک بزنی.'
              : 'فیلتر را روی «همه» بگذار یا از تب «ایده‌ها» نقشه راه را به‌روزرسانی کن.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2 w-full sm:w-auto">
            {ideaFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setIdeaFilter('all');
                  setFilter('all');
                  setSearch('');
                }}
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-transparent hover:bg-zinc-50 dark:hover:bg-white/[0.05] text-xs font-semibold text-zinc-700 dark:text-[#f4f4f5] cursor-pointer"
              >
                نمایش همه مراحل
              </button>
            )}
            {stats.total > 0 && ideaItems.length > 0 && onAutoLinkIdeas && (
              <button
                type="button"
                disabled={linkingIdeas}
                onClick={onAutoLinkIdeas}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-55 text-xs font-semibold text-white dark:text-[#09090b] cursor-pointer"
              >
                {linkingIdeas ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>اتصال خودکار با AI</span>
              </button>
            )}
            {onGoToIdeas && (
              <button
                type="button"
                onClick={onGoToIdeas}
                className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-semibold cursor-pointer transition-opacity ${
                  stats.total === 0
                    ? 'bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] hover:opacity-90'
                    : 'border border-zinc-200 dark:border-white/[0.08] bg-transparent text-zinc-700 dark:text-[#f4f4f5] hover:bg-zinc-50 dark:hover:bg-white/[0.05]'
                }`}
              >
                رفتن به تب ایده‌ها
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5 sm:space-y-8">
          {filteredPhases.map((phase) => {
            const phaseDone = phase.stages.filter((s) => s.done).length;
            return (
              <section key={phase.id} className="space-y-2.5 sm:space-y-3">
                <div className="flex items-start justify-between gap-3 pb-2 border-b border-zinc-200 dark:border-white/[0.08]">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[14px] sm:text-base font-semibold text-zinc-900 dark:text-[#f4f4f5]">
                        {phase.title}
                      </h2>
                      <SectionHelpButton sectionId="roadmap_phases" size="xs" />
                      <span className="text-[11px] sm:text-xs text-zinc-500 dark:text-[#a1a1aa] tabular-nums">
                        {phaseDone}/{phase.stages.length} انجام‌شده
                      </span>
                    </div>
                    {phase.description && (
                      <p className="text-xs text-zinc-500 dark:text-[#a1a1aa] leading-6">
                        {phase.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenEditStage(phase, null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-zinc-600 dark:text-[#a1a1aa] hover:bg-zinc-100 dark:hover:bg-white/[0.04] hover:dark:text-[#f4f4f5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>مرحله جدید</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {phase.stages.map((stage) => {
                    const isExpanded = Boolean(expandedIds[stage.id]);
                    const linkedIdeas = resolveStageIdeas(stage, ideaItems);
                    return (
                      <article
                        key={stage.id}
                        className={`rounded-xl border transition-colors ${
                          stage.done
                            ? 'border-[#10b981]/30 bg-emerald-50/40 dark:bg-[#10b981]/[0.05]'
                            : 'border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b]'
                        }`}
                      >
                        {/* Stage header row */}
                        <div className="flex items-start gap-3 p-4">
                          <button
                            type="button"
                            onClick={() => onToggleStageDone(phase.id, stage.id)}
                            aria-label={stage.done ? 'لغو تیک انجام‌شده' : 'تیک انجام‌شده'}
                            className={`mt-0.5 w-6 h-6 rounded-md flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                              stage.done
                                ? 'bg-[#10b981] border-[#10b981] text-white dark:text-[#09090b]'
                                : 'border-zinc-300 dark:border-zinc-600 hover:border-[#00d294] text-transparent'
                            }`}
                          >
                            <Check className="w-4 h-4" />
                          </button>

                          <div
                            className="flex-1 min-w-0 cursor-pointer"
                            onClick={() => toggleExpand(stage.id)}
                          >
                            {(stage.priority || stage.autoChecked) && (
                              <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-500 dark:text-[#a1a1aa] mb-0.5">
                                {stage.priority && <span>اولویت {PRIORITY_LABELS[stage.priority]}</span>}
                                {stage.priority && stage.autoChecked && <span aria-hidden="true">·</span>}
                                {stage.autoChecked && (
                                  <span className="text-emerald-700 dark:text-[#10b981] font-medium">
                                    تأیید خودکار از گیت‌هاب
                                  </span>
                                )}
                              </div>
                            )}
                            <h3
                              className={`text-sm font-semibold leading-6 ${
                                stage.done
                                  ? 'line-through text-zinc-500 dark:text-[#a1a1aa]'
                                  : 'text-zinc-900 dark:text-[#f4f4f5]'
                              }`}
                            >
                              {stage.title}
                            </h3>
                            <p className="text-xs text-zinc-600 dark:text-[#a1a1aa] leading-6 mt-1">
                              {stage.description}
                            </p>
                            {linkedIdeas.length > 0 && (
                              <div
                                className="mt-2 flex flex-wrap items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-[#a1a1aa]">
                                  <Lightbulb className="w-3 h-3 text-amber-500" />
                                  <span>مربوط به:</span>
                                </span>
                                {linkedIdeas.map((li) => (
                                  <button
                                    key={`${stage.id}-idea-${li.number}`}
                                    type="button"
                                    onClick={() => {
                                      if (li.id && onJumpToIdea) {
                                        onJumpToIdea(li.id);
                                      }
                                    }}
                                    title={li.title || `ایده #${li.number}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/[0.08] text-[11px] text-emerald-700 dark:text-[#00d294] hover:bg-emerald-500/15 transition-colors cursor-pointer max-w-[240px]"
                                  >
                                    <span dir="ltr" className="font-mono font-semibold shrink-0">
                                      #{li.number}
                                    </span>
                                    {li.title && (
                                      <span className="truncate">{li.title}</span>
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                            {stage.autoNote && (
                              <p className="text-xs text-emerald-700 dark:text-[#10b981] mt-1.5 leading-6">
                                شواهد کد: {stage.autoNote}
                              </p>
                            )}
                            {stage.targetFiles.length > 0 && (
                              <div
                                dir="ltr"
                                className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-zinc-500 dark:text-[#a1a1aa]"
                              >
                                {stage.targetFiles.slice(0, 4).map((f, idx) => (
                                  <span key={f} className="inline-flex items-center gap-2">
                                    {idx > 0 && <span aria-hidden="true">·</span>}
                                    <span>{f}</span>
                                  </span>
                                ))}
                                {stage.targetFiles.length > 4 && (
                                  <span>+{stage.targetFiles.length - 4}</span>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <CopyButton
                              text={stage.prompt}
                              label="پرامپت"
                              variant="primary"
                              className="hidden sm:inline-flex"
                            />
                            <button
                              type="button"
                              onClick={() => onOpenRefine(phase, stage)}
                              title="گفتگو و تغییر با هوش مصنوعی"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-md border border-zinc-200 dark:border-white/[0.08] text-xs text-zinc-700 dark:text-[#f4f4f5] hover:border-[#00d294]/60 hover:text-emerald-600 dark:hover:text-[#00d294] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span className="hidden md:inline">گفتگو با AI</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleExpand(stage.id)}
                              aria-label={isExpanded ? 'بستن جزئیات' : 'باز کردن جزئیات'}
                              className="p-2 rounded-md text-zinc-500 dark:text-[#a1a1aa] hover:bg-zinc-100 dark:hover:bg-white/[0.04] cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Expanded details: acceptance criteria + prompt + commit + controls */}
                        {isExpanded && (
                          <div className="px-4 pb-4 pt-3 border-t border-zinc-200/80 dark:border-white/[0.08] space-y-4">
                            {stage.acceptanceCriteria && stage.acceptanceCriteria.length > 0 && (
                              <div className="space-y-1.5">
                                <span className="text-xs font-medium text-zinc-700 dark:text-[#f4f4f5]">
                                  معیارهای تمام شدن این مرحله
                                </span>
                                <ul className="space-y-1 text-xs text-zinc-600 dark:text-[#a1a1aa] leading-6">
                                  {stage.acceptanceCriteria.map((item, idx) => (
                                    <li key={idx} className="flex items-start gap-2">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-1" />
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {/* Prompt box */}
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-zinc-700 dark:text-[#f4f4f5]">
                                  پرامپت حرفه‌ای آماده کپی
                                </span>
                                <CopyButton text={stage.prompt} label="کپی پرامپت" variant="primary" />
                              </div>
                              <pre className="p-3.5 rounded-lg bg-[#09090b] text-[#f4f4f5] text-xs leading-6 overflow-x-auto whitespace-pre-wrap font-sans border border-[rgba(244,244,245,0.08)]">
                                {stage.prompt}
                              </pre>
                            </div>

                            {/* Commit box */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-200/70 dark:border-white/[0.06]">
                              <div className="flex items-center gap-2 min-w-0">
                                <GitCommitHorizontal className="w-4 h-4 text-zinc-400 shrink-0" />
                                <code
                                  dir="ltr"
                                  className="text-xs font-mono text-zinc-700 dark:text-[#f4f4f5] truncate"
                                >
                                  {stage.commitMessage}
                                </code>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                <CopyButton
                                  text={stage.commitMessage}
                                  label="کپی متن کامیت"
                                />
                                <CopyButton
                                  text={`git add . && git commit -m "${stage.commitMessage.replace(/"/g, '\\"')}"`}
                                  label="کپی دستور git"
                                />
                              </div>
                            </div>

                            {/* Footer actions */}
                            <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenEditStage(phase, stage)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-zinc-600 dark:text-[#a1a1aa] hover:bg-zinc-100 dark:hover:bg-white/[0.04] hover:dark:text-[#f4f4f5] cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>ویرایش دستی</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteStage(phase.id, stage.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>حذف</span>
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => onOpenRefine(phase, stage)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-emerald-600 dark:text-[#00d294] hover:bg-emerald-500/10 font-medium cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>تغییر این مرحله با AI</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
