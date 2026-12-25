import type { AISettings, IdeaItem, ProjectData, ProjectRoadmap, StageItem } from '../types';
import { normalizeAISettings } from './aiKeyConfig';

const PROJECTS_KEY = 'masirsaz_projects_v1';
const ACTIVE_PROJECT_KEY = 'masirsaz_active_project_v1';
const AI_SETTINGS_KEY = 'masirsaz_ai_settings_v1';
const THEME_KEY = 'masirsaz_theme_v1';
const AUTO_PULL_KEY = 'masirsaz_auto_pull_v1';

export const DEFAULT_AI_SETTINGS: AISettings = {
  provider: 'server_gemini',
  model: '',
  baseUrl: '',
  apiKey: '',
  githubToken: '',
  providerConfigs: {},
  keyPool: [],
  multiModelMode: 'failover',
};

export function createDefaultProject(): ProjectData {
  const now = new Date().toISOString();
  return {
    id: 'proj_default',
    name: 'پروژه جدید من',
    repoUrl: '',
    mainGoal: '',
    goalChatHistory: [],
    ideas: '',
    goals: [],
    ideaItems: [],
    aiSuggestedIdeas: [],
    ideasChatHistory: [],
    roadmap: {
      summary: '',
      visionNotes: '',
      phases: [],
      updatedAt: now,
    },
    review: {
      critique: null,
      issues: [],
    },
    lastSyncReport: null,
    chatHistory: [
      {
        id: 'welcome_msg_default',
        role: 'assistant',
        content:
          'سلام! من دستیار کامل پروژه تو هستم. می‌توانی ریپازیتوری گیت‌هاب را کلون کنی یا حتی **یک پروژه کاملاً مستقل از صفر** بسازی، هدف اصلی‌ات را بنویسی، نقشه راه کامل و پرامپت‌ها را تولید کنی، و همین‌جا فایل‌های قابل دانلود (JSON، PDF، Markdown، کد و حتی تصویر) بسازی.',
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export function loadProjects(): ProjectData[] {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [createDefaultProject()];
    const parsed = JSON.parse(raw) as ProjectData[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [createDefaultProject()];
    }
    return parsed.map((p) => ({
      ...p,
      mainGoal: typeof p.mainGoal === 'string' ? p.mainGoal : '',
      goalChatHistory: Array.isArray(p.goalChatHistory) ? p.goalChatHistory : [],
      goals: Array.isArray(p.goals) ? p.goals : [],
      ideaItems: normalizeIdeaNumbers(Array.isArray(p.ideaItems) ? p.ideaItems : []),
      aiSuggestedIdeas: Array.isArray(p.aiSuggestedIdeas) ? p.aiSuggestedIdeas : [],
      ideasChatHistory: Array.isArray(p.ideasChatHistory) ? p.ideasChatHistory : [],
      review: p.review && typeof p.review === 'object'
        ? {
            critique: p.review.critique || null,
            issues: Array.isArray(p.review.issues) ? p.review.issues : [],
            audit: p.review.audit || null,
            monetization: p.review.monetization
              ? {
                  ...p.review.monetization,
                  actionPlan: Array.isArray(p.review.monetization.actionPlan)
                    ? p.review.monetization.actionPlan.map((step, idx) => ({
                        ...step,
                        id: step.id || `mstep_legacy_${idx}`,
                        targetFiles: Array.isArray(step.targetFiles) ? step.targetFiles : [],
                        prompt: typeof step.prompt === 'string' ? step.prompt : '',
                        commitMessage:
                          typeof step.commitMessage === 'string' ? step.commitMessage : '',
                        done: Boolean(step.done),
                      }))
                    : [],
                }
              : null,
            chatHistory: Array.isArray(p.review.chatHistory) ? p.review.chatHistory : [],
            monetizationChatHistory: Array.isArray(p.review.monetizationChatHistory)
              ? p.review.monetizationChatHistory
              : [],
            lastCheckedCommit: p.review.lastCheckedCommit,
            lastReviewedCommit:
              p.review.lastReviewedCommit || p.review.critique?.commitHash,
            lastReviewedRepoId: p.review.lastReviewedRepoId,
          }
        : { critique: null, issues: [], chatHistory: [] },
      designReviews:
        p.designReviews && typeof p.designReviews === 'object' ? p.designReviews : {},
      lastSyncReport: p.lastSyncReport || null,
    }));
  } catch {
    return [createDefaultProject()];
  }
}

function stripHeavyAttachmentsForStorage(messages: ProjectData['chatHistory']) {
  return (messages || []).map((m) => {
    const nextAttachments =
      m.attachments && m.attachments.length > 0
        ? m.attachments.map((att) => ({
            id: att.id,
            name: att.name,
            mimeType: att.mimeType,
            size: att.size,
            kind: att.kind,
            data: att.kind === 'image' && att.data && att.data.length < 180_000 ? att.data : undefined,
          }))
        : undefined;
    const nextImages =
      m.generatedImages && m.generatedImages.length > 0
        ? m.generatedImages.filter((img) => img.dataUrl && img.dataUrl.length < 260_000)
        : undefined;
    const nextArtifacts =
      m.artifacts && m.artifacts.length > 0
        ? m.artifacts.map((art) =>
            art.content.length > 100_000
              ? { ...art, content: art.content.slice(0, 100_000) }
              : art
          )
        : undefined;
    return {
      ...m,
      attachments: nextAttachments,
      generatedImages: nextImages && nextImages.length > 0 ? nextImages : undefined,
      artifacts: nextArtifacts,
    };
  });
}

export function saveProjects(projects: ProjectData[]): boolean {
  try {
    const slim = projects.map((p) => ({
      ...p,
      chatHistory: stripHeavyAttachmentsForStorage(p.chatHistory),
      goalChatHistory: p.goalChatHistory
        ? stripHeavyAttachmentsForStorage(p.goalChatHistory)
        : undefined,
      ideasChatHistory: p.ideasChatHistory
        ? stripHeavyAttachmentsForStorage(p.ideasChatHistory)
        : undefined,
      ideaItems: (p.ideaItems || []).map((idea) => ({
        ...idea,
        chatHistory: idea.chatHistory
          ? stripHeavyAttachmentsForStorage(idea.chatHistory)
          : undefined,
      })),
      roadmap: {
        ...p.roadmap,
        phases: (p.roadmap.phases || []).map((ph) => ({
          ...ph,
          stages: (ph.stages || []).map((st) => ({
            ...st,
            chatHistory: st.chatHistory
              ? stripHeavyAttachmentsForStorage(st.chatHistory)
              : undefined,
          })),
        })),
      },
      review: p.review
        ? {
            ...p.review,
            chatHistory: p.review.chatHistory
              ? stripHeavyAttachmentsForStorage(p.review.chatHistory)
              : undefined,
            monetizationChatHistory: p.review.monetizationChatHistory
              ? stripHeavyAttachmentsForStorage(p.review.monetizationChatHistory)
              : undefined,
            issues: (p.review.issues || []).map((iss) => ({
              ...iss,
              chatHistory: iss.chatHistory
                ? stripHeavyAttachmentsForStorage(iss.chatHistory)
                : undefined,
            })),
          }
        : undefined,
      designReviews: p.designReviews
        ? Object.fromEntries(
            Object.entries(p.designReviews).map(([key, item]) => [
              key,
              item.updatedCode && item.updatedCode.length > 90_000
                ? { ...item, updatedCode: undefined }
                : item,
            ])
          )
        : undefined,
    }));
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(slim));
    return true;
  } catch (err) {
    console.warn('saveProjects failed (storage quota or access error):', err);
    return false;
  }
}

export function loadActiveProjectId(projects: ProjectData[]): string {
  try {
    const saved = localStorage.getItem(ACTIVE_PROJECT_KEY);
    if (saved && projects.some((p) => p.id === saved)) return saved;
  } catch {
    // ignore
  }
  return projects[0]?.id || '';
}

export function saveActiveProjectId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROJECT_KEY, id);
  } catch {
    // ignore
  }
}

