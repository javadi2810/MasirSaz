import type {
  AISuggestedIdea,
  ChatArtifact,
  GoalItem,
  IdeaCategory,
  IdeaItem,
  PriorityLevel,
  ProjectData,
  ProjectRoadmap,
} from '@/types';
import { getRoadmapStats, normalizeIdeaNumbers, resolveStageIdeas } from '@/lib/storage';

export const IDEA_CATEGORY_LABELS: Record<IdeaCategory, string> = {
  ui: 'رابط کاربری و طراحی',
  feature: 'امکانات و قابلیت',
  backend: 'بک‌اند و دیتابیس',
  seo: 'سئو و جذب کاربر',
  performance: 'سرعت و بهینه‌سازی',
  content: 'محتوا و کپی',
  security: 'امنیت و پایداری',
  monetization: 'درآمدزایی',
  other: 'سایر',
};

const SAFE_DOWNLOAD_EXT_RE = /^[a-z0-9._-]+$/i;

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeFilename(raw: string, fallback = 'export.txt'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\\/:*?"<>|\0]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^\.+/, '')
    .slice(0, 90);
  if (!cleaned || !SAFE_DOWNLOAD_EXT_RE.test(cleaned.replace(/[^\w.-]/g, '_'))) {
    return fallback;
  }
  return cleaned;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const safeName = sanitizeFilename(filename);
  const safeMime = /^[a-z0-9.+/-]+(?:;\s*charset=[a-z0-9-]+)?$/i.test(mimeType)
    ? mimeType
    : 'text/plain;charset=utf-8';
  const blob = new Blob([content], { type: safeMime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Renders an escaped Persian RTL HTML document inside a hidden iframe and opens
 * the browser's native print-to-PDF dialog (never uses window.open so iframe sandboxes work).
 */
export function printHtmlAsPdf(fullHtmlDocument: string): void {
  const existing = document.getElementById('masirsaz-pdf-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'masirsaz-pdf-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(fullHtmlDocument);
  doc.close();

  const trigger = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 2500);
    }
  };
  window.setTimeout(trigger, 280);
}

function buildPrintableShell(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: Vazirmatn, Tahoma, "Segoe UI", Arial, sans-serif;
    color: #0f172a;
    background: #ffffff;
    line-height: 1.75;
    font-size: 11.5px;
    direction: rtl;
  }
  h1, h2, h3, h4 { margin: 0 0 6px; color: #09090b; }
  .hero {
    border: 1px solid #d1fae5;
    background: #f0fdf4;
    border-radius: 14px;
    padding: 18px 20px;
    margin-bottom: 18px;
  }
  .brand { font-size: 11px; font-weight: 700; color: #059669; letter-spacing: 0.4px; margin-bottom: 6px; }
  .hero h1 { font-size: 20px; margin-bottom: 6px; }
  .meta { font-size: 10.5px; color: #475569; }
  .progress-wrap { margin-top: 12px; }
  .progress-bar { height: 10px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
  .progress-fill { height: 100%; background: #00b880; }
  .progress-row { display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; margin-bottom: 5px; }
  .section { margin-bottom: 18px; }
  .section-title {
    font-size: 14px;
    font-weight: 700;
    padding-bottom: 6px;
    border-bottom: 2px solid #10b981;
    margin-bottom: 10px;
  }
  .box {
    border: 1px solid #e2e8f0;
    border-radius: 10px;
    padding: 12px 14px;
    background: #f8fafc;
    margin-bottom: 10px;
    white-space: pre-wrap;
    break-inside: avoid;
  }
  .phase { margin-bottom: 16px; }
  .phase-header {
    background: #09090b;
    color: #f4f4f5;
    padding: 10px 14px;
    border-radius: 10px;
    margin-bottom: 8px;
    break-after: avoid;
  }
  .phase-header h3 { color: #00d294; font-size: 13px; margin: 0; }
  .phase-header p { margin: 4px 0 0; font-size: 10.5px; color: #d4d4d8; }
  .stage {
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    padding: 11px 13px;
    margin-bottom: 8px;
    break-inside: avoid;
  }
  .stage.done { background: #f0fdf4; border-color: #86efac; }
  .stage-top { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
  .badge {
    display: inline-block;
    font-size: 9.5px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1px solid #cbd5e1;
    background: #f1f5f9;
    color: #334155;
    margin-left: 4px;
  }
  .badge.green { background: #dcfce7; border-color: #86efac; color: #166534; }
  .prompt {
    direction: ltr;
    text-align: left;
    background: #0f172a;
    color: #f1f5f9;
    padding: 9px 11px;
    border-radius: 8px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
    line-height: 1.55;
    white-space: pre-wrap;
    margin-top: 6px;
  }
  .prompt.rtl { direction: rtl; text-align: right; font-family: Vazirmatn, Tahoma, Arial, sans-serif; font-size: 10.5px; }
  .commit {
    direction: ltr;
    text-align: left;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10px;
    color: #065f46;
    margin-top: 6px;
  }
  .footer {
    text-align: center;
    font-size: 9.5px;
    color: #64748b;
    border-top: 1px solid #e2e8f0;
    padding-top: 8px;
    margin-top: 18px;
  }
</style>
</head>
<body>
${bodyHtml}
<div class="footer">تولید شده با مسیرساز (masirSaz) · تاریخ: ${escapeHtml(new Date().toLocaleDateString('fa-IR'))}</div>
</body>
</html>`;
}

export function exportRoadmapPdf(project: ProjectData): void {
  const stats = getRoadmapStats(project.roadmap);
  const ideaItems = normalizeIdeaNumbers(project.ideaItems || []);
  const goals = Array.isArray(project.goals) ? project.goals : [];
  const nextStage = (project.roadmap.phases || [])
    .flatMap((ph) => (ph.stages || []).map((st) => ({ phase: ph.title, stage: st })))
    .find((x) => !x.stage.done);

  const goalsHtml =
    goals.length > 0
      ? `<div class="section">
          <div class="section-title">اهداف کلیدی</div>
          ${goals
            .map(
              (g, i) => `<div class="box"><strong>${g.done ? '✓ ' : ''}${i + 1}. ${escapeHtml(g.title)}</strong>${
                g.description ? `<div>${escapeHtml(g.description)}</div>` : ''
              }</div>`
            )
            .join('')}
        </div>`
      : '';

  const phasesHtml = (project.roadmap.phases || [])
    .map((phase) => {
      const doneInPhase = (phase.stages || []).filter((s) => s.done).length;
      const stagesHtml = (phase.stages || [])
        .map((st) => {
          const linked = resolveStageIdeas(st, ideaItems);
          const criteria = (st.acceptanceCriteria || [])
            .map((c) => `<li>${escapeHtml(c)}</li>`)
            .join('');
          const isRtlPrompt = /[\u0600-\u06FF]/.test(st.prompt || '');
          return `<div class="stage ${st.done ? 'done' : ''}">
            <div class="stage-top">
              <strong>${st.done ? '☑ ' : '☐ '}${escapeHtml(st.title)}</strong>
              <span>
                ${st.done ? '<span class="badge green">انجام‌شده</span>' : '<span class="badge">باقی‌مانده</span>'}
                ${st.priority ? `<span class="badge">${escapeHtml(st.priority)}</span>` : ''}
              </span>
            </div>
            ${st.description ? `<p style="margin:6px 0 4px;">${escapeHtml(st.description)}</p>` : ''}
            ${
              linked.length > 0
                ? `<div style="font-size:10px;color:#059669;margin-top:4px;">ایده‌های مرتبط: ${linked
                    .map((l) => escapeHtml(`#${l.number}${l.title ? ` (${l.title})` : ''}`))
                    .join('، ')}</div>`
                : ''
            }
            ${
              st.targetFiles?.length
                ? `<div class="commit" style="color:#475569;">Files: ${escapeHtml(st.targetFiles.join(', '))}</div>`
                : ''
            }
            ${criteria ? `<ul style="margin:6px 0 0;padding-right:18px;font-size:10.5px;">${criteria}</ul>` : ''}
            ${st.prompt ? `<div class="prompt ${isRtlPrompt ? 'rtl' : ''}">${escapeHtml(st.prompt)}</div>` : ''}
            ${st.commitMessage ? `<div class="commit">Commit: ${escapeHtml(st.commitMessage)}</div>` : ''}
          </div>`;
        })
        .join('');
      return `<div class="phase">
        <div class="phase-header">
          <h3>${escapeHtml(phase.title)} (${doneInPhase}/${phase.stages?.length || 0})</h3>
          ${phase.description ? `<p>${escapeHtml(phase.description)}</p>` : ''}
        </div>
        ${stagesHtml}
      </div>`;
    })
    .join('');

  const body = `
    <div class="hero">
      <div class="brand">MASIRSAZ · گزارش کامل نقشه راه</div>
      <h1>${escapeHtml(project.name)}</h1>
      <div class="meta">
        ${project.repoMeta ? `ریپازیتوری: ${escapeHtml(`${project.repoMeta.owner}/${project.repoMeta.repo}`)} · ` : 'پروژه مستقل (ساخت از صفر) · '}
        تعداد فازها: ${project.roadmap.phases.length} · تعداد مراحل: ${stats.total}
      </div>
      <div class="progress-wrap">
        <div class="progress-row">
          <span>الان کجای کاریم؟ ${stats.done} از ${stats.total} مرحله انجام شده</span>
          <span>${stats.percent}%</span>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${stats.percent}%"></div></div>
      </div>
      ${
        nextStage
          ? `<div style="margin-top:8px;font-size:11px;color:#065f46;"><strong>قدم بعدی همین الان:</strong> ${escapeHtml(nextStage.phase)} ← ${escapeHtml(nextStage.stage.title)}</div>`
          : stats.total > 0
          ? `<div style="margin-top:8px;font-size:11px;color:#065f46;"><strong>وضعیت:</strong> تمام مراحل نقشه راه تکمیل شده‌اند!</div>`
          : ''
      }
    </div>
    ${
      project.mainGoal?.trim()
        ? `<div class="section"><div class="section-title">هدف اصلی وب‌سایت</div><div class="box">${escapeHtml(project.mainGoal)}</div></div>`
        : ''
    }
    ${
      project.roadmap.summary?.trim()
        ? `<div class="section"><div class="section-title">خلاصه و تحلیل مسیر</div><div class="box">${escapeHtml(project.roadmap.summary)}</div></div>`
        : ''
    }
    ${goalsHtml}
    <div class="section">
      <div class="section-title">فازها، مراحل، پرامپت‌ها و پیام‌های کامیت</div>
      ${phasesHtml || '<div class="box">هنوز مرحله‌ای در نقشه راه ثبت نشده است.</div>'}
    </div>
  `;

  printHtmlAsPdf(buildPrintableShell(`نقشه راه - ${project.name}`, body));
}

export function exportIdeasPdf(project: ProjectData): void {
  const ideaItems = normalizeIdeaNumbers(project.ideaItems || []);
  const inbox = project.aiSuggestedIdeas || [];

  const renderIdea = (item: IdeaItem, idx: number) => {
    const cat = item.category ? IDEA_CATEGORY_LABELS[item.category] : 'عمومی';
    const statusText =
      item.status === 'done' ? 'انجام‌شده' : item.status === 'planned' ? 'در نقشه راه' : 'ایده باز';
    const isRtlPrompt = /[\u0600-\u06FF]/.test(item.prompt || '');
    return `<div class="stage ${item.status === 'done' ? 'done' : ''}">
      <div class="stage-top">
        <strong>#${item.number || idx + 1} · ${escapeHtml(item.title)}</strong>
        <span>
          <span class="badge">${escapeHtml(cat)}</span>
          <span class="badge ${item.status === 'done' ? 'green' : ''}">${escapeHtml(statusText)}</span>
        </span>
      </div>
      ${item.targetSection ? `<div style="font-size:10px;color:#475569;margin-top:3px;">بخش هدف: ${escapeHtml(item.targetSection)}</div>` : ''}
      ${item.description ? `<p style="margin:6px 0 4px;">${escapeHtml(item.description)}</p>` : ''}
      ${item.prompt ? `<div class="prompt ${isRtlPrompt ? 'rtl' : ''}">${escapeHtml(item.prompt)}</div>` : ''}
      ${item.commitMessage ? `<div class="commit">Commit: ${escapeHtml(item.commitMessage)}</div>` : ''}
    </div>`;
  };

  const inboxHtml =
    inbox.length > 0
      ? `<div class="section">
          <div class="section-title">ایده‌های پیشنهادی هوش مصنوعی (در انتظار بررسی)</div>
          ${inbox
            .map(
              (s) => `<div class="box">
                <strong>${escapeHtml(s.title)}</strong>
                ${s.category ? ` <span class="badge">${escapeHtml(IDEA_CATEGORY_LABELS[s.category])}</span>` : ''}
                ${s.description ? `<div style="margin-top:4px;">${escapeHtml(s.description)}</div>` : ''}
                ${s.reason ? `<div style="margin-top:4px;font-size:10.5px;color:#059669;">دلیل پیشنهاد: ${escapeHtml(s.reason)}</div>` : ''}
              </div>`
            )
            .join('')}
        </div>`
      : '';

  const body = `
    <div class="hero">
      <div class="brand">MASIRSAZ · گزارش کامل ایده‌ها</div>
      <h1>ایده‌های پروژه ${escapeHtml(project.name)}</h1>
      <div class="meta">تعداد ایده‌های اصلی: ${ideaItems.length} · پیشنهادهای بررسی‌نشده AI: ${inbox.length}</div>
    </div>
    ${
      project.mainGoal?.trim()
        ? `<div class="section"><div class="section-title">هدف اصلی وب‌سایت</div><div class="box">${escapeHtml(project.mainGoal)}</div></div>`
        : ''
    }
    <div class="section">
      <div class="section-title">فهرست ایده‌های اصلی</div>
      ${
        ideaItems.length > 0
          ? ideaItems.map((it, idx) => renderIdea(it, idx)).join('')
          : '<div class="box">هنوز ایده‌ای ثبت نشده است.</div>'
      }
    </div>
    ${inboxHtml}
  `;

  printHtmlAsPdf(buildPrintableShell(`ایده‌ها - ${project.name}`, body));
}

export interface RoadmapExportPayload {
  schemaVersion: 2;
  kind: 'masirsaz-roadmap';
  exportedAt: string;
  projectName: string;
  mainGoal: string;
  goals: GoalItem[];
  roadmap: ProjectRoadmap;
}

export function exportRoadmapJson(project: ProjectData): void {
  const payload: RoadmapExportPayload = {
    schemaVersion: 2,
    kind: 'masirsaz-roadmap',
    exportedAt: new Date().toISOString(),
    projectName: project.name,
    mainGoal: project.mainGoal || '',
    goals: project.goals || [],
    roadmap: project.roadmap,
  };
  const safeBase = project.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'roadmap';
  triggerFileDownload(
    JSON.stringify(payload, null, 2),
    `${safeBase}-roadmap.json`,
    'application/json;charset=utf-8'
  );
}

export function parseImportedRoadmapJson(rawText: string): {
  mainGoal?: string;
  goals?: GoalItem[];
  roadmap: ProjectRoadmap;
} {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('فایل JSON معتبر نیست.');
  }
  const maybeRoadmap =
    parsed.roadmap && typeof parsed.roadmap === 'object'
      ? (parsed.roadmap as Record<string, unknown>)
      : parsed;
  if (!Array.isArray(maybeRoadmap.phases)) {
    throw new Error('ساختار نقشه راه (phases) در فایل JSON پیدا نشد.');
  }
  const now = new Date().toISOString();
  const phases: ProjectRoadmap['phases'] = maybeRoadmap.phases.map((phRaw, pi) => {
    const ph = (phRaw || {}) as Record<string, unknown>;
    const stagesRaw = Array.isArray(ph.stages) ? ph.stages : [];
    return {
      id: typeof ph.id === 'string' && ph.id.trim() ? ph.id.trim() : `phase-${pi + 1}`,
      title: typeof ph.title === 'string' && ph.title.trim() ? ph.title.trim() : `فاز ${pi + 1}`,
      description: typeof ph.description === 'string' ? ph.description : '',
      stages: stagesRaw.map((stRaw, si) => {
        const st = (stRaw || {}) as Record<string, unknown>;
        const priority: PriorityLevel =
          st.priority === 'critical' ||
          st.priority === 'high' ||
          st.priority === 'medium' ||
          st.priority === 'low'
            ? st.priority
            : 'medium';
        return {
          id:
            typeof st.id === 'string' && st.id.trim()
              ? st.id.trim()
              : `stage-${pi + 1}-${si + 1}`,
          title:
            typeof st.title === 'string' && st.title.trim()
              ? st.title.trim()
              : `مرحله ${si + 1}`,
          description: typeof st.description === 'string' ? st.description : '',
          priority,
          acceptanceCriteria: Array.isArray(st.acceptanceCriteria)
            ? st.acceptanceCriteria.map((c) => String(c ?? '')).filter(Boolean)
            : [],
          targetFiles: Array.isArray(st.targetFiles)
            ? st.targetFiles.map((f) => String(f ?? '')).filter(Boolean)
            : [],
          prompt: typeof st.prompt === 'string' ? st.prompt : '',
          commitMessage:
            typeof st.commitMessage === 'string' ? st.commitMessage : 'feat: update stage',
          done: Boolean(st.done),
          relatedGoalIds: Array.isArray(st.relatedGoalIds)
            ? st.relatedGoalIds.map((id) => String(id))
            : [],
          relatedIdeaIds: Array.isArray(st.relatedIdeaIds)
            ? st.relatedIdeaIds.map((id) => String(id))
            : [],
          relatedIdeaNumbers: Array.isArray(st.relatedIdeaNumbers)
            ? st.relatedIdeaNumbers.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
            : [],
        };
      }),
    };
  });

  const goals = Array.isArray(parsed.goals)
    ? (parsed.goals as GoalItem[]).filter((g) => g && typeof g.title === 'string')
    : undefined;

  return {
    mainGoal: typeof parsed.mainGoal === 'string' ? parsed.mainGoal : undefined,
    goals,
    roadmap: {
      summary: typeof maybeRoadmap.summary === 'string' ? maybeRoadmap.summary : '',
      visionNotes: typeof maybeRoadmap.visionNotes === 'string' ? maybeRoadmap.visionNotes : '',
      phases,
      updatedAt: now,
    },
  };
}

export interface IdeasExportPayload {
  schemaVersion: 2;
  kind: 'masirsaz-ideas';
  exportedAt: string;
  projectName: string;
  mainGoal: string;
  ideaItems: IdeaItem[];
  aiSuggestedIdeas: AISuggestedIdea[];
}

export function exportIdeasJson(project: ProjectData): void {
  const payload: IdeasExportPayload = {
    schemaVersion: 2,
    kind: 'masirsaz-ideas',
    exportedAt: new Date().toISOString(),
    projectName: project.name,
    mainGoal: project.mainGoal || '',
    ideaItems: normalizeIdeaNumbers(project.ideaItems || []),
    aiSuggestedIdeas: project.aiSuggestedIdeas || [],
  };
  const safeBase = project.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'ideas';
  triggerFileDownload(
    JSON.stringify(payload, null, 2),
    `${safeBase}-ideas.json`,
    'application/json;charset=utf-8'
  );
}

export function parseImportedIdeasJson(rawText: string): {
  ideaItems: IdeaItem[];
  aiSuggestedIdeas?: AISuggestedIdea[];
} {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const listRaw = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.ideaItems)
    ? parsed.ideaItems
    : null;
  if (!listRaw) {
    throw new Error('ساختار لیست ایده‌ها (ideaItems) در فایل JSON معتبر نیست.');
  }
  const now = new Date().toISOString();
  const ideaItems: IdeaItem[] = listRaw
    .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === 'object'))
    .map((i, idx) => ({
      id: typeof i.id === 'string' && i.id.trim() ? i.id : `idea_imp_${Date.now()}_${idx}`,
      number: typeof i.number === 'number' && i.number > 0 ? i.number : idx + 1,
      title: String(i.title || `ایده ${idx + 1}`).trim(),
      description: String(i.description || '').trim(),
      priority:
        i.priority === 'critical' ||
        i.priority === 'high' ||
        i.priority === 'medium' ||
        i.priority === 'low'
          ? i.priority
          : 'medium',
      status: i.status === 'done' || i.status === 'planned' ? i.status : 'idea',
      category:
        typeof i.category === 'string' && i.category in IDEA_CATEGORY_LABELS
          ? (i.category as IdeaCategory)
          : 'feature',
      targetSection: typeof i.targetSection === 'string' ? i.targetSection : undefined,
      prompt: typeof i.prompt === 'string' ? i.prompt : undefined,
      targetFiles: Array.isArray(i.targetFiles)
        ? i.targetFiles.map((f) => String(f)).filter(Boolean)
        : undefined,
      commitMessage: typeof i.commitMessage === 'string' ? i.commitMessage : undefined,
      createdAt: typeof i.createdAt === 'string' ? i.createdAt : now,
    }));

  const aiSuggestedIdeas = Array.isArray((parsed as Record<string, unknown>).aiSuggestedIdeas)
    ? ((parsed as Record<string, unknown>).aiSuggestedIdeas as AISuggestedIdea[]).filter(
        (s) => s && typeof s.title === 'string'
      )
    : undefined;

  return { ideaItems: normalizeIdeaNumbers(ideaItems), aiSuggestedIdeas };
}

export function downloadChatArtifact(artifact: ChatArtifact): void {
  if (artifact.kind === 'pdf_html') {
    const isFullDoc = /<!doctype html|<html/i.test(artifact.content);
    const html = isFullDoc
      ? artifact.content
      : buildPrintableShell(
          artifact.title || artifact.filename,
          `<div class="hero"><div class="brand">MASIRSAZ · فایل تولید شده توسط AI</div><h1>${escapeHtml(
            artifact.title || artifact.filename
          )}</h1></div><div class="box">${escapeHtml(artifact.content).replace(/\n/g, '<br/>')}</div>`
        );
    printHtmlAsPdf(html);
    return;
  }
  triggerFileDownload(artifact.content, artifact.filename, artifact.mimeType);
}
