'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  GitCommitHorizontal,
  Layers,
  Link2,
  Loader2,
  PlugZap,
  RefreshCw,
  Server,
  Shield,
  Sparkles,
  Unplug,
  Wrench,
} from 'lucide-react';
import type {
  AISettings,
  BackendAnalysis,
  BackendConnectionStatus,
  BackendPartKind,
  BackendScanSnapshot,
  PriorityLevel,
  ProjectData,
} from '@/types';
import { analyzeBackendApi, fetchBackendScanApi } from '@/lib/api';
import { CopyButton } from '@/components/CopyButton';

interface BackendConnectionsSectionProps {
  project: ProjectData;
  settings: AISettings;
  onSaveBackendAnalysis: (analysis: BackendAnalysis) => void;
  onToggleSectionDone: (sectionId: string) => void;
  onGoToRepo: () => void;
}

type StatusFilter = 'all' | BackendConnectionStatus;

const STATUS_META: Record<
  BackendConnectionStatus,
  {
    label: string;
    shortLabel: string;
    cardClass: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  connected: {
    label: 'متصل به بک‌اند',
    shortLabel: 'متصل',
    cardClass: 'border-emerald-500/35 bg-emerald-50/40 dark:bg-emerald-950/15',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
    dotClass: 'bg-emerald-500',
  },
  partial: {
    label: 'اتصال ناقص / ترکیبی',
    shortLabel: 'ناقص',
    cardClass: 'border-amber-500/35 bg-amber-50/40 dark:bg-amber-950/15',
    badgeClass:
      'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30',
    dotClass: 'bg-amber-500',
  },
  disconnected: {
    label: 'متصل نیست (نیازمند بک‌اند)',
    shortLabel: 'متصل نیست',
    cardClass: 'border-rose-500/35 bg-rose-50/40 dark:bg-rose-950/15',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30',
    dotClass: 'bg-rose-500',
  },
};

const OVERALL_STYLE: Record<BackendAnalysis['overallStatus'], string> = {
  full_backend:
    'border-emerald-500/35 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-200',
  hybrid:
    'border-amber-500/35 bg-amber-50/60 dark:bg-amber-950/20 text-amber-800 dark:text-amber-200',
  mostly_frontend:
    'border-rose-500/35 bg-rose-50/60 dark:bg-rose-950/20 text-rose-800 dark:text-rose-200',
};

const PRIORITY_META: Record<PriorityLevel, { label: string; className: string }> = {
  critical: { label: 'بحرانی', className: 'text-red-600 dark:text-red-400' },
  high: { label: 'بالا', className: 'text-amber-700 dark:text-amber-400' },
  medium: { label: 'متوسط', className: 'text-amber-600 dark:text-amber-500' },
  low: { label: 'کم', className: 'text-slate-500 dark:text-slate-400' },
};

const KIND_META: Record<BackendPartKind, { label: string; icon: typeof Server; tone: string }> = {
  api_route: {
    label: 'مسیر API',
    icon: PlugZap,
    tone: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
  },
  database: {
    label: 'دیتابیس / مدل',
    icon: Database,
    tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  },
  auth: {
    label: 'احراز هویت',
    icon: Shield,
    tone: 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border-purple-500/25',
  },
  middleware: {
    label: 'میان‌افزار',
    icon: Layers,
    tone: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
  },
  service: {
    label: 'سرویس سرور',
    icon: Server,
    tone: 'text-amber-600 dark:text-amber-500 bg-amber-500/10 border-amber-500/25',
  },
  storage: {
    label: 'ذخیره‌سازی',
    icon: Database,
    tone: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
  },
  config: {
    label: 'تنظیمات',
    icon: Wrench,
    tone: 'text-slate-600 dark:text-slate-400 bg-slate-500/10 border-slate-500/25',
  },
};

const METHOD_BADGE: Record<string, string> = {
  GET: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  POST: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  PUT: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  PATCH: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  DELETE: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
};

