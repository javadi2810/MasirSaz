'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { normalizeGitHubRepoUrl } from '@/lib/githubUrl';

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, repoUrl: string, ideas: string) => void;
}

export function NewProjectModal({ open, onClose, onCreate }: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [ideas, setIdeas] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreate(name.trim(), normalizeGitHubRepoUrl(repoUrl), ideas.trim());
    setName('');
    setRepoUrl('');
    setIdeas('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg rounded-xl bg-white dark:bg-[#18181b] border border-slate-200 dark:border-[rgba(244,244,245,0.08)] p-4 sm:p-6 space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
            ساخت پروژه جدید
          </h2>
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
              نام پروژه
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثلاً: فروشگاه اینستاگرام"
              className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              لینک ریپازیتوری گیت‌هاب (اختیاری)
            </label>
            <input
              dir="ltr"
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text');
                const normalized = normalizeGitHubRepoUrl(pasted);
                if (normalized && normalized !== pasted) {
                  e.preventDefault();
                  setRepoUrl(normalized);
                }
              }}
              placeholder="https://github.com/owner/repo یا owner/repo"
              className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              خلاصه ایده‌ها و اهداف (اختیاری)
            </label>
            <textarea
              rows={4}
              value={ideas}
              onChange={(e) => setIdeas(e.target.value)}
              placeholder="هدف اصلی این پروژه چیه؟ چه امکاناتی می‌خواهی؟"
              className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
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
              ایجاد پروژه
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
