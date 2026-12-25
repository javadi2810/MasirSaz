'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderGit2,
  GitBranch,
  Lightbulb,
  ListChecks,
  Loader2,
  Menu,
  MessageSquare,
  Moon,
  MoreVertical,
  Palette,
  Plus,
  RefreshCw,
  ScanSearch,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  AISettings,
  AuditSuggestedIdea,
  ChatMessage,
  GoalItem,
  IdeaItem,
  IssueItem,
  PriorityLevel,
  ProjectCritique,
  ProjectData,
  ProjectRoadmap,
  RepoSummary,
  RoadmapPhase,
  StageItem,
  SyncReport,
} from '@/types';
import {
  checkRepoUpdatesApi,
  cloneRepoApi,
  fetchClonedRepos,
  fetchHealth,
  generateRoadmapApi,
  linkIdeasToRoadmapApi,
  pullRepoApi,
  reviewProjectApi,
  runFinalAuditApi,
  syncAfterPullApi,
  type RemoteUpdateStatus,
} from '@/lib/api';
import {
  createDefaultProject,
  DEFAULT_AI_SETTINGS,
  getNextIdeaNumber,
  getRoadmapStats,
  loadActiveProjectId,
  loadAISettings,
  loadAutoPullEnabled,
  loadProjects,
  loadTheme,
  makeId,
  normalizeIdeaNumbers,
  saveActiveProjectId,
  saveAISettings,
  saveAutoPullEnabled,
  saveProjects,
  saveTheme,
} from '@/lib/storage';
import { RoadmapView } from '@/components/RoadmapView';
import { ReviewView } from '@/components/ReviewView';
import { DesignStudioView } from '@/components/DesignStudioView';
import { IdeasView } from '@/components/IdeasView';
import { ChatView } from '@/components/ChatView';
import { RepoView } from '@/components/RepoView';
import { SettingsView } from '@/components/SettingsView';
import { StageRefineDrawer } from '@/components/StageRefineDrawer';
import { IssueRefineDrawer } from '@/components/IssueRefineDrawer';
import { IdeaRefineDrawer } from '@/components/IdeaRefineDrawer';
import { StageEditModal } from '@/components/StageEditModal';
import { NewProjectModal } from '@/components/NewProjectModal';
import { SectionHelpButton } from '@/components/SectionHelpButton';
import { SiteGuideModal } from '@/components/SiteGuideModal';
import { PWAInstallButton } from '@/components/PWAInstallButton';

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: typeof ListChecks;
}> = [
  { id: 'roadmap', label: 'نقشه راه', icon: ListChecks },
  { id: 'review', label: 'نقد و ایرادات', icon: ScanSearch },
  { id: 'design', label: 'طراحی و استایل', icon: Palette },
  { id: 'ideas', label: 'ایده‌ها', icon: Lightbulb },
  { id: 'chat', label: 'گفتگو با AI', icon: MessageSquare },
  { id: 'repo', label: 'ریپازیتوری', icon: FolderGit2 },
  { id: 'settings', label: 'تنظیمات', icon: Settings },
];

