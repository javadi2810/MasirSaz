'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ListPlus,
  Loader2,
  MessageSquare,
  MoreVertical,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import type {
  AISettings,
  GoalItem,
  IdeaItem,
  PriorityLevel,
  ProjectData,
  ProjectRoadmap,
} from '../types';
import { generateRoadmapApi } from '../lib/api';
import {
  getNextIdeaNumber,
  makeId,
  normalizeIdeaNumbers,
  resolveStageIdeas,
} from '../lib/storage';
import { IdeaBrainstormDrawer } from './IdeaBrainstormDrawer';
import { GoalsPanel } from './GoalsPanel';
import { SectionHelpButton } from './SectionHelpButton';
import { CopyButton } from './CopyButton';

interface IdeasViewProps {
  project: ProjectData;
  settings: AISettings;
  syncingAfterPull: boolean;
  onSyncAfterPull: () => void;
  onIdeasChange: (ideas: string) => void;
  onUpdateGoals: (goals: GoalItem[]) => void;
  onUpdateIdeaItems: (items: IdeaItem[]) => void;
  onRoadmapGenerated: (roadmap: ProjectRoadmap, referencedFiles: string[]) => void;
  onGoToRoadmap: () => void;
  focusIdeaId?: string | null;
  onClearFocusIdea?: () => void;
  onJumpToRoadmapByIdea?: (ideaNumber: number) => void;
  linkingIdeas?: boolean;
  onAutoLinkIdeas?: () => void;
  onOpenIdeaChat?: (idea: IdeaItem) => void;
  onAddIdeaToRoadmap?: (idea: IdeaItem) => void;
}

const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  critical: 'بحرانی',
  high: 'بالا',
  medium: 'متوسط',
  low: 'بعداً',
};

const STATUS_LABELS: Record<IdeaItem['status'], string> = {
  idea: 'ایده',
  planned: 'در نقشه راه',
  done: 'انجام‌شده',
};

