'use client';

import { useState } from 'react';
import {
  Check,
  Loader2,
  Send,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import type { AISettings, ChatMessage, ProjectData } from '@/types';
import { goalAdvisorApi } from '@/lib/api';
import { makeId } from '@/lib/storage';
import { SafeMessageText } from '@/components/SafeMessageText';

interface RoadmapGoalCardProps {
  project: ProjectData;
  settings: AISettings;
  onUpdateMainGoal: (goal: string) => void;
  onUpdateGoalChat: (messages: ChatMessage[]) => void;
  generatingRoadmap: boolean;
  hasRoadmapStages: boolean;
  onGenerateRoadmap: (mode: 'create' | 'update') => void;
}

export function RoadmapGoalCard({
  project,
  settings,
  onUpdateMainGoal,
  onUpdateGoalChat,
  generatingRoadmap,
  hasRoadmapStages,
  onGenerateRoadmap,
}: RoadmapGoalCardProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [suggestedGoal, setSuggestedGoal] = useState<string | null>(null);
  const [highlights, setHighlights] = useState<string[]>([]);
  const [lastModels, setLastModels] = useState<string[]>([]);

  const history = project.goalChatHistory || [];
  const mainGoal = project.mainGoal || '';

  const askAdvisor = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || loading) return;
    setError('');
    setInput('');
    const userMsg: ChatMessage = {
      id: makeId('gmsg'),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...history, userMsg];
    onUpdateGoalChat(nextHistory);
    setLoading(true);
    try {
      const res = await goalAdvisorApi({
        settings,
        projectName: project.name,
        mainGoal,
        repoId: project.repoId,
        ideaItems: project.ideaItems || [],
        roadmap: project.roadmap,
        history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
      });
      const assistantMsg: ChatMessage = {
        id: makeId('gmsg'),
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
        referencedFiles: res.referencedFiles,
        modelsUsed: res.modelsUsed,
      };
      onUpdateGoalChat([...nextHistory, assistantMsg]);
      if (res.suggestedMainGoal) setSuggestedGoal(res.suggestedMainGoal);
      setHighlights(res.keyHighlights || []);
      setLastModels(res.modelsUsed || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت مشورت از هوش مصنوعی.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-[20px] border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-4 sm:p-6">
      <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_0.95fr] gap-5">
        {/* Main Goal Editor */}
        <div className="space-y-3 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-zinc-950 dark:text-[#f4f4f5]">
                هدف اصلی وب‌سایت (پایه ساخت نقشه راه)
              </h2>
            </div>
            <span className="text-[11px] text-zinc-500 dark:text-[#a1a1aa]">
              {project.repoMeta ? `متصل به ${project.repoMeta.owner}/${project.repoMeta.repo}` : 'پروژه مستقل از صفر'}
            </span>
          </div>

          <p className="text-xs text-zinc-500 dark:text-[#a1a1aa] leading-6">
            دقیق بنویس از این سایت چی می‌خواهی، برای چه کاربرانی است و چه امکاناتی حیاتی هستند. هر زمان ادیتش کردی، نقشه راه دقیقاً بر اساس همین هدف ساخته یا آپدیت می‌شود.
          </p>

          <textarea
            value={mainGoal}
            onChange={(e) => onUpdateMainGoal(e.target.value)}
            rows={7}
            placeholder="مثلاً: یک وب‌سایت آموزشی مدرن برای برنامه‌نویسان فارسی‌زبان که شامل دوره‌های ویدیویی، آزمون تعاملی، پروفایل کاربری، سبد خرید و پنل ادمین باشد. هدف اصلی: جذب سریع کاربر از گوگل و تبدیل آسان به خریدار اشتراک..."
            className="w-full flex-1 min-h-[155px] rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-[#09090b] p-3.5 text-xs sm:text-sm leading-7 text-zinc-900 dark:text-[#f4f4f5] placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          />

          {highlights.length > 0 && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-50/50 dark:bg-[#00d294]/[0.05] px-3 py-2 space-y-1">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-[#00d294]">
                اولویت‌های پیشنهادی مشاور AI:
              </div>
              <ul className="space-y-0.5 text-[11.5px] text-zinc-700 dark:text-zinc-300 leading-5">
                {highlights.map((h, i) => (
                  <li key={i}>• {h}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={generatingRoadmap || (!mainGoal.trim() && !(project.ideaItems?.length) && !project.repoId)}
              onClick={() => onGenerateRoadmap(hasRoadmapStages ? 'update' : 'create')}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-45 text-xs font-semibold text-white dark:text-[#09090b] cursor-pointer whitespace-nowrap"
            >
              {generatingRoadmap ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {hasRoadmapStages ? 'به‌روزرسانی نقشه از هدف (با حفظ تیک‌ها)' : 'ساخت نقشه راه از این هدف'}
              </span>
            </button>
            {hasRoadmapStages && (
              <button
                type="button"
                disabled={generatingRoadmap || (!mainGoal.trim() && !(project.ideaItems?.length) && !project.repoId)}
                onClick={() => onGenerateRoadmap('create')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/[0.1] hover:bg-zinc-50 dark:hover:bg-white/[0.05] disabled:opacity-45 text-xs font-medium text-zinc-700 dark:text-[#f4f4f5] cursor-pointer whitespace-nowrap"
              >
                <span>بازسازی کامل از صفر</span>
              </button>
            )}
          </div>
        </div>

        {/* AI Goal Advisor Panel */}
        <div className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#09090b]/70 flex flex-col overflow-hidden min-h-[300px] max-h-[420px]">
          <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-[#f4f4f5]">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00d294] shrink-0" />
                <span>مشاور هوشمند هدف</span>
              </div>
              <p className="text-[10.5px] text-zinc-500 dark:text-[#a1a1aa] truncate">
                متصل به کل پروژه · کم‌مصرف در توکن
              </p>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onUpdateGoalChat([]);
                  setSuggestedGoal(null);
                  setHighlights([]);
                }}
                aria-label="پاک کردن گفتگوی هدف"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {history.length === 0 ? (
              <div className="space-y-2 py-2">
                <p className="text-[11.5px] text-zinc-500 dark:text-[#a1a1aa] leading-6">
                  از مشاور AI کمک بگیر تا هدفت را حرفه‌ای، دقیق و کامل بنویسی:
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {[
                    'این هدف را بررسی کن و نسخه کامل‌تر و حرفه‌ای‌ترش را بنویس',
                    'بر اساس ریپازیتوری فعلی، چه هدفی برای نسخه بعدی مناسب است؟',
                    'برای ساخت این سایت از صفر، هدف اصلی را ساختاریافته بنویس',
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void askAdvisor(q)}
                      className="text-right px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] hover:border-[#00d294]/50 text-[11px] text-zinc-700 dark:text-zinc-200 cursor-pointer transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              history.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-xl px-3 py-2 text-[11.5px] leading-6 ${
                      m.role === 'user'
                        ? 'bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] font-medium'
                        : 'bg-white dark:bg-[#18181b] border border-zinc-200 dark:border-white/[0.08] text-zinc-800 dark:text-zinc-100'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <span className="whitespace-pre-wrap">{m.content}</span>
                    ) : (
                      <SafeMessageText text={m.content} />
                    )}
                  </div>
                </div>
              ))
            )}

            {suggestedGoal && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/80 dark:bg-[#00d294]/10 p-3 space-y-2">
                <div className="text-[11px] font-semibold text-emerald-800 dark:text-[#00d294]">
                  نسخه پیشنهادی برای هدف اصلی:
                </div>
                <p className="text-[11px] text-zinc-800 dark:text-zinc-100 leading-6 whitespace-pre-wrap max-h-28 overflow-y-auto">
                  {suggestedGoal}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateMainGoal(suggestedGoal);
                    setSuggestedGoal(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] text-[11px] font-semibold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>جایگزینی در هدف اصلی</span>
                </button>
              </div>
            )}

            {loading && (
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00d294]" />
                <span>در حال تحلیل هدف و ساختار پروژه...</span>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-2.5 py-2 text-[11px] text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
          </div>

          {lastModels.length > 0 && (
            <div dir="ltr" className="px-3 py-1 text-[10px] font-mono text-zinc-400 border-t border-zinc-200/70 dark:border-white/[0.06] truncate">
              Models: {lastModels.join(' + ')}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askAdvisor();
            }}
            className="p-2 border-t border-zinc-200 dark:border-white/[0.08] flex items-center gap-1.5 bg-white dark:bg-[#18181b]"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="از مشاور AI بپرس یا ایده هدفت را بگو..."
              className="flex-1 min-w-0 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-[#09090b] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="ارسال به مشاور هدف"
              className="h-8 w-8 rounded-lg bg-emerald-600 dark:bg-[#00d294] disabled:opacity-45 text-white dark:text-[#09090b] inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
