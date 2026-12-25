'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  DownloadCloud,
  ExternalLink,
  FolderGit2,
  FolderPlus,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  MoreVertical,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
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
  type RemoteUpdateStatus,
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

interface RepoSyncEntry {
  state: 'idle' | 'checking' | 'synced' | 'needs_pull' | 'error';
  status?: RemoteUpdateStatus;
  error?: string;
}

interface RepoViewProps {
  project: ProjectData;
  projects: ProjectData[];
  repoSyncStatuses?: Record<string, RepoSyncEntry>;
  pullingProjectIds?: Record<string, boolean>;
  settings: AISettings;
  syncingAfterPull: boolean;
  onSyncAfterPull: () => void;
  onRepoSynced: (
    repo: RepoSummary,
    url: string,
    sourceProjectId?: string,
    options?: { allowAttachToOrigin?: boolean }
  ) => void;
  onSelectProject: (project: ProjectData) => void;
  onPullProject?: (project: ProjectData) => void;
  onDeleteProject?: (projectId: string) => void;
  autoCloneUrl?: string | null;
  onAutoCloneConsumed?: () => void;
  onOpenSettings?: () => void;
}

export function RepoView({
  project,
  projects,
  repoSyncStatuses = {},
  pullingProjectIds = {},
  settings,
  syncingAfterPull,
  onSyncAfterPull,
  onRepoSynced,
  onSelectProject,
  onPullProject,
  onDeleteProject,
  autoCloneUrl,
  onAutoCloneConsumed,
  onOpenSettings,
}: RepoViewProps) {
  const [urlInput, setUrlInput] = useState(project.repoUrl || '');
  const [addingNew, setAddingNew] = useState(!project.repoId);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const confirmTimerRef = useRef<number | null>(null);
  const repoSliderRef = useRef<HTMLDivElement | null>(null);
  const [repoSearch, setRepoSearch] = useState('');
  const [openRepoMenuId, setOpenRepoMenuId] = useState<string | null>(null);
  const [changesOpen, setChangesOpen] = useState(false);
  const [commitsOpen, setCommitsOpen] = useState(false);

  const filteredProjects = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => {
      const repoLabel = p.repoMeta ? `${p.repoMeta.owner}/${p.repoMeta.repo}` : '';
      return (
        p.name.toLowerCase().includes(q) ||
        repoLabel.toLowerCase().includes(q) ||
        (p.repoUrl || '').toLowerCase().includes(q)
      );
    });
  }, [projects, repoSearch]);

  const scrollRepoSlider = (dir: 'prev' | 'next') => {
    const el = repoSliderRef.current;
    if (!el) return;
    // RTL scrollLeft is negative in modern Chromium/Firefox/Safari; scrollBy handles direction relatively
    const delta = dir === 'next' ? -290 : 290;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
    };
  }, []);
  const [syncing, setSyncing] = useState<'clone' | 'pull' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tokenWarning, setTokenWarning] = useState('');
  const syncingRef = useRef(false);
  const urlInputRef = useRef<HTMLInputElement | null>(null);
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
    setAddingNew(!project.repoId);
    setConfirmDeleteId(null);
    setOpenRepoMenuId(null);
  }, [project.id, project.repoId, project.repoUrl]);

  const handleStartAddNew = () => {
    setError('');
    setNotice('');
    setTokenWarning('');
    setUrlInput('');
    setAddingNew(true);
    window.setTimeout(() => {
      urlInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      urlInputRef.current?.focus();
    }, 60);
  };

  const handleCancelAddNew = () => {
    setAddingNew(false);
    setUrlInput(project.repoUrl || '');
    setError('');
  };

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

  const executeClone = async (rawTarget: string, allowAttachToOrigin = false) => {
    const cleaned = normalizeGitHubRepoUrl(rawTarget);
    if (!cleaned || syncingRef.current) return;
    const originProjectId = project.id;
    syncingRef.current = true;
    setUrlInput(cleaned);
    setError('');
    setNotice('');
    setTokenWarning('');
    setSyncing('clone');
    try {
      const res = await cloneRepoApi(cleaned, settings);
      onRepoSynced(res.repo, res.repo.url, originProjectId, { allowAttachToOrigin });
      setAddingNew(false);
      setNotice(
        res.action === 'pulled'
          ? 'ریپازیتوری از قبل موجود بود و آخرین تغییرات با Pull دریافت شد.'
          : 'ریپازیتوری جدید با موفقیت کلون شد و پروژه مستقل آن فعال شد.'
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
    void executeClone(autoCloneUrl, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCloneUrl]);

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeClone(urlInput, false);
  };

  const handlePull = async () => {
    if ((!project.repoId && !project.repoUrl) || syncingRef.current) return;
    const originProjectId = project.id;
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
      onRepoSynced(repo, repo.url, originProjectId, { allowAttachToOrigin: true });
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
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-snug">
              <span className="sm:hidden">ریپازیتوری‌ها</span>
              <span className="hidden sm:inline">ریپازیتوری‌های گیت‌هاب (فقط خواندنی)</span>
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
              {' '})؛ چند ریپازیتوری را مستقل مدیریت و جابه‌جا کنید.
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {project.repoId && !addingNew && (
            <button
              type="button"
              onClick={handlePull}
              disabled={syncing !== null}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#18181b] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              {syncing === 'pull' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>Pull فعال</span>
            </button>
          )}
          <button
            type="button"
            onClick={addingNew && project.repoId ? handleCancelAddNew : handleStartAddNew}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              addingNew && project.repoId
                ? 'border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#18181b] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                : 'bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-white dark:text-[#09090b]'
            }`}
          >
            {addingNew && project.repoId ? (
              <>
                <X className="w-4 h-4" />
                <span>انصراف</span>
              </>
            ) : (
              <>
                <FolderPlus className="w-4 h-4" />
                <span>افزودن ریپازیتوری جدید</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Add / Clone new repository form */}
      {(addingNew || !project.repoId) && (
        <form
          onSubmit={handleClone}
          className="rounded-[20px] border border-emerald-500/35 dark:border-[#00d294]/35 bg-white dark:bg-[#18181b] p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <label
                htmlFor="repo-clone-url-input"
                className="flex items-center gap-2 text-[13px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                <FolderPlus className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0" />
                <span>کلون ریپازیتوری جدید (ساخت پروژه مستقل)</span>
              </label>
              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-5">
                {project.repoId
                  ? 'لینک ریپازیتوری جدید را وارد کنید تا بدون آسیب به مخزن فعلی، یک پروژه جدا با نقشه راه، نقد، ایده‌ها و چت اختصاصی ساخته و فعال شود.'
                  : 'لینک مخزن گیت‌هاب را وارد کنید تا یک پروژه جداگانه ساخته و فعال شود؛ پروژه مستقل و ایده‌های فعلی شما دست‌نخورده باقی می‌مانند.'}
              </p>
            </div>
            {project.repoId && (
              <button
                type="button"
                onClick={handleCancelAddNew}
                aria-label="بستن فرم افزودن ریپازیتوری"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <input
              id="repo-clone-url-input"
              ref={urlInputRef}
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
              <span>کلون و افزودن پروژه</span>
            </button>
          </div>
        </form>
      )}

      {/* Alerts (error / tokenWarning / notice) */}
      {error && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs leading-6 break-words text-red-700 dark:text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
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
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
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

      {/* Cloned repositories horizontal snap-slider */}
      <section className="rounded-[20px] border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] p-3.5 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FolderGit2 className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0" />
            <h2 className="text-[13px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              ریپازیتوری‌ها و پروژه‌های من
            </h2>
            <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
              {filteredProjects.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {projects.length > 2 && (
              <div className="hidden sm:flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => scrollRepoSlider('prev')}
                  aria-label="ریپازیتوری قبلی"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#09090b] text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollRepoSlider('next')}
                  aria-label="ریپازیتوری بعدی"
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#09090b] text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={handleStartAddNew}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/10 dark:bg-[#00d294]/10 border border-emerald-500/30 dark:border-[#00d294]/30 text-[11px] font-semibold text-emerald-700 dark:text-[#00d294] hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">افزودن</span>
            </button>
          </div>
        </div>

        {projects.length >= 4 && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={repoSearch}
              onChange={(e) => setRepoSearch(e.target.value)}
              placeholder="جست‌وجو بین ریپازیتوری‌ها..."
              className="w-full rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#09090b] pr-9 pl-3 py-2 text-base sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#00d294]"
            />
          </div>
        )}

        <div
          ref={repoSliderRef}
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-1 px-1 [scrollbar-width:thin]"
        >
          {filteredProjects.map((p) => {
            const isActive = p.id === project.id;
            const syncEntry = p.repoId ? repoSyncStatuses[p.repoId] : undefined;
            const isMenuOpen = openRepoMenuId === p.id;
            const latestHash = p.repoMeta?.commits?.[0]?.hash || '';
            const needsPull = syncEntry?.state === 'needs_pull';

            return (
              <div
                key={p.id}
                onClick={() => {
                  if (!isActive) onSelectProject(p);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (!isActive) onSelectProject(p);
                  }
                }}
                className={`relative w-[248px] sm:w-[272px] shrink-0 snap-start rounded-2xl border p-3.5 transition-all flex flex-col justify-between gap-2.5 text-right cursor-pointer ${
                  isActive
                    ? 'border-emerald-500/50 dark:border-[#00d294]/50 bg-emerald-50/60 dark:bg-[#00d294]/[0.07] ring-1 ring-emerald-500/20 dark:ring-[#00d294]/20'
                    : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#09090b]/60 hover:border-emerald-400/40 dark:hover:border-[#00d294]/35 hover:bg-white dark:hover:bg-[#09090b]'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 pt-0.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          needsPull
                            ? 'bg-amber-400'
                            : p.repoId
                            ? isActive
                              ? 'bg-emerald-500 dark:bg-[#00d294]'
                              : 'bg-emerald-500/60'
                            : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                      <span
                        dir="ltr"
                        className="font-mono text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate"
                        title={p.repoMeta ? `${p.repoMeta.owner}/${p.repoMeta.repo}` : p.name}
                      >
                        {p.repoMeta ? p.repoMeta.repo : p.name}
                      </span>
                    </div>

                    {/* 3-dot per-repo actions button (menu renders outside scroll container to prevent clipping) */}
                    <div
                      className="shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setOpenRepoMenuId(isMenuOpen ? null : p.id);
                        }}
                        aria-label={`عملیات ${p.name}`}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-white/[0.08] cursor-pointer"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {p.repoMeta ? (
                    <div
                      dir="ltr"
                      className="flex items-center gap-1.5 text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate"
                    >
                      <span>{p.repoMeta.owner}</span>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      هنوز کلون نشده است
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                  {p.repoMeta ? (
                    <div
                      dir="ltr"
                      className="flex items-center gap-1.5 text-[10.5px] font-mono text-slate-500 dark:text-slate-400 tabular-nums min-w-0 truncate"
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        <GitBranch className="w-3 h-3 shrink-0" />
                        {p.repoMeta.branch}
                      </span>
                      <span>·</span>
                      <span className="shrink-0">{p.repoMeta.fileCount}</span>
                      {latestHash && (
                        <>
                          <span>·</span>
                          <span className="text-emerald-700 dark:text-[#00d294] shrink-0">
                            {latestHash.slice(0, 7)}
                          </span>
                        </>
                      )}
                    </div>
                  ) : (
                    <span className="text-[10.5px] text-slate-400">پروژه متنی</span>
                  )}

                  {isActive ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 dark:bg-[#00d294] px-2 py-0.5 text-[10px] font-semibold text-white dark:text-[#09090b] shrink-0">
                      فعال
                    </span>
                  ) : needsPull ? (
                    <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                      نیاز به Pull
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}

          {/* Dashed card to add another repo as the final slide */}
          <button
            type="button"
            onClick={handleStartAddNew}
            className="w-[200px] sm:w-[220px] shrink-0 snap-start rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.14] hover:border-emerald-500/60 dark:hover:border-[#00d294]/60 bg-transparent hover:bg-emerald-50/40 dark:hover:bg-[#00d294]/[0.04] p-4 min-h-[112px] flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 dark:bg-[#00d294]/10 text-emerald-600 dark:text-[#00d294] flex items-center justify-center group-hover:scale-105 transition-transform">
              <FolderPlus className="w-4.5 h-4.5" />
            </div>
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                افزودن ریپازیتوری
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                کلون مخزن جدید
              </div>
            </div>
          </button>
        </div>

        {filteredProjects.length === 0 && (
          <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-2">
            ریپازیتوری با این نام پیدا نشد.
          </p>
        )}
      </section>

      {/* Unclipped repo actions sheet (mobile bottom sheet / desktop compact dialog) */}
      {(() => {
        const menuProject = openRepoMenuId
          ? projects.find((item) => item.id === openRepoMenuId) || null
          : null;
        if (!menuProject) return null;
        const isActive = menuProject.id === project.id;
        const isPulling = Boolean(pullingProjectIds[menuProject.id]);
        const canDelete = Boolean(onDeleteProject && projects.length > 1);
        const isConfirmingDelete = confirmDeleteId === menuProject.id;
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4">
            <div
              className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
              onClick={() => {
                setOpenRepoMenuId(null);
                setConfirmDeleteId(null);
              }}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-xs rounded-2xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#18181b] shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 dark:border-white/[0.08]">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {menuProject.name}
                  </div>
                  {menuProject.repoMeta && (
                    <div
                      dir="ltr"
                      className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate text-right"
                    >
                      {menuProject.repoMeta.owner}/{menuProject.repoMeta.repo}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpenRepoMenuId(null);
                    setConfirmDeleteId(null);
                  }}
                  aria-label="بستن"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="py-1.5">
                {!isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenRepoMenuId(null);
                      onSelectProject(menuProject);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-3 text-xs font-semibold text-emerald-700 dark:text-[#00d294] hover:bg-slate-50 dark:hover:bg-white/[0.06] text-right cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>انتخاب به عنوان مخزن فعال</span>
                  </button>
                )}
                {(menuProject.repoId || menuProject.repoUrl) && onPullProject && (
                  <button
                    type="button"
                    disabled={isPulling}
                    onClick={() => {
                      setOpenRepoMenuId(null);
                      onPullProject(menuProject);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 text-right cursor-pointer"
                  >
                    {isPulling ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    <span>دریافت آخرین تغییرات (Pull)</span>
                  </button>
                )}
                {menuProject.repoUrl && (
                  <a
                    href={menuProject.repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpenRepoMenuId(null)}
                    className="w-full flex items-center gap-2.5 px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/[0.06] text-right"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>بازکردن در گیت‌هاب</span>
                  </a>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isConfirmingDelete) {
                        if (confirmTimerRef.current) {
                          window.clearTimeout(confirmTimerRef.current);
                          confirmTimerRef.current = null;
                        }
                        setConfirmDeleteId(null);
                        setOpenRepoMenuId(null);
                        onDeleteProject?.(menuProject.id);
                      } else {
                        setConfirmDeleteId(menuProject.id);
                        if (confirmTimerRef.current) {
                          window.clearTimeout(confirmTimerRef.current);
                        }
                        confirmTimerRef.current = window.setTimeout(() => {
                          setConfirmDeleteId((curr) => (curr === menuProject.id ? null : curr));
                        }, 4000);
                      }
                    }}
                    className={`w-full flex items-center gap-2.5 px-4 py-3 text-xs font-medium text-right cursor-pointer ${
                      isConfirmingDelete
                        ? 'bg-red-600 text-white'
                        : 'text-red-600 dark:text-red-400 hover:bg-red-500/10'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{isConfirmingDelete ? 'برای حذف نهایی دوباره بزن' : 'حذف پروژه'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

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

      {/* Files changed in the latest commit (collapsible accordion) */}
      {project.repoId && latestCommitChanges.length > 0 && (
        <section className="rounded-xl border border-amber-500/30 bg-white dark:bg-[#18181b] overflow-hidden">
          <button
            type="button"
            onClick={() => setChangesOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 px-3.5 sm:px-4 py-3 text-right hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <GitCommitHorizontal className="w-4 h-4 text-amber-500 shrink-0" />
              <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                فایل‌های تغییریافته در آخرین کامیت
              </h2>
              <span className="inline-flex items-center rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                {latestCommitChanges.length}
              </span>
              {latestCommitHash && (
                <span
                  dir="ltr"
                  className="hidden sm:inline-flex items-center rounded-md border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0"
                >
                  {latestCommitHash}
                </span>
              )}
            </div>
            {changesOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {changesOpen && (
            <div className="px-3.5 sm:px-4 pb-3.5 pt-2 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5">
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
            </div>
          )}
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
                  className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#09090b] pr-8 pl-3 py-1.5 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#00d294]"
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

      {/* Recent commits (collapsible accordion) */}
      {project.repoMeta?.commits && project.repoMeta.commits.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] overflow-hidden">
          <button
            type="button"
            onClick={() => setCommitsOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 px-3.5 sm:px-4 py-3 text-right hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <GitCommitHorizontal className="w-4 h-4 text-emerald-600 dark:text-[#00d294] shrink-0" />
              <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                آخرین کامیت‌های مخزن
              </h2>
              <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                {project.repoMeta.commits.length}
              </span>
            </div>
            {commitsOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {commitsOpen && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-100 dark:border-white/[0.06]">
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
          )}
        </section>
      )}
    </div>
  );
}
