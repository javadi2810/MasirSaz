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
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const first = project.roadmap.phases[0]?.stages[0]?.id;
    return first ? { [first]: true } : {};
  });

  const ideaItems = useMemo(() => {
    return normalizeIdeaNumbers(project.ideaItems || []).sort(
      (a, b) => (a.number || 0) - (b.number || 0)
    );
  }, [project.ideaItems]);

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
      {/* Top summary & progress */}
      <section className="space-y-3 sm:space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4">
          <div className="space-y-1 max-w-3xl">
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-snug">
                نقشه راه {project.name}
              </h1>
              <SectionHelpButton sectionId="roadmap" size="sm" />
            </div>
            {project.roadmap.summary && (
              <p className="text-[12.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-6 sm:leading-7">
                {project.roadmap.summary}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 w-full md:w-auto">
            {project.repoId && (
              <button
                type="button"
                disabled={syncingAfterPull}
                onClick={onSyncAfterPull}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11.5px] sm:text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11.5px] sm:text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>خروجی Markdown</span>
            </button>
            <button
              type="button"
              onClick={onAddPhase}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-[11.5px] sm:text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>فاز جدید</span>
            </button>
          </div>
        </div>

        {/* Progress row */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] p-3.5 sm:p-5 space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-2 text-[12.5px] sm:text-sm">
            <div className="flex items-center gap-1.5 sm:gap-2 text-slate-700 dark:text-slate-300 flex-wrap">
              <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {stats.done} از {stats.total}
              </span>
              <span>مرحله انجام شده</span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                {project.roadmap.phases.length} فاز
              </span>
            </div>
            <span className="text-base sm:text-lg font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 shrink-0">
              {stats.percent}%
            </span>
          </div>
          <div className="h-1.5 sm:h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
              style={{ width: `${stats.percent}%` }}
            />
          </div>
        </div>

        {onUpdateGoals && (
          <GoalsPanel
            goals={project.goals || []}
            onChangeGoals={onUpdateGoals}
            compact
            hasRepo={Boolean(project.repoId)}
            hasRoadmap={stats.total > 0}
            generating={generatingRoadmap}
            onGenerateFromGoals={onGenerateRoadmapFromGoals}
          />
        )}
      </section>

      {/* Filter & search toolbar */}
      <section className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 w-full sm:w-auto sm:self-start max-w-full overflow-x-auto">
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
              className={`px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums text-center ${
                filter === item.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 sm:justify-end">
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
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] px-3 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 sm:max-w-[260px]"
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
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جست‌وجو در مراحل، ایده (#2)، فایل..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] pr-9 pl-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </section>

      {/* Auto-link banner for existing roadmaps generated before idea linking */}
      {ideaItems.length > 0 && stats.total > 0 && linkedStageTotal === 0 && onAutoLinkIdeas && (
        <section className="rounded-xl border border-amber-500/35 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-700 dark:text-slate-200 leading-6">
            مراحل فعلی نقشه راه قبل از شماره‌گذاری ایده‌ها ساخته شده‌اند، برای همین هنوز به شماره ایده‌ها متصل نیستند و فیلتر ایده نتیجه‌ای نشان نمی‌دهد.
          </p>
          <button
            type="button"
            disabled={linkingIdeas}
            onClick={onAutoLinkIdeas}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-55 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-9 sm:py-14 px-4 sm:px-6 text-center space-y-2.5 sm:space-y-3">
          <p className="text-[13px] sm:text-sm font-medium text-slate-800 dark:text-slate-200 leading-6">
            {stats.total === 0
              ? `هنوز نقشه راهی برای «${project.name}» ساخته نشده است.`
              : typeof ideaFilter === 'number'
              ? `هنوز هیچ مرحله‌ای به ایده #${ideaFilter}${selectedIdeaObj ? ` (${selectedIdeaObj.title})` : ''} متصل نشده است.`
              : 'هیچ مرحله‌ای با این فیلتر پیدا نشد.'}
          </p>
          <p className="text-[11.5px] sm:text-xs text-slate-500 dark:text-slate-400 leading-6 max-w-md mx-auto">
            {stats.total === 0
              ? project.repoMeta
                ? `این پروژه به ریپازیتوری ${project.repoMeta.owner}/${project.repoMeta.repo} متصل است. برای ساخت نقشه راه اختصاصی این ریپازیتوری، به تب «ایده‌ها» برو و دکمه «ساخت نقشه راه جدید از صفر» را بزن.`
                : 'برای ساخت نقشه راه، ابتدا ریپازیتوری را کلون کن یا از تب «ایده‌ها» نقشه راه جدید بساز.'
              : typeof ideaFilter === 'number' && stats.total > 0
              ? 'می‌توانی با یک کلیک مراحل فعلی نقشه راه را به ایده‌ها متصل کنی یا از «ویرایش دستی» هر مرحله، ایده را تیک بزنی.'
              : 'فیلتر را روی «همه» بگذار یا از تب «ایده‌ها» نقشه راه را به‌روزرسانی کن.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {ideaFilter !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setIdeaFilter('all');
                  setFilter('all');
                  setSearch('');
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                نمایش همه مراحل
              </button>
            )}
            {stats.total > 0 && ideaItems.length > 0 && onAutoLinkIdeas && (
              <button
                type="button"
                disabled={linkingIdeas}
                onClick={onAutoLinkIdeas}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-55 text-xs font-medium text-white cursor-pointer"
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
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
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
                <div className="flex items-start justify-between gap-3 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[14px] sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                        {phase.title}
                      </h2>
                      <SectionHelpButton sectionId="roadmap_phases" size="xs" />
                      <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {phaseDone}/{phase.stages.length} انجام‌شده
                      </span>
                    </div>
                    {phase.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-6">
                        {phase.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenEditStage(phase, null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
                            ? 'border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/10'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F]'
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
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 hover:border-indigo-500 text-transparent'
                            }`}
                          >
                            <Check className="w-4 h-4" />
                          </button>

                          <div
                            className="flex-1 min-w-0 cursor-pointer"
                            onClick={() => toggleExpand(stage.id)}
                          >
                            {(stage.priority || stage.autoChecked) && (
                              <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                                {stage.priority && <span>اولویت {PRIORITY_LABELS[stage.priority]}</span>}
                                {stage.priority && stage.autoChecked && <span aria-hidden="true">·</span>}
                                {stage.autoChecked && (
                                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                    تأیید خودکار از گیت‌هاب
                                  </span>
                                )}
                              </div>
                            )}
                            <h3
                              className={`text-sm font-semibold leading-6 ${
                                stage.done
                                  ? 'line-through text-slate-500 dark:text-slate-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {stage.title}
                            </h3>
                            <p className="text-xs text-slate-600 dark:text-slate-400 leading-6 mt-1">
                              {stage.description}
                            </p>
                            {linkedIdeas.length > 0 && (
                              <div
                                className="mt-2 flex flex-wrap items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                                  <Lightbulb className="w-3 h-3 text-indigo-500" />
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
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/30 text-[11px] text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors cursor-pointer max-w-[240px]"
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
                              <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1.5 leading-6">
                                شواهد کد: {stage.autoNote}
                              </p>
                            )}
                            {stage.targetFiles.length > 0 && (
                              <div
                                dir="ltr"
                                className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400"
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
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:border-indigo-500/60 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span className="hidden md:inline">گفتگو با AI</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleExpand(stage.id)}
                              aria-label={isExpanded ? 'بستن جزئیات' : 'باز کردن جزئیات'}
                              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
                          <div className="px-4 pb-4 pt-3 border-t border-slate-200/80 dark:border-slate-800/80 space-y-4">
                            {stage.acceptanceCriteria && stage.acceptanceCriteria.length > 0 && (
                              <div className="space-y-1.5">
                                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                  معیارهای تمام شدن این مرحله
                                </span>
                                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 leading-6">
                                  {stage.acceptanceCriteria.map((item, idx) => (
                                    <li key={idx} className="flex items-start gap-2">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-1" />
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {/* Prompt box */}
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                  پرامپت حرفه‌ای آماده کپی
                                </span>
                                <CopyButton text={stage.prompt} label="کپی پرامپت" variant="primary" />
                              </div>
                              <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 text-xs leading-6 overflow-x-auto whitespace-pre-wrap font-sans border border-slate-800">
                                {stage.prompt}
                              </pre>
                            </div>

                            {/* Commit box */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                              <div className="flex items-center gap-2 min-w-0">
                                <GitCommitHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
                                <code
                                  dir="ltr"
                                  className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate"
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
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>ویرایش دستی</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteStage(phase.id, stage.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>حذف</span>
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => onOpenRefine(phase, stage)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 font-medium cursor-pointer"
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