export function loadAISettings(): AISettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_AI_SETTINGS, providerConfigs: {} };
    const parsed = JSON.parse(raw) as Partial<AISettings>;
    return normalizeAISettings(parsed);
  } catch {
    return { ...DEFAULT_AI_SETTINGS, providerConfigs: {} };
  }
}

export function saveAISettings(settings: AISettings): boolean {
  try {
    localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(normalizeAISettings(settings)));
    return true;
  } catch {
    return false;
  }
}

export function loadTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadAutoPullEnabled(): boolean {
  try {
    const saved = localStorage.getItem(AUTO_PULL_KEY);
    if (saved === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveAutoPullEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_PULL_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export function getRoadmapStats(roadmap: ProjectRoadmap): {
  total: number;
  done: number;
  percent: number;
} {
  let total = 0;
  let done = 0;
  for (const phase of roadmap.phases || []) {
    for (const stage of phase.stages || []) {
      total += 1;
      if (stage.done) done += 1;
    }
  }
  return {
    total,
    done,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

export function normalizeIdeaNumbers(items: IdeaItem[]): IdeaItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const used = new Set<number>();
  let maxNum = 0;
  for (const item of items) {
    if (typeof item.number === 'number' && Number.isInteger(item.number) && item.number > 0) {
      if (!used.has(item.number)) {
        used.add(item.number);
        if (item.number > maxNum) maxNum = item.number;
      }
    }
  }
  const missingSorted = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => {
      if (typeof item.number !== 'number' || !Number.isInteger(item.number) || item.number <= 0) {
        return true;
      }
      return false;
    })
    .sort((a, b) => {
      const ta = Date.parse(a.item.createdAt || '') || 0;
      const tb = Date.parse(b.item.createdAt || '') || 0;
      if (ta !== tb) return ta - tb;
      return b.idx - a.idx;
    });

  const assignedById = new Map<string, number>();
  const duplicateTracker = new Set<number>();
  let nextNum = maxNum + 1;
  for (const { item } of missingSorted) {
    assignedById.set(item.id, nextNum++);
  }

  return items.map((item) => {
    const rawNum = item.number;
    if (typeof rawNum === 'number' && Number.isInteger(rawNum) && rawNum > 0) {
      if (!duplicateTracker.has(rawNum)) {
        duplicateTracker.add(rawNum);
        return item;
      }
      return { ...item, number: nextNum++ };
    }
    return { ...item, number: assignedById.get(item.id) ?? nextNum++ };
  });
}

export function getNextIdeaNumber(items: IdeaItem[]): number {
  let maxNum = 0;
  for (const item of items) {
    if (typeof item.number === 'number' && Number.isInteger(item.number) && item.number > maxNum) {
      maxNum = item.number;
    }
  }
  return maxNum + 1;
}

export function resolveStageIdeas(
  stage: StageItem,
  ideaItems: IdeaItem[]
): Array<{ id?: string; number: number; title?: string; status?: IdeaItem['status'] }> {
  const byId = new Map<string, IdeaItem>();
  const byNumber = new Map<number, IdeaItem>();
  for (const item of ideaItems) {
    byId.set(item.id, item);
    if (typeof item.number === 'number' && item.number > 0) {
      byNumber.set(item.number, item);
    }
  }

  const seenNumbers = new Set<number>();
  const resolved: Array<{ id?: string; number: number; title?: string; status?: IdeaItem['status'] }> = [];

  for (const id of stage.relatedIdeaIds || []) {
    const found = byId.get(id);
    if (found && typeof found.number === 'number' && !seenNumbers.has(found.number)) {
      seenNumbers.add(found.number);
      resolved.push({
        id: found.id,
        number: found.number,
        title: found.title,
        status: found.status,
      });
    }
  }

  for (const num of stage.relatedIdeaNumbers || []) {
    if (typeof num !== 'number' || num <= 0 || seenNumbers.has(num)) continue;
    seenNumbers.add(num);
    const found = byNumber.get(num);
    resolved.push({
      id: found?.id,
      number: num,
      title: found?.title,
      status: found?.status,
    });
  }

  return resolved.sort((a, b) => a.number - b.number);
}

export function exportProjectToMarkdown(project: ProjectData): string {
  const ideaItems = normalizeIdeaNumbers(project.ideaItems || []);
  const lines: string[] = [];
  lines.push(`# ${project.name}`);
  if (project.repoUrl) {
    lines.push(`> ریپازیتوری: \`${project.repoUrl}\``);
  }
  lines.push('');
  if (project.roadmap.summary) {
    lines.push('## خلاصه پروژه');
    lines.push(project.roadmap.summary);
    lines.push('');
  }
  const goals = Array.isArray(project.goals) ? project.goals : [];
  if (goals.length > 0) {
    lines.push('## اهداف پروژه');
    goals.forEach((goal, idx) => {
      lines.push(
        `- [${goal.done ? 'x' : ' '}] **هدف ${idx + 1}: ${goal.title}** (${goal.priority})${goal.description ? ` — ${goal.description}` : ''}`
      );
    });
    lines.push('');
  }
  if (ideaItems.length > 0) {
    lines.push('## لیست ایده‌ها');
    const sortedIdeas = [...ideaItems].sort((a, b) => (a.number || 0) - (b.number || 0));
    for (const idea of sortedIdeas) {
      const check = idea.status === 'done' ? 'x' : ' ';
      lines.push(`- [${check}] **ایده #${idea.number}:** ${idea.title}${idea.description ? ` — ${idea.description}` : ''}`);
      if (idea.targetFiles?.length) {
        lines.push(`  - **فایل‌های مرتبط:** ${idea.targetFiles.map((f) => `\`${f}\``).join('، ')}`);
      }
      if (idea.commitMessage) {
        lines.push(`  - **پیام کامیت:** \`${idea.commitMessage}\``);
      }
      if (idea.prompt?.trim()) {
        lines.push('  ```text');
        lines.push(idea.prompt.trim());
        lines.push('  ```');
      }
    }
    lines.push('');
  }
  if (project.ideas) {
    lines.push('## ایده‌ها و اهداف');
    lines.push(project.ideas);
    lines.push('');
  }
  lines.push('## نقشه راه و پرامپت‌ها');
  lines.push('');
  for (const phase of project.roadmap.phases) {
    lines.push(`### ${phase.title}`);
    if (phase.description) lines.push(phase.description);
    lines.push('');
    for (const stage of phase.stages) {
      lines.push(`#### [${stage.done ? 'x' : ' '}] ${stage.title}`);
      const linked = resolveStageIdeas(stage, ideaItems);
      if (linked.length > 0) {
        lines.push(
          `- **مربوط به ایده:** ${linked
            .map((l) => (l.title ? `#${l.number} (${l.title})` : `#${l.number}`))
            .join('، ')}`
        );
      }
      if (stage.description) lines.push(stage.description);
      if (stage.targetFiles?.length) {
        lines.push(`- **فایل‌های مرتبط:** ${stage.targetFiles.map((f) => `\`${f}\``).join('، ')}`);
      }
      if (stage.commitMessage) {
        lines.push(`- **پیام کامیت:** \`${stage.commitMessage}\``);
      }
      lines.push('');
      lines.push('```text');
      lines.push(stage.prompt);
      lines.push('```');
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
