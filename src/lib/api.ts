import type {
  AISettings,
  AISuggestedIdea,
  ChatArtifact,
  ChatAttachment,
  ChatMessage,
  IdeaEvaluation,
  IdeaItem,
  IssueItem,
  PriorityLevel,
  ProjectAudit,
  ProjectCritique,
  ProjectReview,
  ProjectRoadmap,
  RepoSummary,
  StageItem,
  SyncReport,
  TreeEntry,
} from '../types';
import { sanitizeApiKey, validateHeaderSafeToken } from './aiKeyConfig';
import { normalizeGitHubRepoUrl } from './githubUrl';

function serializeHistoryForApi(
  history: Array<{ role: 'user' | 'assistant'; content: string; attachments?: ChatAttachment[] }>
) {
  const len = history.length;
  return history.map((m, idx) => {
    const keepPayloads = idx >= len - 3;
    return {
      role: m.role,
      content: m.content,
      attachments:
        m.attachments && m.attachments.length > 0 && keepPayloads
          ? m.attachments
              .filter((a) => (a.kind === 'text' ? Boolean(a.textContent) : Boolean(a.data)))
              .map((a) => ({
                name: a.name,
                mimeType: a.mimeType,
                kind: a.kind,
                data: a.data,
                textContent: a.textContent,
              }))
          : undefined,
    };
  });
}

function encodeKeyPoolHeader(settings: AISettings): string | null {
  const enabled = (settings.keyPool || []).filter(
    (entry) => entry.enabled !== false && sanitizeApiKey(entry.apiKey)
  );
  if (enabled.length === 0) return null;
  const payload = enabled.slice(0, 10).map((entry) => ({
    id: entry.id,
    label: entry.label,
    provider: entry.provider,
    apiKey: sanitizeApiKey(entry.apiKey),
    model: entry.model.trim() || undefined,
    baseUrl: entry.baseUrl.trim() || undefined,
  }));
  const json = JSON.stringify(payload);
  // Safe base64 encoding for UTF-8 labels
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function buildAIHeaders(settings: AISettings): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-ai-provider': settings.provider,
    'x-ai-multi-mode': settings.multiModelMode === 'synthesize' ? 'synthesize' : 'failover',
  };
  if (settings.provider !== 'server_gemini') {
    const keyErr = validateHeaderSafeToken(settings.apiKey, 'کلید API');
    if (keyErr) throw new Error(keyErr);
    const cleanedKey = sanitizeApiKey(settings.apiKey);
    if (cleanedKey) {
      headers['x-ai-api-key'] = cleanedKey;
    }
  }
  const encodedPool = encodeKeyPoolHeader(settings);
  if (encodedPool) {
    headers['x-ai-key-pool'] = encodedPool;
  }
  const cleanedGh = sanitizeApiKey(settings.githubToken);
  if (cleanedGh && !validateHeaderSafeToken(cleanedGh, 'توکن گیت‌هاب')) {
    headers['x-github-token'] = cleanedGh;
  }
  return headers;
}

function buildRepoHeaders(settings: AISettings): {
  headers: Record<string, string>;
  skippedInvalidToken: boolean;
} {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const cleanedGh = sanitizeApiKey(settings.githubToken);
  if (!cleanedGh) {
    return { headers, skippedInvalidToken: false };
  }
  const ghErr = validateHeaderSafeToken(cleanedGh, 'توکن گیت‌هاب');
  if (ghErr) {
    // Do not block public repository clone/pull when a corrupted token is stored locally
    return { headers, skippedInvalidToken: true };
  }
  headers['x-github-token'] = cleanedGh;
  return { headers, skippedInvalidToken: false };
}

function buildAIConfigBody(settings: AISettings) {
  return {
    provider: settings.provider,
    model: settings.model.trim() || undefined,
    baseUrl: settings.baseUrl.trim() || undefined,
    multiModelMode: settings.multiModelMode === 'synthesize' ? 'synthesize' : 'failover',
  };
}

function formatClientNetworkError(err: unknown): Error {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new Error('زمان ارتباط با سرور به پایان رسید. اتصال اینترنت گوشی را بررسی کنید و دوباره تلاش کنید.');
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('load failed') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return new Error(
      'ارتباط مرورگر با سرور قطع شد. اگر صفحه از قبل باز بوده یا اینترنت/VPN ناپایدار است، صفحه را رفرش کنید و دوباره امتحان کنید.'
    );
  }
  return err instanceof Error ? err : new Error('خطای غیرمنتظره در ارتباط با سرور.');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    throw formatClientNetworkError(err);
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (!data.error && (res.status === 502 || res.status === 503 || res.status === 504)) {
      throw new Error(
        `سرور موقتاً پاسخ نداد (${res.status}). چند ثانیه صبر کنید و دوباره امتحان کنید.`
      );
    }
    throw new Error(data.error || `خطای سرور (${res.status})`);
  }
  return data;
}

