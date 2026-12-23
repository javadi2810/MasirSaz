interface IdeaInput {
  id?: string;
  number?: number;
  title?: string;
  description?: string;
  priority?: string;
  status?: string;
  autoNote?: string;
}

interface StageInput {
  id?: string;
  title?: string;
  description?: string;
  priority?: string;
  done?: boolean;
  targetFiles?: string[];
  acceptanceCriteria?: string[];
  commitMessage?: string;
  relatedIdeaNumbers?: number[];
  autoNote?: string;
}

interface PhaseInput {
  title?: string;
  description?: string;
  stages?: StageInput[];
}

interface IssueInput {
  id?: string;
  title?: string;
  severity?: string;
  category?: string;
  status?: string;
  whyProblem?: string;
  solution?: string;
  targetFiles?: string[];
  resolvedNote?: string;
}

interface CritiqueInput {
  overview?: string;
  strengths?: string[];
  weaknesses?: string[];
  architectureNotes?: string;
  nextPriority?: string;
  commitHash?: string;
}

interface AuditInput {
  verdictLabel?: string;
  overallScore?: number;
  summary?: string;
  monetizationNotes?: string;
  missingItems?: Array<{ title?: string; priority?: string; whyNeeded?: string }>;
  weaknesses?: Array<{ area?: string; problem?: string; fix?: string }>;
  scores?: Array<{ label?: string; score?: number; reason?: string }>;
}

interface SyncReportInput {
  summary?: string;
  commitHash?: string;
  checkedAt?: string;
}