export function MasirSazApp() {
  const [hydrated, setHydrated] = useState(false);
  const [projects, setProjects] = useState<ProjectData[]>(() => [createDefaultProject()]);
  const [activeProjectId, setActiveProjectId] = useState<string>('proj_default');
  const [activeTab, setActiveTab] = useState<ActiveTab>('roadmap');
  const [aiSettings, setAISettings] = useState<AISettings>(() => ({ ...DEFAULT_AI_SETTINGS }));
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [autoPullEnabled, setAutoPullEnabled] = useState(true);

  useEffect(() => {
    const loaded = loadProjects();
    setProjects(loaded);
    setActiveProjectId(loadActiveProjectId(loaded));
    setAISettings(loadAISettings());
    setTheme(loadTheme());
    setAutoPullEnabled(loadAutoPullEnabled());
    try {
      const requestedTab = new URLSearchParams(window.location.search).get('tab');
      if (
        requestedTab === 'roadmap' ||
        requestedTab === 'review' ||
        requestedTab === 'design' ||
        requestedTab === 'ideas' ||
        requestedTab === 'chat' ||
        requestedTab === 'repo' ||
        requestedTab === 'settings'
      ) {
        setActiveTab(requestedTab);
      }
    } catch {
      // ignore invalid URL
    }
    setHydrated(true);
  }, []);
  const [hasServerGeminiKey, setHasServerGeminiKey] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [siteGuideOpen, setSiteGuideOpen] = useState(false);
  const [quickPullingIds, setQuickPullingIds] = useState<Record<string, boolean>>({});
  const [syncingProjectIds, setSyncingProjectIds] = useState<Record<string, boolean>>({});
  const [reviewLoadingIds, setReviewLoadingIds] = useState<Record<string, boolean>>({});
  const [reviewErrorsById, setReviewErrorsById] = useState<Record<string, string>>({});
  const [auditLoadingIds, setAuditLoadingIds] = useState<Record<string, boolean>>({});
  const [auditErrorsById, setAuditErrorsById] = useState<Record<string, string>>({});
  const [showSyncReport, setShowSyncReport] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [repoSyncStatuses, setRepoSyncStatuses] = useState<
    Record<
      string,
      {
        state: 'idle' | 'checking' | 'synced' | 'needs_pull' | 'error';
        status?: RemoteUpdateStatus;
        error?: string;
      }
    >
  >({});
  const [checkingAllRepos, setCheckingAllRepos] = useState(false);
  const [pullingProjectIds, setPullingProjectIds] = useState<Record<string, boolean>>({});
  const [pullingAllRepos, setPullingAllRepos] = useState(false);
  const projectsRef = useRef(projects);
  const aiSettingsRef = useRef(aiSettings);
  const autoPullEnabledRef = useRef(autoPullEnabled);
  const checkingReposRef = useRef(false);
  const pullingIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);
  useEffect(() => {
    aiSettingsRef.current = aiSettings;
  }, [aiSettings]);
  useEffect(() => {
    autoPullEnabledRef.current = autoPullEnabled;
    if (hydrated) {
      saveAutoPullEnabled(autoPullEnabled);
    }
  }, [autoPullEnabled, hydrated]);
  const autoReviewAttemptSetRef = useRef<Set<string>>(new Set());
  const reviewInFlightSetRef = useRef<Set<string>>(new Set());

  // Per-stage AI refine drawer state
  const [refineTarget, setRefineTarget] = useState<{
    phaseId: string;
    stageId: string;
  } | null>(null);

  // Per-issue AI refine drawer state
  const [refineIssueId, setRefineIssueId] = useState<string | null>(null);

  // Per-idea AI refine drawer state
  const [refineIdeaId, setRefineIdeaId] = useState<string | null>(null);

  // Manual stage add/edit modal state
  const [editTarget, setEditTarget] = useState<{
    phase: RoadmapPhase;
    stage: StageItem | null;
  } | null>(null);

  // Cross-tab navigation between Ideas and Roadmap
  const [focusIdeaId, setFocusIdeaId] = useState<string | null>(null);
  const [roadmapIdeaFilter, setRoadmapIdeaFilter] = useState<number | null>(null);
  const [linkingIdeaIds, setLinkingIdeaIds] = useState<Record<string, boolean>>({});
  const [generatingRoadmapIds, setGeneratingRoadmapIds] = useState<Record<string, boolean>>({});
  const [sidebarRepoSearch, setSidebarRepoSearch] = useState('');
  const [projectSwitcherOpen, setProjectSwitcherOpen] = useState(false);
  const [openSidebarMenuId, setOpenSidebarMenuId] = useState<string | null>(null);
  const [repoBarExpanded, setRepoBarExpanded] = useState(false);
  const [pendingAutoClone, setPendingAutoClone] = useState<{
    projectId: string;
    url: string;
  } | null>(null);

  const handleClearFocusIdea = useCallback(() => setFocusIdeaId(null), []);
  const handleClearRoadmapIdeaFilter = useCallback(() => setRoadmapIdeaFilter(null), []);

  const handleChangeAISettings = useCallback((next: AISettings): boolean => {
    aiSettingsRef.current = next;
    setAISettings(next);
    return saveAISettings(next);
  }, []);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = (text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  };

  useEffect(() => {
    if (!hydrated) return;
    const ok = saveProjects(projects);
    if (!ok) {
      showToast(
        'حافظه مرورگر پر شده است؛ ممکن است آخرین تغییرات همه ریپازیتوری‌ها ذخیره نشده باشد. پروژه غیرضروری یا فایل سنگین را پاک کنید.',
        'err'
      );
    }
  }, [projects, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveActiveProjectId(activeProjectId);
  }, [activeProjectId, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveAISettings(aiSettings);
  }, [aiSettings, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveTheme(theme);
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme, hydrated]);

  const checkProjectsGitHubStatus = useCallback(
    async (list?: ProjectData[], opts?: { quiet?: boolean }) => {
      if (checkingReposRef.current) return;
      const targets = (list || projectsRef.current).filter((p) => Boolean(p.repoId));
      if (targets.length === 0) return;

      checkingReposRef.current = true;
      if (!opts?.quiet) {
        setCheckingAllRepos(true);
        setRepoSyncStatuses((prev) => {
          const next = { ...prev };
          for (const p of targets) {
            if (p.repoId) {
              next[p.repoId] = { ...next[p.repoId], state: 'checking' };
            }
          }
          return next;
        });
      }

      try {
        await Promise.all(
          targets.map(async (p) => {
            const rid = p.repoId!;
            if (pullingIdsRef.current.has(p.id)) return;
            try {
              const st = await checkRepoUpdatesApi(rid, aiSettingsRef.current);
              if (st.hasUpdates && autoPullEnabledRef.current && !pullingIdsRef.current.has(p.id)) {
                pullingIdsRef.current.add(p.id);
                setPullingProjectIds((prev) => ({ ...prev, [p.id]: true }));
                try {
                  const pulled = await pullRepoApi(rid, aiSettingsRef.current);
                  const latestHash = pulled.repo.commits?.[0]?.hash || '';
                  setProjects((prev) =>
                    prev.map((item) =>
                      item.id === p.id
                        ? {
                            ...item,
                            repoId: pulled.repo.id,
                            repoUrl: pulled.repo.url,
                            repoMeta: pulled.repo,
                            updatedAt: new Date().toISOString(),
                          }
                        : item
                    )
                  );
                  setRepoSyncStatuses((prev) => ({
                    ...prev,
                    [pulled.repo.id]: {
                      state: 'synced',
                      status: {
                        repoId: pulled.repo.id,
                        url: pulled.repo.url,
                        branch: pulled.repo.branch,
                        localHash: latestHash,
                        remoteHash: latestHash || null,
                        hasUpdates: false,
                        checkedAt: new Date().toISOString(),
                      },
                    },
                  }));
                  showToast(
                    latestHash
                      ? `کامیت جدید در «${p.name}» خودکار Pull شد (${latestHash}).`
                      : `«${p.name}» خودکار با گیت‌هاب همگام شد.`
                  );
                } catch (pullErr) {
                  setRepoSyncStatuses((prev) => ({
                    ...prev,
                    [rid]: {
                      state: 'needs_pull',
                      status: st,
                      error: pullErr instanceof Error ? pullErr.message : 'خطا در Pull خودکار',
                    },
                  }));
                } finally {
                  pullingIdsRef.current.delete(p.id);
                  setPullingProjectIds((prev) => {
                    const next = { ...prev };
                    delete next[p.id];
                    return next;
                  });
                }
                return;
              }

              setRepoSyncStatuses((prev) => ({
                ...prev,
                [rid]: {
                  state: st.hasUpdates ? 'needs_pull' : 'synced',
                  status: st,
                },
              }));
            } catch (err) {
              setRepoSyncStatuses((prev) => ({
                ...prev,
                [rid]: {
                  state: 'error',
                  error: err instanceof Error ? err.message : 'خطا در بررسی گیت‌هاب',
                },
              }));
            }
          })
        );
      } finally {
        checkingReposRef.current = false;
        if (!opts?.quiet) {
          setCheckingAllRepos(false);
        }
      }
    },
    []
  );

  // Initial server health & already-cloned repos sync
  useEffect(() => {
    fetchHealth()
      .then((h) => setHasServerGeminiKey(h.hasServerGeminiKey))
      .catch(() => {});

    fetchClonedRepos()
      .then(({ repos }) => {
        if (!repos.length) return;
        const prev = projectsRef.current;
        const matchedRepoIds = new Set<string>();
        const updated = prev.map((p) => {
          const match = repos.find(
            (r) =>
              (p.repoId && r.id === p.repoId) ||
              (p.repoUrl && r.url.toLowerCase() === p.repoUrl.toLowerCase())
          );
          if (!match) return p;
          matchedRepoIds.add(match.id);
          return { ...p, repoId: match.id, repoUrl: match.url, repoMeta: match };
        });

        const unmatchedRepos = repos.filter((r) => !matchedRepoIds.has(r.id));
        let syncedList: ProjectData[] = updated;

        if (unmatchedRepos.length > 0) {
          const now = new Date().toISOString();
          const autoProjects: ProjectData[] = unmatchedRepos.map((r) => ({
            id: `proj_repo_${r.id}`,
            name: r.repo,
            repoUrl: r.url,
            repoId: r.id,
            repoMeta: r,
            ideas: '',
            ideaItems: [],
            roadmap: { summary: '', visionNotes: '', phases: [], updatedAt: now },
            review: {
              critique: null,
              issues: [],
              audit: null,
              monetization: null,
              chatHistory: [],
              monetizationChatHistory: [],
            },
            designReviews: {},
            lastSyncReport: null,
            chatHistory: [],
            createdAt: r.lastSyncedAt || now,
            updatedAt: r.lastSyncedAt || now,
          }));

          // Drop the untouched placeholder default project if real cloned repos exist
          const filtered = updated.filter((p) => {
            if (p.id !== 'proj_default') return true;
            const isEmpty =
              !p.repoId &&
              !p.repoUrl &&
              !p.mainGoal?.trim() &&
              !(p.goals?.length) &&
              !p.ideas.trim() &&
              (p.ideaItems?.length || 0) === 0 &&
              p.roadmap.phases.length === 0 &&
              !p.review?.critique;
            return !isEmpty;
          });

          syncedList = [...filtered, ...autoProjects];
        }

        projectsRef.current = syncedList;
        setProjects(syncedList);
        setActiveProjectId((curr) => {
          if (syncedList.length > 0 && !syncedList.some((p) => p.id === curr)) {
            return syncedList[0].id;
          }
          return curr;
        });

        window.setTimeout(() => {
          void checkProjectsGitHubStatus(syncedList);
        }, 400);
      })
      .catch(() => {});
  }, [checkProjectsGitHubStatus]);

  // Continuously check connected GitHub repos for new commits (every 15s + on tab focus)
  useEffect(() => {
    if (!hydrated) return;
    const runCheck = () => {
      if (document.hidden) return;
      void checkProjectsGitHubStatus(undefined, { quiet: true });
    };
    const id = window.setInterval(runCheck, 15_000);
    window.addEventListener('focus', runCheck);
    document.addEventListener('visibilitychange', runCheck);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', runCheck);
      document.removeEventListener('visibilitychange', runCheck);
    };
  }, [hydrated, checkProjectsGitHubStatus]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const quickPulling = Boolean(quickPullingIds[activeProject.id]);
  const linkingIdeas = Boolean(linkingIdeaIds[activeProject.id]);
  const generatingRoadmap = Boolean(generatingRoadmapIds[activeProject.id]);
  const syncingAfterPull = Boolean(syncingProjectIds[activeProject.id]);
  const reviewLoading = Boolean(reviewLoadingIds[activeProject.id]);
  const reviewError = reviewErrorsById[activeProject.id] || '';
  const auditLoading = Boolean(auditLoadingIds[activeProject.id]);
  const auditError = auditErrorsById[activeProject.id] || '';

  const stats = useMemo(
    () => getRoadmapStats(activeProject.roadmap),
    [activeProject.roadmap]
  );

  const updateProjectById = useCallback(
    (targetId: string, updater: (prev: ProjectData) => ProjectData) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === targetId
            ? { ...updater(p), updatedAt: new Date().toISOString() }
            : p
        )
      );
    },
    []
  );

  const updateActiveProject = (updater: (prev: ProjectData) => ProjectData) => {
    updateProjectById(activeProject.id, updater);
  };

  const handleSelectProject = useCallback(
    (project: ProjectData) => {
      setActiveProjectId(project.id);
      setProjectSwitcherOpen(false);
      setMobileMenuOpen(false);
      // Clear transient UI overlays/filters belonging to the previous repository
      setRefineTarget(null);
      setRefineIssueId(null);
      setRefineIdeaId(null);
      setEditTarget(null);
      setFocusIdeaId(null);
      setRoadmapIdeaFilter(null);
      setShowSyncReport(false);
      if (project.repoMeta) {
        showToast(`پروژه فعال: ${project.repoMeta.owner}/${project.repoMeta.repo}`);
      } else {
        showToast(`پروژه فعال: ${project.name}`);
      }
    },
    []
  );

  // Keep the active/selected repository vertically centered (and first/last fully visible) inside My Projects scroll containers
  useEffect(() => {
    const centerActiveProject = () => {
      const lists = document.querySelectorAll<HTMLElement>('[data-sidebar-projects-list="true"]');
      lists.forEach((container) => {
        const activeRow = container.querySelector<HTMLElement>('[data-active-project="true"]');
        if (!activeRow || container.clientHeight === 0) return;

        if (activeRow === container.firstElementChild) {
          container.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        if (activeRow === container.lastElementChild) {
          container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
          return;
        }

        const containerRect = container.getBoundingClientRect();
        const rowRect = activeRow.getBoundingClientRect();
        const targetScrollTop =
          container.scrollTop +
          (rowRect.top - containerRect.top) -
          (container.clientHeight - rowRect.height) / 2;
        container.scrollTo({
          top: Math.max(0, targetScrollTop),
          behavior: 'smooth',
        });
      });
    };
    const raf = window.requestAnimationFrame(centerActiveProject);
    const timer = window.setTimeout(centerActiveProject, 90);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [activeProjectId, mobileMenuOpen, projectSwitcherOpen, projects.length, hydrated]);

  const handleToggleStageDone = (phaseId: string, stageId: string) => {
    updateActiveProject((p) => ({
      ...p,
      roadmap: {
        ...p.roadmap,
        updatedAt: new Date().toISOString(),
        phases: p.roadmap.phases.map((ph) =>
          ph.id !== phaseId
            ? ph
            : {
                ...ph,
                stages: ph.stages.map((st) =>
                  st.id === stageId ? { ...st, done: !st.done } : st
                ),
              }
        ),
      },
    }));
  };

  const handleSaveStageHistory = (stageId: string, nextHistory: ChatMessage[]) => {
    updateActiveProject((p) => ({
      ...p,
      roadmap: {
        ...p.roadmap,
        phases: p.roadmap.phases.map((ph) => ({
          ...ph,
          stages: ph.stages.map((st) =>
            st.id === stageId ? { ...st, chatHistory: nextHistory } : st
          ),
        })),
      },
    }));
  };

  const handleApplyStageUpdate = (
    stageId: string,
    patch: Partial<
      Pick<
        StageItem,
        | 'title'
        | 'description'
        | 'priority'
        | 'acceptanceCriteria'
        | 'targetFiles'
        | 'prompt'
        | 'commitMessage'
        | 'relatedIdeaIds'
        | 'relatedIdeaNumbers'
      >
    >,
    nextHistory: ChatMessage[]
  ) => {
    updateActiveProject((p) => ({
      ...p,
      roadmap: {
        ...p.roadmap,
        updatedAt: new Date().toISOString(),
        phases: p.roadmap.phases.map((ph) => ({
          ...ph,
          stages: ph.stages.map((st) =>
            st.id === stageId ? { ...st, ...patch, chatHistory: nextHistory } : st
          ),
        })),
      },
    }));
    showToast('تغییرات هوش مصنوعی روی مرحله اعمال شد.');
  };

  const handleReviewCompleted = (
    targetProjectId: string,
    repoId: string,
    critique: ProjectCritique,
    issues: IssueItem[],
    commitHash?: string
  ) => {
    const normalizedCritique: ProjectCritique = {
      ...critique,
      commitHash: commitHash || critique.commitHash,
    };
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== targetProjectId) return p;
        // Ignore stale response if user switched repository while review was running
        if (p.repoId && p.repoId !== repoId) return p;
        return {
          ...p,
          review: {
            ...(p.review || { critique: null, issues: [] }),
            critique: normalizedCritique,
            issues,
            audit: p.review?.audit || null,
            lastCheckedCommit: commitHash || p.review?.lastCheckedCommit,
            lastReviewedCommit: commitHash || p.review?.lastReviewedCommit,
            lastReviewedRepoId: repoId,
          },
          updatedAt: new Date().toISOString(),
        };
      })
    );
    showToast('نقد و بررسی پروژه با آخرین کلون همگام شد.');
  };

  const runProjectReview = async (
    targetProject: ProjectData,
    opts: { silent?: boolean } = {}
  ) => {
    const repoId = targetProject.repoId;
    if (!repoId) return;
    const inFlightKey = `${targetProject.id}:${repoId}`;
    if (reviewInFlightSetRef.current.has(inFlightKey)) return;

    const latestCommit = targetProject.repoMeta?.commits?.[0]?.hash || '';
    autoReviewAttemptSetRef.current.add(`${targetProject.id}:${repoId}:${latestCommit}`);
    reviewInFlightSetRef.current.add(inFlightKey);
    setReviewLoadingIds((prev) => ({ ...prev, [targetProject.id]: true }));
    setReviewErrorsById((prev) => ({ ...prev, [targetProject.id]: '' }));

    try {
      const sameRepo =
        !targetProject.review?.lastReviewedRepoId ||
        targetProject.review.lastReviewedRepoId === repoId;
      const existingIssues = sameRepo ? targetProject.review?.issues || [] : [];

      const res = await reviewProjectApi({
        settings: aiSettingsRef.current,
        projectName: targetProject.name,
        ideas: targetProject.ideas,
        ideaItems: targetProject.ideaItems || [],
        roadmap: targetProject.roadmap,
        monetization: targetProject.review?.monetization || null,
        designReviews: targetProject.designReviews || {},
        lastSyncReport: targetProject.lastSyncReport || null,
        repoId,
        existingIssues,
      });

      const existingResolvedMap = new Map(
        existingIssues
          .filter((i) => i.status === 'resolved')
          .map((i) => [i.title.trim().toLowerCase(), i])
      );

      const normalized: IssueItem[] = (res.issues || []).map((raw) => {
        const key = String(raw.title || '').trim().toLowerCase();
        const prevResolved = existingResolvedMap.get(key);
        const sev: PriorityLevel =
          raw.severity === 'critical' ||
          raw.severity === 'high' ||
          raw.severity === 'medium' ||
          raw.severity === 'low'
            ? raw.severity
            : 'medium';
        return {
          id: raw.id || makeId('issue'),
          title: String(raw.title || 'ایراد بدون عنوان'),
          severity: sev,
          category: String(raw.category || 'عمومی'),
          whyProblem: String(raw.whyProblem || ''),
          solution: String(raw.solution || ''),
          targetFiles: Array.isArray(raw.targetFiles) ? raw.targetFiles : [],
          prompt: String(raw.prompt || ''),
          commitMessage: String(raw.commitMessage || 'fix: resolve reported issue'),
          status: prevResolved ? 'resolved' : raw.status === 'resolved' ? 'resolved' : 'open',
          resolvedNote: prevResolved?.resolvedNote,
          resolvedCommit: prevResolved?.resolvedCommit,
        };
      });

      const resolvedCommitHash = res.headCommitHash || latestCommit || undefined;
      autoReviewAttemptSetRef.current.add(
        `${targetProject.id}:${repoId}:${resolvedCommitHash || latestCommit}`
      );
      handleReviewCompleted(
        targetProject.id,
        repoId,
        res.critique,
        normalized,
        resolvedCommitHash
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در نقد و بررسی پروژه.';
      setReviewErrorsById((prev) => ({ ...prev, [targetProject.id]: msg }));
      if (!opts.silent) {
        showToast(msg, 'err');
      }
    } finally {
      reviewInFlightSetRef.current.delete(inFlightKey);
      setReviewLoadingIds((prev) => ({ ...prev, [targetProject.id]: false }));
    }
  };

  const handleRunFinalAudit = async () => {
    const repoId = activeProject.repoId;
    const targetProjectId = activeProject.id;
    if (!repoId || auditLoadingIds[targetProjectId]) return;
    setAuditLoadingIds((prev) => ({ ...prev, [targetProjectId]: true }));
    setAuditErrorsById((prev) => ({ ...prev, [targetProjectId]: '' }));
    try {
      const { audit } = await runFinalAuditApi({
        settings: aiSettingsRef.current,
        projectName: activeProject.name,
        ideas: activeProject.ideas,
        ideaItems: activeProject.ideaItems || [],
        roadmap: activeProject.roadmap,
        issues: activeProject.review?.issues || [],
        repoId,
      });
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== targetProjectId) return p;
          if (p.repoId && p.repoId !== repoId) return p;
          const current = p.review || { critique: null, issues: [] };
          return {
            ...p,
            review: { ...current, audit },
            updatedAt: new Date().toISOString(),
          };
        })
      );
      showToast('ممیزی نهایی پروژه و امتیازدهی ستاره‌ای آماده شد.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در بررسی نهایی پروژه.';
      setAuditErrorsById((prev) => ({ ...prev, [targetProjectId]: msg }));
      showToast(msg, 'err');
    } finally {
      setAuditLoadingIds((prev) => ({ ...prev, [targetProjectId]: false }));
    }
  };

  const handleAddSuggestedIdea = (idea: AuditSuggestedIdea) => {
    updateActiveProject((p) => {
      const existing = p.ideaItems || [];
      if (existing.some((i) => i.title.trim().toLowerCase() === idea.title.trim().toLowerCase())) {
        return p;
      }
      const nextItem: IdeaItem = {
        id: makeId('idea'),
        number: getNextIdeaNumber(existing),
        title: idea.title,
        description: idea.description,
        priority: idea.priority,
        status: 'idea',
        createdAt: new Date().toISOString(),
      };
      return { ...p, ideaItems: [nextItem, ...existing] };
    });
    showToast(`ایده «${idea.title}» به لیست ایده‌ها اضافه شد.`);
  };

  const handleAutoLinkIdeasToRoadmap = async () => {
    const targetProject = activeProject;
    const targetProjectId = targetProject.id;
    if (linkingIdeaIds[targetProjectId]) return;
    const ideaItems = normalizeIdeaNumbers(targetProject.ideaItems || []);
    if (ideaItems.length === 0) {
      showToast('ابتدا حداقل یک ایده ثبت کنید.', 'err');
      return;
    }
    const hasStages = (targetProject.roadmap.phases || []).some((ph) => ph.stages.length > 0);
    if (!hasStages) {
      showToast('هنوز مرحله‌ای در نقشه راه وجود ندارد.', 'err');
      return;
    }
    setLinkingIdeaIds((prev) => ({ ...prev, [targetProjectId]: true }));
    try {
      const res = await linkIdeasToRoadmapApi({
        settings: aiSettingsRef.current,
        projectName: targetProject.name,
        ideaItems,
        roadmap: targetProject.roadmap,
      });

      const linkedIdeaIds = new Set<string>();
      const linkedIdeaNums = new Set<number>();
      Object.values(res.links || {}).forEach((entry) => {
        entry.relatedIdeaIds.forEach((id) => linkedIdeaIds.add(id));
        entry.relatedIdeaNumbers.forEach((num) => linkedIdeaNums.add(num));
      });

      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== targetProjectId) return p;
          const nextPhases = (p.roadmap.phases || []).map((ph) => ({
            ...ph,
            stages: (ph.stages || []).map((st) => {
              const link = res.links?.[st.id];
              if (!link) return st;
              return {
                ...st,
                relatedIdeaIds: link.relatedIdeaIds,
                relatedIdeaNumbers: link.relatedIdeaNumbers,
              };
            }),
          }));
          const nextIdeas = normalizeIdeaNumbers(p.ideaItems || []).map((item) => {
            if (item.status === 'done') return item;
            const isLinked =
              linkedIdeaIds.has(item.id) ||
              (typeof item.number === 'number' && linkedIdeaNums.has(item.number));
            return isLinked ? { ...item, status: 'planned' as const } : item;
          });
          return {
            ...p,
            roadmap: {
              ...p.roadmap,
              phases: nextPhases,
              updatedAt: new Date().toISOString(),
            },
            ideaItems: nextIdeas,
            updatedAt: new Date().toISOString(),
          };
        })
      );

      if (res.missingIdeaNumbers.length > 0) {
        showToast(
          `${res.linkedStageCount} مرحله متصل شد. ایده${res.missingIdeaNumbers.length > 1 ? 'های' : ''} ${res.missingIdeaNumbers.map((n) => `#${n}`).join('، ')} هنوز مرحله‌ای ندارند.`
        );
      } else {
        showToast(`همه ایده‌ها به ${res.linkedStageCount} مرحله نقشه راه متصل شدند.`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'خطا در اتصال خودکار مراحل به ایده‌ها.',
        'err'
      );
    } finally {
      setLinkingIdeaIds((prev) => ({ ...prev, [targetProjectId]: false }));
    }
  };

  const handleGenerateRoadmapFromGoals = async (mode: 'create' | 'update') => {
    const targetProject = activeProject;
    const targetProjectId = targetProject.id;
    if (generatingRoadmapIds[targetProjectId]) return;
    const goals = targetProject.goals || [];
    const ideaItems = normalizeIdeaNumbers(targetProject.ideaItems || []);
    if (
      goals.length === 0 &&
      ideaItems.length === 0 &&
      !targetProject.ideas.trim() &&
      !targetProject.repoId
    ) {
      showToast('ابتدا حداقل یک هدف، ایده یا ریپازیتوری اضافه کنید.', 'err');
      return;
    }
    setGeneratingRoadmapIds((prev) => ({ ...prev, [targetProjectId]: true }));
    try {
      const res = await generateRoadmapApi({
        settings: aiSettingsRef.current,
        projectName: targetProject.name,
        ideas: targetProject.ideas,
        goals,
        ideaItems,
        repoId: targetProject.repoId,
        mode,
        currentRoadmap: mode === 'update' ? targetProject.roadmap : undefined,
      });
      const nextRoadmap: ProjectRoadmap = {
        summary: res.roadmap.summary || targetProject.roadmap.summary,
        visionNotes: res.roadmap.visionNotes || targetProject.roadmap.visionNotes,
        phases: (res.roadmap.phases || []).map((p, pi) => ({
          id: p.id || `phase-${pi + 1}`,
          title: p.title || `فاز ${pi + 1}`,
          description: p.description || '',
          stages: (p.stages || []).map((s, si) => ({
            id: s.id || `stage-${pi + 1}-${si + 1}`,
            title: s.title || `مرحله ${si + 1}`,
            description: s.description || '',
            priority: s.priority,
            acceptanceCriteria: Array.isArray(s.acceptanceCriteria) ? s.acceptanceCriteria : [],
            targetFiles: Array.isArray(s.targetFiles) ? s.targetFiles : [],
            prompt: s.prompt || '',
            commitMessage: s.commitMessage || 'feat: update implementation',
            done: Boolean(s.done),
            relatedGoalIds: Array.isArray(s.relatedGoalIds) ? s.relatedGoalIds : [],
            relatedIdeaIds: Array.isArray(s.relatedIdeaIds) ? s.relatedIdeaIds : [],
            relatedIdeaNumbers: Array.isArray(s.relatedIdeaNumbers) ? s.relatedIdeaNumbers : [],
          })),
        })),
        updatedAt: new Date().toISOString(),
      };
      updateProjectById(targetProject.id, (p) => {
        const plannedIds = new Set<string>();
        const plannedNums = new Set<number>();
        for (const ph of nextRoadmap.phases || []) {
          for (const st of ph.stages || []) {
            for (const id of st.relatedIdeaIds || []) plannedIds.add(id);
            for (const num of st.relatedIdeaNumbers || []) plannedNums.add(num);
          }
        }
        const nextIdeaItems = (p.ideaItems || []).map((item) => {
          if (item.status === 'done') return item;
          const isLinked =
            plannedIds.has(item.id) ||
            (typeof item.number === 'number' && plannedNums.has(item.number));
          return isLinked ? { ...item, status: 'planned' as const } : item;
        });
        return { ...p, roadmap: nextRoadmap, ideaItems: nextIdeaItems };
      });
      showToast(
        mode === 'update'
          ? 'نقشه راه بر اساس اهداف و ایده‌های جدید به‌روزرسانی شد.'
          : 'نقشه راه کامل پروژه از صفر ساخته شد!'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در ساخت نقشه راه.', 'err');
    } finally {
      setGeneratingRoadmapIds((prev) => ({ ...prev, [targetProjectId]: false }));
    }
  };

  const handleToggleIssueResolved = (issueId: string) => {
    updateActiveProject((p) => {
      const current = p.review || { critique: null, issues: [] };
      return {
        ...p,
        review: {
          ...current,
          issues: current.issues.map((item) =>
            item.id === issueId
              ? { ...item, status: item.status === 'resolved' ? 'open' : 'resolved' }
              : item
          ),
        },
      };
    });
  };

  const handleDeleteIssue = (issueId: string) => {
    updateActiveProject((p) => {
      const current = p.review || { critique: null, issues: [] };
      return {
        ...p,
        review: {
          ...current,
          issues: current.issues.filter((i) => i.id !== issueId),
        },
      };
    });
    showToast('ایراد حذف شد.');
  };

  const handleSaveIssueHistory = (issueId: string, nextHistory: ChatMessage[]) => {
    updateActiveProject((p) => {
      const current = p.review || { critique: null, issues: [] };
      return {
        ...p,
        review: {
          ...current,
          issues: current.issues.map((i) =>
            i.id === issueId ? { ...i, chatHistory: nextHistory } : i
          ),
        },
      };
    });
  };

  const handleApplyIssueUpdate = (
    issueId: string,
    patch: Partial<
      Pick<
        IssueItem,
        | 'title'
        | 'severity'
        | 'category'
        | 'whyProblem'
        | 'solution'
        | 'targetFiles'
        | 'prompt'
        | 'commitMessage'
      >
    >,
    nextHistory: ChatMessage[]
  ) => {
    updateActiveProject((p) => {
      const current = p.review || { critique: null, issues: [] };
      return {
        ...p,
        review: {
          ...current,
          issues: current.issues.map((i) =>
            i.id === issueId ? { ...i, ...patch, chatHistory: nextHistory } : i
          ),
        },
      };
    });
    showToast('پیشنهاد هوش مصنوعی روی ایراد اعمال شد.');
  };

  const handleSaveIdeaHistory = (ideaId: string, nextHistory: ChatMessage[]) => {
    updateActiveProject((p) => ({
      ...p,
      ideaItems: (p.ideaItems || []).map((item) =>
        item.id === ideaId ? { ...item, chatHistory: nextHistory } : item
      ),
    }));
  };

  const handleApplyIdeaUpdate = (
    ideaId: string,
    patch: Partial<
      Pick<
        IdeaItem,
        'title' | 'description' | 'priority' | 'prompt' | 'targetFiles' | 'commitMessage'
      >
    >,
    nextHistory?: ChatMessage[]
  ) => {
    updateActiveProject((p) => ({
      ...p,
      ideaItems: (p.ideaItems || []).map((item) =>
        item.id === ideaId
          ? {
              ...item,
              ...patch,
              ...(nextHistory ? { chatHistory: nextHistory } : {}),
            }
          : item
      ),
    }));
    showToast(nextHistory ? 'پیشنهاد هوش مصنوعی روی ایده اعمال شد.' : 'پرامپت ایده ذخیره شد.');
  };

  const handleAddIdeaToRoadmap = (idea: IdeaItem) => {
    const ideaNum = typeof idea.number === 'number' && idea.number > 0 ? idea.number : undefined;
    const defaultPrompt =
      idea.prompt?.trim() ||
      `این ایده را در پروژه «${activeProject.name}» پیاده‌سازی کن:\nعنوان: ${idea.title}\n${idea.description ? `توضیح: ${idea.description}\n` : ''}\nلطفاً ساختار فایل‌ها، فرانت‌اند، بک‌اند (در صورت نیاز)، نکات امنیتی و تست نهایی را کامل اجرا کن.`;

    updateActiveProject((p) => {
      const phases = p.roadmap.phases || [];
      const newStage: StageItem = {
        id: makeId('stage'),
        title: idea.title,
        description:
          idea.description ||
          `پیاده‌سازی ایده${ideaNum ? ` #${ideaNum}` : ''}: ${idea.title}`,
        priority: idea.priority,
        acceptanceCriteria: [
          `ایده «${idea.title}» کامل پیاده‌سازی و بدون خطا اجرا شود.`,
        ],
        targetFiles: Array.isArray(idea.targetFiles) ? idea.targetFiles : [],
        prompt: defaultPrompt,
        commitMessage: idea.commitMessage || 'feat: implement idea',
        done: false,
        relatedIdeaIds: [idea.id],
        relatedIdeaNumbers: ideaNum ? [ideaNum] : [],
      };

      const nextPhases: RoadmapPhase[] =
        phases.length > 0
          ? phases.map((ph, idx) =>
              idx === 0 ? { ...ph, stages: [...ph.stages, newStage] } : ph
            )
          : [
              {
                id: makeId('phase'),
                title: 'فاز ۱: اجرای ایده‌ها و ویژگی‌های اصلی',
                description: 'مراحلی که مستقیم از لیست ایده‌ها به نقشه راه اضافه شده‌اند.',
                stages: [newStage],
              },
            ];

      const nextIdeas: IdeaItem[] = (p.ideaItems || []).map((item) =>
        item.id === idea.id && item.status !== 'done'
          ? { ...item, status: 'planned' as const }
          : item
      );

      return {
        ...p,
        roadmap: {
          ...p.roadmap,
          phases: nextPhases,
          updatedAt: new Date().toISOString(),
        },
        ideaItems: nextIdeas,
      };
    });
    showToast(`ایده «${idea.title}» به نقشه راه اضافه شد.`);
  };

  const handleToggleMonetizationStepDone = (stepId: string) => {
    updateActiveProject((p) => {
      const currentReview = p.review || { critique: null, issues: [] };
      const mon = currentReview.monetization;
      if (!mon) return p;
      return {
        ...p,
        review: {
          ...currentReview,
          monetization: {
            ...mon,
            actionPlan: (mon.actionPlan || []).map((st) =>
              st.id === stepId ? { ...st, done: !st.done } : st
            ),
          },
        },
      };
    });
  };

  const handleSyncAfterPull = async (targetOverride?: ProjectData) => {
    const targetProject = targetOverride || activeProject;
    if (!targetProject.repoId || syncingProjectIds[targetProject.id]) {
      if (!targetProject.repoId) {
        setActiveTab('repo');
        showToast('ابتدا ریپازیتوری را کلون کن.', 'err');
      }
      return;
    }

    setSyncingProjectIds((prev) => ({ ...prev, [targetProject.id]: true }));
    try {
      const { report } = await syncAfterPullApi({
        settings: aiSettingsRef.current,
        projectName: targetProject.name,
        repoId: targetProject.repoId,
        roadmap: targetProject.roadmap,
        ideaItems: targetProject.ideaItems || [],
        issues: targetProject.review?.issues || [],
        monetizationSteps: targetProject.review?.monetization?.actionPlan || [],
      });

      const doneStageMap = new Map(report.completedStageIds.map((x) => [x.id, x.note]));
      const doneIdeaMap = new Map(report.completedIdeaIds.map((x) => [x.id, x.note]));
      const resolvedIssueMap = new Map(report.resolvedIssueIds.map((x) => [x.id, x]));
      const doneMonSteps = report.completedMonetizationStepIds || [];
      const doneMonStepMap = new Map(doneMonSteps.map((x) => [x.id, x]));

      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== targetProject.id) return p;

          const nextPhases = p.roadmap.phases.map((ph) => ({
            ...ph,
            stages: ph.stages.map((st) => {
              const note = doneStageMap.get(st.id);
              if (!note) return st;
              return { ...st, done: true, autoChecked: true, autoNote: note };
            }),
          }));

          const nextIdeas: IdeaItem[] = (p.ideaItems || []).map((idea) => {
            const note = doneIdeaMap.get(idea.id);
            if (!note) return idea;
            return { ...idea, status: 'done', autoChecked: true, autoNote: note };
          });

          const currentReview = p.review || { critique: null, issues: [] };
          const updatedIssues: IssueItem[] = currentReview.issues.map((issue) => {
            const found = resolvedIssueMap.get(issue.id);
            if (!found) return issue;
            return {
              ...issue,
              status: 'resolved',
              resolvedNote: found.note,
              resolvedCommit: found.commit || report.commitHash,
            };
          });

          const updatedMonetization = currentReview.monetization
            ? {
                ...currentReview.monetization,
                actionPlan: (currentReview.monetization.actionPlan || []).map((step) => {
                  const found = doneMonStepMap.get(step.id);
                  if (!found) return step;
                  return {
                    ...step,
                    done: true,
                    autoChecked: true,
                    autoNote: found.note,
                    resolvedCommit: found.commit || report.commitHash,
                  };
                }),
              }
            : currentReview.monetization;

          const existingTitles = new Set(updatedIssues.map((i) => i.title.trim().toLowerCase()));
          const appendedIssues: IssueItem[] = (report.newIssues || [])
            .filter((ni) => ni.title && !existingTitles.has(ni.title.trim().toLowerCase()))
            .map((ni) => {
              const sev: PriorityLevel =
                ni.severity === 'critical' ||
                ni.severity === 'high' ||
                ni.severity === 'medium' ||
                ni.severity === 'low'
                  ? ni.severity
                  : 'medium';
              return {
                id: makeId('issue'),
                title: ni.title,
                severity: sev,
                category: ni.category || 'باگ',
                whyProblem: ni.whyProblem || '',
                solution: ni.solution || '',
                targetFiles: Array.isArray(ni.targetFiles) ? ni.targetFiles : [],
                prompt: ni.prompt || '',
                commitMessage: ni.commitMessage || 'fix: resolve newly detected issue',
                status: 'open',
              };
            });

          return {
            ...p,
            roadmap: {
              ...p.roadmap,
              phases: nextPhases,
              updatedAt: new Date().toISOString(),
            },
            ideaItems: nextIdeas,
            review: {
              ...currentReview,
              issues: [...appendedIssues, ...updatedIssues],
              monetization: updatedMonetization,
              lastCheckedCommit: report.commitHash || currentReview.lastCheckedCommit,
              // Preserve lastReviewedCommit & lastReviewedRepoId so stale critiques still refresh
            },
            lastSyncReport: report as SyncReport,
            updatedAt: new Date().toISOString(),
          };
        })
      );

      setShowSyncReport(true);
      const totalUpdated =
        report.completedStageIds.length +
        report.completedIdeaIds.length +
        report.resolvedIssueIds.length +
        doneMonSteps.length;
      showToast(
        totalUpdated > 0
          ? `${totalUpdated} مورد به‌صورت خودکار تأیید و تیک خورد.`
          : 'بررسی خودکار انجام شد؛ گزارش آماده است.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در بررسی پیشرفت ریپازیتوری.', 'err');
    } finally {
      setSyncingProjectIds((prev) => ({ ...prev, [targetProject.id]: false }));
    }
  };

  const handleSaveManualStage = (data: {
    title: string;
    description: string;
    targetFiles: string[];
    prompt: string;
    commitMessage: string;
    relatedIdeaIds: string[];
    relatedIdeaNumbers: number[];
  }) => {
    if (!editTarget) return;
    const { phase, stage } = editTarget;
    updateActiveProject((p) => ({
      ...p,
      roadmap: {
        ...p.roadmap,
        updatedAt: new Date().toISOString(),
        phases: p.roadmap.phases.map((ph) => {
          if (ph.id !== phase.id) return ph;
          if (stage) {
            return {
              ...ph,
              stages: ph.stages.map((st) =>
                st.id === stage.id ? { ...st, ...data } : st
              ),
            };
          }
          return {
            ...ph,
            stages: [
              ...ph.stages,
              {
                id: makeId('stage'),
                ...data,
                done: false,
              },
            ],
          };
        }),
      },
    }));
    showToast(stage ? 'مرحله ویرایش شد.' : 'مرحله جدید اضافه شد.');
  };

  const handleDeleteStage = (phaseId: string, stageId: string) => {
    updateActiveProject((p) => ({
      ...p,
      roadmap: {
        ...p.roadmap,
        updatedAt: new Date().toISOString(),
        phases: p.roadmap.phases.map((ph) =>
          ph.id !== phaseId
            ? ph
            : { ...ph, stages: ph.stages.filter((st) => st.id !== stageId) }
        ),
      },
    }));
    showToast('مرحله حذف شد.');
  };

  const handleAddPhase = () => {
    const nextIdx = activeProject.roadmap.phases.length + 1;
    updateActiveProject((p) => ({
      ...p,
      roadmap: {
        ...p.roadmap,
        updatedAt: new Date().toISOString(),
        phases: [
          ...p.roadmap.phases,
          {
            id: makeId('phase'),
            title: `فاز ${nextIdx}: مرحله جدید`,
            description: 'توضیح کوتاه درباره هدف این فاز',
            stages: [],
          },
        ],
      },
    }));
    showToast('فاز جدید اضافه شد.');
  };

  const handleCreateProject = (name: string, repoUrl: string, ideas: string) => {
    const now = new Date().toISOString();
    const next: ProjectData = {
      id: makeId('proj'),
      name,
      repoUrl,
      ideas,
      ideaItems: [],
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
      chatHistory: [],
      createdAt: now,
      updatedAt: now,
    };
    setProjects((prev) => [next, ...prev]);
    setActiveProjectId(next.id);
    if (repoUrl) {
      setPendingAutoClone({ projectId: next.id, url: repoUrl });
      setActiveTab('repo');
    } else {
      setActiveTab('ideas');
    }
    showToast(`پروژه «${name}» ساخته شد.`);
  };

  const handleDeleteProject = (id: string) => {
    const current = projectsRef.current;
    if (current.length <= 1) return;
    const remaining = current.filter((p) => p.id !== id);
    if (remaining.length === current.length) return;
    setProjects(remaining);
    setActiveProjectId((curr) => (curr === id ? remaining[0].id : curr));
    showToast('پروژه حذف شد.');
  };

  const handleRepoSynced = (
    repo: RepoSummary,
    url: string,
    sourceProjectId?: string,
    options?: { allowAttachToOrigin?: boolean }
  ) => {
    const nextCommit = repo.commits?.[0]?.hash || '';
    const originProject =
      (sourceProjectId
        ? projectsRef.current.find((p) => p.id === sourceProjectId)
        : undefined) ||
      projectsRef.current.find((p) => p.id === activeProjectId) ||
      activeProject;

    const markSynced = () =>
      setRepoSyncStatuses((prev) => ({
        ...prev,
        [repo.id]: {
          state: 'synced',
          status: {
            repoId: repo.id,
            url: repo.url,
            branch: repo.branch,
            localHash: nextCommit,
            remoteHash: nextCommit || null,
            hasUpdates: false,
            checkedAt: new Date().toISOString(),
          },
        },
      }));

    // 1. If another project already owns this repository, switch to it instead of overwriting originProject
    const existingOwner = projectsRef.current.find(
      (p) =>
        p.id !== originProject.id &&
        ((p.repoId && p.repoId === repo.id) ||
          (p.repoUrl && p.repoUrl.toLowerCase() === url.toLowerCase()))
    );
    if (existingOwner) {
      const updatedExisting: ProjectData = {
        ...existingOwner,
        repoId: repo.id,
        repoUrl: url,
        repoMeta: repo,
        updatedAt: new Date().toISOString(),
      };
      setProjects((prev) =>
        prev.map((p) => (p.id === existingOwner.id ? updatedExisting : p))
      );
      setActiveProjectId(existingOwner.id);
      setRefineTarget(null);
      setRefineIssueId(null);
      setRefineIdeaId(null);
      setEditTarget(null);
      setFocusIdeaId(null);
      setRoadmapIdeaFilter(null);
      setShowSyncReport(false);
      markSynced();
      showToast(`به پروژه «${existingOwner.name}» منتقل شدید.`);
      return;
    }

    // 2. If originProject belongs to a DIFFERENT repo, or is a standalone/empty project
    //    when cloning manually (not auto-clone/pull for this project), create a dedicated project.
    const samePendingUrl =
      Boolean(originProject.repoUrl) &&
      originProject.repoUrl.toLowerCase() === url.toLowerCase();
    const shouldCreateSeparateProject =
      Boolean(originProject.repoId && originProject.repoId !== repo.id) ||
      (!originProject.repoId && !options?.allowAttachToOrigin && !samePendingUrl);

    if (shouldCreateSeparateProject) {
      const now = new Date().toISOString();
      const newProject: ProjectData = {
        id: makeId('proj'),
        name: repo.repo,
        repoUrl: url,
        repoId: repo.id,
        repoMeta: repo,
        ideas: '',
        ideaItems: [],
        roadmap: { summary: '', visionNotes: '', phases: [], updatedAt: now },
        review: { critique: null, issues: [], audit: null, monetization: null, chatHistory: [] },
        designReviews: {},
        lastSyncReport: null,
        chatHistory: [],
        createdAt: now,
        updatedAt: now,
      };
      setProjects((prev) => [newProject, ...prev]);
      setActiveProjectId(newProject.id);
      setRefineTarget(null);
      setRefineIssueId(null);
      setRefineIdeaId(null);
      setEditTarget(null);
      setFocusIdeaId(null);
      setRoadmapIdeaFilter(null);
      setShowSyncReport(false);
      markSynced();
      showToast(`پروژه جداگانه «${repo.repo}» ساخته شد و همه بخش‌ها روی آن تنظیم شدند.`);
      void runProjectReview(newProject, { silent: true });
      return;
    }

    // 3. Otherwise update originProject (first repo attached or same repo pulled)
    const prevProject = originProject;
    const prevReviewedRepo = prevProject.review?.lastReviewedRepoId;
    const prevReviewedCommit =
      prevProject.review?.lastReviewedCommit ||
      prevProject.review?.critique?.commitHash ||
      '';
    const needsFreshReview =
      !prevProject.review?.critique ||
      (prevReviewedRepo && prevReviewedRepo !== repo.id) ||
      (nextCommit && prevReviewedCommit !== nextCommit);

    const updatedSnapshot: ProjectData = {
      ...prevProject,
      name:
        !prevProject.repoId && prevProject.name === 'پروژه جدید من'
          ? repo.repo
          : prevProject.name,
      repoId: repo.id,
      repoUrl: url,
      repoMeta: repo,
      review: prevProject.review,
      updatedAt: new Date().toISOString(),
    };

    setProjects((prev) =>
      prev.map((p) => (p.id === prevProject.id ? updatedSnapshot : p))
    );
    markSynced();

    if (needsFreshReview) {
      showToast('در حال همگام‌سازی نقد و بررسی با آخرین کلون...');
      void runProjectReview(updatedSnapshot, { silent: true });
    }
  };

  // Auto-sync review whenever the user opens Review tab or switches to a repo with an outdated/missing review
  useEffect(() => {
    if (activeTab !== 'review') return;
    const repoId = activeProject.repoId;
    if (!repoId) return;
    const latestCommit = activeProject.repoMeta?.commits?.[0]?.hash || '';
    const reviewedRepo = activeProject.review?.lastReviewedRepoId;
    const reviewedCommit =
      activeProject.review?.lastReviewedCommit ||
      activeProject.review?.critique?.commitHash ||
      '';

    const isStale =
      !activeProject.review?.critique ||
      (reviewedRepo && reviewedRepo !== repoId) ||
      (latestCommit && reviewedCommit !== latestCommit);

    if (!isStale) return;
    const attemptKey = `${activeProject.id}:${repoId}:${latestCommit}`;
    if (autoReviewAttemptSetRef.current.has(attemptKey)) return;
    if (reviewInFlightSetRef.current.has(`${activeProject.id}:${repoId}`)) return;

    void runProjectReview(activeProject, { silent: true });
  }, [
    activeTab,
    activeProject.id,
    activeProject.repoId,
    activeProject.repoMeta?.commits?.[0]?.hash,
    activeProject.review?.lastReviewedRepoId,
    activeProject.review?.lastReviewedCommit,
  ]);

  const handleQuickPull = async () => {
    const targetProject = activeProject;
    const targetProjectId = targetProject.id;
    if ((!targetProject.repoId && !targetProject.repoUrl) || quickPullingIds[targetProjectId]) {
      setActiveTab('repo');
      return;
    }
    setQuickPullingIds((prev) => ({ ...prev, [targetProjectId]: true }));
    try {
      let res: { repo: RepoSummary };
      if (targetProject.repoId) {
        try {
          res = await pullRepoApi(targetProject.repoId, aiSettingsRef.current);
        } catch (pullErr) {
          if (targetProject.repoUrl) {
            res = await cloneRepoApi(targetProject.repoUrl, aiSettingsRef.current);
          } else {
            throw pullErr;
          }
        }
      } else {
        res = await cloneRepoApi(targetProject.repoUrl, aiSettingsRef.current);
      }
      handleRepoSynced(res.repo, res.repo.url, targetProjectId, {
        allowAttachToOrigin: true,
      });
      setRepoSyncStatuses((prev) => ({
        ...prev,
        [res.repo.id]: {
          state: 'synced',
          status: {
            repoId: res.repo.id,
            url: res.repo.url,
            branch: res.repo.branch,
            localHash: res.repo.commits?.[0]?.hash || '',
            remoteHash: res.repo.commits?.[0]?.hash || null,
            hasUpdates: false,
            checkedAt: new Date().toISOString(),
          },
        },
      }));
      showToast('Pull انجام شد؛ در حال بررسی خودکار پیشرفت و نقد کد...');
      await handleSyncAfterPull({
        ...targetProject,
        repoId: res.repo.id,
        repoUrl: res.repo.url,
        repoMeta: res.repo,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در Pull ریپازیتوری.', 'err');
    } finally {
      setQuickPullingIds((prev) => ({ ...prev, [targetProjectId]: false }));
    }
  };

  const handlePullProjectFromSidebar = async (
    project: ProjectData,
    opts?: { silent?: boolean; skipAutoSync?: boolean }
  ): Promise<boolean> => {
    if ((!project.repoId && !project.repoUrl) || pullingIdsRef.current.has(project.id)) {
      return false;
    }
    pullingIdsRef.current.add(project.id);
    setPullingProjectIds((prev) => ({ ...prev, [project.id]: true }));
    try {
      let syncedRepo: RepoSummary;
      if (project.repoId) {
        try {
          const res = await pullRepoApi(project.repoId, aiSettingsRef.current);
          syncedRepo = res.repo;
        } catch (pullErr) {
          if (project.repoUrl) {
            const cloned = await cloneRepoApi(project.repoUrl, aiSettingsRef.current);
            syncedRepo = cloned.repo;
          } else {
            throw pullErr;
          }
        }
      } else {
        const cloned = await cloneRepoApi(project.repoUrl, aiSettingsRef.current);
        syncedRepo = cloned.repo;
      }

      const updatedProject: ProjectData = {
        ...project,
        repoId: syncedRepo.id,
        repoUrl: syncedRepo.url,
        repoMeta: syncedRepo,
        updatedAt: new Date().toISOString(),
      };
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? updatedProject : p))
      );
      setRepoSyncStatuses((prev) => ({
        ...prev,
        [syncedRepo.id]: {
          state: 'synced',
          status: {
            repoId: syncedRepo.id,
            url: syncedRepo.url,
            branch: syncedRepo.branch,
            localHash: syncedRepo.commits?.[0]?.hash || '',
            remoteHash: syncedRepo.commits?.[0]?.hash || null,
            hasUpdates: false,
            checkedAt: new Date().toISOString(),
          },
        },
      }));
      if (!opts?.silent) {
        showToast(
          opts?.skipAutoSync
            ? `«${project.name}» با آخرین نسخه گیت‌هاب همگام شد.`
            : `«${project.name}» با آخرین نسخه گیت‌هاب همگام شد؛ در حال بررسی تیک‌ها...`
        );
      }
      if (!opts?.skipAutoSync) {
        await handleSyncAfterPull(updatedProject);
      }
      return true;
    } catch (err) {
      if (!opts?.silent) {
        showToast(
          err instanceof Error
            ? `خطا در Pull «${project.name}»: ${err.message}`
            : `خطا در Pull «${project.name}»`,
          'err'
        );
      }
      return false;
    } finally {
      pullingIdsRef.current.delete(project.id);
      setPullingProjectIds((prev) => {
        const next = { ...prev };
        delete next[project.id];
        return next;
      });
    }
  };

  const handlePullAllProjects = async () => {
    if (pullingAllRepos) return;
    const targets = projectsRef.current.filter((p) => Boolean(p.repoId || p.repoUrl));
    if (targets.length === 0) {
      showToast('هیچ پروژه متصل به گیت‌هابی وجود ندارد.', 'err');
      return;
    }
    setPullingAllRepos(true);
    try {
      const results = await Promise.all(
        targets.map((p) =>
          handlePullProjectFromSidebar(p, { silent: true, skipAutoSync: true })
        )
      );
      const okCount = results.filter(Boolean).length;
      if (okCount === targets.length) {
        showToast(`همه ${targets.length} پروژه با آخرین نسخه گیت‌هاب همگام شدند.`);
      } else {
        showToast(
          `${okCount} از ${targets.length} پروژه Pull شد. بقیه را جداگانه بررسی کن.`,
          okCount === 0 ? 'err' : 'ok'
        );
      }
    } finally {
      setPullingAllRepos(false);
    }
  };

  const activeRefinePhase = refineTarget
    ? activeProject.roadmap.phases.find((ph) => ph.id === refineTarget.phaseId) || null
    : null;
  const activeRefineStage = activeRefinePhase && refineTarget
    ? activeRefinePhase.stages.find((st) => st.id === refineTarget.stageId) || null
    : null;
  const activeRefineIssue = refineIssueId
    ? activeProject.review?.issues?.find((i) => i.id === refineIssueId) || null
    : null;
  const activeRefineIdea = refineIdeaId
    ? normalizeIdeaNumbers(activeProject.ideaItems || []).find((i) => i.id === refineIdeaId) || null
    : null;
  const isActiveRefineIdeaLinked = Boolean(
    activeRefineIdea &&
      (activeProject.roadmap.phases || []).some((ph) =>
        (ph.stages || []).some(
          (st) =>
            (st.relatedIdeaIds || []).includes(activeRefineIdea.id) ||
            (typeof activeRefineIdea.number === 'number' &&
              (st.relatedIdeaNumbers || []).includes(activeRefineIdea.number))
        )
      )
  );

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || '';

  const anyRepoNeedsPull = projects.some(
    (p) => Boolean(p.repoId && repoSyncStatuses[p.repoId]?.state === 'needs_pull')
  );
  const activeProjectSyncInfo = activeProject.repoId
    ? repoSyncStatuses[activeProject.repoId]
    : undefined;
  const activeProjectRepoLabel = activeProject.repoMeta
    ? `${activeProject.repoMeta.owner}/${activeProject.repoMeta.repo}`
    : '';
  const filteredSidebarProjects = projects.filter((p) => {
    const q = sidebarRepoSearch.trim().toLowerCase();
    if (!q) return true;
    const repoLabel = p.repoMeta ? `${p.repoMeta.owner}/${p.repoMeta.repo}` : '';
    return p.name.toLowerCase().includes(q) || repoLabel.toLowerCase().includes(q);
  });

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#18181b] border-l border-zinc-200 dark:border-white/[0.08]">
      {/* Brand */}
      <div className="h-12 sm:h-14 px-3.5 sm:px-5 flex items-center justify-between border-b border-zinc-200 dark:border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span dir="ltr" className="font-mono text-[15px] sm:text-[16px] font-bold tracking-tight text-zinc-950 dark:text-[#f4f4f5] whitespace-nowrap shrink-0">
            masirSaz
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 dark:bg-[#00d294]/10 border border-emerald-500/30 dark:border-[#00d294]/30 text-[10px] font-medium text-emerald-700 dark:text-[#00d294] shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-[#00d294]" />
            فعال
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="بستن منو"
          className="lg:hidden p-1.5 rounded-xl text-zinc-500 dark:text-[#a1a1aa] hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      </div>

      {/* My Projects: ultra-clean header (همه + جدید) + 2-row scrollable list with direct Pull & Delete */}
      <div className="p-3 sm:p-4 border-b border-zinc-200 dark:border-white/[0.08] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-[#a1a1aa] whitespace-nowrap">
              پروژه‌های من
            </span>
            <span className="text-[10.5px] font-mono tabular-nums text-zinc-500 dark:text-[#a1a1aa] bg-zinc-100 dark:bg-white/[0.06] px-1.5 py-0.5 rounded-md">
              {projects.length}
            </span>
            {projects.some((p) => Boolean(p.repoId)) && (
              <button
                type="button"
                onClick={() => void checkProjectsGitHubStatus()}
                disabled={checkingAllRepos}
                title="بررسی تغییرات جدید در گیت‌هاب برای همه پروژه‌ها"
                aria-label="بررسی تغییرات جدید گیت‌هاب"
                className="p-0.5 rounded text-zinc-400 dark:text-[#a1a1aa] hover:text-emerald-600 dark:hover:text-[#00d294] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${checkingAllRepos ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSidebarRepoSearch('');
                setProjectSwitcherOpen(true);
              }}
              title="مشاهده و جست‌وجوی همه ریپازیتوری‌ها"
              className="relative inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] text-[10.5px] font-semibold text-zinc-600 dark:text-[#a1a1aa] hover:text-zinc-900 dark:hover:text-[#f4f4f5] hover:bg-zinc-50 dark:hover:bg-white/[0.05] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <span>همه</span>
              {anyRepoNeedsPull && (
                <span
                  title="تغییر جدید در گیت‌هاب"
                  className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setNewProjectOpen(true);
                setProjectSwitcherOpen(false);
                setMobileMenuOpen(false);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] text-[10.5px] font-semibold text-zinc-700 dark:text-[#f4f4f5] hover:bg-zinc-50 dark:hover:bg-white/[0.05] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>جدید</span>
            </button>
          </div>
        </div>

        {/* Scrollable compact list showing 2 full repositories plus a peek of the 3rd as a scroll cue */}
        <div
          data-sidebar-projects-list="true"
          className="space-y-1.5 max-h-[128px] overflow-y-auto pt-0.5 pb-2.5 px-0.5 scroll-py-2"
        >
          {projects.map((p) => {
            const isActive = p.id === activeProject.id;
            const syncInfo = p.repoId ? repoSyncStatuses[p.repoId] : undefined;
            const isPullingThis = Boolean(pullingProjectIds[p.id]);
            const hasGitSource = Boolean(p.repoId || p.repoUrl);
            const repoLabel = p.repoMeta ? `${p.repoMeta.owner}/${p.repoMeta.repo}` : '';
            return (
              <div
                key={p.id}
                data-active-project={isActive ? 'true' : undefined}
                className={`flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-xs transition-colors border ${
                  isActive
                    ? 'bg-emerald-500/[0.07] dark:bg-[#00d294]/[0.06] text-zinc-900 dark:text-[#f4f4f5] border-emerald-500/35 dark:border-[#00d294]/35 font-semibold'
                    : 'text-zinc-700 dark:text-[#a1a1aa] border-transparent hover:bg-zinc-100 dark:hover:bg-white/[0.04] hover:dark:text-[#f4f4f5]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectProject(p)}
                  className="flex-1 min-w-0 flex items-start gap-2 text-right cursor-pointer"
                >
                  <span className="mt-1 shrink-0">
                    {p.repoId ? (
                      syncInfo?.state === 'needs_pull' ? (
                        <span
                          title="تغییر جدید روی گیت‌هاب ثبت شده — نیاز به Pull"
                          className="block w-2 h-2 rounded-full bg-amber-500 animate-pulse"
                        />
                      ) : syncInfo?.state === 'synced' ? (
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00d294]"
                          aria-label="به‌روز"
                        />
                      ) : syncInfo?.state === 'checking' || isPullingThis ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-[#00d294]" />
                      ) : (
                        <GitBranch className="w-3.5 h-3.5 text-zinc-400 dark:text-[#a1a1aa]" />
                      )
                    ) : p.repoUrl ? (
                      <GitBranch className="w-3.5 h-3.5 text-zinc-400 dark:text-[#a1a1aa]" />
                    ) : (
                      <span className="block w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-700" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span className="block text-xs truncate">{p.name}</span>
                    {repoLabel && (
                      <span
                        dir="ltr"
                        className="block text-[10px] font-mono text-zinc-400 dark:text-[#a1a1aa] truncate text-right"
                      >
                        {repoLabel}
                      </span>
                    )}
                  </span>
                </button>

                <div className="flex items-center gap-0.5 shrink-0">
                  {hasGitSource && (
                    <button
                      type="button"
                      disabled={isPullingThis}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handlePullProjectFromSidebar(p);
                      }}
                      title={p.repoId ? 'Pull سریع از گیت‌هاب' : 'کلون مخزن'}
                      aria-label={`Pull ${p.name}`}
                      className="p-1.5 rounded-lg text-emerald-600 dark:text-[#00d294] hover:bg-emerald-500/15 disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      {isPullingThis ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  {projects.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteProject(p.id);
                      }}
                      title="حذف سریع پروژه"
                      aria-label={`حذف ${p.name}`}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 min-h-0 px-3.5 sm:px-5 py-3 sm:py-4 space-y-1.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <div
              key={item.id}
              className={`w-full flex items-center gap-1 pr-1.5 pl-2 rounded-xl transition-all min-h-[42px] sm:min-h-[44px] border ${
                active
                  ? 'bg-emerald-500/10 dark:bg-[#00d294]/10 text-emerald-700 dark:text-[#00d294] border-emerald-500/30 dark:border-[#00d294]/30 font-semibold'
                  : 'border-transparent text-zinc-600 dark:text-[#a1a1aa] hover:bg-zinc-100 dark:hover:bg-white/[0.03] hover:dark:text-[#f4f4f5]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className="flex-1 min-w-0 flex items-center gap-3 px-2.5 py-2 sm:py-2.5 text-[14px] cursor-pointer whitespace-nowrap text-right"
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
              <span className="hidden lg:inline-flex">
                <SectionHelpButton sectionId={item.id} onDarkActive={active} />
              </span>
            </div>
          );
        })}
      </nav>

      {/* Bottom progress & theme */}
      <div className="p-3.5 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] border-t border-zinc-200 dark:border-white/[0.08] space-y-2.5 sm:space-y-3 shrink-0">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-500 dark:text-[#a1a1aa]">پیشرفت نقشه راه</span>
            <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-[#00d294]">
              {stats.percent}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-zinc-200/80 dark:bg-white/[0.05] overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-[#00d294] transition-all duration-300"
              style={{ width: `${stats.percent}%` }}
            />
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-[#a1a1aa] tabular-nums">
            {stats.done} از {stats.total} مرحله تکمیل شده
          </div>
        </div>

        <PWAInstallButton variant="sidebar" />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setSiteGuideOpen(true);
              setMobileMenuOpen(false);
            }}
            title="راهنمای کامل سایت"
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-transparent text-[11px] font-semibold text-zinc-700 dark:text-[#f4f4f5] hover:bg-zinc-50 dark:hover:bg-white/[0.05] transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00d294] shrink-0" />
            <span>راهنما</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title={theme === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.08] text-[11px] font-medium text-zinc-600 dark:text-[#a1a1aa] hover:bg-zinc-50 dark:hover:bg-white/[0.04] hover:dark:text-[#f4f4f5] transition-colors cursor-pointer whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 shrink-0" />
                <span>حالت روشن</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 shrink-0" />
                <span>حالت تاریک</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] flex bg-zinc-50 dark:bg-[#09090b] text-zinc-950 dark:text-[#f4f4f5] overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[300px] shrink-0 h-[100dvh] sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[300px] max-w-[85vw] h-[100dvh]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean single-row Top Bar */}
        <header className="sticky top-0 z-30 safe-top bg-white/90 dark:bg-[#09090b]/90 backdrop-blur-md border-b border-zinc-200 dark:border-white/[0.08]">
          <div className="h-[58px] sm:h-[70px] px-3.5 sm:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="باز کردن منو"
              className="lg:hidden p-2 -mr-1.5 rounded-xl text-zinc-600 dark:text-[#a1a1aa] hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="sm:hidden flex flex-col min-w-0 leading-tight">
              <span className="text-[15px] font-bold text-zinc-900 dark:text-[#f4f4f5] truncate">
                {activeNavLabel}
              </span>
              <span className="text-[11px] text-zinc-500 dark:text-[#a1a1aa] truncate max-w-[190px]">
                {activeProject.name}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-2 text-sm min-w-0">
              <span className="text-zinc-400 dark:text-[#a1a1aa] whitespace-nowrap shrink-0">
                پروژه‌ها
              </span>
              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-zinc-900 dark:text-[#f4f4f5] truncate max-w-none">
                {activeProject.name}
              </span>
              <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                /
              </span>
              <span className="text-zinc-500 dark:text-[#a1a1aa] whitespace-nowrap shrink-0">
                {activeNavLabel}
              </span>
              <span className="inline-flex shrink-0">
                <SectionHelpButton sectionId={activeTab} size="xs" />
              </span>
              {activeProject.repoMeta && (
                <span
                  dir="ltr"
                  title="ریپازیتوری فعال که هوش مصنوعی و همه ابزارها روی آن تنظیم هستند"
                  className={`hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-mono whitespace-nowrap shrink-0 ${
                    activeProject.repoId && repoSyncStatuses[activeProject.repoId]?.state === 'needs_pull'
                      ? 'border-amber-500/40 bg-amber-500/10 text-emerald-700 dark:text-[#00d294]'
                      : activeProject.repoId && repoSyncStatuses[activeProject.repoId]?.state === 'synced'
                      ? 'border-[#10b981]/30 bg-[#10b981]/10 text-emerald-700 dark:text-[#10b981]'
                      : 'border-zinc-200 dark:border-white/[0.08] bg-zinc-100 dark:bg-[#18181b] text-zinc-600 dark:text-[#a1a1aa]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      activeProject.repoId && repoSyncStatuses[activeProject.repoId]?.state === 'needs_pull'
                        ? 'bg-amber-500 animate-pulse'
                        : activeProject.repoId && repoSyncStatuses[activeProject.repoId]?.state === 'synced'
                        ? 'bg-[#10b981]'
                        : 'bg-zinc-500'
                    }`}
                  />
                  <span>
                    {activeProject.repoMeta.owner}/{activeProject.repoMeta.repo}
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-2">
              <PWAInstallButton variant="header" />

              <button
                type="button"
                onClick={() => setSiteGuideOpen(true)}
                aria-label="راهنمای کامل سایت"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-transparent hover:bg-zinc-50 dark:hover:bg-white/[0.05] text-zinc-700 dark:text-[#f4f4f5] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00d294]" />
                <span className="hidden md:inline">راهنمای سایت</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleQuickPull}
              disabled={quickPulling}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-5 py-2 rounded-xl bg-emerald-600 dark:bg-[#00d294] hover:opacity-90 text-white dark:text-[#09090b] text-xs font-semibold transition-opacity cursor-pointer whitespace-nowrap shrink-0"
            >
              {quickPulling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : activeProject.repoId ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <FolderGit2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {activeProject.repoId ? 'Pull از گیت‌هاب' : 'کلون ریپازیتوری'}
              </span>
              <span className="sm:hidden">
                {activeProject.repoId ? 'Pull' : 'کلون'}
              </span>
            </button>
          </div>
          </div>
        </header>

        {/* Viewport */}
        <main
          className={`flex-1 w-full max-w-[1300px] mx-auto px-3.5 sm:px-8 ${
            activeTab === 'chat'
              ? 'pt-2 sm:pt-8 pb-[76px] sm:pb-24 lg:pb-6'
              : 'pt-4 sm:pt-8 pb-24 lg:pb-10 space-y-4 sm:space-y-6'
          }`}
        >
          {/* Compact active-repo switcher bar (collapsible on mobile, horizontal slider on desktop) */}
          {projects.length > 1 && (
            <div className="space-y-2">
              {/* Mobile compact collapsible trigger */}
              <button
                type="button"
                onClick={() => setRepoBarExpanded((v) => !v)}
                className="sm:hidden w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#18181b] text-xs cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-[#00d294] shrink-0" />
                  <span className="text-zinc-500 dark:text-[#a1a1aa] shrink-0">مخزن فعال:</span>
                  <span
                    dir="ltr"
                    className="font-mono font-semibold text-zinc-900 dark:text-[#f4f4f5] truncate"
                  >
                    {activeProject.repoMeta ? activeProject.repoMeta.repo : activeProject.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 text-zinc-500 dark:text-[#a1a1aa]">
                  <span className="text-[10.5px] tabular-nums">({projects.length})</span>
                  {repoBarExpanded ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </div>
              </button>

              {/* Slider pills: collapsible on mobile, always visible horizontal slider on desktop */}
              <div
                className={`${
                  repoBarExpanded ? 'block' : 'hidden'
                } sm:block`}
              >
                <div className="flex items-center gap-2 overflow-x-auto snap-x pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <span className="hidden sm:inline text-[11px] font-medium text-zinc-500 dark:text-[#a1a1aa] whitespace-nowrap shrink-0">
                    ریپازیتوری فعال:
                  </span>
                  {projects.map((p) => {
                    const isCurrent = p.id === activeProject.id;
                    const syncState = p.repoId ? repoSyncStatuses[p.repoId]?.state : undefined;
                    const label = p.repoMeta ? p.repoMeta.repo : p.name;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          handleSelectProject(p);
                          setRepoBarExpanded(false);
                        }}
                        className={`snap-start inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-emerald-50 dark:bg-[#00d294]/[0.12] border-emerald-500/40 dark:border-[#00d294]/40 text-emerald-800 dark:text-[#00d294]'
                            : 'bg-white dark:bg-[#18181b] border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-[#a1a1aa] hover:text-zinc-900 dark:hover:text-[#f4f4f5]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            syncState === 'needs_pull'
                              ? 'bg-amber-400'
                              : p.repoId
                              ? isCurrent
                                ? 'bg-emerald-500 dark:bg-[#00d294]'
                                : 'bg-zinc-400 dark:bg-zinc-500'
                              : 'bg-zinc-300 dark:bg-zinc-600'
                          }`}
                        />
                        <span dir="ltr" className="font-mono max-w-[140px] truncate">
                          {label}
                        </span>
                        {p.repoMeta?.fileCount ? (
                          <span className="text-[10px] opacity-70 tabular-nums">
                            ({p.repoMeta.fileCount})
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Post-pull auto-sync report banner */}
          {showSyncReport && activeProject.lastSyncReport && (
            <section className="rounded-xl border border-amber-500/30 bg-emerald-50/60 dark:bg-[#18181b] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-[#f4f4f5]">
                    گزارش بررسی خودکار بعد از Pull
                    {activeProject.lastSyncReport.commitHash && (
                      <span dir="ltr" className="mr-2 font-mono text-xs text-emerald-600 dark:text-[#00d294]">
                        ({activeProject.lastSyncReport.commitHash})
                      </span>
                    )}
                  </h2>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-6">
                    {activeProject.lastSyncReport.summary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSyncReport(false)}
                  aria-label="بستن گزارش"
                  className="p-1.5 rounded-lg text-zinc-500 dark:text-[#a1a1aa] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-700 dark:text-[#a1a1aa] tabular-nums">
                <span>{activeProject.lastSyncReport.completedStageIds.length} مرحله تیک خورد</span>
                <span aria-hidden="true">·</span>
                <span>{activeProject.lastSyncReport.completedIdeaIds.length} ایده تیک خورد</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700 dark:text-[#10b981] font-medium">
                  {activeProject.lastSyncReport.resolvedIssueIds.length} ایراد «حله» شد
                </span>
                {(activeProject.lastSyncReport.completedMonetizationStepIds?.length || 0) > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-[#10b981] font-medium">
                      {activeProject.lastSyncReport.completedMonetizationStepIds?.length} گام درآمدزایی تیک خورد
                    </span>
                  </>
                )}
                {activeProject.lastSyncReport.newIssues.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-[#00d294] font-medium">
                      {activeProject.lastSyncReport.newIssues.length} ایراد جدید پیدا شد
                    </span>
                  </>
                )}
              </div>
              {activeProject.lastSyncReport.flaggedNotes.length > 0 && (
                <ul className="space-y-1 pt-2 border-t border-amber-500/20 dark:border-white/[0.08] text-xs text-zinc-700 dark:text-zinc-300 leading-6">
                  {activeProject.lastSyncReport.flaggedNotes.map((f, idx) => (
                    <li key={idx}>
                      <span className="font-medium text-emerald-700 dark:text-[#00d294]">
                        {f.target}:{' '}
                      </span>
                      {f.note}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {activeTab === 'roadmap' && (() => {
            const boundId = activeProject.id;
            return (
              <RoadmapView
                key={boundId}
                project={activeProject}
                syncingAfterPull={syncingAfterPull}
                onSyncAfterPull={() => void handleSyncAfterPull(activeProject)}
                onToggleStageDone={handleToggleStageDone}
                onOpenRefine={(phase, stage) =>
                  setRefineTarget({ phaseId: phase.id, stageId: stage.id })
                }
                onOpenEditStage={(phase, stage) => setEditTarget({ phase, stage })}
                onDeleteStage={handleDeleteStage}
                onAddPhase={handleAddPhase}
                onUpdateGoals={(goals: GoalItem[]) =>
                  updateProjectById(boundId, (p) => ({ ...p, goals }))
                }
                onAddIdeaForGoal={(goalId, title, description, priority) => {
                  updateProjectById(boundId, (p) => {
                    const current = normalizeIdeaNumbers(p.ideaItems || []);
                    const nextItem: IdeaItem = {
                      id: makeId('idea'),
                      number: getNextIdeaNumber(current),
                      title,
                      description,
                      priority,
                      goalId,
                      status: 'idea',
                      createdAt: new Date().toISOString(),
                    };
                    return { ...p, ideaItems: [nextItem, ...current] };
                  });
                  showToast(`ایده «${title}» به هدف اضافه شد.`);
                }}
                generatingRoadmap={generatingRoadmap}
                onGenerateRoadmapFromGoals={(mode) => void handleGenerateRoadmapFromGoals(mode)}
                initialIdeaFilter={roadmapIdeaFilter}
                onClearInitialIdeaFilter={handleClearRoadmapIdeaFilter}
                onJumpToIdea={(ideaId) => {
                  setFocusIdeaId(ideaId);
                  setActiveTab('ideas');
                }}
                onGoToIdeas={() => setActiveTab('ideas')}
                linkingIdeas={linkingIdeas}
                onAutoLinkIdeas={() => void handleAutoLinkIdeasToRoadmap()}
              />
            );
          })()}

          {activeTab === 'review' && (() => {
            const boundId = activeProject.id;
            return (
              <ReviewView
                key={boundId}
                project={activeProject}
                settings={aiSettings}
                reviewLoading={reviewLoading}
                reviewError={reviewError}
                auditLoading={auditLoading}
                auditError={auditError}
                syncingAfterPull={syncingAfterPull}
                onSyncAfterPull={() => void handleSyncAfterPull(activeProject)}
                onRunReview={() => void runProjectReview(activeProject)}
                onRunFinalAudit={() => void handleRunFinalAudit()}
                onAddSuggestedIdea={handleAddSuggestedIdea}
                onSaveMonetization={(monetization) =>
                  updateProjectById(boundId, (p) => ({
                    ...p,
                    review: {
                      ...(p.review || { critique: null, issues: [] }),
                      monetization,
                    },
                  }))
                }
                onToggleMonetizationStepDone={(stepId) =>
                  updateProjectById(boundId, (p) => {
                    const currentReview = p.review || { critique: null, issues: [] };
                    const mon = currentReview.monetization;
                    if (!mon) return p;
                    return {
                      ...p,
                      review: {
                        ...currentReview,
                        monetization: {
                          ...mon,
                          actionPlan: (mon.actionPlan || []).map((st) =>
                            st.id === stepId ? { ...st, done: !st.done } : st
                          ),
                        },
                      },
                    };
                  })
                }
                onSaveBackendAnalysis={(backendAnalysis) =>
                  updateProjectById(boundId, (p) => ({
                    ...p,
                    review: {
                      ...(p.review || { critique: null, issues: [] }),
                      backendAnalysis,
                    },
                  }))
                }
                onSaveBrowserTest={(browserTest, liveUrl) =>
                  updateProjectById(boundId, (p) => ({
                    ...p,
                    review: {
                      ...(p.review || { critique: null, issues: [] }),
                      browserTest,
                      liveUrl,
                    },
                  }))
                }
                onToggleBackendSectionDone={(sectionId) =>
                  updateProjectById(boundId, (p) => {
                    const currentReview = p.review || { critique: null, issues: [] };
                    const ba = currentReview.backendAnalysis;
                    if (!ba) return p;
                    return {
                      ...p,
                      review: {
                        ...currentReview,
                        backendAnalysis: {
                          ...ba,
                          sections: (ba.sections || []).map((sec) =>
                            sec.id === sectionId ? { ...sec, done: !sec.done } : sec
                          ),
                        },
                      },
                    };
                  })
                }
                onUpdateMonetizationChat={(messages) =>
                  updateProjectById(boundId, (p) => ({
                    ...p,
                    review: {
                      ...(p.review || { critique: null, issues: [] }),
                      monetizationChatHistory: messages,
                    },
                  }))
                }
                onUpdateReviewChat={(messages) =>
                  updateProjectById(boundId, (p) => ({
                    ...p,
                    review: {
                      ...(p.review || { critique: null, issues: [] }),
                      chatHistory: messages,
                    },
                  }))
                }
                onAddReviewIssue={(issue) => {
                  updateProjectById(boundId, (p) => {
                    const currentReview = p.review || { critique: null, issues: [] };
                    const newIssue = {
                      ...issue,
                      id: makeId('issue'),
                      status: 'open' as const,
                      chatHistory: [],
                    };
                    return {
                      ...p,
                      review: {
                        ...currentReview,
                        issues: [newIssue, ...(currentReview.issues || [])],
                      },
                    };
                  });
                  showToast('ایراد جدید به لیست اضافه شد.');
                }}
                onToggleIssueResolved={handleToggleIssueResolved}
                onDeleteIssue={handleDeleteIssue}
                onOpenIssueChat={(issue) => setRefineIssueId(issue.id)}
                onGoToRepo={() => setActiveTab('repo')}
              />
            );
          })()}

          {activeTab === 'design' && (() => {
            const boundId = activeProject.id;
            return (
              <DesignStudioView
                key={boundId}
                project={activeProject}
                settings={aiSettings}
                onSaveDesignReview={(filePath, review) =>
                  updateProjectById(boundId, (p) => ({
                    ...p,
                    designReviews: {
                      ...(p.designReviews || {}),
                      [filePath]: review,
                    },
                  }))
                }
                onRemoveDesignDraft={(filePath) =>
                  updateProjectById(boundId, (p) => {
                    const prev = p.designReviews?.[filePath];
                    if (!prev) return p;
                    return {
                      ...p,
                      designReviews: {
                        ...(p.designReviews || {}),
                        [filePath]: { ...prev, updatedCode: undefined, diffStats: undefined },
                      },
                    };
                  })
                }
                onGoToRepo={() => setActiveTab('repo')}
              />
            );
          })()}

          {activeTab === 'ideas' && (() => {
            const boundId = activeProject.id;
            return (
              <IdeasView
                key={boundId}
                project={activeProject}
                settings={aiSettings}
                syncingAfterPull={syncingAfterPull}
                onSyncAfterPull={() => void handleSyncAfterPull(activeProject)}
                onIdeasChange={(ideas) =>
                  updateProjectById(boundId, (p) => ({ ...p, ideas }))
                }
                onUpdateGoals={(goals: GoalItem[]) =>
                  updateProjectById(boundId, (p) => ({ ...p, goals }))
                }
                onUpdateIdeaItems={(ideaItems) =>
                  updateProjectById(boundId, (p) => ({ ...p, ideaItems }))
                }
                onRoadmapGenerated={(roadmap: ProjectRoadmap) =>
                  updateProjectById(boundId, (p) => {
                    const plannedIds = new Set<string>();
                    const plannedNums = new Set<number>();
                    for (const ph of roadmap.phases || []) {
                      for (const st of ph.stages || []) {
                        for (const id of st.relatedIdeaIds || []) plannedIds.add(id);
                        for (const num of st.relatedIdeaNumbers || []) plannedNums.add(num);
                      }
                    }
                    const nextIdeaItems = (p.ideaItems || []).map((item) => {
                      if (item.status === 'done') return item;
                      const isLinked =
                        plannedIds.has(item.id) ||
                        (typeof item.number === 'number' && plannedNums.has(item.number));
                      return isLinked ? { ...item, status: 'planned' as const } : item;
                    });
                    return { ...p, roadmap, ideaItems: nextIdeaItems };
                  })
                }
                onGoToRoadmap={() => setActiveTab('roadmap')}
                focusIdeaId={focusIdeaId}
                onClearFocusIdea={handleClearFocusIdea}
                onJumpToRoadmapByIdea={(ideaNumber) => {
                  setRoadmapIdeaFilter(ideaNumber);
                  setActiveTab('roadmap');
                }}
                linkingIdeas={linkingIdeas}
                onAutoLinkIdeas={() => void handleAutoLinkIdeasToRoadmap()}
                onOpenIdeaChat={(idea) => setRefineIdeaId(idea.id)}
                onAddIdeaToRoadmap={handleAddIdeaToRoadmap}
              />
            );
          })()}

          {activeTab === 'chat' && (() => {
            const boundId = activeProject.id;
            return (
              <ChatView
                key={boundId}
                project={activeProject}
                settings={aiSettings}
                onUpdateChatHistory={(chatHistory) =>
                  updateProjectById(boundId, (p) => ({ ...p, chatHistory }))
                }
                onGoToIdeas={() => setActiveTab('ideas')}
              />
            );
          })()}

          {activeTab === 'repo' && (
            <RepoView
              key={activeProject.id}
              project={activeProject}
              projects={projects}
              repoSyncStatuses={repoSyncStatuses}
              pullingProjectIds={pullingProjectIds}
              settings={aiSettings}
              syncingAfterPull={syncingAfterPull}
              onSyncAfterPull={() => void handleSyncAfterPull(activeProject)}
              onRepoSynced={handleRepoSynced}
              onSelectProject={handleSelectProject}
              onPullProject={(target) => void handlePullProjectFromSidebar(target)}
              onDeleteProject={handleDeleteProject}
              autoCloneUrl={
                pendingAutoClone?.projectId === activeProject.id ? pendingAutoClone.url : null
              }
              onAutoCloneConsumed={() => setPendingAutoClone(null)}
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={aiSettings}
              onChangeSettings={handleChangeAISettings}
              hasServerGeminiKey={hasServerGeminiKey}
              theme={theme}
              onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              projects={projects}
              onImportProjects={(imported) => {
                const normalized = imported.map((p) => ({
                  ...p,
                  ideaItems: normalizeIdeaNumbers(p.ideaItems || []),
                }));
                setProjects(normalized);
                setActiveProjectId(normalized[0].id);
              }}
            />
          )}
        </main>
      </div>

      {/* Per-stage AI refinement drawer */}
      <StageRefineDrawer
        key={activeProject.id}
        open={Boolean(refineTarget)}
        onClose={() => setRefineTarget(null)}
        phaseTitle={activeRefinePhase?.title || ''}
        stage={activeRefineStage}
        repoId={activeProject.repoId}
        ideas={activeProject.ideas}
        ideaItems={activeProject.ideaItems || []}
        settings={aiSettings}
        onApplyStageUpdate={handleApplyStageUpdate}
        onSaveStageHistory={handleSaveStageHistory}
      />

      {/* Per-issue AI refinement drawer */}
      <IssueRefineDrawer
        key={activeProject.id}
        open={Boolean(refineIssueId)}
        onClose={() => setRefineIssueId(null)}
        issue={activeRefineIssue}
        repoId={activeProject.repoId}
        ideas={activeProject.ideas}
        settings={aiSettings}
        onApplyIssueUpdate={handleApplyIssueUpdate}
        onSaveIssueHistory={handleSaveIssueHistory}
      />

      {/* Per-idea AI chat & prompt drawer */}
      <IdeaRefineDrawer
        key={activeProject.id}
        open={Boolean(refineIdeaId)}
        onClose={() => setRefineIdeaId(null)}
        idea={activeRefineIdea}
        project={activeProject}
        settings={aiSettings}
        isLinkedToRoadmap={isActiveRefineIdeaLinked}
        onSaveIdeaHistory={handleSaveIdeaHistory}
        onApplyIdeaUpdate={handleApplyIdeaUpdate}
        onAddIdeaToRoadmap={handleAddIdeaToRoadmap}
      />

      {/* Manual stage add/edit modal */}
      <StageEditModal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        phaseTitle={editTarget?.phase.title || ''}
        initialStage={editTarget?.stage || null}
        ideaItems={activeProject.ideaItems || []}
        onSave={handleSaveManualStage}
      />

      {/* New project modal */}
      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onCreate={handleCreateProject}
      />

      {/* Full site guide modal */}
      <SiteGuideModal
        open={siteGuideOpen}
        onClose={() => setSiteGuideOpen(false)}
        onNavigateTab={(tab) => setActiveTab(tab)}
      />

      {/* Dedicated Searchable Projects & Repositories Picker Sheet */}
      {projectSwitcherOpen && (
        <div className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setProjectSwitcherOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="انتخاب پروژه و ریپازیتوری"
            className="relative z-10 w-full sm:max-w-md max-h-[82dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#18181b] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-zinc-200 dark:border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-bold text-zinc-900 dark:text-[#f4f4f5] truncate">
                  پروژه‌های من
                </h2>
                <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-[#a1a1aa] bg-zinc-100 dark:bg-white/[0.06] px-1.5 py-0.5 rounded-md">
                  {projects.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {projects.filter((p) => Boolean(p.repoId || p.repoUrl)).length > 1 && (
                  <button
                    type="button"
                    disabled={pullingAllRepos}
                    onClick={() => void handlePullAllProjects()}
                    title="دریافت آخرین تغییرات (Pull) برای همه پروژه‌های متصل"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.03] hover:border-[#00d294]/40 hover:text-emerald-600 dark:hover:text-[#00d294] text-[11px] font-medium text-zinc-600 dark:text-[#a1a1aa] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {pullingAllRepos && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>Pull همه</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setProjectSwitcherOpen(false);
                    setNewProjectOpen(true);
                    setMobileMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 dark:bg-[#00d294] text-white dark:text-zinc-950 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>جدید</span>
                </button>
                <button
                  type="button"
                  onClick={() => setProjectSwitcherOpen(false)}
                  aria-label="بستن"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-4 py-3 border-b border-zinc-100 dark:border-white/[0.06] space-y-2.5 shrink-0">
              {projects.some((p) => Boolean(p.repoId || p.repoUrl)) && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/80 dark:border-white/[0.08]">
                  <span className="text-[11px] font-medium text-zinc-600 dark:text-[#a1a1aa]">
                    Pull خودکار گیت‌هاب
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoPullEnabled}
                    onClick={() => {
                      const next = !autoPullEnabled;
                      setAutoPullEnabled(next);
                      showToast(
                        next
                          ? 'Pull خودکار فعال شد؛ هر ۱۵ ثانیه گیت‌هاب بررسی می‌شود.'
                          : 'Pull خودکار متوقف شد.'
                      );
                      if (next) {
                        void checkProjectsGitHubStatus(undefined, { quiet: false });
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10.5px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      autoPullEnabled
                        ? 'bg-[#10b981]/10 text-emerald-700 dark:text-[#10b981] border-[#10b981]/30'
                        : 'bg-zinc-100 dark:bg-white/5 text-zinc-500 dark:text-[#a1a1aa] border-zinc-200 dark:border-white/[0.08]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        autoPullEnabled ? 'bg-[#10b981]' : 'bg-zinc-500'
                      }`}
                    />
                    <span>{autoPullEnabled ? 'فعال' : 'خاموش'}</span>
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={sidebarRepoSearch}
                  onChange={(e) => setSidebarRepoSearch(e.target.value)}
                  placeholder="جست‌وجو بین پروژه‌ها و ریپازیتوری‌ها..."
                  className="w-full rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#09090b] pr-9 pl-3 py-2 text-base sm:text-xs text-zinc-900 dark:text-[#f4f4f5] placeholder:text-zinc-400 focus:outline-none focus:border-[#00d294]"
                />
              </div>
            </div>

            <div
              data-sidebar-projects-list="true"
              className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1.5"
            >
              {filteredSidebarProjects.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500 dark:text-[#a1a1aa]">
                  پروژه‌ای با این نام پیدا نشد.
                </div>
              ) : (
                filteredSidebarProjects.map((p) => {
                  const isActive = p.id === activeProject.id;
                  const syncInfo = p.repoId ? repoSyncStatuses[p.repoId] : undefined;
                  const isPullingThis = Boolean(pullingProjectIds[p.id]);
                  const hasGitSource = Boolean(p.repoId || p.repoUrl);
                  const repoLabel = p.repoMeta ? `${p.repoMeta.owner}/${p.repoMeta.repo}` : '';
                  return (
                    <div
                      key={p.id}
                      data-active-project={isActive ? 'true' : undefined}
                      className={`relative flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs transition-colors border ${
                        isActive
                          ? 'bg-emerald-500/[0.08] dark:bg-[#00d294]/[0.07] text-zinc-900 dark:text-[#f4f4f5] border-emerald-500/35 dark:border-[#00d294]/35 font-semibold'
                          : 'text-zinc-700 dark:text-[#a1a1aa] border-transparent hover:bg-zinc-100 dark:hover:bg-white/[0.04] hover:dark:text-[#f4f4f5]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectProject(p)}
                        className="flex-1 min-w-0 flex items-start gap-2.5 text-right cursor-pointer"
                      >
                        <span className="mt-1 shrink-0">
                          {p.repoId ? (
                            syncInfo?.state === 'needs_pull' ? (
                              <span
                                title="تغییر جدید روی گیت‌هاب ثبت شده — نیاز به Pull"
                                className="block w-2 h-2 rounded-full bg-amber-500 animate-pulse"
                              />
                            ) : syncInfo?.state === 'synced' ? (
                              <CheckCircle2
                                className="w-4 h-4 text-emerald-600 dark:text-[#00d294]"
                                aria-label="گیت‌هاب و فایل کلون‌شده کاملاً یکی و به‌روز هستند"
                              />
                            ) : syncInfo?.state === 'checking' || isPullingThis ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-[#00d294]" />
                            ) : (
                              <GitBranch
                                className="w-3.5 h-3.5 text-zinc-400 dark:text-[#a1a1aa]"
                                aria-label={syncInfo?.error || 'متصل به گیت‌هاب'}
                              />
                            )
                          ) : p.repoUrl ? (
                            <GitBranch
                              className="w-3.5 h-3.5 text-zinc-400 dark:text-[#a1a1aa]"
                              aria-label="دارای لینک گیت‌هاب — آماده Pull/کلون"
                            />
                          ) : (
                            <span
                              title="به گیت‌هاب متصل نیست"
                              className="block w-2 h-2 rounded-full bg-zinc-300 dark:bg-zinc-700"
                            />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="block truncate">{p.name}</span>
                          {repoLabel && (
                            <span
                              dir="ltr"
                              className="block text-[10.5px] font-mono text-zinc-400 dark:text-[#a1a1aa] truncate text-right"
                            >
                              {repoLabel}
                            </span>
                          )}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {hasGitSource && (
                          <button
                            type="button"
                            disabled={isPullingThis}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handlePullProjectFromSidebar(p);
                            }}
                            title={p.repoId ? 'Pull سریع از گیت‌هاب' : 'کلون مخزن'}
                            aria-label={`Pull ${p.name}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-500/30 dark:border-[#00d294]/30 bg-emerald-500/10 text-emerald-700 dark:text-[#00d294] hover:bg-emerald-500/20 disabled:opacity-45 text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            {isPullingThis ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                            <span>{p.repoId ? 'Pull' : 'کلون'}</span>
                          </button>
                        )}
                        {projects.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteProject(p.id);
                            }}
                            title="حذف پروژه"
                            aria-label={`حذف ${p.name}`}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Per-project action menu sheet */}
      {(() => {
        const menuProject = openSidebarMenuId
          ? projects.find((item) => item.id === openSidebarMenuId) || null
          : null;
        if (!menuProject) return null;
        const isPullingThis = Boolean(pullingProjectIds[menuProject.id]);
        const hasGitSource = Boolean(menuProject.repoId || menuProject.repoUrl);
        return (
          <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3 sm:p-4">
            <div
              className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
              onClick={() => setOpenSidebarMenuId(null)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-xs rounded-2xl border border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#18181b] shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-100 dark:border-white/[0.08]">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-[#f4f4f5] truncate">
                    {menuProject.name}
                  </div>
                  {menuProject.repoMeta && (
                    <div
                      dir="ltr"
                      className="text-[10.5px] font-mono text-zinc-500 dark:text-[#a1a1aa] truncate text-right"
                    >
                      {menuProject.repoMeta.owner}/{menuProject.repoMeta.repo}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setOpenSidebarMenuId(null)}
                  aria-label="بستن"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="py-1.5">
                {hasGitSource && (
                  <button
                    type="button"
                    disabled={isPullingThis}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenSidebarMenuId(null);
                      void handlePullProjectFromSidebar(menuProject);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-[#00d294] hover:bg-zinc-50 dark:hover:bg-white/[0.06] disabled:opacity-50 text-right cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{menuProject.repoId ? 'دریافت تغییرات (Pull)' : 'کلون مخزن'}</span>
                  </button>
                )}
                {projects.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenSidebarMenuId(null);
                      handleDeleteProject(menuProject.id);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-3 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 text-right cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>حذف پروژه</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="ناوبری سریع موبایل"
        className="lg:hidden fixed inset-x-0 bottom-0 z-30 safe-bottom bg-white/95 dark:bg-[#09090b]/95 backdrop-blur-md border-t border-zinc-200 dark:border-white/[0.08]"
      >
        <div className="grid grid-cols-5 h-16 px-1">
          {(
            [
              { id: 'roadmap', label: 'نقشه', icon: ListChecks },
              { id: 'review', label: 'نقد', icon: ScanSearch },
              { id: 'chat', label: 'چت', icon: MessageSquare },
              { id: 'repo', label: 'ریپو', icon: FolderGit2 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-1 text-[10.5px] transition-colors cursor-pointer ${
                  isActive
                    ? 'text-emerald-600 dark:text-[#00d294] font-semibold'
                    : 'text-zinc-500 dark:text-[#a1a1aa] font-medium hover:text-zinc-900 dark:hover:text-[#f4f4f5]'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-10 h-7 rounded-full transition-colors ${
                    isActive ? 'bg-emerald-500/12 dark:bg-[#00d294]/12' : ''
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                </span>
                <span className="leading-none">{tab.label}</span>
              </button>
            );
          })}
          {(() => {
            const isMoreActive =
              mobileMenuOpen ||
              activeTab === 'design' ||
              activeTab === 'ideas' ||
              activeTab === 'settings';
            return (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className={`flex flex-col items-center justify-center gap-1 text-[10.5px] transition-colors cursor-pointer ${
                  isMoreActive
                    ? 'text-emerald-600 dark:text-[#00d294] font-semibold'
                    : 'text-zinc-500 dark:text-[#a1a1aa] font-medium hover:text-zinc-900 dark:hover:text-[#f4f4f5]'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-10 h-7 rounded-full transition-colors ${
                    isMoreActive ? 'bg-emerald-500/12 dark:bg-[#00d294]/12' : ''
                  }`}
                >
                  <Menu className="w-[18px] h-[18px]" />
                </span>
                <span className="leading-none">منو</span>
              </button>
            );
          })()}
        </div>
      </nav>

      {/* Crisp ephemeral toast */}
      {toast && (
        <div
          className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-5 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-xl text-[11.5px] sm:text-xs font-medium shadow-lg border transition-opacity max-w-[calc(100vw-2rem)] text-center ${
            toast.tone === 'err'
              ? 'bg-red-600 text-white border-red-500'
              : 'bg-zinc-900 dark:bg-[#18181b] text-white dark:text-[#f4f4f5] border-zinc-800 dark:border-[#00d294]/30'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