export async function fetchHealth(): Promise<{ ok: boolean; hasServerGeminiKey: boolean }> {
  const res = await fetch('/api/health');
  return parseResponse(res);
}

export async function fetchClonedRepos(): Promise<{ repos: RepoSummary[] }> {
  const res = await fetch('/api/repos');
  return parseResponse(res);
}

export async function cloneRepoApi(
  url: string,
  settings: AISettings
): Promise<{ repo: RepoSummary; action: 'cloned' | 'pulled'; tokenIgnored?: boolean }> {
  const normalizedUrl = normalizeGitHubRepoUrl(url);
  const { headers, skippedInvalidToken } = buildRepoHeaders(settings);
  const res = await fetchWithTimeout(
    '/api/repos/clone',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ url: normalizedUrl }),
      cache: 'no-store',
    },
    90_000
  );
  const data = await parseResponse<{
    repo: RepoSummary;
    action: 'cloned' | 'pulled';
    tokenIgnored?: boolean;
  }>(res);
  return {
    ...data,
    tokenIgnored: Boolean(data.tokenIgnored || skippedInvalidToken),
  };
}

export async function pullRepoApi(
  repoId: string,
  settings: AISettings
): Promise<{ repo: RepoSummary; tokenIgnored?: boolean }> {
  const { headers, skippedInvalidToken } = buildRepoHeaders(settings);
  const res = await fetchWithTimeout(
    `/api/repos/${encodeURIComponent(repoId)}/pull`,
    {
      method: 'POST',
      headers,
      cache: 'no-store',
    },
    60_000
  );
  const data = await parseResponse<{ repo: RepoSummary; tokenIgnored?: boolean }>(res);
  return {
    ...data,
    tokenIgnored: Boolean(data.tokenIgnored || skippedInvalidToken),
  };
}

