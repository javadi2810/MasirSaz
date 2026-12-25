'use client';

import { ArrowLeft, CheckCircle2, Compass, MessageSquare } from 'lucide-react';
import type { ProjectData, RoadmapPhase, StageItem } from '@/types';
import { CopyButton } from '@/components/CopyButton';

interface RoadmapProgressBannerProps {
  project: ProjectData;
  doneCount: number;
  totalCount: number;
  percent: number;
  phaseCount: number;
  onOpenRefine: (phase: RoadmapPhase, stage: StageItem) => void;
  onScrollToStage?: (stageId: string) => void;
}

export function RoadmapProgressBanner({
  project,
  doneCount,
  totalCount,
  percent,
  phaseCount,
  onOpenRefine,
  onScrollToStage,
}: RoadmapProgressBannerProps) {
  const remaining = Math.max(0, totalCount - doneCount);
  const nextEntry = (project.roadmap.phases || [])
    .flatMap((phase) =>
      (phase.stages || []).map((stage) => ({
        phase,
        stage,
      }))
    )
    .find((item) => !item.stage.done);

  return (
    <div className="rounded-[20px] border border-emerald-500/25 dark:border-[#00d294]/25 bg-gradient-to-l from-emerald-50/80 via-white to-white dark:from-[#00d294]/[0.07] dark:via-[#18181b] dark:to-[#18181b] p-4 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-emerald-700 dark:text-[#00d294]">
            <Compass className="w-4 h-4 shrink-0" />
            <span>الان کجای کاریم؟</span>
          </div>
          <h1 className="text-lg sm:text-2xl font-bold text-zinc-950 dark:text-[#f4f4f5] tracking-tight leading-snug truncate">
            نقشه راه {project.name}
          </h1>
          <p className="text-xs text-zinc-600 dark:text-[#a1a1aa] leading-6">
            {totalCount === 0
              ? 'هدف اصلی وب‌سایتت را پایین بنویس یا با هوش مصنوعی تکمیل کن تا کل مسیر گام‌به‌گام ساخته شود.'
              : remaining === 0
              ? 'تمام مراحل نقشه راه انجام شده است! می‌توانی ایده‌های جدید اضافه کنی یا بازنگری نهایی بگیری.'
              : `${doneCount} مرحله از ${totalCount} مرحله در ${phaseCount} فاز انجام شده و ${remaining} مرحله باقی مانده است.`}
          </p>
        </div>

        <div className="flex items-center sm:flex-col sm:items-end justify-between gap-2 shrink-0">
          <div className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-[#00d294] leading-none">
            {percent}%
          </div>
          <span className="text-[11px] text-zinc-500 dark:text-[#a1a1aa] tabular-nums">
            پیشرفت کلی پروژه
          </span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="space-y-1.5">
        <div className="h-3 w-full rounded-full bg-zinc-200/80 dark:bg-white/[0.06] overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-600 dark:bg-[#00d294] transition-all duration-500"
            style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
          />
        </div>
        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
          <div className="rounded-xl bg-white/70 dark:bg-[#09090b]/60 border border-zinc-200/70 dark:border-white/[0.06] py-2 px-2">
            <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-[#00d294]">
              {doneCount}
            </div>
            <div className="text-[10.5px] text-zinc-500 dark:text-[#a1a1aa]">انجام‌شده</div>
          </div>
          <div className="rounded-xl bg-white/70 dark:bg-[#09090b]/60 border border-zinc-200/70 dark:border-white/[0.06] py-2 px-2">
            <div className="text-sm font-bold font-mono tabular-nums text-zinc-900 dark:text-[#f4f4f5]">
              {remaining}
            </div>
            <div className="text-[10.5px] text-zinc-500 dark:text-[#a1a1aa]">باقی‌مانده</div>
          </div>
          <div className="rounded-xl bg-white/70 dark:bg-[#09090b]/60 border border-zinc-200/70 dark:border-white/[0.06] py-2 px-2">
            <div className="text-sm font-bold font-mono tabular-nums text-zinc-900 dark:text-[#f4f4f5]">
              {phaseCount}
            </div>
            <div className="text-[10.5px] text-zinc-500 dark:text-[#a1a1aa]">فاز مسیر</div>
          </div>
        </div>
      </div>

      {/* Exact next step */}
      {nextEntry ? (
        <div className="rounded-xl border border-emerald-500/30 dark:border-[#00d294]/30 bg-white dark:bg-[#09090b]/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] font-semibold text-emerald-700 dark:text-[#00d294]">
              قدم بعدی همین الان · {nextEntry.phase.title}
            </div>
            <div className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-[#f4f4f5] leading-6 truncate">
              {nextEntry.stage.title}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {nextEntry.stage.prompt && (
              <CopyButton text={nextEntry.stage.prompt} label="کپی پرامپت" variant="primary" />
            )}
            <button
              type="button"
              onClick={() => onOpenRefine(nextEntry.phase, nextEntry.stage)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/[0.1] text-xs text-zinc-700 dark:text-[#f4f4f5] hover:border-[#00d294]/60 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>گفتگو</span>
            </button>
            {onScrollToStage && (
              <button
                type="button"
                onClick={() => onScrollToStage(nextEntry.stage.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-emerald-700 dark:text-[#00d294] hover:bg-emerald-500/10 cursor-pointer"
              >
                <span>رفتن</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : totalCount > 0 ? (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/25 px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>تمام مراحل این نقشه راه تکمیل شده‌اند.</span>
        </div>
      ) : null}
    </div>
  );
}
