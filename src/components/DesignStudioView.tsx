'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  Download,
  FolderGit2,
  GitCompareArrows,
  Loader2,
  Palette,
  ScanSearch,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  AISettings,
  ComponentDesignReview,
  PriorityLevel,
  ProjectData,
  TreeEntry,
} from '@/types';
import {
  fetchRepoFileApi,
  fetchRepoTreeApi,
  reviewComponentApi,
} from '@/lib/api';
import { CopyButton } from '@/components/CopyButton';
import { SectionHelpButton } from '@/components/SectionHelpButton';
import { NestedFileTree } from '@/components/NestedFileTree';
import { compactDiffLines, computeLineDiff } from '@/lib/diff';

interface DesignStudioViewProps {
  project: ProjectData;
  settings: AISettings;
  onSaveDesignReview: (filePath: string, review: ComponentDesignReview) => void;
  onRemoveDesignDraft?: (filePath: string) => void;
  onGoToRepo: () => void;
}

type FileCategory = 'all' | 'pages' | 'components' | 'styles' | 'code';
type ResultTab = 'critique' | 'prompt' | 'code';
type CodeViewMode = 'diff' | 'side' | 'full';

const STYLE_PRESETS = [
  'استایل را مدرن‌تر، مینیمال‌تر و تمیزتر کن با سلسله‌مراتب بصری بهتر',
  'واکنش‌گرایی موبایل را کامل اصلاح کن تا هیچ دکمه یا متنی بیرون نزند',
  'کنتراست حالت تاریک و روشن و خوانایی رنگ‌ها را استاندارد و شیک کن',
  'تایپوگرافی، فاصله‌گذاری (padding/gap) و نظم کارت‌ها را حرفه‌ای‌تر کن',
  'کل ظاهر این بخش را با یک طراحی SaaS تمیز و مدرن بازطراحی کن (بدون تغییر منطق)',
];

const SEVERITY_LABEL: Record<PriorityLevel, { label: string; className: string }> = {
  critical: { label: 'بحرانی', className: 'text-red-600 dark:text-red-400' },
  high: { label: 'بالا', className: 'text-amber-700 dark:text-amber-400' },
  medium: { label: 'متوسط', className: 'text-amber-600 dark:text-amber-500' },
  low: { label: 'کم', className: 'text-slate-500 dark:text-slate-400' },
};

const CODE_EXTS = [
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs',
  '.json', '.css', '.scss', '.sass', '.less', '.html', '.htm',
  '.vue', '.svelte', '.astro', '.md', '.mdx', '.yml', '.yaml',
  '.sql', '.prisma', '.py', '.go', '.rs', '.java', '.kt', '.php', '.rb',
  '.graphql', '.gql', '.toml', '.sh',
];

function classifyRepoFile(filePath: string): Exclude<FileCategory, 'all'> | null {
  const lower = filePath.toLowerCase();
  const base = lower.split('/').pop() || lower;
  if (
    lower.includes('node_modules') ||
    lower.endsWith('package-lock.json') ||
    lower.endsWith('yarn.lock') ||
    lower.endsWith('pnpm-lock.yaml') ||
    lower.endsWith('bun.lock') ||
    lower.endsWith('bun.lockb') ||
    lower.endsWith('.min.js') ||
    lower.endsWith('.min.css') ||
    lower.endsWith('.map') ||
    base.endsWith('.pem') ||
    base.endsWith('.key') ||
    (base.startsWith('.env') && base !== '.env.example' && base !== '.env.local.example')
  ) {
    return null;
  }
  if (lower.endsWith('.css') || lower.endsWith('.scss') || lower.endsWith('.sass') || lower.endsWith('.less') || lower.includes('tailwind.config')) {
    return 'styles';
  }
  if (lower.includes('/api/') || lower.includes('/server/')) {
    return 'code';
  }
  const isUiExt =
    lower.endsWith('.tsx') ||
    lower.endsWith('.jsx') ||
    lower.endsWith('.vue') ||
    lower.endsWith('.svelte') ||
    lower.endsWith('.astro') ||
    lower.endsWith('.html');
  if (isUiExt) {
    if (
      lower.includes('/components/') ||
      lower.includes('/ui/') ||
      lower.endsWith('app.tsx') ||
      lower.endsWith('app.jsx')
    ) {
      return 'components';
    }
    if (
      lower.includes('page.') ||
      lower.includes('layout.') ||
      lower.includes('/pages/') ||
      lower.includes('/views/') ||
      lower.includes('/app/') ||
      lower === 'index.html'
    ) {
      return 'pages';
    }
    return 'components';
  }
  if (
    CODE_EXTS.some((ext) => lower.endsWith(ext)) ||
    base === 'dockerfile' ||
    base === '.env.example' ||
    base === '.gitignore'
  ) {
    return 'code';
  }
  return null;
}