export async function fetchRepoTreeApi(repoId: string): Promise<{
  tree: TreeEntry[];
  latestCommitChanges?: import('../types').CommitChangedFile[];
  latestCommitHash?: string;
}> {
  const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/tree`);
  return parseResponse(res);
}

export async function fetchRepoFileApi(
  repoId: string,
  filePath: string
): Promise<{ file: { path: string; content: string; truncated: boolean; size: number } }> {
  const res = await fetch(
    `/api/repos/${encodeURIComponent(repoId)}/file?path=${encodeURIComponent(filePath)}`
  );
  return parseResponse(res);
}

export async function testAIConnectionApi(
  settings: AISettings
): Promise<{ ok: boolean; reply: string }> {
  const res = await fetch('/api/ai/test', {
    method: 'POST',
    headers: buildAIHeaders(settings),
    body: JSON.stringify({ aiConfig: buildAIConfigBody(settings) }),
  });
  return parseResponse(res);
}

export async function generateRoadmapApi(params: {
  settings: AISettings;
  projectName: string;
  mainGoal?: string;
  ideas: string;
  goals?: import('../types').GoalItem[];
  ideaItems?: IdeaItem[];
  repoId?: string;
  mode: 'create' | 'update';
  currentRoadmap?: ProjectRoadmap;
}): Promise<{
  roadmap: Omit<ProjectRoadmap, 'updatedAt'>;
  referencedFiles: string[];
  modelsUsed?: string[];
}> {
  const res = await fetch('/api/ai/generate-roadmap', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      mainGoal: params.mainGoal || '',
      ideas: params.ideas,
      goals: params.goals || [],
      ideaItems: params.ideaItems || [],
      repoId: params.repoId,
      mode: params.mode,
      currentRoadmap: params.currentRoadmap,
    }),
  });
  return parseResponse(res);
}

export async function linkIdeasToRoadmapApi(params: {
  settings: AISettings;
  projectName: string;
  ideaItems: IdeaItem[];
  roadmap: ProjectRoadmap;
}): Promise<{
  links: Record<string, { relatedIdeaIds: string[]; relatedIdeaNumbers: number[] }>;
  linkedStageCount: number;
  missingIdeaNumbers: number[];
}> {
  const res = await fetch('/api/ai/link-ideas-roadmap', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      ideaItems: params.ideaItems,
      roadmap: params.roadmap,
    }),
  });
  return parseResponse(res);
}

export async function brainstormIdeaApi(params: {
  settings: AISettings;
  projectName: string;
  ideas: string;
  goals?: import('../types').GoalItem[];
  ideaItems: IdeaItem[];
  roadmap: ProjectRoadmap;
  review?: ProjectReview;
  repoMeta?: RepoSummary;
  repoId?: string;
  history: Array<{ role: 'user' | 'assistant'; content: string; attachments?: ChatAttachment[] }>;
}): Promise<{
  reply: string;
  evaluation: IdeaEvaluation;
  referencedFiles: string[];
}> {
  const res = await fetch('/api/ai/brainstorm-idea', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      ideas: params.ideas,
      goals: params.goals || [],
      ideaItems: params.ideaItems,
      roadmap: params.roadmap,
      review: params.review,
      repoMeta: params.repoMeta,
      repoId: params.repoId,
      history: serializeHistoryForApi(params.history),
    }),
  });
  return parseResponse(res);
}

export async function refineIdeaApi(params: {
  settings: AISettings;
  projectName: string;
  repoId?: string;
  repoMeta?: RepoSummary;
  ideas: string;
  goals?: import('../types').GoalItem[];
  ideaItems?: IdeaItem[];
  roadmap?: ProjectRoadmap;
  review?: ProjectReview;
  idea: IdeaItem;
  history: Array<{ role: 'user' | 'assistant'; content: string; attachments?: ChatAttachment[] }>;
}): Promise<{
  reply: string;
  shouldUpdate: boolean;
  updatedIdea: {
    title: string;
    description: string;
    priority: PriorityLevel;
    targetFiles: string[];
    commitMessage: string;
    prompt: string;
  } | null;
  referencedFiles: string[];
}> {
  const res = await fetch('/api/ai/refine-idea', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      repoId: params.repoId,
      repoMeta: params.repoMeta,
      ideas: params.ideas,
      goals: params.goals || [],
      ideaItems: (params.ideaItems || []).map((i) => ({
        id: i.id,
        number: i.number,
        title: i.title,
        description: i.description,
        priority: i.priority,
        status: i.status,
        prompt: i.prompt,
        targetFiles: i.targetFiles,
        commitMessage: i.commitMessage,
      })),
      roadmap: params.roadmap,
      review: params.review,
      idea: {
        id: params.idea.id,
        number: params.idea.number,
        title: params.idea.title,
        description: params.idea.description,
        priority: params.idea.priority,
        status: params.idea.status,
        prompt: params.idea.prompt,
        targetFiles: params.idea.targetFiles,
        commitMessage: params.idea.commitMessage,
      },
      history: serializeHistoryForApi(params.history),
    }),
  });
  return parseResponse(res);
}

export async function reviewProjectApi(params: {
  settings: AISettings;
  projectName: string;
  ideas: string;
  ideaItems?: IdeaItem[];
  roadmap?: ProjectRoadmap;
  monetization?: import('../types').MonetizationAnalysis | null;
  designReviews?: Record<string, import('../types').ComponentDesignReview>;
  lastSyncReport?: SyncReport | null;
  repoId?: string;
  existingIssues?: IssueItem[];
}): Promise<{
  critique: ProjectCritique;
  issues: Array<Partial<IssueItem> & { title: string }>;
  headCommitHash?: string;
  referencedFiles: string[];
}> {
  const res = await fetch('/api/ai/review-project', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      ideas: params.ideas,
      ideaItems: params.ideaItems || [],
      roadmap: params.roadmap || null,
      monetization: params.monetization || null,
      designReviews: params.designReviews
        ? Object.fromEntries(
            Object.entries(params.designReviews).map(([k, v]) => [
              k,
              {
                filePath: v.filePath,
                mode: v.mode,
                score: v.score,
                summary: v.summary,
                styleIssues: v.styleIssues,
                updatedCode: v.updatedCode ? 'present' : undefined,
              },
            ])
          )
        : null,
      lastSyncReport: params.lastSyncReport || null,
      repoId: params.repoId,
      existingIssues: params.existingIssues || [],
    }),
  });
  return parseResponse(res);
}

export async function runFinalAuditApi(params: {
  settings: AISettings;
  projectName: string;
  ideas: string;
  ideaItems?: IdeaItem[];
  roadmap: ProjectRoadmap;
  issues?: IssueItem[];
  repoId?: string;
}): Promise<{ audit: ProjectAudit }> {
  const res = await fetch('/api/ai/final-audit', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      ideas: params.ideas,
      ideaItems: params.ideaItems || [],
      roadmap: params.roadmap,
      issues: params.issues || [],
      repoId: params.repoId,
    }),
  });
  return parseResponse(res);
}

export async function refineIssueApi(params: {
  settings: AISettings;
  repoId?: string;
  ideas: string;
  issue: IssueItem;
  history: Array<{ role: 'user' | 'assistant'; content: string; attachments?: ChatAttachment[] }>;
}): Promise<{
  reply: string;
  shouldUpdate: boolean;
  updatedIssue: Partial<{
    title: string;
    severity: PriorityLevel;
    category: string;
    whyProblem: string;
    solution: string;
    targetFiles: string[];
    prompt: string;
    commitMessage: string;
  }> | null;
  referencedFiles: string[];
}> {
  const res = await fetch('/api/ai/refine-issue', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      repoId: params.repoId,
      ideas: params.ideas,
      issue: {
        id: params.issue.id,
        title: params.issue.title,
        severity: params.issue.severity,
        category: params.issue.category,
        whyProblem: params.issue.whyProblem,
        solution: params.issue.solution,
        targetFiles: params.issue.targetFiles,
        prompt: params.issue.prompt,
        commitMessage: params.issue.commitMessage,
      },
      history: serializeHistoryForApi(params.history),
    }),
  });
  return parseResponse(res);
}

export async function syncAfterPullApi(params: {
  settings: AISettings;
  projectName: string;
  repoId?: string;
  roadmap: ProjectRoadmap;
  ideaItems: IdeaItem[];
  issues: IssueItem[];
  monetizationSteps?: import('../types').MonetizationActionStep[];
}): Promise<{ report: SyncReport }> {
  const res = await fetch('/api/ai/sync-after-pull', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      repoId: params.repoId,
      roadmap: params.roadmap,
      ideaItems: params.ideaItems,
      issues: params.issues,
      monetizationSteps: params.monetizationSteps || [],
    }),
  });
  return parseResponse(res);
}

export async function refineStageApi(params: {
  settings: AISettings;
  repoId?: string;
  ideas: string;
  ideaItems?: IdeaItem[];
  phaseTitle: string;
  stage: StageItem;
  history: Array<{ role: 'user' | 'assistant'; content: string; attachments?: ChatAttachment[] }>;
}): Promise<{
  reply: string;
  shouldUpdate: boolean;
  updatedStage: {
    title: string;
    description: string;
    priority?: PriorityLevel;
    acceptanceCriteria?: string[];
    targetFiles: string[];
    prompt: string;
    commitMessage: string;
    relatedIdeaIds?: string[];
    relatedIdeaNumbers?: number[];
  } | null;
  referencedFiles: string[];
}> {
  const res = await fetch('/api/ai/refine-stage', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      repoId: params.repoId,
      ideas: params.ideas,
      ideaItems: params.ideaItems || [],
      phaseTitle: params.phaseTitle,
      stage: {
        id: params.stage.id,
        title: params.stage.title,
        description: params.stage.description,
        priority: params.stage.priority,
        acceptanceCriteria: params.stage.acceptanceCriteria,
        targetFiles: params.stage.targetFiles,
        prompt: params.stage.prompt,
        commitMessage: params.stage.commitMessage,
        relatedIdeaIds: params.stage.relatedIdeaIds || [],
        relatedIdeaNumbers: params.stage.relatedIdeaNumbers || [],
      },
      history: serializeHistoryForApi(params.history),
    }),
  });
  return parseResponse(res);
}

export async function chatWithProjectApi(params: {
  settings: AISettings;
  projectName: string;
  mainGoal?: string;
  ideas: string;
  goals?: import('../types').GoalItem[];
  ideaItems?: IdeaItem[];
  review?: ProjectReview;
  repoMeta?: RepoSummary;
  lastSyncReport?: SyncReport | null;
  repoId?: string;
  roadmap: ProjectRoadmap;
  history: ChatMessage[];
}): Promise<{
  reply: string;
  referencedFiles: string[];
  artifacts?: ChatArtifact[];
  imageRequest?: { prompt: string; aspectRatio: string } | null;
  modelsUsed?: string[];
}> {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      mainGoal: params.mainGoal || '',
      ideas: params.ideas,
      goals: params.goals || [],
      ideaItems: params.ideaItems || [],
      review: params.review,
      repoMeta: params.repoMeta,
      lastSyncReport: params.lastSyncReport || null,
      repoId: params.repoId,
      roadmap: params.roadmap,
      history: serializeHistoryForApi(params.history),
    }),
  });
  return parseResponse(res);
}

export type SuggestedReviewIssue = Omit<IssueItem, 'id' | 'status' | 'chatHistory'>;

export async function chatWithReviewApi(params: {
  settings: AISettings;
  projectName: string;
  ideas: string;
  ideaItems?: IdeaItem[];
  review?: ProjectReview;
  lastSyncReport?: SyncReport | null;
  repoId?: string;
  roadmap: ProjectRoadmap;
  history: ChatMessage[];
}): Promise<{
  reply: string;
  suggestedIssue: SuggestedReviewIssue | null;
  referencedFiles: string[];
}> {
  const res = await fetch('/api/ai/review-chat', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      ideas: params.ideas,
      ideaItems: params.ideaItems || [],
      review: params.review,
      lastSyncReport: params.lastSyncReport || null,
      repoId: params.repoId,
      roadmap: params.roadmap,
      history: serializeHistoryForApi(params.history),
    }),
  });
  return parseResponse(res);
}

export async function reviewComponentApi(params: {
  settings: AISettings;
  projectName: string;
  repoId: string;
  filePath: string;
  mode: 'critique' | 'restyle';
  userRequest?: string;
}): Promise<{
  review: import('../types').ComponentDesignReview;
  originalTruncated: boolean;
}> {
  const res = await fetch('/api/ai/review-component', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      repoId: params.repoId,
      filePath: params.filePath,
      mode: params.mode,
      userRequest: params.userRequest || '',
    }),
  });
  return parseResponse(res);
}

export interface RemoteUpdateStatus {
  repoId: string;
  url: string;
  branch: string;
  localHash: string;
  remoteHash: string | null;
  hasUpdates: boolean;
  checkedAt: string;
}

export async function checkRepoUpdatesApi(
  repoId: string,
  settings: AISettings
): Promise<RemoteUpdateStatus> {
  const headers: Record<string, string> = {};
  const cleanedGh = sanitizeApiKey(settings.githubToken);
  if (cleanedGh && !validateHeaderSafeToken(cleanedGh, 'توکن گیت‌هاب')) {
    headers['x-github-token'] = cleanedGh;
  }
  const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/check-updates`, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  return parseResponse(res);
}