export function IdeasView({
  project,
  settings,
  syncingAfterPull,
  onSyncAfterPull,
  onIdeasChange,
  onUpdateGoals,
  onUpdateIdeaItems,
  onRoadmapGenerated,
  onGoToRoadmap,
  focusIdeaId,
  onClearFocusIdea,
  onJumpToRoadmapByIdea,
  linkingIdeas = false,
  onAutoLinkIdeas,
  onOpenIdeaChat,
  onAddIdeaToRoadmap,
}: IdeasViewProps) {
  const [loadingMode, setLoadingMode] = useState<'create' | 'update' | null>(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [refFiles, setRefFiles] = useState<string[]>([]);

  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState<PriorityLevel>('medium');
  const [newGoalId, setNewGoalId] = useState('');
  const [openChatAfterAdd, setOpenChatAfterAdd] = useState(false);
  const [ideaFilter, setIdeaFilter] = useState<'all' | 'open' | 'done'>('all');
  const [goalFilter, setGoalFilter] = useState<string>('all');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [brainstormOpen, setBrainstormOpen] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [expandedPromptId, setExpandedPromptId] = useState<string | null>(null);
  const [inlinePromptDraft, setInlinePromptDraft] = useState('');

  const ideaItems = useMemo(
    () => normalizeIdeaNumbers(project.ideaItems || []),
    [project.ideaItems]
  );

  const hasRoadmapStages = useMemo(
    () => (project.roadmap.phases || []).some((ph) => (ph.stages || []).length > 0),
    [project.roadmap.phases]
  );

  useEffect(() => {
    if (!focusIdeaId) return;
    setIdeaFilter('all');
    setHighlightedId(focusIdeaId);
    const tScroll = window.setTimeout(() => {
      document.getElementById(`idea-row-${focusIdeaId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
    const tClear = window.setTimeout(() => {
      setHighlightedId(null);
      onClearFocusIdea?.();
    }, 2600);
    return () => {
      window.clearTimeout(tScroll);
      window.clearTimeout(tClear);
    };
  }, [focusIdeaId, onClearFocusIdea]);

  // Map each idea number to the roadmap stages that implement it
  const stagesByIdeaNumber = useMemo(() => {
    const map = new Map<number, Array<{ title: string; done: boolean }>>();
    for (const phase of project.roadmap.phases || []) {
      for (const stage of phase.stages || []) {
        const linked = resolveStageIdeas(stage, ideaItems);
        for (const l of linked) {
          const arr = map.get(l.number) || [];
          arr.push({ title: stage.title, done: stage.done });
          map.set(l.number, arr);
        }
      }
    }
    return map;
  }, [project.roadmap.phases, ideaItems]);

  const goals = useMemo(() => project.goals || [], [project.goals]);

  const goalMap = useMemo(() => {
    const map = new Map<string, GoalItem>();
    for (const g of goals) map.set(g.id, g);
    return map;
  }, [goals]);

  const allStages = useMemo(
    () => (project.roadmap.phases || []).flatMap((ph) => ph.stages || []),
    [project.roadmap.phases]
  );

  const counts = useMemo(() => {
    const done = ideaItems.filter((i) => i.status === 'done').length;
    return { total: ideaItems.length, done, open: ideaItems.length - done };
  }, [ideaItems]);

  const filteredItems = useMemo(() => {
    return ideaItems.filter((i) => {
      if (ideaFilter === 'done' && i.status !== 'done') return false;
      if (ideaFilter === 'open' && i.status === 'done') return false;
      if (goalFilter === 'unlinked' && i.goalId && goalMap.has(i.goalId)) return false;
      if (goalFilter !== 'all' && goalFilter !== 'unlinked' && i.goalId !== goalFilter) {
        return false;
      }
      return true;
    });
  }, [ideaItems, ideaFilter, goalFilter, goalMap]);

  const handleAddIdea = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const item: IdeaItem = {
      id: makeId('idea'),
      number: getNextIdeaNumber(ideaItems),
      title,
      description: newDesc.trim(),
      priority: newPriority,
      goalId: newGoalId || undefined,
      status: 'idea',
      createdAt: new Date().toISOString(),
    };
    onUpdateIdeaItems([item, ...ideaItems]);
    setNewTitle('');
    setNewDesc('');
    setNewPriority('medium');
    setNewGoalId('');
    if (openChatAfterAdd && onOpenIdeaChat) {
      onOpenIdeaChat(item);
    }
  };

  const handleAddIdeaForGoal = (
    goalId: string,
    title: string,
    description: string,
    priority: PriorityLevel
  ) => {
    const item: IdeaItem = {
      id: makeId('idea'),
      number: getNextIdeaNumber(ideaItems),
      title,
      description,
      priority,
      goalId,
      status: 'idea',
      createdAt: new Date().toISOString(),
    };
    onUpdateIdeaItems([item, ...ideaItems]);
    setSuccessMsg(`ایده «${title}» به هدف موردنظر اضافه شد.`);
  };

  const handleToggleInlinePrompt = (item: IdeaItem) => {
    if (expandedPromptId === item.id) {
      setExpandedPromptId(null);
      setInlinePromptDraft('');
      return;
    }
    setExpandedPromptId(item.id);
    setInlinePromptDraft(item.prompt || '');
  };

  const handleSaveInlinePrompt = (id: string) => {
    const trimmed = inlinePromptDraft.trim();
    onUpdateIdeaItems(
      ideaItems.map((item) => (item.id === id ? { ...item, prompt: trimmed } : item))
    );
    setExpandedPromptId(null);
    setInlinePromptDraft('');
  };

  const handleToggleIdeaDone = (id: string) => {
    onUpdateIdeaItems(
      ideaItems.map((item) =>
        item.id !== id
          ? item
          : {
              ...item,
              status: item.status === 'done' ? 'idea' : 'done',
              autoChecked: item.status === 'done' ? undefined : item.autoChecked,
            }
      )
    );
  };

  const handleDeleteIdea = (id: string) => {
    onUpdateIdeaItems(ideaItems.filter((i) => i.id !== id));
  };

  const handleGenerate = async (mode: 'create' | 'update') => {
    if (loadingMode) return;
    setError('');
    setSuccessMsg('');
    setRefFiles([]);
    setLoadingMode(mode);

    try {
      const res = await generateRoadmapApi({
        settings,
        projectName: project.name,
        ideas: project.ideas,
        goals: project.goals || [],
        ideaItems,
        repoId: project.repoId,
        mode,
        currentRoadmap: mode === 'update' ? project.roadmap : undefined,
      });

      const nextRoadmap: ProjectRoadmap = {
        summary: res.roadmap.summary || project.roadmap.summary,
        visionNotes: res.roadmap.visionNotes || project.roadmap.visionNotes,
        phases: (res.roadmap.phases || []).map((p, pi) => ({
          id: p.id || `phase-${pi + 1}`,
          title: p.title || `فاز ${pi + 1}`,
          description: p.description || '',
          stages: (p.stages || []).map((s, si) => ({
            id: s.id || `stage-${pi + 1}-${si + 1}`,
            title: s.title || `مرحله ${si + 1}`,
            description: s.description || '',
            priority: s.priority,
            acceptanceCriteria: Array.isArray(s.acceptanceCriteria) ? s.acceptanceCriteria : [],
            targetFiles: Array.isArray(s.targetFiles) ? s.targetFiles : [],
            prompt: s.prompt || '',
            commitMessage: s.commitMessage || 'feat: update implementation',
            done: Boolean(s.done),
            relatedGoalIds: Array.isArray(s.relatedGoalIds) ? s.relatedGoalIds : [],
            relatedIdeaIds: Array.isArray(s.relatedIdeaIds) ? s.relatedIdeaIds : [],
            relatedIdeaNumbers: Array.isArray(s.relatedIdeaNumbers) ? s.relatedIdeaNumbers : [],
          })),
        })),
        updatedAt: new Date().toISOString(),
      };

      onRoadmapGenerated(nextRoadmap, res.referencedFiles);
      setRefFiles(res.referencedFiles);
      setSuccessMsg(
        mode === 'update'
          ? 'نقشه راه با حفظ مراحل انجام‌شده و پوشش کامل ایده‌ها به‌روزرسانی شد.'
          : 'نقشه راه حرفه‌ای جدید از روی ریپازیتوری و ایده‌ها ساخته شد.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تولید نقشه راه.');
    } finally {
      setLoadingMode(null);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-8 max-w-4xl">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-snug">
              ایده‌های ساختاریافته و نقشه راه
            </h1>
            <SectionHelpButton sectionId="ideas" size="sm" />
          </div>
          <p className="text-[12.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-6 sm:leading-7">
            ایده‌هایت را یکی‌یکی اینجا ثبت کن تا فقط یک متن خام نباشند؛ هر وقت روی گیت‌هاب پوش و پول کردی، سیستم بررسی می‌کند کدام ایده انجام شده و به‌صورت خودکار تیکش می‌زند.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full md:w-auto relative">
          <button
            type="button"
            onClick={() => setBrainstormOpen(true)}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-xs font-semibold text-white dark:text-[#09090b] cursor-pointer whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>ساخت ایده با AI</span>
          </button>

          {/* Desktop secondary actions */}
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              disabled={
                loadingMode !== null ||
                (ideaItems.length === 0 &&
                  goals.length === 0 &&
                  !project.ideas.trim() &&
                  !project.repoId)
              }
              onClick={() => void handleGenerate(hasRoadmapStages ? 'update' : 'create')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 text-xs font-medium text-white dark:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
            >
              {loadingMode !== null ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{hasRoadmapStages ? 'آپدیت خودکار نقشه' : 'ساخت خودکار نقشه'}</span>
            </button>
            <SectionHelpButton sectionId="ideas_brainstorm" size="sm" />

            {project.repoId && (
              <button
                type="button"
                disabled={syncingAfterPull}
                onClick={onSyncAfterPull}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                {syncingAfterPull ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>تیک خودکار بعد از Pull</span>
              </button>
            )}
          </div>

          {/* Mobile 3-dot overflow menu */}
          <div className="sm:hidden relative shrink-0">
            <button
              type="button"
              onClick={() => setHeaderMenuOpen((v) => !v)}
              aria-label="گزینه‌های بیشتر"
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
                    disabled={
                      loadingMode !== null ||
                      (ideaItems.length === 0 &&
                        goals.length === 0 &&
                        !project.ideas.trim() &&
                        !project.repoId)
                    }
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      void handleGenerate(hasRoadmapStages ? 'update' : 'create');
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45 text-right cursor-pointer"
                  >
                    {loadingMode !== null ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-[#00d294]" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00d294]" />
                    )}
                    <span>{hasRoadmapStages ? 'آپدیت خودکار نقشه راه' : 'ساخت خودکار نقشه راه'}</span>
                  </button>
                  {project.repoId && (
                    <button
                      type="button"
                      disabled={syncingAfterPull}
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onSyncAfterPull();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45 text-right cursor-pointer"
                    >
                      {syncingAfterPull ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>تیک خودکار بعد از Pull</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-100 dark:border-white/[0.06] px-3.5 py-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>راهنمای بخش ایده‌ها</span>
                    <SectionHelpButton sectionId="ideas_brainstorm" size="xs" />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Editable Goals panel */}
      <GoalsPanel
        goals={goals}
        ideas={ideaItems}
        stages={allStages}
        onChangeGoals={onUpdateGoals}
        onAddIdeaForGoal={handleAddIdeaForGoal}
        collapsible
        defaultOpen
        hasRepo={Boolean(project.repoId)}
        hasRoadmap={hasRoadmapStages}
        generating={loadingMode !== null}
        onGenerateFromGoals={(mode) => void handleGenerate(mode)}
      />

      {/* Structured backlog creator + list */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-3.5 sm:p-5 space-y-4 sm:space-y-5">
        <form onSubmit={handleAddIdea} className="space-y-2.5 sm:space-y-3 pb-3.5 sm:pb-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-2.5">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="عنوان ایده جدید (مثلاً: ورود با گوگل یا صفحه قیمت‌گذاری)..."
              className="flex-1 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3 sm:px-3.5 py-2 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
            />
            <div className="grid grid-cols-2 sm:flex gap-2">
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
                aria-label="اولویت ایده"
                className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3 py-2 text-base sm:text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
              >
                <option value="critical">اولویت بحرانی</option>
                <option value="high">اولویت بالا</option>
                <option value="medium">اولویت متوسط</option>
                <option value="low">برای بعداً</option>
              </select>
              {goals.length > 0 && (
                <select
                  value={newGoalId}
                  onChange={(e) => setNewGoalId(e.target.value)}
                  aria-label="اتصال به هدف"
                  className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3 py-2 text-base sm:text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00d294] max-w-full sm:max-w-[180px]"
                >
                  <option value="">بدون هدف خاص</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      هدف: {g.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          <input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="توضیح کوتاه یا هدف ایده (اختیاری)..."
            className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3.5 py-2 text-base sm:text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            {onOpenIdeaChat ? (
              <label className="inline-flex items-center gap-2 text-[11.5px] text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={openChatAfterAdd}
                  onChange={(e) => setOpenChatAfterAdd(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-[#00d294]"
                />
                <span>بعد از افزودن، گفتگو و پرامپت با AI باز شود</span>
              </label>
            ) : (
              <span />
            )}
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBrainstormOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/35 text-emerald-700 dark:text-[#00d294] hover:bg-emerald-50 dark:hover:bg-[#00d294]/10 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>اول با AI چک کن</span>
              </button>
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-45 text-white dark:text-slate-900 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن مستقیم</span>
              </button>
            </div>
          </div>
        </form>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#09090b] border border-slate-200/70 dark:border-white/[0.08]">
              {(
                [
                  { id: 'all', label: `همه (${counts.total})` },
                  { id: 'open', label: `باز (${counts.open})` },
                  { id: 'done', label: `انجام‌شده (${counts.done})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setIdeaFilter(tab.id)}
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap tabular-nums ${
                    ideaFilter === tab.id
                      ? 'bg-white dark:bg-white/[0.06] text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            {hasRoadmapStages &&
              ideaItems.some((i) => !stagesByIdeaNumber.has(i.number || 0)) &&
              onAutoLinkIdeas && (
                <button
                  type="button"
                  disabled={linkingIdeas}
                  onClick={onAutoLinkIdeas}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/35 text-emerald-700 dark:text-[#00d294] hover:bg-emerald-50 dark:hover:bg-[#00d294]/10 disabled:opacity-50 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  {linkingIdeas ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>اتصال خودکار به نقشه راه</span>
                </button>
              )}
          </div>

          {goals.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 ml-1">
                <Target className="w-3 h-3 text-emerald-600 dark:text-[#00d294]" />
                هدف:
              </span>
              <button
                type="button"
                onClick={() => setGoalFilter('all')}
                className={`px-2.5 py-1 rounded-full border text-[11px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  goalFilter === 'all'
                    ? 'bg-emerald-600 dark:bg-[#00d294] border-transparent text-white dark:text-[#09090b] font-semibold'
                    : 'bg-slate-50 dark:bg-[#09090b] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300'
                }`}
              >
                همه هدف‌ها
              </button>
              {goals.map((g) => {
                const count = ideaItems.filter((i) => i.goalId === g.id).length;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGoalFilter(g.id)}
                    className={`px-2.5 py-1 rounded-full border text-[11px] whitespace-nowrap shrink-0 cursor-pointer transition-colors max-w-[200px] truncate ${
                      goalFilter === g.id
                        ? 'bg-emerald-600 dark:bg-[#00d294] border-transparent text-white dark:text-[#09090b] font-semibold'
                        : 'bg-slate-50 dark:bg-[#09090b] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {g.title} ({count})
                  </button>
                );
              })}
              {ideaItems.some((i) => !i.goalId || !goalMap.has(i.goalId)) && (
                <button
                  type="button"
                  onClick={() => setGoalFilter('unlinked')}
                  className={`px-2.5 py-1 rounded-full border text-[11px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    goalFilter === 'unlinked'
                      ? 'bg-slate-800 dark:bg-slate-200 border-transparent text-white dark:text-slate-900 font-semibold'
                      : 'bg-slate-50 dark:bg-[#09090b] border-slate-200 dark:border-white/[0.08] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  بدون هدف
                </button>
              )}
            </div>
          )}
        </div>

        {filteredItems.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            هنوز ایده‌ای در این بخش ثبت نشده است.
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {filteredItems.map((item, idx) => {
              const isDone = item.status === 'done';
              const ideaNum =
                typeof item.number === 'number' && item.number > 0 ? item.number : idx + 1;
              const linkedStages = stagesByIdeaNumber.get(ideaNum) || [];
              const isHighlighted = highlightedId === item.id;
              return (
                <div
                  key={item.id}
                  id={`idea-row-${item.id}`}
                  className={`flex items-start gap-3 py-3.5 px-2 -mx-2 rounded-lg transition-colors ${
                    isHighlighted
                      ? 'bg-emerald-50 dark:bg-[#00d294]/10 ring-1 ring-[#00d294]/50'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleIdeaDone(item.id)}
                    aria-label={isDone ? 'باز کردن ایده' : 'تیک زدن ایده'}
                    className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                      isDone
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-slate-300 dark:border-slate-600 hover:border-[#00d294] text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                      <span
                        dir="ltr"
                        className="font-mono font-semibold text-emerald-700 dark:text-[#00d294] tabular-nums"
                      >
                        #{ideaNum}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{PRIORITY_LABELS[item.priority]}</span>
                      <span aria-hidden="true">·</span>
                      <span className={isDone ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}>
                        {STATUS_LABELS[item.status]}
                      </span>
                      {item.autoChecked && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 dark:text-emerald-400">تیک خودکار از گیت‌هاب</span>
                        </>
                      )}
                      {item.goalId && goalMap.has(item.goalId) && (
                        <button
                          type="button"
                          onClick={() => setGoalFilter(item.goalId!)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 dark:bg-[#00d294]/10 border border-emerald-500/25 text-[10.5px] font-medium text-emerald-700 dark:text-[#00d294] cursor-pointer max-w-[200px] truncate"
                        >
                          <Target className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{goalMap.get(item.goalId)?.title}</span>
                        </button>
                      )}
                    </div>
                    <h3
                      className={`text-sm font-medium ${
                        isDone
                          ? 'line-through text-slate-500 dark:text-slate-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      <span className="text-slate-400 dark:text-slate-500 font-normal ml-1.5">
                        ایده {ideaNum}:
                      </span>
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-6 mt-0.5">
                        {item.description}
                      </p>
                    )}
                    {linkedStages.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>مراحل نقشه راه:</span>
                        {onJumpToRoadmapByIdea ? (
                          <button
                            type="button"
                            onClick={() => onJumpToRoadmapByIdea(ideaNum)}
                            className="text-emerald-600 dark:text-[#00d294] hover:underline font-medium cursor-pointer tabular-nums"
                          >
                            مشاهده {linkedStages.length} مرحله مرتبط (
                            {linkedStages.filter((s) => s.done).length}/{linkedStages.length} انجام‌شده)
                          </button>
                        ) : (
                          <span className="tabular-nums">
                            {linkedStages.length} مرحله ({linkedStages.filter((s) => s.done).length} انجام‌شده)
                          </span>
                        )}
                      </div>
                    ) : hasRoadmapStages ? (
                      <div className="mt-1.5 text-[11px] text-emerald-700 dark:text-[#00d294]">
                        هنوز به مرحله‌ای در نقشه راه متصل نشده
                      </div>
                    ) : null}
                    {item.autoNote && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                        شواهد کد: {item.autoNote}
                      </p>
                    )}

                    {/* Per-idea actions: AI chat, prompt editor/copy, add to roadmap */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {onOpenIdeaChat && (
                        <button
                          type="button"
                          onClick={() => onOpenIdeaChat(item)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-[#00d294]/10 border border-emerald-200 dark:border-[#00d294]/25 text-[11px] font-medium text-emerald-700 dark:text-[#00d294] hover:bg-emerald-100 dark:hover:bg-[#00d294]/15 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>گفتگو و پرامپت</span>
                          {(item.chatHistory?.length || 0) > 0 && (
                            <span className="tabular-nums px-1.5 py-0.2 rounded bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] font-semibold text-[10px]">
                              {item.chatHistory?.length}
                            </span>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleInlinePrompt(item)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          item.prompt?.trim()
                            ? 'border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/40'
                            : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>{item.prompt?.trim() ? 'مشاهده/ویرایش پرامپت' : 'تنظیم پرامپت'}</span>
                        {expandedPromptId === item.id ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                      {item.prompt?.trim() && expandedPromptId !== item.id && (
                        <CopyButton text={item.prompt} label="کپی" />
                      )}
                      {onAddIdeaToRoadmap && linkedStages.length === 0 && !isDone && (
                        <button
                          type="button"
                          onClick={() => onAddIdeaToRoadmap(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#00d294]/50 hover:text-emerald-600 dark:hover:text-[#00d294] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <ListPlus className="w-3 h-3" />
                          <span>افزودن به نقشه</span>
                        </button>
                      )}
                    </div>

                    {expandedPromptId === item.id && (
                      <div className="mt-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            پرامپت اختصاصی این ایده
                          </span>
                          {inlinePromptDraft.trim() && (
                            <CopyButton text={inlinePromptDraft} label="کپی پرامپت" />
                          )}
                        </div>
                        <textarea
                          value={inlinePromptDraft}
                          onChange={(e) => setInlinePromptDraft(e.target.value)}
                          rows={4}
                          dir="auto"
                          placeholder="پرامپت دقیق اجرای این ایده را بنویس یا از دکمه «گفتگو و پرامپت» بخواه هوش مصنوعی تنظیمش کند..."
                          className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] px-3 py-2 text-xs leading-6 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedPromptId(null);
                              setInlinePromptDraft('');
                            }}
                            className="px-2.5 py-1 rounded-lg text-[11px] text-slate-500 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            انصراف
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveInlinePrompt(item.id)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-medium cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            <span>ذخیره پرامپت</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteIdea(item.id)}
                    aria-label={`حذف ${item.title}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Overall vision & generate roadmap */}
      <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
            <span>استراتژی و توضیحات کلی محصول</span>
            <SectionHelpButton sectionId="ideas_strategy" size="xs" />
          </span>
          <span>
            {project.repoMeta
              ? `${project.repoMeta.owner}/${project.repoMeta.repo} (${project.repoMeta.fileCount} فایل)`
              : 'ریپازیتوری هنوز کلون نشده'}
          </span>
        </div>

        <textarea
          value={project.ideas}
          onChange={(e) => onIdeasChange(e.target.value)}
          rows={7}
          placeholder="دیدگاه کلان، مدل درآمد، محدودیت‌ها و هر نکته‌ای که هوش مصنوعی باید هنگام ساخت نقشه راه حرفه‌ای در نظر بگیرد..."
          className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] p-4 text-sm leading-8 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
        />

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={loadingMode !== null}
            onClick={() => handleGenerate('update')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-50 text-white dark:text-[#09090b] font-semibold text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {loadingMode === 'update' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>به‌روزرسانی حرفه‌ای نقشه راه (با حفظ تیک‌ها)</span>
          </button>

          <button
            type="button"
            disabled={loadingMode !== null}
            onClick={() => handleGenerate('create')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 text-slate-700 dark:text-slate-200 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {loadingMode === 'create' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>ساخت نقشه راه جدید از صفر</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">
              {successMsg}
            </p>
            {refFiles.length > 0 && (
              <p className="text-xs text-slate-600 dark:text-slate-400 font-mono" dir="ltr">
                Files analyzed: {refFiles.slice(0, 6).join(', ')}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onGoToRoadmap}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            مشاهده نقشه راه
          </button>
        </div>
      )}

      {project.roadmap.visionNotes && (
        <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08] space-y-1.5">
          <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            جمع‌بندی فعلی هوش مصنوعی از استراتژی پروژه
          </h2>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-7">
            {project.roadmap.visionNotes}
          </p>
        </div>
      )}

      <IdeaBrainstormDrawer
        open={brainstormOpen}
        initialDraft={[newTitle.trim(), newDesc.trim()].filter(Boolean).join(' — ')}
        onClose={() => setBrainstormOpen(false)}
        project={project}
        settings={settings}
        onAddIdea={(idea) => {
          const item: IdeaItem = {
            id: makeId('idea'),
            number: getNextIdeaNumber(ideaItems),
            title: idea.title,
            description: idea.description,
            priority: idea.priority,
            goalId:
              newGoalId ||
              (goalFilter !== 'all' && goalFilter !== 'unlinked' ? goalFilter : undefined),
            status: 'idea',
            prompt: idea.prompt,
            targetFiles: idea.targetFiles,
            commitMessage: idea.commitMessage,
            createdAt: new Date().toISOString(),
          };
          onUpdateIdeaItems([item, ...ideaItems]);
          setNewTitle('');
          setNewDesc('');
          setNewPriority('medium');
          setNewGoalId('');
        }}
      />
    </div>
  );
}
