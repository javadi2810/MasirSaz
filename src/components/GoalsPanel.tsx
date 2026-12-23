'use client';

import { useState } from 'react';
import {
  Check,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type { GoalItem, PriorityLevel } from '@/types';
import { makeId } from '@/lib/storage';

interface GoalsPanelProps {
  goals: GoalItem[];
  onChangeGoals: (next: GoalItem[]) => void;
  compact?: boolean;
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
    badgeClass: 'bg-amber-500/12 text-emerald-700 dark:text-[#00d294] border-amber-500/25',
  },
  low: {
    label: 'کم',
    badgeClass: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
  },
};

export function GoalsPanel({
  goals,
  onChangeGoals,
  compact = false,
  hasRepo = false,
  hasRoadmap = false,
  generating = false,
  onGenerateFromGoals,
}: GoalsPanelProps) {
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState<PriorityLevel>('high');
  const [showAddForm, setShowAddForm] = useState(!compact);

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
  };

  const startEdit = (goal: GoalItem) => {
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
    onChangeGoals(goals.filter((g) => g.id !== goalId));
    if (editingId === goalId) cancelEdit();
  };

  return (
    <section
      className={`rounded-[20px] border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] ${
        compact ? 'p-4 sm:p-6 space-y-3 sm:space-y-4' : 'p-4 sm:p-6 space-y-4'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Target className="w-[18px] h-[18px] text-emerald-600 dark:text-[#00d294] shrink-0" />
            <h2 className="text-[15px] font-bold text-zinc-900 dark:text-[#f4f4f5]">
              اهداف اصلی پروژه
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 dark:bg-[#00d294]/10 text-emerald-700 dark:text-[#00d294] text-[10.5px] font-semibold font-mono tabular-nums">
              {doneCount} / {goals.length}
            </span>
            {!hasRepo && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 dark:bg-[#00d294]/10 text-emerald-700 dark:text-[#00d294] text-[10.5px] font-medium border border-emerald-500/20 dark:border-[#00d294]/25">
                ساخت از صفر بدون نیاز به گیت‌هاب
              </span>
            )}
          </div>
          {!compact && (
            <p className="text-[11.5px] sm:text-xs text-zinc-500 dark:text-[#a1a1aa] leading-6">
              هر زمان می‌توانی اهداف را اضافه، ویرایش یا تیک بزنی؛ نقشه راه، پرامپت‌ها و پاسخ‌های AI مستقیم بر اساس همین اهداف ساخته می‌شوند.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {compact && (
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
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
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-50 text-white dark:text-[#09090b] font-semibold text-[11px] cursor-pointer whitespace-nowrap transition-opacity"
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
                  ? 'در حال ساخت نقشه راه...'
                  : hasRoadmap
                  ? 'آپدیت نقشه با اهداف'
                  : 'ساخت نقشه راه از صفر'}
              </span>
            </button>
          )}
        </div>
      </div>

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
              placeholder="مثلاً: راه‌اندازی فروشگاه آنلاین کامل با سبد خرید و درگاه پرداخت..."
              className="flex-1 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3 py-2 text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
            />
            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
              aria-label="اولویت هدف"
              className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-2.5 py-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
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
          <input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="توضیح یا معیار موفقیت این هدف (اختیاری — مثلاً کاربر بتواند ثبت‌نام کند و سفارش ثبت شود)..."
            className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3 py-1.5 text-[11.5px] sm:text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          />
        </form>
      )}

      {/* Goals list */}
      {goals.length === 0 ? (
        compact ? (
          <div className="hidden sm:block rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.08] py-8 px-4 text-center text-[13px] text-zinc-500 dark:text-[#a1a1aa] leading-relaxed">
            هنوز هدفی ثبت نشده است. هدف اصلی وب‌سایتت را بنویس تا نقشه راه و پرامپت‌های ساخت پروژه دقیقاً بر اساس آن ساخته شوند.
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.08] py-7 px-4 text-center text-[12.5px] sm:text-[13px] text-zinc-500 dark:text-[#a1a1aa] leading-relaxed">
            هنوز هدفی ثبت نشده است. هدف اصلی وب‌سایتت را بنویس تا نقشه راه و پرامپت‌های ساخت پروژه دقیقاً بر اساس آن ساخته شوند.
          </div>
        )
      ) : (
        <div className={compact ? 'grid grid-cols-1 md:grid-cols-2 gap-2' : 'space-y-2'}>
          {goals.map((goal, idx) => {
            const isEditing = editingId === goal.id;
            const pri = PRIORITY_META[goal.priority] || PRIORITY_META.high;

            if (isEditing) {
              return (
                <div
                  key={goal.id}
                  className="rounded-lg border border-amber-500/50 bg-emerald-50/40 dark:bg-[#00d294]/[0.05] p-3 space-y-2"
                >
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      aria-label="ویرایش عنوان هدف"
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#09090b] px-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
                    />
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value as PriorityLevel)}
                      aria-label="ویرایش اولویت هدف"
                      className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#09090b] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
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
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#09090b] px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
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
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-45 text-white dark:text-[#09090b] font-semibold text-xs font-medium cursor-pointer"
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
                className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 transition-colors ${
                  goal.done
                    ? 'border-emerald-500/30 bg-emerald-50/35 dark:bg-emerald-950/10'
                    : 'border-slate-200/80 dark:border-white/[0.08] bg-slate-50/50 dark:bg-[#09090b]/40'
                }`}
              >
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

                <div className="flex-1 min-w-0 space-y-0.5">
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
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(goal)}
                    aria-label={`ویرایش ${goal.title}`}
                    title="ویرایش هدف"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 dark:hover:text-[#00d294] hover:bg-emerald-50 dark:hover:bg-[#00d294]/10 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeGoal(goal.id)}
                    aria-label={`حذف ${goal.title}`}
                    title="حذف هدف"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