export function stripReviewForMonetizationContext(review?: ProjectReview | null) {
  if (!review) return null;
  return {
    critique: review.critique || null,
    issues: Array.isArray(review.issues)
      ? review.issues.slice(0, 50).map((iss) => ({
          id: iss.id,
          title: iss.title,
          severity: iss.severity,
          category: iss.category,
          status: iss.status,
          whyProblem: iss.whyProblem,
          solution: iss.solution,
          targetFiles: iss.targetFiles,
          resolvedNote: iss.resolvedNote,
        }))
      : [],
    audit: review.audit || null,
  };
}

export async function analyzeMonetizationApi(params: {
  settings: AISettings;
  projectName: string;
  ideas: string;
  ideaItems?: IdeaItem[];
  roadmap?: ProjectRoadmap;
  review?: ProjectReview;
  repoId?: string;
}): Promise<{ analysis: import('../types').MonetizationAnalysis }> {
  const res = await fetch('/api/ai/analyze-monetization', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      ideas: params.ideas,
      ideaItems: params.ideaItems || [],
      roadmap: params.roadmap || null,
      review: stripReviewForMonetizationContext(params.review),
      repoId: params.repoId || '',
    }),
  });
  return parseResponse(res);
}

export async function chatWithMonetizationApi(params: {
  settings: AISettings;
  projectName: string;
  ideas: string;
  ideaItems?: IdeaItem[];
  roadmap?: ProjectRoadmap;
  review?: ProjectReview;
  repoId?: string;
  focusTopic?: string;
  history: ChatMessage[];
}): Promise<{ reply: string; referencedFiles: string[] }> {
  const res = await fetch('/api/ai/monetization-chat', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      ideas: params.ideas,
      ideaItems: params.ideaItems || [],
      roadmap: params.roadmap || null,
      review: stripReviewForMonetizationContext(params.review),
      monetization: params.review?.monetization || null,
      repoId: params.repoId,
      focusTopic: params.focusTopic || '',
      history: serializeHistoryForApi(params.history),
    }),
  });
  return parseResponse(res);
}