export function BackendConnectionsSection({
  project,
  settings,
  onSaveBackendAnalysis,
  onToggleSectionDone,
  onGoToRepo,
}: BackendConnectionsSectionProps) {
  const [scan, setScan] = useState<BackendScanSnapshot | null>(null);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [showInventory, setShowInventory] = useState(() => !project.review?.backendAnalysis);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() => {
    const first = project.review?.backendAnalysis?.sections?.[0]?.id;
    return first ? { [first]: true } : {};
  });

  const analysis = project.review?.backendAnalysis || null;
  const repoId = project.repoId;
  const latestCommit = project.repoMeta?.commits?.[0]?.hash || '';
  const isOutdated = Boolean(
    analysis && latestCommit && analysis.commitHash && analysis.commitHash !== latestCommit
  );

  const loadScan = useCallback(async () => {
    if (!repoId) return;
    setScanLoading(true);
    setScanError('');
    try {
      const res = await fetchBackendScanApi(repoId);
      setScan(res.scan);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'خطا در اسکن فایل‌های بک‌اند.');
    } finally {
      setScanLoading(false);
    }
  }, [repoId]);

  useEffect(() => {
    if (!repoId) {
      setScan(null);
      return;
    }
    void loadScan();
  }, [repoId, latestCommit, loadScan]);

  const handleRunAI = async () => {
    if (!repoId) {
      onGoToRepo();
      return;
    }
    setAiLoading(true);
    setAiError('');
    try {
      const res = await analyzeBackendApi({
        settings,
        projectName: project.name,
        ideas: project.ideas,
        ideaItems: project.ideaItems || [],
        roadmap: project.roadmap,
        repoId,
      });
      setScan(res.scan);
      onSaveBackendAnalysis(res.analysis);
      setShowInventory(false);
      if (res.analysis.sections?.[0]?.id) {
        setExpandedIds({ [res.analysis.sections[0].id]: true });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'خطا در تحلیل هوشمند بک‌اند.');
    } finally {
      setAiLoading(false);
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const sectionCounts = useMemo(() => {
    const list = analysis?.sections || [];
    return {
      total: list.length,
      connected: list.filter((s) => s.status === 'connected').length,
      partial: list.filter((s) => s.status === 'partial').length,
      disconnected: list.filter((s) => s.status === 'disconnected').length,
      done: list.filter((s) => s.done).length,
    };
  }, [analysis]);

  const filteredSections = useMemo(() => {
    const list = analysis?.sections || [];
    const order: Record<BackendConnectionStatus, number> = {
      disconnected: 0,
      partial: 1,
      connected: 2,
    };
    return list
      .filter((s) => (statusFilter === 'all' ? true : s.status === statusFilter))
      .sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        return order[a.status] - order[b.status];
      });
  }, [analysis, statusFilter]);

  const displayStack = scan?.stack?.length ? scan.stack : analysis?.stack || [];
  const displayEndpoints = scan?.endpoints || analysis?.detectedEndpoints || [];
  const displayParts = scan?.backendParts || analysis?.backendParts || [];

  if (!repoId) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-[rgba(244,244,245,0.1)] py-10 px-5 text-center space-y-3">
        <Server className="w-8 h-8 text-slate-400 mx-auto" />
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
          برای دیدن بخش‌های بک‌اند و اتصال صفحات سایت، ابتدا ریپازیتوری را کلون کن.
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-6">
          پس از کلون، تمام مسیرهای API، سرویس‌ها، دیتابیس و این‌که کدام بخش‌های سایت به بک‌اند وصل هستند به‌همراه راهنمای مرحله‌به‌مرحله و پرامپت کامل نمایش داده می‌شود.
        </p>
        <button
          type="button"
          onClick={onGoToRepo}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#121214] font-semibold text-xs font-medium cursor-pointer"
        >
          <span>رفتن به تب ریپازیتوری</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header card */}
      <section className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] p-4 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <h2 className="text-[14px] sm:text-base font-bold text-slate-900 dark:text-slate-100">
                بخش‌های بک‌اند و نقشه اتصال سایت
              </h2>
            </div>
            <p className="text-[12px] sm:text-xs text-slate-600 dark:text-slate-400 leading-6">
              همه فایل‌های بک‌اند، مسیرهای API و وضعیت اتصال هر بخش فرانت‌اند را واقعی اسکن می‌کند و برای هر قسمت، راهنمای مرحله‌به‌مرحله و پرامپت کامل ساخت و اتصال بک‌اند می‌دهد.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={scanLoading}
              onClick={() => void loadScan()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.1)] bg-white dark:bg-[#121214] hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-50 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
            >
              {scanLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>اسکن مجدد کد</span>
            </button>

            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void handleRunAI()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
            >
              {aiLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {aiLoading
                  ? 'در حال تحلیل و ساخت راهنما...'
                  : analysis
                  ? 'تحلیل مجدد و به‌روزرسانی پرامپت‌ها'
                  : 'تحلیل هوشمند + ساخت پرامپت و راهنما'}
              </span>
            </button>
          </div>
        </div>

        {displayStack.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1">فناوری‌ها:</span>
            {displayStack.map((tech) => (
              <span
                key={tech}
                dir="ltr"
                className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-[rgba(244,244,245,0.1)] text-[11px] font-mono text-slate-700 dark:text-slate-300"
              >
                {tech}
              </span>
            ))}
          </div>
        )}

        {/* Quick stats */}
        {scan && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <div className="rounded-lg border border-slate-200/80 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/70 dark:bg-white/[0.03] px-3 py-2">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">فایل‌های بک‌اند</div>
              <div className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {scan.stats.backendFileCount}
              </div>
            </div>
            <div className="rounded-lg border border-sky-500/25 bg-sky-50/60 dark:bg-sky-950/20 px-3 py-2">
              <div className="text-[11px] text-sky-700 dark:text-sky-300">مسیرهای API</div>
              <div className="text-lg font-bold tabular-nums text-sky-800 dark:text-sky-200">
                {scan.stats.endpointCount}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-50/60 dark:bg-emerald-950/20 px-3 py-2">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300">فرانت‌اند متصل</div>
              <div className="text-lg font-bold tabular-nums text-emerald-800 dark:text-emerald-200">
                {scan.stats.connectedFrontendCount}
              </div>
            </div>
            <div className="rounded-lg border border-rose-500/25 bg-rose-50/60 dark:bg-rose-950/20 px-3 py-2">
              <div className="text-[11px] text-rose-700 dark:text-rose-300">محلی / بدون اتصال</div>
              <div className="text-lg font-bold tabular-nums text-rose-800 dark:text-rose-200">
                {scan.stats.partialFrontendCount + scan.stats.disconnectedFrontendCount}
              </div>
            </div>
          </div>
        )}
      </section>

      {scanError && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {scanError}
        </div>
      )}

      {aiError && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {aiError}
        </div>
      )}

      {aiLoading && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-50/70 dark:bg-sky-950/25 px-4 py-3 flex items-center gap-2.5 text-xs text-sky-800 dark:text-sky-200">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>
            در حال بررسی کامل کد بک‌اند و فرانت‌اند، نگاشت اتصالات و تولید راهنمای مرحله‌به‌مرحله و پرامپت‌های آماده کپی...
          </span>
        </div>
      )}

      {!aiLoading && isOutdated && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-50/80 dark:bg-amber-950/25 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200 leading-6">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              این تحلیل برای کامیت قبلی ({analysis?.commitHash}) است و ریپازیتوری به کامیت{' '}
              <span dir="ltr" className="font-mono">{latestCommit}</span> به‌روز شده.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleRunAI()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-[#121214] text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>به‌روزرسانی تحلیل</span>
          </button>
        </div>
      )}

      {/* Real scanned backend inventory (always visible without needing AI) */}
      <section className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowInventory((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors cursor-pointer text-right"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ArrowLeftRight className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              لیست واقعی فایل‌های بک‌اند و اندپوینت‌ها (اسکن مستقیم کد)
            </span>
            <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/[0.06] text-[10px] font-bold tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
              {displayParts.length} فایل · {displayEndpoints.length} API
            </span>
          </div>
          {showInventory ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {showInventory && (
          <div className="px-4 pb-4 pt-2 border-t border-slate-200 dark:border-[rgba(244,244,245,0.08)] space-y-4">
            {scanLoading && !scan ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>در حال اسکن ساختار بک‌اند و اتصالات...</span>
              </div>
            ) : (
              <>
                {/* API endpoints */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    مسیرهای API شناسایی‌شده ({displayEndpoints.length})
                  </h3>
                  {displayEndpoints.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-rose-300 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/15 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                      هنوز هیچ مسیر API سمت سروری در این ریپازیتوری شناسایی نشده است.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                      {displayEndpoints.slice(0, 40).map((ep, idx) => {
                        const isUsed = ep.calledBy && ep.calledBy.length > 0;
                        return (
                          <div
                            key={`${ep.method}-${ep.path}-${idx}`}
                            className={`rounded-lg border p-2.5 space-y-1 ${
                              isUsed
                                ? 'border-emerald-500/25 bg-emerald-50/30 dark:bg-emerald-950/10'
                                : 'border-amber-500/25 bg-amber-50/30 dark:bg-amber-950/10'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold font-mono shrink-0 ${
                                  METHOD_BADGE[ep.method] ||
                                  'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30'
                                }`}
                              >
                                {ep.method}
                              </span>
                              <code
                                dir="ltr"
                                className="text-[11.5px] font-mono text-slate-900 dark:text-slate-100 truncate"
                              >
                                {ep.path}
                              </code>
                            </div>
                            <div
                              dir="ltr"
                              className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate"
                            >
                              {ep.filePath}
                            </div>
                            <div className="text-[11px] flex items-center gap-1">
                              {isUsed ? (
                                <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                                  <Link2 className="w-3 h-3 shrink-0" />
                                  <span className="truncate">
                                    متصل به:{' '}
                                    <span dir="ltr" className="font-mono">
                                      {ep.calledBy
                                        .slice(0, 2)
                                        .map((f) => f.split('/').pop())
                                        .join(', ')}
                                      {ep.calledBy.length > 2
                                        ? ` (+${ep.calledBy.length - 2})`
                                        : ''}
                                    </span>
                                  </span>
                                </span>
                              ) : (
                                <span className="text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                                  <Unplug className="w-3 h-3 shrink-0" />
                                  <span>در اسکن مستقیم فرانت‌اند فراخوانی دیده نشد</span>
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Non-route backend files */}
                {displayParts.some((p) => p.kind !== 'api_route') && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      سایر بخش‌های بک‌اند (دیتابیس، سرویس، احراز هویت و میان‌افزار)
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {displayParts
                        .filter((p) => p.kind !== 'api_route')
                        .slice(0, 35)
                        .map((part) => {
                          const meta = KIND_META[part.kind] || KIND_META.service;
                          const Icon = meta.icon;
                          return (
                            <span
                              key={part.id}
                              title={part.summary}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] ${meta.tone}`}
                            >
                              <Icon className="w-3 h-3 shrink-0" />
                              <span className="font-medium">{meta.label}:</span>
                              <code dir="ltr" className="font-mono">
                                {part.filePath}
                              </code>
                            </span>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Frontend connection quick list */}
                {scan && scan.frontendFiles.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      وضعیت اتصال صفحات و کامپوننت‌های فرانت‌اند
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-60 overflow-y-auto pl-1">
                      {scan.frontendFiles.slice(0, 60).map((ff) => {
                        const st = STATUS_META[ff.status];
                        return (
                          <div
                            key={ff.filePath}
                            className={`rounded-lg border px-2.5 py-1.5 space-y-0.5 ${st.cardClass}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <code
                                dir="ltr"
                                className="text-[11px] font-mono text-slate-800 dark:text-slate-100 truncate"
                                title={ff.filePath}
                              >
                                {ff.filePath.split('/').pop()}
                              </code>
                              <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold shrink-0 ${st.badgeClass}`}>
                                {st.shortLabel}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-600 dark:text-slate-400 truncate">
                              {ff.calledEndpoints.length > 0 ? (
                                <span dir="ltr" className="font-mono">
                                  {ff.calledEndpoints.slice(0, 2).join(', ')}
                                  {ff.calledEndpoints.length > 2 ? ' ...' : ''}
                                </span>
                              ) : ff.usesExternalBackend ? (
                                'SDK دیتابیس/بک‌اند خارجی'
                              ) : ff.usesLocalStorage ? (
                                'فقط localStorage / ذخیره محلی'
                              ) : (
                                'بدون فراخوانی مستقیم API'
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* AI detailed analysis & step-by-step prompts */}
      {analysis ? (
        <div className="space-y-4">
          {/* Overall verdict */}
          <section className="rounded-xl border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-[#18181b] p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                    OVERALL_STYLE[analysis.overallStatus]
                  }`}
                >
                  {analysis.overallStatusLabel}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {new Date(analysis.analyzedAt).toLocaleDateString('fa-IR')}
                  {analysis.commitHash ? ` · ${analysis.commitHash}` : ''}
                </span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                {sectionCounts.done} از {sectionCounts.total} بخش انجام/تأیید شده
              </div>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-200 leading-7">
              {analysis.summary}
            </p>

            {analysis.recommendedNextSteps.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-slate-50/70 dark:bg-white/[0.03] p-3 space-y-1.5">
                <h3 className="text-xs font-semibold text-amber-700 dark:text-amber-500">
                  اولویت‌های پیشنهادی برای تکمیل و اتصال بک‌اند:
                </h3>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 leading-6">
                  {analysis.recommendedNextSteps.map((step, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-amber-500 font-bold tabular-nums">{i + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Filter bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-[14px] sm:text-base font-semibold text-slate-900 dark:text-slate-100">
              وضعیت اتصال تک‌تک بخش‌های سایت + آموزش مرحله‌به‌مرحله و پرامپت‌ها
            </h3>
            <div className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#121214] border border-slate-200/70 dark:border-[rgba(244,244,245,0.08)] w-full sm:w-auto">
              {(
                [
                  { id: 'all', label: `همه (${sectionCounts.total})` },
                  { id: 'disconnected', label: `بی‌اتصال (${sectionCounts.disconnected})` },
                  { id: 'partial', label: `ناقص (${sectionCounts.partial})` },
                  { id: 'connected', label: `متصل (${sectionCounts.connected})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-1.5 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-medium cursor-pointer whitespace-nowrap tabular-nums text-center transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-white/[0.06] text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Section cards */}
          <div className="space-y-3">
            {filteredSections.map((sec) => {
              const st = STATUS_META[sec.status];
              const pri = PRIORITY_META[sec.priority] || PRIORITY_META.medium;
              const isExpanded = Boolean(expandedIds[sec.id]);

              return (
                <article
                  key={sec.id}
                  className={`rounded-xl border transition-colors ${
                    sec.done
                      ? 'border-emerald-500/30 bg-emerald-50/35 dark:bg-emerald-950/10'
                      : st.cardClass
                  }`}
                >
                  <div className="flex items-start gap-3 p-4">
                    <button
                      type="button"
                      onClick={() => onToggleSectionDone(sec.id)}
                      aria-label={sec.done ? 'بازگشایی بخش' : 'تأیید انجام/اتصال این بخش'}
                      className={`mt-0.5 w-6 h-6 rounded-md flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                        sec.done
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#121214] hover:border-sky-500 text-transparent'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </button>

                    <div
                      className="flex-1 min-w-0 cursor-pointer space-y-1.5"
                      onClick={() => toggleExpand(sec.id)}
                    >
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${st.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                          {st.label}
                        </span>
                        <span className={`font-semibold text-[11px] ${pri.className}`}>
                          اولویت {pri.label}
                        </span>
                        {sec.endpoints.length > 0 && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            · {sec.endpoints.length} اندپوینت
                          </span>
                        )}
                      </div>

                      <h4
                        className={`text-sm font-bold leading-6 ${
                          sec.done
                            ? 'line-through text-slate-500 dark:text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {sec.name}
                      </h4>

                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-6">
                        {sec.connectionSummary}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {sec.prompt && (
                        <CopyButton
                          text={sec.prompt}
                          label="پرامپت"
                          variant="primary"
                          className="hidden sm:inline-flex"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => toggleExpand(sec.id)}
                        aria-label={isExpanded ? 'بستن جزئیات' : 'باز کردن جزئیات'}
                        className="p-2 rounded-lg text-slate-500 hover:bg-white/70 dark:hover:bg-white/[0.05] cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-3 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.06)] space-y-4 bg-white/60 dark:bg-[#0B0F19]/40 rounded-b-xl">
                      {/* Connected files & endpoints map */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-white/[0.03] p-3 space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                            فایل‌های فرانت‌اند این بخش
                          </div>
                          {sec.frontendFiles.length > 0 ? (
                            <ul dir="ltr" className="space-y-1 text-[11px] font-mono text-slate-800 dark:text-slate-200">
                              {sec.frontendFiles.map((f, i) => (
                                <li key={i} className="truncate">{f}</li>
                              ))}
                            </ul>
                          ) : (
                            <div className="text-xs text-slate-400">مشخص نشده</div>
                          )}
                        </div>

                        <div className="rounded-lg border border-slate-200 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-white/[0.03] p-3 space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                            بک‌اند و مسیرهای API متصل
                          </div>
                          {sec.backendFiles.length > 0 || sec.endpoints.length > 0 ? (
                            <div dir="ltr" className="space-y-1 text-[11px] font-mono">
                              {sec.endpoints.map((ep, i) => (
                                <div key={`ep-${i}`} className="text-sky-700 dark:text-sky-300 truncate">
                                  {ep}
                                </div>
                              ))}
                              {sec.backendFiles.map((f, i) => (
                                <div key={`bf-${i}`} className="text-emerald-700 dark:text-emerald-300 truncate">
                                  {f}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-xs text-rose-600 dark:text-rose-400">
                              هنوز فایل بک‌اند یا APIی به این بخش وصل نیست.
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Missing / improvement note */}
                      {sec.missingBackend && (
                        <div className="rounded-lg border border-slate-200/80 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-white/[0.03] px-3 py-2.5 text-xs text-slate-700 dark:text-slate-300 leading-6">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {sec.status === 'connected'
                              ? 'پیشنهاد تکمیل و مقاوم‌سازی: '
                              : 'کمبود بک‌اند این بخش: '}
                          </span>
                          {sec.missingBackend}
                        </div>
                      )}

                      {/* Step-by-step backend build & connect guide */}
                      {sec.steps.length > 0 && (
                        <div className="space-y-2">
                          <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                            <span>
                              {sec.status === 'connected'
                                ? 'راهنمای مرحله‌به‌مرحله اتصال فعلی و توسعه آن'
                                : 'آموزش مرحله‌به‌مرحله ساخت بک‌اند و اتصال این بخش'}
                            </span>
                          </h5>
                          <ol className="space-y-2">
                            {sec.steps.map((step, sIdx) => (
                              <li
                                key={sIdx}
                                className="flex items-start gap-2.5 rounded-lg border border-slate-200/80 dark:border-[rgba(244,244,245,0.08)] bg-white dark:bg-white/[0.03] p-3"
                              >
                                <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                                  {sIdx + 1}
                                </span>
                                <div className="space-y-1 min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {step.title}
                                  </div>
                                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-6">
                                    {step.detail}
                                  </p>
                                  {step.filePath && (
                                    <code
                                      dir="ltr"
                                      className="inline-block px-2 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] text-[10.5px] font-mono text-slate-700 dark:text-slate-300"
                                    >
                                      {step.filePath}
                                    </code>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {/* Complete copy-ready prompt */}
                      {sec.prompt && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {sec.status === 'connected'
                                ? 'پرامپت کامل اتصال و توسعه این بخش'
                                : 'پرامپت کامل ساخت بک‌اند و اتصال به فرانت‌اند'}
                            </span>
                            <CopyButton
                              text={sec.prompt}
                              label="کپی پرامپت کامل"
                              variant="primary"
                            />
                          </div>
                          <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 text-xs leading-6 overflow-x-auto whitespace-pre-wrap font-sans border border-slate-800">
                            {sec.prompt}
                          </pre>
                        </div>
                      )}

                      {/* Commit message */}
                      {sec.commitMessage && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-[rgba(244,244,245,0.06)]">
                          <div className="flex items-center gap-2 min-w-0">
                            <GitCommitHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
                            <code
                              dir="ltr"
                              className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate"
                            >
                              {sec.commitMessage}
                            </code>
                          </div>
                          <CopyButton text={sec.commitMessage} label="کپی متن کامیت" />
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-sky-400/50 dark:border-sky-800/70 bg-sky-50/40 dark:bg-sky-950/15 py-8 px-5 text-center space-y-2.5">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            برای دریافت آموزش مرحله‌به‌مرحله و پرامپت‌های کامل اتصال هر بخش به بک‌اند، تحلیل هوشمند را اجرا کن.
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-6 max-w-xl mx-auto">
            لیست واقعی فایل‌های بک‌اند و اندپوینت‌ها در بالا نمایش داده شده است. با زدن دکمه زیر، هوش مصنوعی هر بخش سایت را بررسی می‌کند، می‌گوید کدام قسمت وصل است و کدام نه، و برای هر کدام قدم‌به‌قدم توضیح می‌دهد چطور بک‌اندش را بسازی و وصلش کنی.
          </p>
          <button
            type="button"
            disabled={aiLoading}
            onClick={() => void handleRunAI()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
          >
            {aiLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>تحلیل هوشمند + ساخت پرامپت و راهنمای مرحله‌به‌مرحله</span>
          </button>
        </div>
      )}
    </div>
  );
}
