'use client';

import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Loader2,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type { GoalItem, IdeaItem, PriorityLevel, StageItem } from '@/types';
import { makeId } from '@/lib/storage';

interface GoalsPanelProps {
  goals: GoalItem[];
  onChangeGoals: (next: GoalItem[]) => void;
  ideas?: IdeaItem[];
  stages?: StageItem[];
  onAddIdeaForGoal?: (
    goalId: string,
    title: string,
    description: string,
    priority: PriorityLevel
  ) => void;
  compact?: boolean;
  collapsible?: boolean;
  defaultOpen?: boolean;
  hasRepo?: boolean;
  hasRoadmap?: boolean;
  generating?: boolean;
  onGenerateFromGoals?: (mode: 'create' | 'update') => void;
}

const PRIORITY_META: Record<PriorityLevel, { label: string; badgeClass: string }> = {
  critical: {
    label: 'بحرانی',
    badgeClass: 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/25',
  },
  high: {
    label: 'بالا',
    badgeClass: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25',
  },
  medium: {
    label: 'متوسط',
    badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-[#00d294] border-emerald-500/25',
  },
  low: {
    label: 'کم',
    badgeClass: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
  },
};

export function GoalsPanel({
  goals,
  onChangeGoals,
  ideas = [],
  stages = [],
  onAddIdeaForGoal,
  compact = false,
  collapsible = false,
  defaultOpen = true,
  hasRepo = false,
  hasRoadmap = false,
  generating = false,
  onGenerateFromGoals,
}: GoalsPanelProps) {
  const [panelOpen, setPanelOpen] = useState(collapsible ? defaultOpen : true);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState<PriorityLevel>('high');
  const [showAddForm, setShowAddForm] = useState(!compact);

  const [menuGoalId, setMenuGoalId] = useState<string | null>(null);
  const [ideaFormGoalId, setIdeaFormGoalId] = useState<string | null>(null);
  const [ideaTitle, setIdeaTitle] = useState('');
  const [ideaDesc, setIdeaDesc] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPriority, setEditPriority] = useState<PriorityLevel>('high');

  const doneCount = goals.filter((g) => g.done).length;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const now = new Date().toISOString();
    const next: GoalItem = {
      id: makeId('goal'),
      title,
      description: newDesc.trim(),
      priority: newPriority,
      done: false,
      createdAt: now,
      updatedAt: now,
    };
    onChangeGoals([...goals, next]);
    setNewTitle('');
    setNewDesc('');
    setNewPriority('high');
    if (compact) setShowAddForm(false);
    setPanelOpen(true);
  };

  const handleAddGoalIdea = (e: React.FormEvent, goalId: string) => {
    e.preventDefault();
    const t = ideaTitle.trim();
    if (!t || !onAddIdeaForGoal) return;
    onAddIdeaForGoal(goalId, t, ideaDesc.trim(), 'high');
    setIdeaTitle('');
    setIdeaDesc('');
    setIdeaFormGoalId(null);
  };

  const startEdit = (goal: GoalItem) => {
    setMenuGoalId(null);
    setIdeaFormGoalId(null);
    setEditingId(goal.id);
    setEditTitle(goal.title);
    setEditDesc(goal.description || '');
    setEditPriority(goal.priority);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditTitle('');
    setEditDesc('');
  };

  const saveEdit = (goalId: string) => {
    const title = editTitle.trim();
    if (!title) return;
    const now = new Date().toISOString();
    onChangeGoals(
      goals.map((g) =>
        g.id === goalId
          ? { ...g, title, description: editDesc.trim(), priority: editPriority, updatedAt: now }
          : g
      )
    );
    cancelEdit();
  };

  const toggleDone = (goalId: string) => {
    const now = new Date().toISOString();
    onChangeGoals(
      goals.map((g) => (g.id === goalId ? { ...g, done: !g.done, updatedAt: now } : g))
    );
  };

  const removeGoal = (goalId: string) => {
    setMenuGoalId(null);
    onChangeGoals(goals.filter((g) => g.id !== goalId));
    if (editingId === goalId) cancelEdit();
  };

  return (
    <section
      className={`rounded-[20px] border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] ${
        compact ? 'p-3.5 sm:p-5 space-y-3' : 'p-4 sm:p-6 space-y-4'
      }`}
    >
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div
          className={`flex items-center justify-between gap-2 min-w-0 flex-1 ${
            collapsible ? 'cursor-pointer select-none' : ''
          }`}
          onClick={() => {
            if (collapsible) setPanelOpen((v) => !v);
          }}
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Target className="w-[18px] h-[18px] text-emerald-600 dark:text-[#00d294] shrink-0" />
              <h2 className="text-[14.5px] sm:text-[15px] font-bold text-zinc-900 dark:text-[#f4f4f5]">
                هدف‌های اصلی وب‌سایت
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 dark:bg-[#00d294]/10 text-emerald-700 dark:text-[#00d294] text-[10.5px] font-semibold font-mono tabular-nums">
                {doneCount} / {goals.length}
              </span>
              {!hasRepo && (
                <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full bg-emerald-500/10 dark:bg-[#00d294]/10 text-emerald-700 dark:text-[#00d294] text-[10.5px] font-medium border border-emerald-500/20 dark:border-[#00d294]/25">
                  ساخت از صفر بدون گیت‌هاب
                </span>
              )}
            </div>
            {!compact && (
              <p className="text-[11.5px] sm:text-xs text-zinc-500 dark:text-[#a1a1aa] leading-6">
                هدف اصلی سایت را بنویسید، ایده‌هایتان را به هر هدف متصل کنید و نقشه راه را بر اساس همین اهداف بسازید یا آپدیت کنید.
              </p>
            )}
          </div>

          {collapsible && (
            <button
              type="button"
              aria-label={panelOpen ? 'بستن بخش اهداف' : 'باز کردن بخش اهداف'}
              className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/[0.06] shrink-0 cursor-pointer"
            >
              {panelOpen ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {compact && (
            <button
              type="button"
              onClick={() => {
                setPanelOpen(true);
                setShowAddForm((v) => !v);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-white/[0.08] hover:bg-zinc-50 dark:hover:bg-white/[0.05] text-[11px] font-semibold text-zinc-700 dark:text-[#f4f4f5] cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>هدف جدید</span>
            </button>
          )}
          {onGenerateFromGoals && (
            <button
              type="button"
              disabled={generating}
              onClick={() => onGenerateFromGoals(hasRoadmap ? 'update' : 'create')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-50 text-white dark:text-[#09090b] font-semibold text-[11px] cursor-pointer whitespace-nowrap transition-opacity"
            >
              {generating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : hasRoadmap ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {generating
                  ? 'در حال طراحی نقشه...'
                  : hasRoadmap
                  ? 'آپدیت نقشه با اهداف'
                  : 'طراحی نقشه راه از اهداف'}
              </span>
            </button>
          )}
        </div>
      </div>

      {panelOpen && (
        <div className="space-y-3 pt-1">
          {/* Add goal form */}
          {showAddForm && (
            <form
              onSubmit={handleAdd}
              className="space-y-2 pb-3 border-b border-slate-200/80 dark:border-white/[0.08]"
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="مثلاً: راه‌اندازی فروشگاه آنلاین با سبد خرید و پرداخت..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3 py-2 text-base sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
                    aria-label="اولویت هدف"
                    className="flex-1 sm:flex-initial rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-2.5 py-2 text-base sm:text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                  >
                    <option value="critical">بحرانی</option>
                    <option value="high">اولویت بالا</option>
                    <option value="medium">متوسط</option>
                    <option value="low">بعداً</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!newTitle.trim()}
                    className="inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-45 text-white dark:text-slate-900 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>افزودن هدف</span>
                  </button>
                </div>
              </div>
              <input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="توضیح یا معیار موفقیت این هدف (اختیاری)..."
                className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3 py-1.5 text-base sm:text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
              />
            </form>
          )}

          {/* Goals list */}
          {goals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.08] py-6 px-4 text-center text-[12px] sm:text-[13px] text-zinc-500 dark:text-[#a1a1aa] leading-relaxed">
              هنوز هدفی ثبت نشده است. هدف اصلی وب‌سایتت را بنویس تا ایده‌ها و نقشه راه دقیقاً برای رسیدن به آن چیده شوند.
            </div>
          ) : (
            <div className={compact ? 'grid grid-cols-1 md:grid-cols-2 gap-2.5' : 'space-y-2.5'}>
              {goals.map((goal, idx) => {
                const isEditing = editingId === goal.id;
                const pri = PRIORITY_META[goal.priority] || PRIORITY_META.high;
                const linkedIdeas = ideas.filter((i) => i.goalId === goal.id);
                const linkedStages = stages.filter((s) =>
                  (s.relatedGoalIds || []).includes(goal.id)
                );
                const linkedDoneStages = linkedStages.filter((s) => s.done).length;
                const menuOpen = menuGoalId === goal.id;
                const showIdeaForm = ideaFormGoalId === goal.id;

                if (isEditing) {
                  return (
                    <div
                      key={goal.id}
                      className="rounded-xl border border-emerald-500/40 bg-emerald-50/40 dark:bg-[#00d294]/[0.05] p-3 space-y-2"
                    >
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          aria-label="ویرایش عنوان هدف"
                          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#09090b] px-3 py-1.5 text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                        />
                        <select
                          value={editPriority}
                          onChange={(e) => setEditPriority(e.target.value as PriorityLevel)}
                          aria-label="ویرایش اولویت هدف"
                          className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#09090b] px-2.5 py-1.5 text-base sm:text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                        >
                          <option value="critical">بحرانی</option>
                          <option value="high">بالا</option>
                          <option value="medium">متوسط</option>
                          <option value="low">بعداً</option>
                        </select>
                      </div>
                      <input
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="توضیح یا معیار موفقیت..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#09090b] px-3 py-1.5 text-base sm:text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>انصراف</span>
                        </button>
                        <button
                          type="button"
                          disabled={!editTitle.trim()}
                          onClick={() => saveEdit(goal.id)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-45 text-white dark:text-[#09090b] text-xs font-semibold cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>ذخیره هدف</span>
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={goal.id}
                    className={`rounded-xl border px-3 py-2.5 transition-colors space-y-2 ${
                      goal.done
                        ? 'border-emerald-500/30 bg-emerald-50/35 dark:bg-emerald-950/10'
                        : 'border-slate-200/80 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#09090b]/40'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleDone(goal.id)}
                        aria-label={goal.done ? 'فعال کردن مجدد هدف' : 'تحقق‌یافتن هدف'}
                        className={`mt-0.5 w-5 h-5 rounded flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                          goal.done
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#09090b] hover:border-[#00d294] text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10.5px] font-bold text-slate-400 tabular-nums">
                            هدف #{idx + 1}
                          </span>
                          <span
                            className={`text-xs sm:text-[13px] font-semibold leading-5 ${
                              goal.done
                                ? 'line-through text-slate-500 dark:text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {goal.title}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${pri.badgeClass}`}
                          >
                            {pri.label}
                          </span>
                        </div>
                        {goal.description && (
                          <p className="text-[11.5px] text-slate-600 dark:text-slate-400 leading-5">
                            {goal.description}
                          </p>
                        )}
                        {(linkedIdeas.length > 0 || linkedStages.length > 0) && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {linkedIdeas.length > 0 && (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-[#00d294] font-medium">
                                <Lightbulb className="w-3 h-3" />
                                {linkedIdeas.length} ایده متصل
                              </span>
                            )}
                            {linkedStages.length > 0 && (
                              <span>
                                {linkedDoneStages}/{linkedStages.length} مرحله انجام‌شده
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Clean 3-dot menu per goal */}
                      <div className="relative shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setMenuGoalId((curr) => (curr === goal.id ? null : goal.id))
                          }
                          aria-label={`گزینه‌های ${goal.title}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                        {menuOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-20"
                              onClick={() => setMenuGoalId(null)}
                              aria-hidden="true"
                            />
                            <div className="absolute left-0 top-full mt-1 z-30 w-44 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#18181b] shadow-xl py-1 text-xs">
                              {onAddIdeaForGoal && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMenuGoalId(null);
                                    setIdeaFormGoalId(goal.id);
                                    setIdeaTitle('');
                                    setIdeaDesc('');
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-2 text-right text-emerald-700 dark:text-[#00d294] hover:bg-emerald-50 dark:hover:bg-[#00d294]/10 cursor-pointer"
                                >
                                  <Lightbulb className="w-3.5 h-3.5" />
                                  <span>افزودن ایده به این هدف</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => startEdit(goal)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-right text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>ویرایش هدف</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => removeGoal(goal.id)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-right text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>حذف هدف</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Inline quick-add Idea linked directly to this goal */}
                    {showIdeaForm && onAddIdeaForGoal && (
                      <form
                        onSubmit={(e) => handleAddGoalIdea(e, goal.id)}
                        className="rounded-lg border border-emerald-500/30 bg-white dark:bg-[#09090b] p-2.5 space-y-2"
                      >
                        <div className="text-[11px] font-semibold text-emerald-700 dark:text-[#00d294]">
                          ایده جدید برای «{goal.title}»
                        </div>
                        <input
                          value={ideaTitle}
                          onChange={(e) => setIdeaTitle(e.target.value)}
                          placeholder="عنوان ایده..."
                          autoFocus
                          className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#18181b] px-2.5 py-1.5 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                        />
                        <input
                          value={ideaDesc}
                          onChange={(e) => setIdeaDesc(e.target.value)}
                          placeholder="توضیح کوتاه (اختیاری)..."
                          className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#18181b] px-2.5 py-1.5 text-base sm:text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setIdeaFormGoalId(null)}
                            className="px-2.5 py-1 rounded-lg text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                          >
                            انصراف
                          </button>
                          <button
                            type="submit"
                            disabled={!ideaTitle.trim()}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] text-[11px] font-semibold disabled:opacity-45 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>ثبت ایده روی هدف</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