export async function fetchBackendScanApi(
  repoId: string
): Promise<{ scan: import('../types').BackendScanSnapshot }> {
  const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}/backend-scan`, {
    method: 'GET',
    cache: 'no-store',
  });
  return parseResponse(res);
}

export async function analyzeBackendApi(params: {
  settings: AISettings;
  projectName: string;
  ideas: string;
  ideaItems?: IdeaItem[];
  roadmap?: ProjectRoadmap;
  repoId: string;
}): Promise<{
  analysis: import('../types').BackendAnalysis;
  scan: import('../types').BackendScanSnapshot;
}> {
  const res = await fetch('/api/ai/analyze-backend', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      ideas: params.ideas,
      ideaItems: params.ideaItems || [],
      roadmap: params.roadmap || null,
      repoId: params.repoId,
    }),
  });
  return parseResponse(res);
}

export async function runBrowserTestApi(params: {
  settings: AISettings;
  projectName: string;
  url: string;
  viewport: 'mobile' | 'tablet' | 'desktop';
  notes?: string;
  repoId?: string;
  attachments?: ChatAttachment[];
}): Promise<{ report: import('../types').BrowserTestReport }> {
  const res = await fetch('/api/ai/browser-test', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      url: params.url,
      viewport: params.viewport,
      notes: params.notes || '',
      repoId: params.repoId || undefined,
      attachments: (params.attachments || [])
        .filter((a) => (a.kind === 'text' ? Boolean(a.textContent) : Boolean(a.data)))
        .map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          kind: a.kind,
          data: a.data,
          textContent: a.textContent,
        })),
    }),
  });
  return parseResponse(res);
}

export async function deleteRepoApi(repoId: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/repos/${encodeURIComponent(repoId)}`, {
    method: 'DELETE',
    cache: 'no-store',
  });
  return parseResponse(res);
}