export function formatFullIdeasContext(ideaItems: unknown): string {
  if (!Array.isArray(ideaItems) || ideaItems.length === 0) {
    return 'هنوز ایده ساختاریافته‌ای ثبت نشده است.';
  }
  return (ideaItems as IdeaInput[])
    .slice(0, 100)
    .map((item, idx) => {
      const num =
        typeof item.number === 'number' && Number.isInteger(item.number) && item.number > 0
          ? item.number
          : idx + 1;
      const statusLabel =
        item.status === 'done'
          ? 'انجام‌شده'
          : item.status === 'planned'
          ? 'در نقشه راه'
          : 'ایده';
      const desc = String(item.description || '').trim();
      const note = String(item.autoNote || '').trim();
      return [
        `- ایده #${num} [${statusLabel}] (${item.priority || 'medium'}) **${String(item.title || '').trim()}**`,
        desc ? `  توضیحات: ${desc.slice(0, 1200)}` : '',
        note ? `  یادداشت بررسی خودکار: ${note.slice(0, 400)}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');
}

export function formatFullRoadmapContext(roadmap: unknown): string {
  if (!roadmap || typeof roadmap !== 'object') {
    return 'هنوز نقشه راهی ساخته نشده است.';
  }
  const r = roadmap as {
    summary?: string;
    visionNotes?: string;
    updatedAt?: string;
    phases?: PhaseInput[];
  };
  if (!Array.isArray(r.phases) || r.phases.length === 0) {
    return 'هنوز نقشه راهی ساخته نشده است.';
  }

  const parts: string[] = [];
  if (r.summary) parts.push(`خلاصه نقشه راه: ${String(r.summary).slice(0, 2000)}`);
  if (r.visionNotes) parts.push(`استراتژی و چشم‌انداز: ${String(r.visionNotes).slice(0, 1500)}`);

  for (const phase of r.phases.slice(0, 12)) {
    const lines: string[] = [];
    lines.push(`\n### ${String(phase.title || 'فاز')}`);
    if (phase.description) lines.push(String(phase.description).slice(0, 500));
    for (const st of (phase.stages || []).slice(0, 30)) {
      const check = st.done ? '[x]' : '[ ]';
      const linked =
        Array.isArray(st.relatedIdeaNumbers) && st.relatedIdeaNumbers.length > 0
          ? ` (ایده‌های مرتبط: ${st.relatedIdeaNumbers.map((n) => `#${n}`).join(', ')})`
          : '';
      lines.push(`- ${check} (${st.priority || 'medium'}) **${String(st.title || '')}**${linked}`);
      if (st.description) lines.push(`  توضیح: ${String(st.description).slice(0, 600)}`);
      if (Array.isArray(st.targetFiles) && st.targetFiles.length > 0) {
        lines.push(`  فایل‌ها: ${st.targetFiles.join(', ')}`);
      }
      if (Array.isArray(st.acceptanceCriteria) && st.acceptanceCriteria.length > 0) {
        lines.push(`  معیار تکمیل: ${st.acceptanceCriteria.join(' | ').slice(0, 400)}`);
      }
      if (st.commitMessage) lines.push(`  کامیت: ${st.commitMessage}`);
    }
    parts.push(lines.join('\n'));
  }

  return parts.join('\n').slice(0, 32_000);
}

interface MonetizationInput {
  verdictLabel?: string;
  score?: number;
  summary?: string;
  blockers?: string[];
  ideaEvaluations?: Array<{ ideaTitle?: string; riskLevel?: string; verdict?: string; reason?: string }>;
  actionPlan?: Array<{ step?: string; priority?: string; done?: boolean; autoNote?: string }>;
}

interface DesignReviewSummaryInput {
  filePath?: string;
  mode?: string;
  score?: number;
  summary?: string;
  updatedCode?: string;
  styleIssues?: Array<{ area?: string; severity?: string; problem?: string }>;
}

export function formatMonetizationContext(monetization: unknown): string {
  if (!monetization || typeof monetization !== 'object') {
    return 'هنوز تحلیل درآمدزایی برای این پروژه اجرا نشده است.';
  }
  const m = monetization as MonetizationInput;
  const parts: string[] = [];
  if (m.verdictLabel || typeof m.score === 'number') {
    parts.push(`ارزیابی پول‌سازی: ${m.verdictLabel || ''} (${m.score ?? '?'}/5)`);
  }
  if (m.summary) parts.push(`خلاصه درآمدزایی: ${String(m.summary).slice(0, 1200)}`);
  if (Array.isArray(m.blockers) && m.blockers.length > 0) {
    parts.push(`موانع درآمدزایی: ${m.blockers.slice(0, 8).join(' | ').slice(0, 1200)}`);
  }
  if (Array.isArray(m.ideaEvaluations) && m.ideaEvaluations.length > 0) {
    const evals = m.ideaEvaluations
      .slice(0, 10)
      .map(
        (ev) =>
          `- ایده «${ev.ideaTitle || ''}» [${ev.riskLevel || 'medium'}]: ${ev.verdict || ''} — ${String(ev.reason || '').slice(0, 220)}`
      )
      .join('\n');
    parts.push(`ریسک‌سنجی ایده‌ها:\n${evals}`);
  }
  if (Array.isArray(m.actionPlan) && m.actionPlan.length > 0) {
    const steps = m.actionPlan
      .slice(0, 12)
      .map((st) => `- [${st.done ? 'x' : ' '}] (${st.priority || 'medium'}) ${st.step || ''}`)
      .join('\n');
    parts.push(`نقشه راه درآمدزایی:\n${steps}`);
  }
  return parts.length > 0 ? parts.join('\n') : 'هنوز تحلیل درآمدزایی کاملی ثبت نشده است.';
}

export function formatDesignReviewsContext(designReviews: unknown): string {
  if (!designReviews || typeof designReviews !== 'object') {
    return 'هنوز نقد یا بازطراحی اختصاصی روی کامپوننتی ثبت نشده است.';
  }
  const entries = Object.values(designReviews as Record<string, DesignReviewSummaryInput>).filter(
    (item) => item && typeof item === 'object' && item.filePath
  );
  if (entries.length === 0) {
    return 'هنوز نقد یا بازطراحی اختصاصی روی کامپوننتی ثبت نشده است.';
  }
  return entries
    .slice(0, 20)
    .map((item) => {
      const draftTag = item.updatedCode ? ' [دارای پیش‌نویس ویرایش‌شده]' : '';
      const issuesCount = Array.isArray(item.styleIssues) ? item.styleIssues.length : 0;
      return `- ${item.filePath} (امتیاز ${item.score ?? '?'}/5، ${issuesCount} نکته استایل/کد)${draftTag}: ${String(item.summary || '').slice(0, 240)}`;
    })
    .join('\n');
}

export function formatFullReviewContext(review: unknown): string {
  if (!review || typeof review !== 'object') {
    return 'هنوز نقد و بررسی کاملی اجرا نشده است.';
  }
  const rv = review as {
    critique?: CritiqueInput | null;
    issues?: IssueInput[];
    audit?: AuditInput | null;
    monetization?: MonetizationInput | null;
  };
  const sections: string[] = [];

  if (rv.critique) {
    const c = rv.critique;
    sections.push(
      [
        `نقد کلی${c.commitHash ? ` (کامیت ${c.commitHash})` : ''}: ${String(c.overview || '').slice(0, 2000)}`,
        Array.isArray(c.strengths) && c.strengths.length > 0
          ? `نقاط قوت: ${c.strengths.join(' | ').slice(0, 1200)}`
          : '',
        Array.isArray(c.weaknesses) && c.weaknesses.length > 0
          ? `نقاط ضعف: ${c.weaknesses.join(' | ').slice(0, 1500)}`
          : '',
        c.architectureNotes ? `معماری: ${String(c.architectureNotes).slice(0, 1000)}` : '',
        c.nextPriority ? `اولویت بعدی: ${String(c.nextPriority).slice(0, 500)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
  }

  if (Array.isArray(rv.issues) && rv.issues.length > 0) {
    const issueLines = rv.issues.slice(0, 80).map((iss) => {
      const status = iss.status === 'resolved' ? 'حل‌شده' : 'باز';
      const files =
        Array.isArray(iss.targetFiles) && iss.targetFiles.length > 0
          ? ` | فایل‌ها: ${iss.targetFiles.join(', ')}`
          : '';
      return [
        `- [${status}] (${iss.severity || 'medium'} / ${iss.category || 'عمومی'}) **${String(iss.title || '')}**${files}`,
        iss.whyProblem ? `  علت: ${String(iss.whyProblem).slice(0, 450)}` : '',
        iss.solution ? `  راه‌حل: ${String(iss.solution).slice(0, 450)}` : '',
        iss.resolvedNote ? `  یادداشت رفع: ${String(iss.resolvedNote).slice(0, 250)}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    });
    sections.push(`لیست کامل ایرادات (${rv.issues.length}):\n${issueLines.join('\n')}`);
  }

  if (rv.audit) {
    const a = rv.audit;
    const scoreLines = Array.isArray(a.scores)
      ? a.scores.map((s) => `${s.label}: ${s.score}/5 (${String(s.reason || '').slice(0, 180)})`).join(' | ')
      : '';
    const missing = Array.isArray(a.missingItems)
      ? a.missingItems.map((m) => `(${m.priority}) ${m.title}: ${String(m.whyNeeded || '').slice(0, 200)}`).join('\n')
      : '';
    sections.push(
      [
        `ممیزی نهایی: ${a.verdictLabel || ''} — امتیاز ${a.overallScore ?? '?'}/5`,
        a.summary ? `جمع‌بندی: ${String(a.summary).slice(0, 1000)}` : '',
        scoreLines ? `امتیاز بخش‌ها: ${scoreLines}` : '',
        a.monetizationNotes ? `درآمدزایی: ${String(a.monetizationNotes).slice(0, 600)}` : '',
        missing ? `موارد جامانده:\n${missing.slice(0, 1500)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
  }

  if (rv.monetization) {
    sections.push(formatMonetizationContext(rv.monetization));
  }

  return sections.length > 0
    ? sections.join('\n\n').slice(0, 28_000)
    : 'هنوز نقد و بررسی کاملی اجرا نشده است.';
}

export function formatSyncReportContext(report: unknown): string {
  if (!report || typeof report !== 'object') return '';
  const r = report as SyncReportInput;
  if (!r.summary) return '';
  return `آخرین گزارش بررسی بعد از Pull${r.commitHash ? ` (${r.commitHash})` : ''}: ${String(r.summary).slice(0, 1000)}`;
}
