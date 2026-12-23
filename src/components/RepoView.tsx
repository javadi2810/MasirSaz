'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  DownloadCloud,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { AISettings, ProjectData, RepoSummary, TreeEntry } from '@/types';
import {
  cloneRepoApi,
  fetchRepoFileApi,
  fetchRepoTreeApi,
  pullRepoApi,
} from '@/lib/api';
import { SectionHelpButton } from '@/components/SectionHelpButton';
import { CopyButton } from '@/components/CopyButton';
import { NestedFileTree } from '@/components/NestedFileTree';

interface RepoViewProps {
  project: ProjectData;
  settings: AISettings;
  syncingAfterPull: boolean;
  onSyncAfterPull: () => void;
  onRepoSynced: (repo: RepoSummary, url: string) => void;
}

export function RepoView({
  project,
  settings,
  syncingAfterPull,
  onSyncAfterPull,
  onRepoSynced,
}: RepoViewProps) {
  const [urlInput, setUrlInput] = useState(project.repoUrl || '');
  const [syncing, setSyncing] = useState<'clone' | 'pull' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tree, setTree] = useState<TreeEntry[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeFilter, setTreeFilter] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    path: string;
    content: string;
    truncated: boolean;
    size: number;
  } | null>(null);
  const [fileLoading, setFileLoading] = useState(false);

  useEffect(() => {
    setUrlInput(project.repoUrl || '');
  }, [project.id, project.repoUrl]);

  useEffect(() => {
    if (!project.repoId) {
      setTree([]);
      setSelectedFile(null);
      return;
    }
    let active = true;
    setTreeLoading(true);
    fetchRepoTreeApi(project.repoId)
      .then((res) => {
        if (active) setTree(res.tree);
      })
      .catch(() => {
        if (active) setTree([]);
      })
      .finally(() => {
        if (active) setTreeLoading(false);
      });
    return () => {
      active = false;
    };
  }, [project.repoId, project.repoMeta?.lastSyncedAt]);

  const filteredTree = useMemo(() => {
    const q = treeFilter.trim().toLowerCase();
    if (!q) return tree;
    return tree.filter((t) => t.path.toLowerCase().includes(q));
  }, [tree, treeFilter]);

  const nestedFiles = useMemo(
    () =>
      filteredTree
        .filter((item) => item.type === 'file')
        .map((item) => ({ path: item.path, name: item.name })),
    [filteredTree]
  );

  const emptyDirs = useMemo(
    () =>
      treeFilter.trim()
        ? []
        : filteredTree
            .filter((item) => item.type === 'dir')
            .map((item) => item.path),
    [filteredTree, treeFilter]
  );

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || syncing) return;
    setError('');
    setNotice('');
    setSyncing('clone');
    try {
      const res = await cloneRepoApi(urlInput.trim(), settings);
      onRepoSynced(res.repo, res.repo.url);
      setNotice(
        res.action === 'pulled'
          ? 'ریپازیتوری از قبل موجود بود و آخرین تغییرات با Pull دریافت شد.'
          : 'ریپازیتوری با موفقیت کلون شد.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در کلون کردن ریپازیتوری.');
    } finally {
      setSyncing(null);
    }
  };

  const handlePull = async () => {
    if (!project.repoId || syncing) return;
    setError('');
    setNotice('');
    setSyncing('pull');
    try {
      const res = await pullRepoApi(project.repoId, settings);
      onRepoSynced(res.repo, res.repo.url);
      setNotice('آخرین تغییرات با Pull دریافت شد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت تغییرات جدید.');
    } finally {
      setSyncing(null);
    }
  };

  const handleOpenFile = async (relPath: string) => {
    if (!project.repoId) return;
    setFileLoading(true);
    setError('');
    try {
      const res = await fetchRepoFileApi(project.repoId, relPath);
      setSelectedFile(res.file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در خواندن فایل.');
    } finally {
      setFileLoading(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <h1 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-snug">
            ریپازیتوری گیت‌هاب (فقط خواندنی)
          </h1>
          <SectionHelpButton sectionId="repo" size="sm" />
        </div>
        <p className="text-[12.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-6 sm:leading-7 flex items-start sm:items-center gap-2 flex-wrap">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1 sm:mt-0" />
          <span>
            دسترسی سرور فقط محدود به <strong className="font-medium text-slate-800 dark:text-slate-200">Clone و Pull</strong> است؛ هیچ تغییری در گیت‌هابت اعمال یا پوش نمی‌شود.
          </span>
        </p>
      </div>

      {/* Clone / Pull form */}
      <form
        onSubmit={handleClone}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] p-3.5 sm:p-5 space-y-2.5 sm:space-y-3"
      >
        <label className="block text-[12px] sm:text-xs font-medium text-slate-700 dark:text-slate-300">
          آدرس HTTPS ریپازیتوری گیت‌هاب
        </label>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-5">
          اگر لینک یک ریپازیتوری جدید وارد کنید، خودکار یک پروژه مستقل در «پروژه‌های من» ساخته می‌شود تا نقشه راه، نقد، درآمدزایی و استایل هر ریپازیتوری کاملاً جدا بماند.
        </p>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5">
          <input
            dir="ltr"
            required
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://github.com/owner/repo.git"
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 sm:px-3.5 py-2 sm:py-2.5 text-[12.5px] sm:text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="submit"
            disabled={syncing !== null}
            className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[12.5px] sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {syncing === 'clone' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <DownloadCloud className="w-4 h-4" />
            )}
            <span>{project.repoId ? 'کلون / همگام‌سازی' : 'کلون ریپازیتوری'}</span>
          </button>
          {project.repoId && (
            <button
              type="button"
              onClick={handlePull}
              disabled={syncing !== null}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 sm:py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 text-[12.5px] sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {syncing === 'pull' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>Pull جدید</span>
            </button>
          )}
        </div>
        {error && (
          <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <span>{notice}</span>
            <button
              type="button"
              disabled={syncingAfterPull}
              onClick={onSyncAfterPull}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              {syncingAfterPull && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>بررسی پیشرفت و تیک خودکار</span>
            </button>
          </div>
        )}
      </form>

      {/* Repo meta & commits */}
      {project.repoMeta && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-slate-200 dark:border-slate-800 py-4 text-xs">
          <div className="space-y-1">
            <div className="text-slate-500 dark:text-slate-400">مخزن متصل</div>
            <div dir="ltr" className="font-mono font-medium text-slate-900 dark:text-slate-100">
              {project.repoMeta.owner}/{project.repoMeta.repo}
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-slate-500 dark:text-slate-400">شاخه و تعداد فایل‌ها</div>
            <div className="inline-flex items-center gap-2 text-slate-900 dark:text-slate-100 tabular-nums">
              <GitBranch className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono">{project.repoMeta.branch}</span>
              <span className="text-slate-400">·</span>
              <span>{project.repoMeta.fileCount} فایل</span>
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-slate-500 dark:text-slate-400">آخرین کامیت</div>
            <div
              dir="ltr"
              className="inline-flex items-center gap-1.5 max-w-full font-mono font-semibold text-emerald-700 dark:text-emerald-400"
              title={project.repoMeta.lastCommit}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate">{project.repoMeta.lastCommit}</span>
            </div>
          </div>
        </div>
      )}

      {/* File explorer + viewer */}
      {project.repoId && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Tree */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] flex flex-col max-h-[560px] overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  ساختار پوشه‌ها و فایل‌های ریپازیتوری
                </span>
                <SectionHelpButton sectionId="repo_browser" size="xs" />
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={treeFilter}
                  onChange={(e) => setTreeFilter(e.target.value)}
                  placeholder="فیلتر فایل‌ها..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pr-8 pl-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div className="flex-1 min-h-0 flex flex-col">
              {treeLoading ? (
                <div className="flex items-center justify-center py-10 text-xs text-slate-400 gap-2" dir="ltr">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading files...</span>
                </div>
              ) : (
                <NestedFileTree
                  key={project.repoId}
                  files={nestedFiles}
                  emptyDirs={emptyDirs}
                  selectedPath={selectedFile?.path}
                  onSelectFile={handleOpenFile}
                  forceExpandAll={Boolean(treeFilter.trim())}
                  maxHeightClass="max-h-[440px]"
                  emptyLabel="فایلی یافت نشد."
                />
              )}
            </div>
          </div>

          {/* Viewer */}
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 flex flex-col max-h-[560px] overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-slate-900 shrink-0">
              <code dir="ltr" className="text-xs font-mono text-slate-300 truncate">
                {selectedFile ? selectedFile.path : 'برای مشاهده کد، یک فایل را انتخاب کن'}
              </code>
              {selectedFile && (
                <CopyButton
                  text={selectedFile.content}
                  label="کپی فایل"
                  variant="ghost"
                  className="text-slate-300 hover:bg-slate-800 hover:text-white"
                />
              )}
            </div>
            <div className="flex-1 overflow-auto p-4" dir="ltr">
              {fileLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading file...</span>
                </div>
              ) : selectedFile ? (
                <>
                  <pre className="text-xs font-mono leading-6 whitespace-pre">{selectedFile.content}</pre>
                  {selectedFile.truncated && (
                    <p className="mt-4 text-xs text-amber-400">
                      (نمایش به ۹۰ کیلوبایت اول فایل محدود شده است.)
                    </p>
                  )}
                </>
              ) : (
                <div className="h-full min-h-[260px] flex items-center justify-center text-xs text-slate-500">
                  روی هر فایلی در لیست کلیک کن تا محتوایش را ببینی.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Recent commits */}
      {project.repoMeta?.commits && project.repoMeta.commits.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            آخرین کامیت‌های مخزن
          </h2>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {project.repoMeta.commits.map((c, idx) => {
              const isLatest = idx === 0;
              return (
                <div
                  key={`${c.hash}-${c.date}-${idx}`}
                  dir="ltr"
                  className={`flex items-center gap-3 px-4 py-2.5 text-xs font-mono ${
                    isLatest
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/35 border-l-4 border-l-emerald-500'
                      : ''
                  }`}
                >
                  <GitCommitHorizontal
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isLatest ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <span
                    className={`shrink-0 ${
                      isLatest
                        ? 'font-bold text-emerald-700 dark:text-emerald-300'
                        : 'text-indigo-600 dark:text-indigo-400'
                    }`}
                  >
                    {c.hash}
                  </span>
                  <span
                    className={`shrink-0 ${
                      isLatest
                        ? 'text-emerald-700/80 dark:text-emerald-400/80'
                        : 'text-slate-400'
                    }`}
                  >
                    {c.date}
                  </span>
                  <span
                    className={`truncate ${
                      isLatest
                        ? 'font-semibold text-emerald-950 dark:text-emerald-100'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {c.message}
                  </span>
                  {isLatest && (
                    <span
                      dir="rtl"
                      className="ml-auto shrink-0 inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-600/10 px-2 py-0.5 text-[10px] font-sans font-semibold text-emerald-700 dark:text-emerald-300"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      آخرین کامیت
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