export async function goalAdvisorApi(params: {
  settings: AISettings;
  projectName: string;
  mainGoal: string;
  repoId?: string;
  ideaItems?: IdeaItem[];
  roadmap?: ProjectRoadmap;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{
  reply: string;
  suggestedMainGoal: string | null;
  keyHighlights: string[];
  referencedFiles: string[];
  modelsUsed?: string[];
}> {
  const res = await fetch('/api/ai/goal-advisor', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      mainGoal: params.mainGoal,
      repoId: params.repoId,
      ideaItems: params.ideaItems || [],
      roadmap: params.roadmap || null,
      history: params.history.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      })),
    }),
  });
  return parseResponse(res);
}

export async function ideasChatApi(params: {
  settings: AISettings;
  projectName: string;
  mainGoal?: string;
  repoId?: string;
  ideaItems?: IdeaItem[];
  roadmap?: ProjectRoadmap;
  focusSection?: string;
  mode?: 'chat' | 'propose_ideas';
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{
  reply: string;
  suggestedIdeas: AISuggestedIdea[];
  referencedFiles: string[];
  modelsUsed?: string[];
}> {
  const res = await fetch('/api/ai/ideas-chat', {
    method: 'POST',
    headers: buildAIHeaders(params.settings),
    body: JSON.stringify({
      aiConfig: buildAIConfigBody(params.settings),
      projectName: params.projectName,
      mainGoal: params.mainGoal || '',
      repoId: params.repoId,
      ideaItems: params.ideaItems || [],
      roadmap: params.roadmap || null,
      focusSection: params.focusSection || '',
      mode: params.mode || 'chat',
      history: params.history.slice(-14).map((m) => ({
        role: m.role,
        content: m.content,
      })),
    }),
  });
  return parseResponse(res);
}

export async function generateImageApi(params: {
  settings: AISettings;
  prompt: string;
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '3:2' | '2:3';
}): Promise<{
  dataUrl: string;
  mimeType: string;
  aspectRatio: string;
  prompt: string;
}> {
  const res = await fetchWithTimeout(
    '/api/ai/generate-image',
    {
      method: 'POST',
      headers: buildAIHeaders(params.settings),
      body: JSON.stringify({
        aiConfig: buildAIConfigBody(params.settings),
        prompt: params.prompt,
        aspectRatio: params.aspectRatio || '16:9',
      }),
    },
    95_000
  );
  return parseResponse(res);
}
