export type AIProvider = 'server_gemini' | 'gemini' | 'openai' | 'anthropic' | 'custom';

export interface ProviderKeyConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface AISettings {
  provider: AIProvider;
  model: string;
  baseUrl: string;
  apiKey: string;
  githubToken: string;
  providerConfigs?: Partial<Record<Exclude<AIProvider, 'server_gemini'>, ProviderKeyConfig>>;
}

export interface RepoCommit {
  hash: string;
  date: string;
  message: string;
}

export interface RepoSummary {
  id: string;
  url: string;
  owner: string;
  repo: string;
  branch: string;
  lastSyncedAt: string;
  fileCount: number;
  lastCommit: string;
  commits: RepoCommit[];
}

export interface TreeEntry {
  path: string;
  name: string;
  type: 'file' | 'dir';
  size?: number;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'pdf' | 'text';
  data?: string;
  textContent?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  referencedFiles?: string[];
  attachments?: ChatAttachment[];
}

export type PriorityLevel = 'critical' | 'high' | 'medium' | 'low';

export interface StageItem {
  id: string;
  title: string;
  description: string;
  priority?: PriorityLevel;
  acceptanceCriteria?: string[];
  targetFiles: string[];
  prompt: string;
  commitMessage: string;
  done: boolean;
  autoChecked?: boolean;
  autoNote?: string;
  relatedIdeaIds?: string[];
  relatedIdeaNumbers?: number[];
  chatHistory?: ChatMessage[];
}

export interface RoadmapPhase {
  id: string;
  title: string;
  description: string;
  stages: StageItem[];
}

export interface ProjectRoadmap {
  summary: string;
  visionNotes: string;
  phases: RoadmapPhase[];
  updatedAt: string;
}

export type IdeaStatus = 'idea' | 'planned' | 'done';

export interface IdeaItem {
  id: string;
  number?: number;
  title: string;
  description: string;
  priority: PriorityLevel;
  status: IdeaStatus;
  autoChecked?: boolean;
  autoNote?: string;
  createdAt: string;
}

export type IdeaEvaluationVerdict = 'good' | 'needs_refinement' | 'risky';

export interface IdeaEvaluation {
  verdict: IdeaEvaluationVerdict;
  verdictLabel: string;
  valueAnalysis: string;
  technicalFit: string;
  risksAndCosts: string;
  recommendation: string;
  readyToAdd: boolean;
  suggestedIdea: {
    title: string;
    description: string;
    priority: PriorityLevel;
  } | null;
}

export interface IssueItem {
  id: string;
  title: string;
  severity: PriorityLevel;
  category: string;
  whyProblem: string;
  solution: string;
  targetFiles: string[];
  prompt: string;
  commitMessage: string;
  status: 'open' | 'resolved';
  resolvedNote?: string;
  resolvedCommit?: string;
  chatHistory?: ChatMessage[];
}

export interface ProjectCritique {
  overview: string;
  strengths: string[];
  weaknesses: string[];
  architectureNotes: string;
  nextPriority: string;
  reviewedAt: string;
  commitHash?: string;
  referencedFiles?: string[];
}

export interface AuditDimensionScore {
  id: string;
  label: string;
  score: number;
  reason: string;
}

export interface AuditMissingItem {
  title: string;
  category: string;
  whyNeeded: string;
  priority: PriorityLevel;
}

export interface AuditWeakness {
  area: string;
  problem: string;
  impact: string;
  fix: string;
}

export interface AuditSuggestedIdea {
  title: string;
  description: string;
  impact: string;
  priority: PriorityLevel;
}

export interface ProjectAudit {
  isComplete: boolean;
  verdict: 'ready' | 'almost_ready' | 'incomplete';
  verdictLabel: string;
  overallScore: number;
  summary: string;
  scores: AuditDimensionScore[];
  monetizationNotes: string;
  missingItems: AuditMissingItem[];
  weaknesses: AuditWeakness[];
  suggestedIdeas: AuditSuggestedIdea[];
  auditedAt: string;
  commitHash?: string;
  repoId?: string;
  referencedFiles?: string[];
}

export interface MonetizationRevenueModel {
  title: string;
  howItWorks: string;
  priceRange: string;
  fitLevel: 'best' | 'good' | 'later';
  effort: 'low' | 'medium' | 'high';
}

export interface MonetizationActionStep {
  id: string;
  step: string;
  detail: string;
  priority: PriorityLevel;
  timeframe: string;
  targetFiles?: string[];
  prompt: string;
  commitMessage: string;
  done: boolean;
  autoChecked?: boolean;
  autoNote?: string;
  resolvedCommit?: string;
}

export interface MonetizationIdea {
  title: string;
  description: string;
  expectedImpact: string;
  priority: PriorityLevel;
  prompt?: string;
}

export interface MonetizationIdeaEvaluation {
  ideaTitle: string;
  riskLevel: 'high' | 'medium' | 'low';
  verdict: string;
  reason: string;
  betterAlternative: string;
}

export interface MonetizationAnalysis {
  isMonetizable: boolean;
  verdict: 'high' | 'medium' | 'low';
  verdictLabel: string;
  score: number;
  summary: string;
  targetCustomers: string[];
  revenueModels: MonetizationRevenueModel[];
  blockers: string[];
  ideaEvaluations?: MonetizationIdeaEvaluation[];
  actionPlan: MonetizationActionStep[];
  practicalIdeas: MonetizationIdea[];
  analyzedAt: string;
  commitHash?: string;
  referencedFiles?: string[];
}

export interface ProjectReview {
  critique: ProjectCritique | null;
  issues: IssueItem[];
  audit?: ProjectAudit | null;
  monetization?: MonetizationAnalysis | null;
  chatHistory?: ChatMessage[];
  monetizationChatHistory?: ChatMessage[];
  lastCheckedCommit?: string;
  lastReviewedCommit?: string;
  lastReviewedRepoId?: string;
}

export interface SyncReport {
  summary: string;
  checkedAt: string;
  commitHash?: string;
  completedStageIds: Array<{ id: string; note: string }>;
  completedIdeaIds: Array<{ id: string; note: string }>;
  resolvedIssueIds: Array<{ id: string; note: string; commit?: string }>;
  completedMonetizationStepIds?: Array<{ id: string; note: string; commit?: string }>;
  flaggedNotes: Array<{ target: string; note: string }>;
  newIssues: Array<Omit<IssueItem, 'id' | 'status' | 'chatHistory'>>;
  referencedFiles?: string[];
}

export interface ComponentStyleIssue {
  area: string;
  problem: string;
  suggestion: string;
  severity: PriorityLevel;
}

export interface ComponentDesignReview {
  filePath: string;
  mode: 'critique' | 'restyle';
  userRequest?: string;
  score: number;
  summary: string;
  strengths: string[];
  styleIssues: ComponentStyleIssue[];
  modernizationIdeas: string[];
  changeExplanation?: string;
  prompt: string;
  commitMessage: string;
  updatedCode?: string;
  diffStats?: { added: number; removed: number };
  updatedAt: string;
}

export interface ProjectData {
  id: string;
  name: string;
  repoUrl: string;
  repoId?: string;
  repoMeta?: RepoSummary;
  ideas: string;
  ideaItems?: IdeaItem[];
  roadmap: ProjectRoadmap;
  review?: ProjectReview;
  designReviews?: Record<string, ComponentDesignReview>;
  lastSyncReport?: SyncReport | null;
  chatHistory: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export type ActiveTab = 'roadmap' | 'review' | 'design' | 'ideas' | 'chat' | 'repo' | 'settings';