export function DesignStudioView({
  project,
  settings,
  onSaveDesignReview,
  onRemoveDesignDraft,
  onGoToRepo,
}: DesignStudioViewProps) {
  const [treeFiles, setTreeFiles] = useState<Array<{ path: string; name: string; category: Exclude<FileCategory, 'all'> }>>([]);
  const [loadingTree, setLoadingTree] = useState(false);
  const [treeError, setTreeError] = useState('');
  const [category, setCategory] = useState<FileCategory>('all');
  const [search, setSearch] = useState('');
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [originalCode, setOriginalCode] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [customRequest, setCustomRequest] = useState('');
  const [runningMode, setRunningMode] = useState<'critique' | 'restyle' | null>(null);
  const [actionError, setActionError] = useState('');
  const [resultTab, setResultTab] = useState<ResultTab>('critique');
  const [codeViewMode, setCodeViewMode] = useState<CodeViewMode>('diff');

  const designReviews = project.designReviews || {};
  const activeReview = selectedPath ? designReviews[selectedPath] : undefined;

  const editedDrafts = useMemo(
    () =>
      Object.values(designReviews)
        .filter((r) => Boolean(r.updatedCode && r.updatedCode.trim()))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [designReviews]
  );

  const activeDiff = useMemo(() => {
    if (!activeReview?.updatedCode || !originalCode) return null;
    const computed = computeLineDiff(originalCode, activeReview.updatedCode);
    return {
      ...computed,
      compact: compactDiffLines(computed.lines, 3),
    };
  }, [originalCode, activeReview?.updatedCode]);

  useEffect(() => {
    if (!project.repoId) {
      setTreeFiles([]);
      setSelectedPath('');
      return;
    }
    let cancelled = false;
    setLoadingTree(true);
    setTreeError('');
    fetchRepoTreeApi(project.repoId)
      .then(({ tree }) => {
        if (cancelled) return;
        const repoFiles = tree
          .filter((entry: TreeEntry) => entry.type === 'file')
          .map((entry: TreeEntry) => {
            const cat = classifyRepoFile(entry.path);
            return cat ? { path: entry.path, name: entry.name, category: cat } : null;
          })
          .filter((item): item is { path: string; name: string; category: Exclude<FileCategory, 'all'> } => Boolean(item))
          .sort((a, b) => a.path.localeCompare(b.path));
        setTreeFiles(repoFiles);
        if (repoFiles.length > 0) {
          setSelectedPath((prev) =>
            prev && repoFiles.some((f) => f.path === prev) ? prev : repoFiles[0].path
          );
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTreeError(err instanceof Error ? err.message : 'خطا در خواندن فایل‌های ریپازیتوری.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTree(false);
      });
    return () => {
      cancelled = true;
    };
  }, [project.repoId]);

  useEffect(() => {
    if (!project.repoId || !selectedPath) {
      setOriginalCode('');
      return;
    }
    let cancelled = false;
    setLoadingFile(true);
    setActionError('');
    setCodeViewMode('diff');
    fetchRepoFileApi(project.repoId, selectedPath)
      .then(({ file }) => {
        if (!cancelled) setOriginalCode(file.content);
      })
      .catch(() => {
        if (!cancelled) setOriginalCode('');
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [project.repoId, selectedPath]);

  useEffect(() => {
    if (!activeReview) {
      setResultTab('critique');
      return;
    }
    if (activeReview.mode === 'restyle' && activeReview.updatedCode) {
      setResultTab('code');
    } else {
      setResultTab('critique');
    }
  }, [selectedPath, activeReview?.updatedAt]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return treeFiles.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (q && !f.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [treeFiles, category, search]);

  const nestedTreeFiles = useMemo(
    () =>
      filteredFiles.map((f) => ({
        path: f.path,
        name: f.name,
        reviewed: Boolean(designReviews[f.path]),
        hasDraft: Boolean(designReviews[f.path]?.updatedCode),
      })),
    [filteredFiles, designReviews]
  );

  const categoryCounts = useMemo(() => {
    const counts = { all: treeFiles.length, pages: 0, components: 0, styles: 0, code: 0 };
    for (const f of treeFiles) counts[f.category] += 1;
    return counts;
  }, [treeFiles]);

  const handleRun = async (mode: 'critique' | 'restyle') => {
    if (!project.repoId || !selectedPath || runningMode) return;
    if (mode === 'restyle' && !customRequest.trim()) {
      setActionError('لطفاً خواسته خودت را بنویس یا یکی از الگوهای آماده بالا را انتخاب کن.');
      return;
    }
    setActionError('');
    setRunningMode(mode);
    try {
      const { review } = await reviewComponentApi({
        settings,
        projectName: project.name,
        repoId: project.repoId,
        filePath: selectedPath,
        mode,
        userRequest: customRequest.trim() || undefined,
      });
      onSaveDesignReview(selectedPath, review);
      setResultTab(mode === 'restyle' && review.updatedCode ? 'code' : 'critique');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'خطا در بررسی این کامپوننت.');
    } finally {
      setRunningMode(null);
    }
  };

  const downloadFileContent = (filePath: string, content: string) => {
    const fileName = filePath.split('/').pop() || 'updated-file.tsx';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadUpdatedFile = () => {
    if (!activeReview?.updatedCode || !selectedPath) return;
    downloadFileContent(selectedPath, activeReview.updatedCode);
  };

  if (!project.repoId) {
    return (
      <div className="max-w-2xl rounded-2xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] p-5 sm:p-8 text-center space-y-3.5 sm:space-y-4">
        <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-500 flex items-center justify-center mx-auto">
          <Palette className="w-5 h-5 sm:w-6 sm:h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50">
            طراحی، استایل و نقد کامپوننت‌ها
          </h1>
          <p className="text-[12.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-6 sm:leading-7">
            برای بررسی تک‌تک صفحات و کامپوننت‌های سایت، تولید پرامپت استایل‌دهی مدرن و پیش‌نویس کد جدید، ابتدا ریپازیتوری گیت‌هاب را کلون کنید.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToRepo}
          className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#121214] font-semibold text-[12.5px] sm:text-sm font-medium cursor-pointer"
        >
          <FolderGit2 className="w-4 h-4" />
          <span>رفتن به بخش ریپازیتوری</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-snug">
              طراحی، استایل و نقد کامپوننت‌ها
            </h1>
            <SectionHelpButton sectionId="design" size="sm" />
          </div>
          <p className="text-[12.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-6 sm:leading-7">
            هر صفحه، کامپوننت، فایل استایل یا هر فایل کد دیگری از ریپازیتوری محلی را جداگانه انتخاب کن تا هوش مصنوعی کل کد آن و فایل‌های import‌شده‌اش را نقد کند، پرامپت حرفه‌ای بسازد یا پیش‌نویس کد جدید تحویلت دهد.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-700 dark:text-emerald-300 shrink-0">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            ریپازیتوری محلی
            {project.repoMeta ? (
              <code dir="ltr" className="font-mono font-semibold mr-1.5">
                {project.repoMeta.owner}/{project.repoMeta.repo}
              </code>
            ) : null}
          </span>
        </div>
      </section>

      {treeError && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {treeError}
        </div>
      )}

      {/* Summary of AI-edited files ready to download individually and replace */}
      {editedDrafts.length > 0 && (
        <section className="rounded-xl border border-amber-200 dark:border-amber-500/25 bg-amber-50/60 dark:bg-amber-500/[0.05] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-50">
                <GitCompareArrows className="w-4 h-4 text-amber-600 dark:text-amber-500" />
                <span>فایل‌های ویرایش‌شده ({editedDrafts.length} فایل آماده جایگزینی)</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-6">
                نیازی به دانلود کل ریپازیتوری نیست؛ فقط همین فایل(ها) را دانلود کن، دقیقاً جایگزین مسیر مشخص‌شده در پروژه لوکال کن و بعد از کلاینت خودت روی گیت‌هاب Push بزن.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {editedDrafts.map((draft) => {
              const stats =
                draft.diffStats ||
                (draft.filePath === selectedPath && activeDiff ? activeDiff.stats : undefined);
              return (
                <div
                  key={draft.filePath}
                  className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPath(draft.filePath);
                        setResultTab('code');
                        setCodeViewMode('diff');
                      }}
                      className="text-right min-w-0 cursor-pointer group"
                    >
                      <code
                        dir="ltr"
                        className="block text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-400 group-hover:underline truncate"
                      >
                        {draft.filePath}
                      </code>
                    </button>
                    {stats && (
                      <div className="flex items-center gap-1.5 text-[10px] font-mono shrink-0" dir="ltr">
                        <span className="text-emerald-600 dark:text-emerald-400">+{stats.added}</span>
                        <span className="text-red-600 dark:text-red-400">-{stats.removed}</span>
                      </div>
                    )}
                  </div>

                  {draft.changeExplanation && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 leading-5">
                      {draft.changeExplanation}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPath(draft.filePath);
                        setResultTab('code');
                        setCodeViewMode('diff');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-medium cursor-pointer"
                    >
                      <GitCompareArrows className="w-3 h-3" />
                      <span>دیدن تغییرات</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        draft.updatedCode && downloadFileContent(draft.filePath, draft.updatedCode)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] text-[11px] font-medium cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>دانلود این فایل</span>
                    </button>
                    <CopyButton text={draft.filePath} label="مسیر" />
                    {onRemoveDesignDraft && (
                      <button
                        type="button"
                        onClick={() => onRemoveDesignDraft(draft.filePath)}
                        aria-label={`حذف پیش‌نویس ${draft.filePath}`}
                        className="mr-auto p-1 rounded text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Master-Detail Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Component / Page list */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی کامپوننت یا صفحه..."
                className="w-full rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] pr-9 pl-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `همه (${categoryCounts.all})` },
                  { id: 'pages', label: `صفحات (${categoryCounts.pages})` },
                  { id: 'components', label: `کامپوننت (${categoryCounts.components})` },
                  { id: 'styles', label: `استایل (${categoryCounts.styles})` },
                  { id: 'code', label: `کد و API (${categoryCounts.code})` },
                ] as Array<{ id: FileCategory; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    category === tab.id
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/[0.05] hover:bg-slate-200 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex flex-col">
            {loadingTree ? (
              <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>در حال شناسایی فایل‌های UI...</span>
              </div>
            ) : (
              <>
                <NestedFileTree
                  key={project.repoId}
                  files={nestedTreeFiles}
                  selectedPath={selectedPath}
                  onSelectFile={setSelectedPath}
                  forceExpandAll={Boolean(search.trim()) || category !== 'all'}
                  showBadges
                  maxHeightClass="max-h-[540px]"
                  emptyLabel="فایل صفحه یا کامپوننتی با این فیلتر پیدا نشد."
                />
                {nestedTreeFiles.length > 0 && (
                  <div className="px-3 py-2 border-t border-slate-100 dark:border-[rgba(244,244,245,0.08)] flex items-center gap-3 text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      بررسی‌شده
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                      دارای پیش‌نویس ویرایش‌شده
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>

        {/* Active Component Workspace */}
        <section className="lg:col-span-8 space-y-5 min-w-0">
          {!selectedPath ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-[rgba(244,244,245,0.1)] p-10 text-center text-sm text-slate-500">
              یک صفحه، کامپوننت یا فایل استایل از ستون کناری انتخاب کنید.
            </div>
          ) : (
            <>
              {/* Control Card */}
              <div className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)]">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400">فایل انتخاب‌شده</div>
                    <div
                      dir="ltr"
                      className="text-sm font-mono font-semibold text-slate-900 dark:text-slate-100 truncate"
                    >
                      {selectedPath}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {loadingFile
                        ? '...'
                        : `${originalCode ? originalCode.split('\n').length : 0} خط`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowOriginal((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>{showOriginal ? 'بستن کد فعلی' : 'مشاهده کد فعلی'}</span>
                    </button>
                  </div>
                </div>

                {showOriginal && (
                  <pre
                    dir="ltr"
                    className="max-h-72 overflow-auto rounded-lg bg-slate-950 text-slate-100 p-3.5 text-[11px] leading-5 font-mono border border-slate-800"
                  >
                    {loadingFile ? 'در حال خواندن فایل...' : originalCode || 'محتوایی یافت نشد.'}
                  </pre>
                )}

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    چه تغییری یا استایل جدیدی برای این بخش می‌خواهی؟ (برای «پیش‌نویس کد جدید» پر کن)
                  </label>
                  <textarea
                    value={customRequest}
                    onChange={(e) => setCustomRequest(e.target.value)}
                    rows={3}
                    placeholder="مثلاً: این بخش را مینیمال‌تر و مدرن‌تر کن، فاصله کارت‌ها بیشتر شود، دکمه‌ها در موبایل نشکنند و کنتراست دارک‌مود بهتر شود..."
                    className="w-full resize-none rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {STYLE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCustomRequest(preset)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-slate-50 dark:bg-[#121214] text-[11px] text-slate-600 dark:text-slate-300 hover:border-amber-500/60 transition-colors cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {actionError && (
                  <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                    {actionError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={Boolean(runningMode)}
                    onClick={() => void handleRun('critique')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 text-white dark:text-slate-900 text-xs font-medium cursor-pointer"
                  >
                    {runningMode === 'critique' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ScanSearch className="w-4 h-4" />
                    )}
                    <span>نقد و بررسی استایل این بخش</span>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(runningMode)}
                    onClick={() => void handleRun('restyle')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-[#121214] font-semibold text-xs font-medium cursor-pointer"
                  >
                    {runningMode === 'restyle' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Wand2 className="w-4 h-4" />
                    )}
                    <span>تولید پرامپت و پیش‌نویس کد جدید</span>
                  </button>
                </div>
              </div>

              {/* Results Card */}
              {activeReview && (
                <div className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[rgba(244,244,245,0.08)] flex flex-wrap items-center justify-between gap-3 bg-slate-50/60 dark:bg-[#121214]/40">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(
                        [
                          { id: 'critique', label: 'نقد و پیشنهادها' },
                          { id: 'prompt', label: 'پرامپت آماده کپی' },
                          ...(activeReview.updatedCode
                            ? [{ id: 'code' as const, label: 'پیش‌نویس کد جدید' }]
                            : []),
                        ] as Array<{ id: ResultTab; label: string }>
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setResultTab(t.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                            resultTab === t.id
                              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      <Star className="w-3.5 h-3.5 fill-current" />
                      <span>{activeReview.score} از ۵</span>
                    </div>
                  </div>

                  <div className="p-5 space-y-5">
                    {resultTab === 'critique' && (
                      <div className="space-y-5">
                        {activeReview.changeExplanation && (
                          <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/[0.06] p-4 space-y-1">
                            <div className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>خلاصه تغییرات اعمال‌شده در پیش‌نویس</span>
                            </div>
                            <p className="text-sm leading-7 text-slate-700 dark:text-slate-200">
                              {activeReview.changeExplanation}
                            </p>
                          </div>
                        )}

                        <p className="text-sm leading-7 text-slate-700 dark:text-slate-200">
                          {activeReview.summary}
                        </p>

                        {activeReview.strengths.length > 0 && (
                          <div className="space-y-2">
                            <h3 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              نقاط قوت فعلی
                            </h3>
                            <ul className="space-y-1.5 text-xs leading-6 text-slate-700 dark:text-slate-300 list-disc pr-5">
                              {activeReview.strengths.map((s) => (
                                <li key={s}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {activeReview.styleIssues.length > 0 && (
                          <div className="space-y-2.5">
                            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              ایرادات استایل، UX و کدنویسی
                            </h3>
                            <div className="space-y-2.5">
                              {activeReview.styleIssues.map((iss, idx) => {
                                const meta = SEVERITY_LABEL[iss.severity] || SEVERITY_LABEL.medium;
                                return (
                                  <div
                                    key={`${iss.area}-${idx}`}
                                    className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/70 dark:bg-white/[0.03] p-3.5 space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                                        {iss.area}
                                      </span>
                                      <span className={`font-medium ${meta.className}`}>
                                        اولویت {meta.label}
                                      </span>
                                    </div>
                                    <p className="text-xs leading-6 text-slate-700 dark:text-slate-300">
                                      {iss.problem}
                                    </p>
                                    <p className="text-xs leading-6 text-amber-700 dark:text-amber-400">
                                      پیشنهاد: {iss.suggestion}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {activeReview.modernizationIdeas.length > 0 && (
                          <div className="space-y-2">
                            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              ایده‌های مدرن‌سازی ظاهر
                            </h3>
                            <ul className="space-y-1.5 text-xs leading-6 text-slate-700 dark:text-slate-300 list-disc pr-5">
                              {activeReview.modernizationIdeas.map((idea) => (
                                <li key={idea}>{idea}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {resultTab === 'prompt' && (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            پرامپت حرفه‌ای آماده کپی برای ابزار کدنویسی خودت
                          </span>
                          <CopyButton text={activeReview.prompt} label="کپی پرامپت" variant="primary" />
                        </div>
                        <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-xs leading-7 overflow-x-auto whitespace-pre-wrap font-sans border border-slate-800">
                          {activeReview.prompt}
                        </pre>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-[rgba(244,244,245,0.08)]">
                          <code dir="ltr" className="text-xs font-mono text-slate-700 dark:text-slate-300">
                            {activeReview.commitMessage}
                          </code>
                          <CopyButton text={activeReview.commitMessage} label="کپی پیام کامیت" />
                        </div>
                      </div>
                    )}

                    {resultTab === 'code' && activeReview.updatedCode && (
                      <div className="space-y-4">
                        <div className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/70 dark:bg-white/[0.03] p-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 text-xs">
                            <span className="text-slate-500 dark:text-slate-400 shrink-0">
                              فقط این فایل را جایگزین کنید:
                            </span>
                            <code
                              dir="ltr"
                              className="font-mono font-semibold text-amber-700 dark:text-amber-400 truncate"
                            >
                              {selectedPath}
                            </code>
                            {activeDiff && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono shrink-0" dir="ltr">
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  +{activeDiff.stats.added}
                                </span>
                                <span className="text-red-600 dark:text-red-400">
                                  -{activeDiff.stats.removed}
                                </span>
                              </span>
                            )}
                          </div>
                          <CopyButton text={selectedPath} label="کپی مسیر فایل" />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#121214] p-1">
                            {(
                              [
                                { id: 'diff', label: 'تغییرات (Diff)' },
                                { id: 'side', label: 'مقایسه کنار هم' },
                                { id: 'full', label: 'کد کامل جدید' },
                              ] as Array<{ id: CodeViewMode; label: string }>
                            ).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setCodeViewMode(m.id)}
                                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                                  codeViewMode === m.id
                                    ? 'bg-white dark:bg-white/[0.06] text-slate-900 dark:text-slate-50 shadow-sm'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={handleDownloadUpdatedFile}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>دانلود فقط همین فایل</span>
                            </button>
                            <CopyButton
                              text={activeReview.updatedCode}
                              label="کپی کد جدید"
                              variant="primary"
                            />
                          </div>
                        </div>

                        {codeViewMode === 'diff' ? (
                          activeDiff ? (
                            activeDiff.compact.length === 0 ? (
                              <div className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                                هیچ تفاوت خطی بین کد فعلی و پیش‌نویس جدید دیده نشد.
                              </div>
                            ) : (
                              <div
                                dir="ltr"
                                className="max-h-[520px] overflow-auto rounded-lg bg-slate-950 border border-slate-800 font-mono text-[11px] leading-5"
                              >
                                {activeDiff.compact.map((entry, idx) => {
                                  if (entry.type === 'gap') {
                                    return (
                                      <div
                                        key={`gap-${idx}`}
                                        className="px-3 py-1 bg-slate-900/90 text-slate-500 text-center border-y border-slate-800/80"
                                      >
                                        ⋯ {entry.skipped} unchanged lines ⋯
                                      </div>
                                    );
                                  }
                                  const rowBg =
                                    entry.type === 'add'
                                      ? 'bg-emerald-950/55 text-emerald-200'
                                      : entry.type === 'remove'
                                      ? 'bg-red-950/55 text-red-200'
                                      : 'text-slate-300';
                                  const sign =
                                    entry.type === 'add' ? '+' : entry.type === 'remove' ? '-' : ' ';
                                  const signColor =
                                    entry.type === 'add'
                                      ? 'text-emerald-400'
                                      : entry.type === 'remove'
                                      ? 'text-red-400'
                                      : 'text-slate-600';
                                  return (
                                    <div key={`line-${idx}`} className={`flex px-2 whitespace-pre ${rowBg}`}>
                                      <span className="w-9 shrink-0 select-none text-right pr-2 text-slate-600">
                                        {entry.oldLine ?? ''}
                                      </span>
                                      <span className="w-9 shrink-0 select-none text-right pr-2 text-slate-600">
                                        {entry.newLine ?? ''}
                                      </span>
                                      <span className={`w-4 shrink-0 select-none ${signColor}`}>
                                        {sign}
                                      </span>
                                      <span className="pr-3">{entry.content}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            )
                          ) : (
                            <div className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                              در حال بارگذاری کد فعلی برای نمایش تغییرات...
                            </div>
                          )
                        ) : codeViewMode === 'side' ? (
                          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                            <div className="space-y-1.5 min-w-0">
                              <div className="text-[11px] font-medium text-slate-500">کد فعلی ریپازیتوری</div>
                              <pre
                                dir="ltr"
                                className="max-h-[480px] overflow-auto rounded-lg bg-slate-950 text-slate-300 p-3.5 text-[11px] leading-5 font-mono border border-slate-800"
                              >
                                {originalCode}
                              </pre>
                            </div>
                            <div className="space-y-1.5 min-w-0">
                              <div className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                پیش‌نویس کد جدید پیشنهادی
                              </div>
                              <pre
                                dir="ltr"
                                className="max-h-[480px] overflow-auto rounded-lg bg-slate-950 text-emerald-100 p-3.5 text-[11px] leading-5 font-mono border border-emerald-900/60"
                              >
                                {activeReview.updatedCode}
                              </pre>
                            </div>
                          </div>
                        ) : (
                          <pre
                            dir="ltr"
                            className="max-h-[520px] overflow-auto rounded-lg bg-slate-950 text-slate-100 p-4 text-[11px] leading-5 font-mono border border-slate-800"
                          >
                            {activeReview.updatedCode}
                          </pre>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-[rgba(244,244,245,0.08)]">
                          <code dir="ltr" className="text-xs font-mono text-slate-700 dark:text-slate-300">
                            {activeReview.commitMessage}
                          </code>
                          <CopyButton text={activeReview.commitMessage} label="کپی پیام کامیت" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
