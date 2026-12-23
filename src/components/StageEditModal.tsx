'use client';

import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { IdeaItem, StageItem } from '../types';
import { normalizeIdeaNumbers } from '../lib/storage';

interface StageEditModalProps {
  open: boolean;
  onClose: () => void;
  phaseTitle: string;
  initialStage: StageItem | null;
  ideaItems?: IdeaItem[];
  onSave: (data: {
    title: string;
    description: string;
    targetFiles: string[];
    prompt: string;
    commitMessage: string;
    relatedIdeaIds: string[];
    relatedIdeaNumbers: number[];
  }) => void;
}

export function StageEditModal({
  open,
  onClose,
  phaseTitle,
  initialStage,
  ideaItems = [],
  onSave,
}: StageEditModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetFilesText, setTargetFilesText] = useState('');
  const [prompt, setPrompt] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [selectedIdeaIds, setSelectedIdeaIds] = useState<string[]>([]);

  const sortedIdeas = useMemo(
    () => normalizeIdeaNumbers(ideaItems).sort((a, b) => (a.number || 0) - (b.number || 0)),
    [ideaItems]
  );

  useEffect(() => {
    if (open) {
      setTitle(initialStage?.title || '');
      setDescription(initialStage?.description || '');
      setTargetFilesText((initialStage?.targetFiles || []).join('\n'));
      setPrompt(initialStage?.prompt || '');
      setCommitMessage(initialStage?.commitMessage || '');
      const initialIds = new Set<string>(initialStage?.relatedIdeaIds || []);
      if (initialStage?.relatedIdeaNumbers?.length) {
        for (const num of initialStage.relatedIdeaNumbers) {
          const found = sortedIdeas.find((i) => i.number === num);
          if (found) initialIds.add(found.id);
        }
      }
      setSelectedIdeaIds(Array.from(initialIds));
    }
  }, [open, initialStage, sortedIdeas]);

  if (!open) return null;

  const toggleIdea = (id: string) => {
    setSelectedIdeaIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const files = targetFilesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const linkedNums = sortedIdeas
      .filter((i) => selectedIdeaIds.includes(i.id) && typeof i.number === 'number')
      .map((i) => i.number as number)
      .sort((a, b) => a - b);
    onSave({
      title: title.trim(),
      description: description.trim(),
      targetFiles: files,
      prompt: prompt.trim(),
      commitMessage: commitMessage.trim() || 'feat: update roadmap stage',
      relatedIdeaIds: selectedIdeaIds,
      relatedIdeaNumbers: linkedNums,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#18181b] border border-slate-200 dark:border-[rgba(244,244,245,0.08)] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{phaseTitle}</div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
              {initialStage ? 'ویرایش دستی مرحله' : 'افزودن مرحله جدید'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              عنوان مرحله
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثلاً: قفل کردن مسیرهای API"
              className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              توضیح فارسی
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="این مرحله دقیقاً چه مشکلی را حل می‌کند؟"
              className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                فایل‌های مرتبط (هر مسیر در یک خط)
              </label>
              <textarea
                dir="ltr"
                rows={3}
                value={targetFilesText}
                onChange={(e) => setTargetFilesText(e.target.value)}
                placeholder="src/app/api/..."
                className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                پیام کامیت پیشنهادی
              </label>
              <input
                dir="ltr"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="fix: lock api routes"
                className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              پرامپت آماده کپی
            </label>
            <textarea
              rows={7}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="پرامپت دقیق و کامل برای هوش مصنوعی کدنویس..."
              className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-xs font-mono leading-6 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {sortedIdeas.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                مربوط به کدام ایده‌ها؟
              </label>
              <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] p-2.5 space-y-1.5">
                {sortedIdeas.map((idea) => {
                  const checked = selectedIdeaIds.includes(idea.id);
                  return (
                    <label
                      key={idea.id}
                      className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer py-0.5"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleIdea(idea.id)}
                        className="rounded border-slate-300 dark:border-slate-600 text-amber-600 focus:ring-amber-500"
                      />
                      <span dir="ltr" className="font-mono font-semibold text-amber-600 dark:text-amber-500 shrink-0">
                        #{idea.number}
                      </span>
                      <span className="truncate">{idea.title}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#121214] font-semibold text-sm font-medium cursor-pointer"
            >
              ذخیره
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
