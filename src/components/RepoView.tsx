'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DownloadCloud,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  AISettings,
  CommitChangedFile,
  CommitFileChangeStatus,
  ProjectData,
  RepoSummary,
  TreeEntry,
} from '@/types';
import {
  cloneRepoApi,
  fetchRepoFileApi,
  fetchRepoTreeApi,
  pullRepoApi,
} from '@/lib/api';
import { normalizeGitHubRepoUrl, parseGitHubRepoUrl } from '@/lib/githubUrl';
import { SectionHelpButton } from '@/components/SectionHelpButton';
import { CopyButton } from '@/components/CopyButton';
import { NestedFileTree } from '@/components/NestedFileTree';

const CHANGE_STATUS_META: Record<
  CommitFileChangeStatus,
  { label: string; short: string; chipClass: string; badgeClass: string; viewerBadgeClass: string }
> = {
  modified: {
    label: 'ویرایش‌شده',
    short: 'M',
    chipClass:
      'border-amber-400/60 bg-emerald-50/90 dark:bg-amber-950/35 text-amber-800 dark:text-amber-200 hover:bg-emerald-100 dark:hover:bg-amber-950/60',
    badgeClass: 'bg-amber-500/20 text-emerald-700 dark:text-[#00d294]',
    viewerBadgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  added: {
    label: 'جدید',
    short: 'A',
    chipClass:
      'border-emerald-400/60 bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/60',
    badgeClass: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
    viewerBadgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  renamed: {
    label: 'تغییر نام',
    short: 'R',
    chipClass:
      'border-sky-400/60 bg-sky-50/90 dark:bg-sky-950/35 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-950/60',
    badgeClass: 'bg-sky-500/20 text-sky-700 dark:text-sky-300',
    viewerBadgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
  deleted: {
    label: 'حذف‌شده',
    short: 'D',
    chipClass:
      'border-rose-400/50 bg-rose-50/80 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 opacity-85 line-through cursor-not-allowed',
    badgeClass: 'bg-rose-500/20 text-rose-700 dark:text-rose-300',
    viewerBadgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
};

interface RepoViewProps {
  project: ProjectData;
  settings: AISettings;
  syncingAfterPull: boolean;
  onSyncAfterPull: () => void;
  onRepoSynced: (repo: RepoSummary, url: string) => void;
  autoCloneUrl?: string | null;
  onAutoCloneConsumed?: () => void;
  onOpenSettings?: () => void;
}

export function RepoView({
  project,
  settings,
  syncingAfterPull,
  onSyncAfterPull,
  onRepoSynced,
  autoCloneUrl,
  onAutoCloneConsumed,
  onOpenSettings,
}: RepoViewProps) {
  const [urlInput, setUrlInput] = useState(project.repoUrl || '');
  const [syncing, setSyncing] = useState<'clone' | 'pull' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tokenWarning, setTokenWarning] = useState('');
  const syncingRef = useRef(false);
  const lastAutoCloneRef = useRef<string | null>(null);
  const [tree, setTree] = useState<TreeEntry[]>([]);
  const [latestCommitChanges, setLatestCommitChanges] = useState<CommitChangedFile[]>(
    project.repoMeta?.latestCommitFiles || []
  );
  const [latestCommitHash, setLatestCommitHash] = useState<string>(
    project.repoMeta?.commits?.[0]?.hash || ''
  );
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeFilter, setTreeFilter] = useState('');
  const [onlyChangedFilter, setOnlyChangedFilter] = useState(false);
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
      setLatestCommitChanges([]);
      setLatestCommitHash('');
      setSelectedFile(null);
      return;
    }
    let active = true;
    setTreeLoading(true);
    fetchRepoTreeApi(project.repoId)
      .then((res) => {
        if (!active) return;
        setTree(res.tree);
        setLatestCommitChanges(
          res.latestCommitChanges || project.repoMeta?.latestCommitFiles || []
        );
        setLatestCommitHash(
          res.latestCommitHash || project.repoMeta?.commits?.[0]?.hash || ''
        );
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

  const changeStatusMap = useMemo(
    () => new Map(latestCommitChanges.map((item) => [item.path, item.status])),
    [latestCommitChanges]
  );

  const changeCounts = useMemo(() => {
    const counts = { modified: 0, added: 0, renamed: 0, deleted: 0 };
    for (const item of latestCommitChanges) {
      counts[item.status] += 1;
    }
    return counts;
  }, [latestCommitChanges]);

  const filteredTree = useMemo(() => {
    const q = treeFilter.trim().toLowerCase();
    return tree.filter((t) => {
      if (onlyChangedFilter) {
        if (t.type !== 'file') return false;
        if (!(t.changeStatus || changeStatusMap.has(t.path))) return false;
      }
      if (q && !t.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tree, treeFilter, onlyChangedFilter, changeStatusMap]);

  const nestedFiles = useMemo(
    () =>
      filteredTree
        .filter((item) => item.type === 'file')
        .map((item) => ({
          path: item.path,
          name: item.name,
          changeStatus: item.changeStatus || changeStatusMap.get(item.path),
        })),
    [filteredTree, changeStatusMap]
  );

  const emptyDirs = useMemo(
    () =>
      treeFilter.trim() || onlyChangedFilter
        ? []
        : filteredTree
            .filter((item) => item.type === 'dir')
            .map((item) => item.path),
    [filteredTree, treeFilter, onlyChangedFilter]
  );

  const selectedFileStatus = selectedFile ? changeStatusMap.get(selectedFile.path) : undefined;

  const executeClone = async (rawTarget: string) => {
    const cleaned = normalizeGitHubRepoUrl(rawTarget);
    if (!cleaned || syncingRef.current) return;
    syncingRef.current = true;
    setUrlInput(cleaned);
    setError('');
    setNotice('');
    setTokenWarning('');
    setSyncing('clone');
    try {
      const res = await cloneRepoApi(cleaned, settings);
      onRepoSynced(res.repo, res.repo.url);
      setNotice(
        res.action === 'pulled'
          ? 'ریپازیتوری از قبل موجود بود و آخرین تغییرات با Pull دریافت شد.'
          : 'ریپازیتوری با موفقیت کلون شد.'
      );
      if (res.tokenIgnored) {
        setTokenWarning(
          'مخزن عمومی با موفقیت کلون شد، اما توکن گیت‌هاب ذخیره‌شده در تنظیمات نامعتبر یا حاوی کاراکتر اضافه بود و نادیده گرفته شد.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در کلون کردن ریپازیتوری.');
    } finally {
      syncingRef.current = false;
      setSyncing(null);
    }
  };

  useEffect(() => {
    if (!autoCloneUrl || lastAutoCloneRef.current === autoCloneUrl) return;
    lastAutoCloneRef.current = autoCloneUrl;
    onAutoCloneConsumed?.();
    void executeClone(autoCloneUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCloneUrl]);

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeClone(urlInput);
  };

  const handlePull = async () => {
    if ((!project.repoId && !project.repoUrl) || syncingRef.current) return;
    syncingRef.current = true;
    setError('');
    setNotice('');
    setTokenWarning('');
    setSyncing('pull');
    try {
      let repo: RepoSummary;
      let tokenIgnored = false;
      if (project.repoId) {
        try {
          const res = await pullRepoApi(project.repoId, settings);
          repo = res.repo;
          tokenIgnored = Boolean(res.tokenIgnored);
        } catch (pullErr) {
          const fallbackUrl = normalizeGitHubRepoUrl(project.repoUrl || urlInput);
          if (parseGitHubRepoUrl(fallbackUrl)) {
            const cloned = await cloneRepoApi(fallbackUrl, settings);
            repo = cloned.repo;
            tokenIgnored = Boolean(cloned.tokenIgnored);
          } else {
            throw pullErr;
          }
        }
      } else {
        const cloned = await cloneRepoApi(project.repoUrl || urlInput, settings);
        repo = cloned.repo;
        tokenIgnored = Boolean(cloned.tokenIgnored);
      }
      onRepoSynced(repo, repo.url);
      setNotice('آخرین تغییرات با Pull دریافت شد.');
      if (tokenIgnored) {
        setTokenWarning(
          'دریافت تغییرات مخزن عمومی انجام شد، اما توکن گیت‌هاب ذخیره‌شده در تنظیمات نامعتبر یا حاوی کاراکتر اضافه بود و نادیده گرفته شد.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت تغییرات جدید.');
    } finally {
      syncingRef.current = false;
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
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <h1 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-snug">
            <span className="sm:hidden">ریپازیتوری گیت‌هاب</span>
            <span className="hidden sm:inline">ریپازیتوری گیت‌هاب (فقط خواندنی)</span>
          </h1>
          <span className="hidden sm:inline-flex shrink-0">
            <SectionHelpButton sectionId="repo" size="sm" />
          </span>
        </div>
        <p className="text-[12.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-6 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0 mt-1" />
          <span>
            دسترسی فقط خواندنی ({' '}
            <strong className="font-medium text-slate-800 dark:text-slate-200">Clone و Pull</strong>
            {' '})؛ هیچ تغییری در گیت‌هابت پوش نمی‌شود.
          </span>
        </p>
      </div>

      {/* Clone / Pull form */}
      <form
        onSubmit={handleClone}
        className="rounded-[20px] border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-4 sm:p-5 space-y-3"
      >
        <label className="block text-[13px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200">
          آدرس HTTPS ریپازیتوری گیت‌هاب
        </label>
        <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 leading-5">
          اگر لینک یک ریپازیتوری جدید وارد کنید، خودکار یک پروژه مستقل در «پروژه‌های من» ساخته می‌شود تا نقشه راه، نقد، درآمدزایی و استایل هر ریپازیتوری کاملاً جدا بماند.
        </p>
        <p className="sm:hidden text-[11.5px] text-slate-500 dark:text-slate-400 leading-5">
          لینک ریپو جدید، یک پروژه جدا در «پروژه‌های من» می‌سازد.
        </p>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            dir="ltr"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            required
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onBlur={(e) => {
              const normalized = normalizeGitHubRepoUrl(e.target.value);
              if (normalized !== e.target.value) setUrlInput(normalized);
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              const parsed = parseGitHubRepoUrl(pasted);
              if (parsed && parsed.url !== pasted) {
                e.preventDefault();
                setUrlInput(parsed.url);
              }
            }}
            placeholder="https://github.com/owner/repo"
            className="flex-1 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] px-3.5 py-2.5 text-base sm:text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
          />
          <button
            type="submit"
            disabled={syncing !== null}
            className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 disabled:opacity-50 text-white dark:text-[#09090b] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#09090b] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 text-slate-700 dark:text-slate-200 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
          <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs leading-6 break-words text-red-700 dark:text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>{error}</span>
            {onOpenSettings && (error.includes('توکن') || error.includes('خصوصی')) && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-[#09090b] hover:bg-red-100/70 dark:hover:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              >
                بررسی تنظیمات توکن
              </button>
            )}
          </div>
        )}
        {tokenWarning && (
          <div className="rounded-xl border border-amber-400/50 bg-amber-50/80 dark:bg-amber-950/25 px-3.5 py-2.5 text-xs leading-6 text-amber-800 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>{tokenWarning}</span>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg border border-amber-400/60 bg-white dark:bg-[#09090b] hover:bg-amber-100/70 dark:hover:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              >
                اصلاح توکن در تنظیمات
              </button>
            )}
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-slate-200 dark:border-white/[0.08] py-4 text-xs">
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

      {/* Files changed in the latest commit */}
      {project.repoId && latestCommitChanges.length > 0 && (
        <section className="rounded-xl border border-amber-500/35 bg-white dark:bg-[#18181b] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <GitCommitHorizontal className="w-4 h-4 text-amber-500 shrink-0" />
              <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                فایل‌های تغییریافته در آخرین کامیت
              </h2>
              {latestCommitHash && (
                <span
                  dir="ltr"
                  className="inline-flex items-center rounded-md border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  {latestCommitHash}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-medium tabular-nums">
              {changeCounts.modified > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-500/10 px-2 py-0.5 text-emerald-700 dark:text-[#00d294]">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  {changeCounts.modified} ویرایش‌شده
                </span>
              )}
              {changeCounts.added > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/50 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {changeCounts.added} جدید
                </span>
              )}
              {changeCounts.renamed > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/50 bg-sky-500/10 px-2 py-0.5 text-sky-700 dark:text-sky-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                  {changeCounts.renamed} تغییر نام
                </span>
              )}
              {changeCounts.deleted > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-400/50 bg-rose-500/10 px-2 py-0.5 text-rose-700 dark:text-rose-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                  {changeCounts.deleted} حذف‌شده
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto" dir="ltr">
            {latestCommitChanges.map((item) => {
              const meta = CHANGE_STATUS_META[item.status];
              const isDeleted = item.status === 'deleted';
              const isActive = selectedFile?.path === item.path;
              return (
                <button
                  key={`${item.status}:${item.path}`}
                  type="button"
                  disabled={isDeleted}
                  onClick={() => {
                    if (!isDeleted) void handleOpenFile(item.path);
                  }}
                  title={`${item.path} — ${meta.label} در آخرین کامیت`}
                  className={`inline-flex items-center gap-1.5 max-w-full rounded-lg border px-2 py-1 text-[11px] font-mono transition-colors ${
                    isDeleted ? 'cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    isActive
                      ? 'border-amber-500 bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] font-semibold shadow-xs'
                      : meta.chipClass
                  }`}
                >
                  <span
                    className={`inline-flex items-center justify-center rounded px-1 py-px text-[9px] font-bold leading-none shrink-0 ${
                      isActive ? 'bg-white/20 text-white' : meta.badgeClass
                    }`}
                  >
                    {meta.short}
                  </span>
                  <span className="truncate">{item.path}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* File explorer + viewer */}
      {project.repoId && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Tree */}
          <div className="lg:col-span-4 rounded-[20px] border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] flex flex-col max-h-[340px] lg:max-h-[560px] overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-white/[0.08] space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  ساختار پوشه‌ها و فایل‌های ریپازیتوری
                </span>
                <div className="flex items-center gap-1.5">
                  {latestCommitChanges.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOnlyChangedFilter((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        onlyChangedFilter
                          ? 'border-amber-500 bg-emerald-600 dark:bg-[#00d294] text-white dark:text-[#09090b] font-semibold'
                          : 'border-amber-400/50 bg-emerald-50/70 dark:bg-amber-950/30 text-emerald-700 dark:text-[#00d294] hover:bg-emerald-100 dark:hover:bg-amber-950/50'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          onlyChangedFilter ? 'bg-white' : 'bg-amber-500'
                        }`}
                      />
                      <span>فقط جدیدها</span>
                    </button>
                  )}
                  <SectionHelpButton sectionId="repo_browser" size="xs" />
                </div>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={treeFilter}
                  onChange={(e) => setTreeFilter(e.target.value)}
                  placeholder="فیلتر فایل‌ها..."
                  className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] pr-8 pl-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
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
                  forceExpandAll={Boolean(treeFilter.trim() || onlyChangedFilter)}
                  maxHeightClass="max-h-[440px]"
                  emptyLabel={
                    onlyChangedFilter
                      ? 'فایل تغییریافته‌ای در آخرین کامیت یافت نشد.'
                      : 'فایلی یافت نشد.'
                  }
                />
              )}
            </div>
          </div>

          {/* Viewer */}
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-950 text-slate-100 flex flex-col max-h-[560px] overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-800 bg-slate-900 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <code dir="ltr" className="text-xs font-mono text-slate-300 truncate">
                  {selectedFile ? selectedFile.path : 'برای مشاهده کد، یک فایل را انتخاب کن'}
                </code>
                {selectedFileStatus && (
                  <span
                    className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap shrink-0 ${CHANGE_STATUS_META[selectedFileStatus].viewerBadgeClass}`}
                  >
                    {CHANGE_STATUS_META[selectedFileStatus].label} در آخرین کامیت
                  </span>
                )}
              </div>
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
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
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
                        : 'text-emerald-600 dark:text-[#00d294]'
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
