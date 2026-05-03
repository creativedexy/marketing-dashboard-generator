import { startTransition, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  analystPrompts as fallbackPrompts,
  appNavigation,
  startupChecklist,
  workspacePrinciples,
} from './local-app-data';
import {
  buildCampaignSliceSummary,
  buildChannelSliceSummary,
  buildLabelSliceSummary,
  buildOutputsPageState,
  buildPillarSliceSummary,
} from './output-models';
import {
  buildWorkspaceFileDiagnostics,
  buildWorkspaceOperationActions,
  buildWorkspaceRecoveryBrief,
  buildWorkspaceRecoverySnapshot,
  reloadDetailForWorkspaceOperations,
  type WorkspaceFileDiagnostic,
} from './workspace-operations';
import {
  buildInvestigationBrief,
  buildInvestigationMarkdown,
  formatSavedTimestamp,
  hydrateSavedBriefContent,
  loadSavedBriefs,
  persistSavedBriefs,
  rediscoverSavedBriefs,
  registerSavedBriefHandle,
  sortSavedBriefs,
  type InvestigationBrief,
  type InvestigationBriefContext,
} from './investigation-briefs';
import {
  buildPostDetailSummary,
  EMPTY_POST_INSPECTION_STATE,
  periodForPostSelectionSource,
  resolvePostInspectionState,
  type PostInspectionState,
  type PostSelectionSource,
  type ResolvedPostInspection,
} from './post-inspection';
import {
  buildCampaignDecisionRows,
  type CampaignDecisionRow,
  type CampaignDecisionVerdict,
} from './decision-model';
import {
  ALL_CAMPAIGNS,
  ALL_LABELS,
  buildContentAuditRulebook,
  buildContentAuditLensState,
  classifyContentAuditPost,
  combineContentAuditSource,
  postMatchesCampaign,
  postMatchesLabel,
  sourceClassForContentAuditSource,
  sourceLabelForContentAuditSource,
  type ContentAuditCampaignRow,
  type ContentAuditFocus,
  type ContentAuditLabelRow,
  type ContentAuditLensState,
} from './content-audit';
import {
  buildBrowserWorkspaceFromFiles,
  loadBrowserWorkspaces,
  mergeWorkspaceRegistries,
  persistBrowserWorkspaces,
} from './browser-workspaces';
import {
  apiKeyProviders,
  clearApiKeySettings,
  emptyApiKeySettings,
  loadApiKeySettings,
  maskSecret,
  persistApiKeySettings,
  summarizeApiKeySettings,
  type ApiKeySettings,
} from './api-key-settings';
import type {
  ActiveDriverSelection,
  DemographicsSummary,
  DriverEvidenceState,
  LocalWorkspaceContentDimensions,
  LocalWorkspaceRecord,
  MonthDriverAnalysis,
  MonthDriverDelta,
  MonthlyTrendGrouping,
  OutputsPageState,
  WorkspaceChannelSummary,
  WorkspacePost,
  WorkspaceSummary,
} from './types';
import { getInitialActiveWorkspaceId, loadWorkspaceRegistry } from './workspace-loader';

const ALL_CHANNELS = 'all';
const ALL_PILLARS = 'all';
const ALL_MONTHS = 'all';
const WORKSPACE_STALE_AFTER_MS = 24 * 60 * 60 * 1000;
const APP_ENTRY_STORAGE_KEY = 'marketing-dashboard-generator.has-entered-app.v1';

const channelVisuals: Record<
  string,
  { label: string; short: string; icon: string; color: string; soft: string }
> = {
  linkedin: { label: 'LinkedIn', short: 'LI', icon: 'in', color: '#234b63', soft: '#edf2f4' },
  facebook: { label: 'Facebook', short: 'FB', icon: 'f', color: '#3f4a56', soft: '#f0f2f4' },
  instagram: { label: 'Instagram', short: 'IG', icon: 'ig', color: '#6a4f5d', soft: '#f2eff1' },
};

const trendMetricOptions: Array<{
  key: TrendMetricKey;
  label: string;
  shortLabel: string;
}> = [
  { key: 'totalEngagement', label: 'Engagements', shortLabel: 'Eng.' },
  { key: 'impressions', label: 'Impressions', shortLabel: 'Impr.' },
  { key: 'posts', label: 'Posts', shortLabel: 'Posts' },
  { key: 'avgEngagementPerPost', label: 'Avg engagement/post', shortLabel: 'Avg/post' },
];

type ChatMessage = {
  role: 'assistant' | 'user';
  content: string;
};

type ChatContext = {
  id: string;
  title: string;
  detail: string;
};

type InvestigationDraft = {
  prompt: string;
  answer: string;
  contexts: InvestigationBriefContext[];
  source: 'live-chat' | 'saved-brief-filesystem' | 'saved-brief-app-index';
  savedBriefId?: string;
};

type ComparisonDeskRow = {
  key: string;
  label: string;
  posts: number;
  totalEngagement: number;
  detail: string;
  secondaryMetric: string;
  comparisonNote?: string;
  comparisonClassName?: string;
  badgeLabel?: string;
  badgeClassName?: string;
  isActive?: boolean;
  attachTitle?: string;
  attachDetail?: string;
};

type WorkspaceFreshnessTone = 'good' | 'warn' | 'danger' | 'neutral';

type WorkspaceFreshness = {
  status: 'fresh' | 'stale' | 'missing' | 'incomplete' | 'empty' | 'unknown';
  label: string;
  switcherLabel: string;
  detail: string;
  cardDetail: string;
  action: string;
  tone: WorkspaceFreshnessTone;
};

type TrendMetricKey = 'posts' | 'impressions' | 'totalEngagement' | 'avgEngagementPerPost';

type OverviewTrendPoint = {
  month: string;
  label: string;
  value: number;
};

type OverviewDeskSignal = {
  label: string;
  value: string;
  detail: string;
  tone: 'positive' | 'negative' | 'neutral' | 'watch';
};

type DashboardReadinessItem = {
  label: string;
  value: string;
  detail: string;
  tone: 'positive' | 'negative' | 'neutral' | 'watch';
};

type MonthComparisonState = {
  currentMonth: string;
  currentLabel: string;
  previousMonth: string | null;
  previousLabel: string | null;
  currentTotals: {
    posts: number;
    impressions: number;
    totalEngagement: number;
  };
  previousTotals: {
    posts: number;
    impressions: number;
    totalEngagement: number;
  };
  totalEngagementDelta: number;
  impressionsDelta: number;
  postsDelta: number;
  channelRows: Array<{
    channel: string;
    label: string;
    color: string;
    current: number;
    previous: number;
    delta: number;
  }>;
};

type QuadrantLabel = 'Hidden gem' | 'Breakout' | 'Needs reach' | 'Broad but quiet';

type QuadrantPost = {
  post: WorkspacePost;
  reach: number;
  engagementRate: number;
  radius: number;
  x: number;
  y: number;
  quadrant: QuadrantLabel;
};

type QuadrantMapState = {
  posts: QuadrantPost[];
  hiddenGems: QuadrantPost[];
  reachThreshold: number;
  engagementThreshold: number;
  maxReach: number;
  maxEngagementRate: number;
};

type DashboardSnapshot = {
  headline: {
    title: string;
    summary: string;
    sentiment: 'positive' | 'mixed' | 'neutral';
  };
  secondaryHeadline: {
    title: string;
    summary: string;
  };
  kpis: Array<{
    label: string;
    value: string;
    detail: string;
    directionClass: string;
  }>;
  channelCards: Array<{
    channel: string;
    title: string;
    icon: string;
    color: string;
    soft: string;
    verdict: string;
    posts: number;
    avgEngagementPerPost: number;
    impressions: number;
    signalWidth: number;
  }>;
  channelReads: Array<{
    channel: string;
    verdict: string;
    strength: string;
    weakness: string;
  }>;
  topPosts: WorkspaceSummary['topPosts'];
  insights: Array<{
    label: string;
    title: string;
    detail: string;
  }>;
  recommendations: Array<{
    action: string;
    rationale: string;
    effort: 'low' | 'medium' | 'high';
    priority: number;
  }>;
};

export function App() {
  const [workspaceRegistry, setWorkspaceRegistry] = useState(() =>
    mergeWorkspaceRegistries(loadWorkspaceRegistry(), loadBrowserWorkspaces()),
  );
  const initialWorkspaceId = getInitialActiveWorkspaceId(workspaceRegistry);
  const initialWorkspace = workspaceRegistry.find((workspace) => workspace.id === initialWorkspaceId) ?? workspaceRegistry[0];
  const [hasEnteredApp, setHasEnteredApp] = useState(() => {
    if (typeof window === 'undefined') {
      return true;
    }

    return window.localStorage.getItem(APP_ENTRY_STORAGE_KEY) === 'true' || window.location.hash === '#app';
  });
  const [activePage, setActivePage] = useState('overview');
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(initialWorkspaceId);
  const [outputChannel, setOutputChannel] = useState(ALL_CHANNELS);
  const [outputPillar, setOutputPillar] = useState(ALL_PILLARS);
  const [outputCampaign, setOutputCampaign] = useState(ALL_CAMPAIGNS);
  const [outputLabel, setOutputLabel] = useState(ALL_LABELS);
  const [outputMonth, setOutputMonth] = useState(ALL_MONTHS);
  const [activeDriverSelection, setActiveDriverSelection] = useState<ActiveDriverSelection | null>(null);
  const [postInspection, setPostInspection] = useState<PostInspectionState>(EMPTY_POST_INSPECTION_STATE);
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    buildInitialMessages(
      initialWorkspace,
      buildOutputsPageState(initialWorkspace, ALL_CHANNELS, ALL_PILLARS, ALL_CAMPAIGNS, ALL_LABELS, ALL_MONTHS, null),
    ),
  );
  const [input, setInput] = useState('');
  const [attachedContexts, setAttachedContexts] = useState<ChatContext[]>([]);
  const [savedBriefs, setSavedBriefs] = useState<InvestigationBrief[]>(() => loadSavedBriefs());
  const [selectedSavedBriefId, setSelectedSavedBriefId] = useState<string | null>(null);
  const [latestInvestigationDraft, setLatestInvestigationDraft] = useState<InvestigationDraft | null>(null);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [savedBriefSearch, setSavedBriefSearch] = useState('');
  const [savedBriefStateFilter, setSavedBriefStateFilter] = useState<'all' | 'available' | 'remembered' | 'missing'>('all');
  const [isChatOpen, setIsChatOpen] = useState(() => window.innerWidth > 980);
  const hasRunWorkspaceReset = useRef(false);

  const activeWorkspace =
    workspaceRegistry.find((workspace) => workspace.id === activeWorkspaceId) ?? workspaceRegistry[0];
  const workspaceFreshness = summarizeWorkspaceFreshness(activeWorkspace);
  const dashboard = activeWorkspace?.summary ? buildDashboardSnapshot(activeWorkspace.summary) : null;
  const outputsState = buildOutputsPageState(
    activeWorkspace,
    outputChannel,
    outputPillar,
    outputCampaign,
    outputLabel,
    outputMonth,
    activeDriverSelection,
  );
  const resolvedPostInspection = resolvePostInspectionState(postInspection, outputsState);
  const workspaceSavedBriefs = sortSavedBriefs(
    savedBriefs.filter((brief) => brief.workspaceId === (activeWorkspace?.id ?? '')),
  );
  const filteredWorkspaceSavedBriefs = workspaceSavedBriefs.filter((brief) => {
    const content = resolveSavedBriefContent(brief);
    const matchesState = savedBriefStateFilter === 'all' || brief.fileRecord.state === savedBriefStateFilter;
    const searchNeedle = savedBriefSearch.trim().toLowerCase();
    const matchesSearch =
      searchNeedle.length === 0 ||
      content.title.toLowerCase().includes(searchNeedle) ||
      content.prompt.toLowerCase().includes(searchNeedle) ||
      content.answer.toLowerCase().includes(searchNeedle);

    return matchesState && matchesSearch;
  });
  const selectedSavedBrief =
    filteredWorkspaceSavedBriefs.find((brief) => brief.id === selectedSavedBriefId) ?? filteredWorkspaceSavedBriefs[0] ?? null;
  const selectedSavedBriefContent = selectedSavedBrief ? resolveSavedBriefContent(selectedSavedBrief) : null;
  const latestDraftSavedBrief =
    latestInvestigationDraft
      ? workspaceSavedBriefs.find((brief) => {
          const content = resolveSavedBriefContent(brief);
          return content.prompt === latestInvestigationDraft.prompt && content.answer === latestInvestigationDraft.answer;
        }) ?? null
      : null;
  const attachedContextsForConsole = sortContextsForAnalyst(attachedContexts);
  const savedBriefStateCounts = countSavedBriefStates(workspaceSavedBriefs);
  const savedBriefFilterSummary = describeSavedBriefFilterResults(
    filteredWorkspaceSavedBriefs.length,
    workspaceSavedBriefs.length,
    savedBriefSearch,
    savedBriefStateFilter,
  );
  const workspaceDateLabel = formatDateWindow(
    activeWorkspace?.summary?.dateRange.from ?? null,
    activeWorkspace?.summary?.dateRange.to ?? null,
  );
  const researchConsoleFocus = describeResearchConsoleFocus(activePage, outputsState);
  const promptSuggestions =
    activeWorkspace
      ? buildPromptSuggestions(activeWorkspace, dashboard, outputsState, resolvedPostInspection)
      : fallbackPrompts;
  const workspaceRecoverySnapshot = activeWorkspace
    ? buildWorkspaceRecoverySnapshot(activeWorkspace, workspaceFreshness, outputsState, activePage)
    : null;
  const exportState = buildTopbarExportState(
    activePage,
    activeWorkspace,
    outputsState,
    workspaceRecoverySnapshot,
  );
  const topbarSummaryLabel =
    activePage === 'outputs' && outputsState.status === 'ready' ? 'Filtered posts' : 'Reporting window';
  const topbarSummaryValue =
    activePage === 'outputs' && outputsState.status === 'ready'
      ? `${outputsState.filteredPosts.length} in view`
      : activeWorkspace?.summary
        ? workspaceDateLabel
        : 'Awaiting output';

  const addBrowserWorkspace = (workspace: LocalWorkspaceRecord) => {
    setWorkspaceRegistry((current) => {
      const next = [workspace, ...current.filter((item) => item.id !== workspace.id)];
      persistBrowserWorkspaces(next);
      return next;
    });
    setActiveWorkspaceId(workspace.id);
    setActivePage('overview');
  };

  const enterApp = (nextPage: string = 'overview') => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(APP_ENTRY_STORAGE_KEY, 'true');
      if (window.location.hash !== '#app') {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#app`);
      }
    }

    setActivePage(nextPage);
    setHasEnteredApp(true);
  };

  useEffect(() => {
    if (!hasRunWorkspaceReset.current) {
      hasRunWorkspaceReset.current = true;
      return;
    }

    setMessages(
      buildInitialMessages(
        activeWorkspace,
        buildOutputsPageState(activeWorkspace, ALL_CHANNELS, ALL_PILLARS, ALL_CAMPAIGNS, ALL_LABELS, ALL_MONTHS, null),
      ),
    );
    setInput('');
    setAttachedContexts([]);
    setOutputChannel(ALL_CHANNELS);
    setOutputPillar(ALL_PILLARS);
    setOutputCampaign(ALL_CAMPAIGNS);
    setOutputLabel(ALL_LABELS);
    setOutputMonth(ALL_MONTHS);
    setActiveDriverSelection(null);
    setPostInspection(EMPTY_POST_INSPECTION_STATE);
    setLatestInvestigationDraft(null);
    setSaveStatus(null);
    setSavedBriefSearch('');
    setSavedBriefStateFilter('all');
  }, [activeWorkspace?.id]);

  useEffect(() => {
    setPostInspection((current) => {
      return current.inspected?.source === 'overview-opportunity' ? current : EMPTY_POST_INSPECTION_STATE;
    });
  }, [
    outputsState.selectedCampaign,
    outputsState.selectedChannel,
    outputsState.selectedLabel,
    outputsState.selectedMonth,
    outputsState.selectedPillar,
  ]);

  useEffect(() => {
    let isMounted = true;

    void (async () => {
      const rediscovered = await rediscoverSavedBriefs(loadSavedBriefs());
      const hydrated = await hydrateSavedBriefContent(rediscovered);

      if (!isMounted) {
        return;
      }

      setSavedBriefs((current) => mergeSavedBriefCollections(current, hydrated));
    })();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    persistSavedBriefs(savedBriefs);
  }, [savedBriefs]);

  useEffect(() => {
    if (filteredWorkspaceSavedBriefs.length === 0) {
      setSelectedSavedBriefId(null);
      return;
    }

    if (!filteredWorkspaceSavedBriefs.some((brief) => brief.id === selectedSavedBriefId)) {
      setSelectedSavedBriefId(filteredWorkspaceSavedBriefs[0]?.id ?? null);
    }
  }, [filteredWorkspaceSavedBriefs, selectedSavedBriefId]);

  function attachContext(title: string, detail: string) {
    setAttachedContexts((current) => {
      const existing = current.find((item) => item.title === title);
      if (existing) {
        return current.map((item) => (item.title === title ? { ...item, detail } : item));
      }

      return [
        ...current,
        {
          id: `${title}-${current.length}`,
          title,
          detail,
        },
      ];
    });
  }

  function inspectPost(source: PostSelectionSource, post: WorkspacePost) {
    setPostInspection((current) => {
      const nextInspected = {
        postId: post.sourceId,
        source,
      };
      const nextPeriod = periodForPostSelectionSource(source);
      const existingComparisonPeriod = current.comparison
        ? periodForPostSelectionSource(current.comparison.source)
        : 'neutral';
      const keepComparison =
        current.comparison &&
        current.comparison.postId !== post.sourceId &&
        nextPeriod !== 'neutral' &&
        existingComparisonPeriod !== 'neutral' &&
        nextPeriod !== existingComparisonPeriod
          ? current.comparison
          : null;

      return {
        inspected: nextInspected,
        comparison: keepComparison,
      };
    });
  }

  function comparePost(source: PostSelectionSource, post: WorkspacePost) {
    setPostInspection((current) => ({
      inspected: current.inspected,
      comparison:
        current.inspected && current.inspected.postId !== post.sourceId
          ? {
              postId: post.sourceId,
              source,
            }
          : current.comparison,
    }));
  }

  function clearPostInspection() {
    setPostInspection(EMPTY_POST_INSPECTION_STATE);
  }

  async function saveLatestBrief() {
    if (!activeWorkspace || !latestInvestigationDraft) {
      return;
    }

    try {
      const savedVia = supportsFilePicker() ? 'file-picker' : 'download';
      const brief = buildInvestigationBrief({
        workspaceId: activeWorkspace.id,
        workspaceName: activeWorkspace.displayName,
        prompt: latestInvestigationDraft.prompt,
        answer: latestInvestigationDraft.answer,
        contexts: latestInvestigationDraft.contexts,
        outputsState,
        savedVia,
      });
      const markdown = buildInvestigationMarkdown(brief);
      const saveResult = await saveBriefFile(brief.fileName, markdown);
      const lastVerifiedAt = saveResult.fileHandle ? new Date().toISOString() : null;
      const savedBrief = {
        ...brief,
        fileRecord: {
          state: saveResult.fileHandle ? 'available' : 'remembered',
          source: saveResult.fileHandle ? 'filesystem' : 'app-index',
          locationLabel: saveResult.fileHandle?.name ?? brief.fileName,
          lastVerifiedAt,
        },
        resolvedContent: {
          title: brief.title,
          prompt: brief.prompt,
          answer: brief.answer,
          contexts: brief.contexts,
          source: saveResult.fileHandle ? 'filesystem' : 'app-index',
        },
      } satisfies InvestigationBrief;

      if (saveResult.fileHandle) {
        await registerSavedBriefHandle(savedBrief.id, saveResult.fileHandle);
      }

      setSavedBriefs((current) => [savedBrief, ...current.filter((item) => item.id !== savedBrief.id)]);
      setSelectedSavedBriefId(savedBrief.id);
      setSaveStatus(
        saveResult.fileHandle
          ? `Saved and indexed ${savedBrief.fileRecord.locationLabel} for later relaunch discovery.`
          : `Downloaded ${brief.fileName}. The brief is remembered in the app index, but the file cannot be rediscovered automatically without a picked local save location.`,
      );
    } catch {
      setSaveStatus('Save was canceled before a local brief file was created.');
    }
  }

  async function recheckWorkspaceSavedBriefs() {
    if (!activeWorkspace || workspaceSavedBriefs.length === 0) {
      return;
    }

    const refreshed = await rediscoverSavedBriefs(workspaceSavedBriefs);
    const hydrated = await hydrateSavedBriefContent(refreshed);
    setSavedBriefs((current) => mergeSavedBriefCollections(current, hydrated));
    setSaveStatus(
      `Rechecked ${workspaceSavedBriefs.length} saved brief file${workspaceSavedBriefs.length === 1 ? '' : 's'} for ${activeWorkspace.displayName}.`,
    );
  }

  async function relinkSavedBrief(brief: InvestigationBrief) {
    try {
      const fileHandle = await pickExistingBriefFile();
      await fileHandle.getFile();
      await registerSavedBriefHandle(brief.id, fileHandle);

      const relinkedBrief = {
        ...brief,
        fileRecord: {
          state: 'available' as const,
          source: 'filesystem' as const,
          locationLabel: fileHandle.name ?? brief.fileName,
          lastVerifiedAt: new Date().toISOString(),
        },
      } satisfies InvestigationBrief;
      const [hydratedRelinkedBrief] = await hydrateSavedBriefContent([relinkedBrief]);

      setSavedBriefs((current) =>
        current.map((item) => (item.id === brief.id ? hydratedRelinkedBrief : item)),
      );
      setSelectedSavedBriefId(brief.id);
      setSaveStatus(`Relinked ${relinkedBrief.fileRecord.locationLabel} for later relaunch discovery.`);
    } catch {
      setSaveStatus('Relink was canceled before a local brief file was attached to this saved record.');
    }
  }

  function attachSavedBrief(brief: InvestigationBrief) {
    const content = resolveSavedBriefContent(brief);
    attachContext(`Saved brief: ${content.title}`, content.answer);
  }

  function resumeSavedBrief(brief: InvestigationBrief) {
    const content = resolveSavedBriefContent(brief);
    const resumedContexts = content.contexts.map((context, index) => ({
      id: `resumed-${brief.id}-${index}`,
      title: context.title,
      detail: context.detail,
    }));

    setMessages((current) => [...current, { role: 'user', content: content.prompt }, { role: 'assistant', content: content.answer }]);
    setLatestInvestigationDraft({
      prompt: content.prompt,
      answer: content.answer,
      contexts: content.contexts,
      source: content.source === 'filesystem' ? 'saved-brief-filesystem' : 'saved-brief-app-index',
      savedBriefId: brief.id,
    });
    setAttachedContexts(resumedContexts);
    setInput('');
    setSaveStatus(
      content.source === 'filesystem'
        ? `Loaded ${brief.fileName} back into the current investigation from the markdown brief.`
        : `Loaded ${brief.fileName} back into the current investigation from the app-index fallback.`,
    );
  }

  function removeContext(id: string) {
    setAttachedContexts((current) => current.filter((item) => item.id !== id));
  }

  function sendPrompt(promptText?: string) {
    const trimmed = (promptText ?? input).trim();
    if (!trimmed && attachedContexts.length === 0) {
      return;
    }

    const outgoing = trimmed || 'Explain the attached context.';
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: outgoing }];
    const contextsForPrompt = attachedContexts.map((context) => ({
      title: context.title,
      detail: context.detail,
    }));
    const response = buildAnalystResponse(
      outgoing,
      attachedContexts,
      activeWorkspace,
      dashboard,
      outputsState,
      resolvedPostInspection,
    );

    setMessages([...nextMessages, { role: 'assistant', content: response }]);
    setLatestInvestigationDraft({
      prompt: outgoing,
      answer: response,
      contexts: contextsForPrompt,
      source: 'live-chat',
    });
    setAttachedContexts([]);
    setInput('');
    setSaveStatus(null);
  }

  if (!hasEnteredApp) {
    return (
      <LandingPage
        workspaceCount={workspaceRegistry.length}
        onOpenApp={() => enterApp('overview')}
        onImportCsvs={() => enterApp('workspaces')}
        onConfigureKeys={() => enterApp('settings')}
      />
    );
  }

  return (
    <div className={isChatOpen ? 'desktop-shell' : 'desktop-shell is-chat-tucked'}>
      <aside className="shell-nav">
        <div className="brand-lockup">
          <div className="brand-mark">M</div>
          <div>
            <div className="brand-title">Marketing OS</div>
            <div className="brand-subtitle">Desktop local</div>
          </div>
        </div>

        <button className="workspace-switcher" onClick={() => setActivePage('workspaces')} type="button">
          <div className="workspace-avatar">{workspaceInitials(activeWorkspace?.displayName ?? 'NA')}</div>
          <div className="workspace-copy">
            <strong>{activeWorkspace?.displayName ?? 'No workspace found'}</strong>
            <small>{workspaceFreshness.switcherLabel}</small>
          </div>
          <span className="workspace-chevron">v</span>
        </button>

        <div className="nav-block nav-views">
          <div className="nav-label">Views</div>
          {appNavigation.map((item) => (
            <button
              key={item.key}
              className={item.key === activePage ? 'nav-item is-active' : 'nav-item'}
              onClick={() => setActivePage(item.key)}
              type="button"
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="nav-block nav-workspaces">
          <div className="nav-label">Workspaces</div>
          {workspaceRegistry.map((workspace) => (
            <button
              key={workspace.id}
              className={workspace.id === activeWorkspace?.id ? 'workspace-item is-active' : 'workspace-item'}
              onClick={() =>
                startTransition(() => {
                  setActiveWorkspaceId(workspace.id);
                })
              }
              type="button"
            >
              <span>{workspace.displayName}</span>
              <small>{summarizeWorkspaceFreshness(workspace).switcherLabel}</small>
            </button>
          ))}
        </div>

        <div className="nav-footer">
          <button
            className="utility-item"
            onClick={() => sendPrompt('How should I onboard a new brand into this local setup?')}
            type="button"
          >
            + Onboard brand
          </button>
          <button
            className="utility-item"
            onClick={() => setActivePage('settings')}
            type="button"
          >
            Settings
          </button>
        </div>
      </aside>

      <main className="shell-main">
        <header className="topbar">
          <div>
            <div className="topbar-breadcrumb">
              {activeWorkspace?.displayName ?? 'No workspace'} / {labelForPage(activePage)}
            </div>
            <h1>{labelForPage(activePage)}</h1>
          </div>

          <div className="topbar-actions">
            <span
              aria-label={`Active workspace freshness: ${workspaceFreshness.label}`}
              className={`freshness-pill is-${workspaceFreshness.tone}`}
            >
              {workspaceFreshness.label}
            </span>
            <div aria-label={`${topbarSummaryLabel}: ${topbarSummaryValue}`} className="topbar-summary-chip">
              <span>{topbarSummaryLabel}</span>
              <strong>{topbarSummaryValue}</strong>
            </div>
            <button className="ghost-action" onClick={() => window.location.reload()} type="button">
              Reload app data
            </button>
            <button
              aria-controls="analyst-panel"
              aria-expanded={isChatOpen}
              aria-label={isChatOpen ? 'Tuck away analyst chat panel' : 'Show analyst chat panel'}
              className={isChatOpen ? 'ghost-action chat-panel-toggle is-open' : 'ghost-action chat-panel-toggle'}
              onClick={() => setIsChatOpen((current) => !current)}
              type="button"
            >
              <span className="chat-panel-toggle-dot" aria-hidden="true" />
              {isChatOpen ? 'Tuck analyst' : 'Show analyst'}
            </button>
            <button
              className="primary-action"
              disabled={!exportState}
              onClick={() => (exportState ? downloadJson(exportState.filename, exportState.payload) : undefined)}
              type="button"
            >
              {exportState?.label ?? 'Export snapshot'}
            </button>
          </div>
        </header>

        <div className="main-scroll">
          {activeWorkspace && activePage !== 'overview' ? (
            <WorkspaceFreshnessBanner freshness={workspaceFreshness} workspace={activeWorkspace} />
          ) : null}
          {renderMainContent({
            activePage,
            activeWorkspace,
            workspaceRegistry,
            attachContext,
            dashboard,
            outputsState,
            postInspection: resolvedPostInspection,
            inspectPost,
            comparePost,
            clearPostInspection,
            setActiveDriverSelection,
            setActivePage,
            setActiveWorkspaceId,
            setOutputCampaign,
            setOutputChannel,
            setOutputLabel,
            setOutputMonth,
            setOutputPillar,
            onAddBrowserWorkspace: addBrowserWorkspace,
          })}
        </div>
      </main>

      {isChatOpen ? (
      <aside className="chat-shell" id="analyst-panel" aria-label="Analyst panel">
        <div className="chat-header">
          <div className="chat-mark">A</div>
          <div className="chat-copy">
            <strong>Analyst</strong>
            <small>{analystStatusLabel(activeWorkspace, outputsState)}</small>
          </div>
          <div className="chat-header-actions">
            <button
              aria-label="Tuck analyst panel from header"
              className="chat-dismiss"
              onClick={() => setIsChatOpen(false)}
              type="button"
            >
              Tuck
            </button>
            <button
              className="attach-chip"
              disabled={!latestInvestigationDraft}
              onClick={() => {
                void saveLatestBrief();
              }}
              type="button"
            >
              Save latest brief
            </button>
            <button
              className="chat-reset"
              onClick={() => {
                setMessages(
                  buildInitialMessages(
                    activeWorkspace,
                    buildOutputsPageState(activeWorkspace, ALL_CHANNELS, ALL_PILLARS, ALL_CAMPAIGNS, ALL_LABELS, ALL_MONTHS, null),
                  ),
                );
                setAttachedContexts([]);
                setInput('');
                setLatestInvestigationDraft(null);
                setSaveStatus(null);
              }}
              type="button"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="analyst-console-strip">
          <div className="analyst-console-chip">
            <span>Workspace</span>
            <strong>{activeWorkspace?.displayName ?? 'No workspace'}</strong>
            <small>{workspaceFreshness.label}</small>
          </div>
          <div className="analyst-console-chip">
            <span>Window</span>
            <strong>{workspaceDateLabel}</strong>
            <small>{researchConsoleFocus}</small>
          </div>
          <div className="analyst-console-chip">
            <span>Posts in scope</span>
            <strong>{outputsState.status === 'ready' ? formatCompactNumber(outputsState.filteredPosts.length) : 'Waiting'}</strong>
            <small>{outputsState.status === 'ready' ? analystStatusLabel(activeWorkspace, outputsState) : 'Outputs not ready yet'}</small>
          </div>
          <div className="analyst-console-chip">
            <span>Saved briefs</span>
            <strong>{formatCompactNumber(workspaceSavedBriefs.length)}</strong>
            <small>{summarizeSavedBriefRail(workspaceSavedBriefs)}</small>
          </div>
        </div>

        <details className="analyst-console-panel analyst-reveal" open={latestInvestigationDraft ? true : undefined}>
          <summary className="analyst-reveal-summary">
            <div>
              <div className="attached-label">Current investigation</div>
              <small>
                {latestInvestigationDraft
                  ? `${titleForInvestigationDraft(latestInvestigationDraft, latestDraftSavedBrief)} / ${formatCompactNumber(latestInvestigationDraft.contexts.length)} evidence item${latestInvestigationDraft.contexts.length === 1 ? '' : 's'}`
                  : 'Latest answer and evidence stack'}
              </small>
            </div>
            {latestInvestigationDraft ? (
              <span className={`saved-brief-badge ${classNameForInvestigationDraftBadge(latestInvestigationDraft, latestDraftSavedBrief)}`}>
                {labelForInvestigationDraftBadge(latestInvestigationDraft, latestDraftSavedBrief)}
              </span>
            ) : null}
          </summary>

          {latestInvestigationDraft ? (
            <>
              <div className="analyst-investigation-grid">
                <div className="analyst-investigation-card">
                  <span>Latest question</span>
                  <strong>{titleForInvestigationDraft(latestInvestigationDraft, latestDraftSavedBrief)}</strong>
                  <small>{describeInvestigationDraft(latestInvestigationDraft, latestDraftSavedBrief)}</small>
                </div>
                <div className="analyst-investigation-card">
                  <span>Answer context</span>
                  <strong>{researchConsoleFocus}</strong>
                  <small>{describeCurrentOutputsFocus(outputsState)}</small>
                </div>
                <div className="analyst-investigation-card">
                  <span>Evidence used</span>
                  <strong>
                    {formatCompactNumber(latestInvestigationDraft.contexts.length)} attached
                  </strong>
                  <small>
                    {describeInvestigationEvidenceUsage(latestInvestigationDraft.contexts)}
                  </small>
                </div>
                <div className="analyst-investigation-card">
                  <span>Source of truth</span>
                  <strong>{labelForInvestigationDraftSource(latestInvestigationDraft)}</strong>
                  <small>{describeInvestigationDraftSource(latestInvestigationDraft)}</small>
                </div>
              </div>
              <div className="saved-brief-preview-meta analyst-answer-preview">
                <span>Latest answer</span>
                <strong>{titleForInvestigationAnswer(latestInvestigationDraft, latestDraftSavedBrief)}</strong>
                <small>
                  {formatCompactNumber(latestInvestigationDraft.answer.length)} characters /{' '}
                  {formatCompactNumber(latestInvestigationDraft.contexts.length)} evidence item
                  {latestInvestigationDraft.contexts.length === 1 ? '' : 's'}
                </small>
              </div>
            </>
          ) : (
            <div className="saved-brief-empty analyst-console-empty">
              Ask a question or attach evidence from Overview or Outputs to start a reusable investigation for this workspace.
            </div>
          )}
        </details>

        <details className="analyst-console-panel analyst-reveal" open={attachedContexts.length > 0 ? true : undefined}>
          <summary className="analyst-reveal-summary">
            <div>
              <div className="attached-label">
                {attachedContexts.length > 1 ? `Attached evidence brief (${attachedContexts.length})` : 'Attached context'}
              </div>
              <small>
                {attachedContexts.length > 0
                  ? summarizeAttachedContextRail(attachedContextsForConsole)
                  : 'Attach slices, drivers, post detail, or saved briefs to keep evidence pinned above compose.'}
              </small>
            </div>
          </summary>

          {attachedContexts.length > 0 ? (
            <>
              <div className="analyst-reveal-actions">
                <button className="attach-chip" onClick={() => setAttachedContexts([])} type="button">
                  Clear pinned evidence
                </button>
              </div>
              <div className="attached-chip-list">
                {attachedContextsForConsole.map((context) => (
                  <span className="attached-chip" key={context.id}>
                    {context.title}
                    <button onClick={() => removeContext(context.id)} type="button">
                      x
                    </button>
                  </span>
                ))}
              </div>
              <div className="attached-preview-list">
                {attachedContextsForConsole.map((context) => (
                  <div className="attached-preview-card" key={`preview-${context.id}`}>
                    <strong>{context.title}</strong>
                    <p>{trimSnippet(context.detail)}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="saved-brief-empty analyst-console-empty">
              Nothing is pinned right now. Attach evidence from the workspace and it will stay here until you send or clear it.
            </div>
          )}
        </details>

        <details className="saved-briefs-rail analyst-reveal" open={workspaceSavedBriefs.length > 0 ? true : undefined}>
          <summary className="saved-briefs-head analyst-reveal-summary">
            <div>
              <div className="attached-label">Saved briefs</div>
              <small>
                {formatCompactNumber(workspaceSavedBriefs.length)} saved / local {formatCompactNumber(savedBriefStateCounts.available)} / remembered {formatCompactNumber(savedBriefStateCounts.remembered)} / missing {formatCompactNumber(savedBriefStateCounts.missing)}
              </small>
            </div>
          </summary>

          <div className="analyst-reveal-actions">
            <button
              className="attach-chip"
              disabled={workspaceSavedBriefs.length === 0}
              onClick={() => {
                void recheckWorkspaceSavedBriefs();
              }}
              type="button"
            >
              Recheck files
            </button>
          </div>

          {saveStatus ? <div className="saved-brief-status">{saveStatus}</div> : null}

          {workspaceSavedBriefs.length > 0 ? (
            <>
              <div className="saved-brief-summary-strip">
                <div className="saved-brief-summary-card">
                  <span>Visible briefs</span>
                  <strong>{formatCompactNumber(filteredWorkspaceSavedBriefs.length)}</strong>
                  <small>{savedBriefFilterSummary}</small>
                </div>
                <div className="saved-brief-summary-card">
                  <span>Found locally</span>
                  <strong>{formatCompactNumber(savedBriefStateCounts.available)}</strong>
                  <small>Markdown file available now</small>
                </div>
                <div className="saved-brief-summary-card">
                  <span>Remembered only</span>
                  <strong>{formatCompactNumber(savedBriefStateCounts.remembered)}</strong>
                  <small>Still indexed without a live file</small>
                </div>
                <div className="saved-brief-summary-card">
                  <span>Missing files</span>
                  <strong>{formatCompactNumber(savedBriefStateCounts.missing)}</strong>
                  <small>Needs relink before markdown preview returns</small>
                </div>
              </div>

              <div className="saved-brief-filters">
                <label className="saved-brief-filter-field">
                  <span>Search saved briefs</span>
                  <input
                    onChange={(event) => setSavedBriefSearch(event.target.value)}
                    placeholder="Search title, question, or answer"
                    type="search"
                    value={savedBriefSearch}
                  />
                </label>
                <label className="saved-brief-filter-field">
                  <span>Brief status</span>
                  <select
                    onChange={(event) =>
                      setSavedBriefStateFilter(event.target.value as 'all' | 'available' | 'remembered' | 'missing')
                    }
                    value={savedBriefStateFilter}
                  >
                    <option value="all">All saved briefs</option>
                    <option value="available">Found locally</option>
                    <option value="remembered">Remembered only</option>
                    <option value="missing">File missing</option>
                  </select>
                </label>
              </div>

              {filteredWorkspaceSavedBriefs.length === 0 ? (
                <div className="saved-brief-empty">
                  No saved briefs match the current search or status filter for this workspace.
                </div>
              ) : null}

              <div className="saved-brief-list">
                {filteredWorkspaceSavedBriefs.slice(0, 6).map((brief) => (
                  <button
                    className={brief.id === selectedSavedBrief?.id ? 'saved-brief-card is-selected' : 'saved-brief-card'}
                    key={brief.id}
                    onClick={() => setSelectedSavedBriefId(brief.id)}
                    type="button"
                  >
                    <strong>{resolveSavedBriefContent(brief).title}</strong>
                    <small>
                      {formatSavedTimestamp(brief.createdAt)} - {brief.fileName}
                    </small>
                    <small>{trimSnippet(resolveSavedBriefContent(brief).prompt)}</small>
                    <span className={`saved-brief-badge is-${brief.fileRecord.state}`}>
                      {labelForSavedBriefState(brief)}
                    </span>
                  </button>
                ))}
              </div>

              {selectedSavedBrief ? (
                <div className="saved-brief-preview">
                  <div className="saved-brief-preview-head">
                    <div>
                      <strong>{selectedSavedBriefContent?.title ?? selectedSavedBrief.title}</strong>
                      <small>{selectedSavedBrief.fileName}</small>
                    </div>
                    <div className="saved-brief-actions">
                      <button
                        className="attach-chip"
                        onClick={() => resumeSavedBrief(selectedSavedBrief)}
                        type="button"
                      >
                        Resume investigation
                      </button>
                      <button
                        className="attach-chip"
                        onClick={() => attachSavedBrief(selectedSavedBrief)}
                        type="button"
                      >
                        Attach saved brief
                      </button>
                    </div>
                  </div>
                  <div className="saved-brief-preview-status">
                    <span className={`saved-brief-badge is-${selectedSavedBrief.fileRecord.state}`}>
                      {labelForSavedBriefState(selectedSavedBrief)}
                    </span>
                    <small>{describeSavedBriefState(selectedSavedBrief)}</small>
                  </div>
                  <div className="saved-brief-preview-status">
                    <span
                      className={`saved-brief-badge ${selectedSavedBriefContent?.source === 'filesystem' ? 'is-source-filesystem' : 'is-source-app-index'}`}
                    >
                      {labelForSavedBriefContentSource(selectedSavedBrief)}
                    </span>
                    <small>{describeSavedBriefContentSource(selectedSavedBrief)}</small>
                  </div>
                  {selectedSavedBrief.fileRecord.state !== 'available' && supportsOpenBriefPicker() ? (
                    <div className="saved-brief-actions">
                      <button
                        className="attach-chip"
                        onClick={() => {
                          void relinkSavedBrief(selectedSavedBrief);
                        }}
                        type="button"
                      >
                        Relink file
                      </button>
                    </div>
                  ) : null}
                  <p>{selectedSavedBriefContent?.answer ?? selectedSavedBrief.answer}</p>
                  <div className="saved-brief-preview-meta">
                    <span>Question</span>
                    <strong>{selectedSavedBriefContent?.prompt ?? selectedSavedBrief.prompt}</strong>
                  </div>
                  <div className="saved-brief-preview-meta">
                    <span>Saved slice</span>
                    <strong>{describeBriefOutputsSlice(selectedSavedBrief)}</strong>
                  </div>
                  <div className="saved-brief-evidence">
                    {(selectedSavedBriefContent?.contexts ?? selectedSavedBrief.contexts).length > 0 ? (
                      (selectedSavedBriefContent?.contexts ?? selectedSavedBrief.contexts).map((context) => (
                        <div className="attached-preview-card" key={`${selectedSavedBrief.id}-${context.title}`}>
                          <strong>{context.title}</strong>
                          <p>{trimSnippet(context.detail)}</p>
                        </div>
                      ))
                    ) : (
                      <div className="attached-preview-card">
                        <strong>No attached evidence</strong>
                        <p>This brief was saved from the analyst answer without extra attached context.</p>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="saved-brief-empty">
              Save the latest analyst exchange to create a reusable investigation brief for this workspace. Picked
              local files will be rediscovered on later launches, while download-only saves remain app-index records.
            </div>
          )}
        </details>

        <div className="chat-body">
          {messages.map((message, index) => (
            <div
              className={message.role === 'assistant' ? 'message assistant' : 'message user'}
              key={`${message.role}-${index}`}
            >
              <div className="message-bubble">{message.content}</div>
            </div>
          ))}

          {messages.length === 1 ? (
            <div className="prompt-list">
              <div className="prompt-label">Try asking</div>
              {promptSuggestions.map((prompt) => (
                <button key={prompt} className="prompt-button" onClick={() => sendPrompt(prompt)} type="button">
                  {prompt}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="chat-input-wrap">
          <div className="chat-input-shell">
            <textarea
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  sendPrompt();
                }
              }}
              placeholder={
                attachedContexts.length > 0
                  ? 'Ask about the attached workspace context...'
                  : activeWorkspace?.summary
                    ? 'Ask anything about this local workspace...'
                    : 'Ask how to generate outputs for this workspace...'
              }
              rows={3}
              value={input}
            />
            <div className="chat-input-actions">
              <span>Local analyst mode</span>
              <div className="chat-compose-actions">
                <button
                  className="attach-chip"
                  disabled={!latestInvestigationDraft}
                  onClick={() => {
                    void saveLatestBrief();
                  }}
                  type="button"
                >
                  Save brief
                </button>
                <button className="primary-action" onClick={() => sendPrompt()} type="button">
                  Send
                </button>
              </div>
            </div>
          </div>
        </div>
      </aside>
      ) : null}
    </div>
  );
}

function LandingPage({
  workspaceCount,
  onOpenApp,
  onImportCsvs,
  onConfigureKeys,
}: {
  workspaceCount: number;
  onOpenApp: () => void;
  onImportCsvs: () => void;
  onConfigureKeys: () => void;
}) {
  return (
    <main className="landing-page">
      <nav className="landing-nav" aria-label="Landing page navigation">
        <div className="landing-brand">
          <div className="brand-mark">M</div>
          <div>
            <strong>Marketing OS</strong>
            <span>Open-source local analytics</span>
          </div>
        </div>
        <div className="landing-nav-actions">
          <button className="ghost-action" onClick={onConfigureKeys} type="button">
            Configure keys
          </button>
          <button className="primary-action" onClick={onOpenApp} type="button">
            Open dashboard
          </button>
        </div>
      </nav>

      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-copy">
          <h1 id="landing-title">Local marketing dashboards from messy social exports.</h1>
          <p>
            Import CSVs, inspect the generated dashboard, and keep analyst context beside the work. The open-source build
            stays browser-first, local-first, and ready for contributors to wire in their own model provider.
          </p>
          <div className="landing-actions">
            <button className="primary-action" onClick={onOpenApp} type="button">
              Open dashboard
            </button>
            <button className="ghost-action" onClick={onImportCsvs} type="button">
              Import CSVs
            </button>
          </div>
          <div className="landing-proof-row" aria-label="Local app highlights">
            <div>
              <strong>{workspaceCount}</strong>
              <span>local workspace{workspaceCount === 1 ? '' : 's'} detected</span>
            </div>
            <div>
              <strong>0</strong>
              <span>keys committed to repo</span>
            </div>
            <div>
              <strong>1</strong>
              <span>dashboard and analyst shell</span>
            </div>
          </div>
        </div>

        <div className="landing-product" aria-label="Dashboard product preview">
          <div className="landing-product-top">
            <span>Fresh output</span>
            <strong>Marketing OS</strong>
          </div>
          <div className="landing-product-grid">
            <div className="landing-product-main">
              <span>What matters now</span>
              <strong>LinkedIn is leading reach and engagement.</strong>
              <p>One local CSV import becomes overview KPIs, post evidence, and next-action prompts.</p>
            </div>
            <div className="landing-product-kpis">
              <div>
                <span>Engagement</span>
                <strong>11.9%</strong>
              </div>
              <div>
                <span>Posts</span>
                <strong>1</strong>
              </div>
            </div>
          </div>
          <div className="landing-product-chart">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </section>

      <section className="landing-strip" aria-label="Open-source workflow">
        <article>
          <span>01</span>
          <strong>Import exports</strong>
          <p>Upload LinkedIn, Meta, and other CSVs directly in the browser workspace flow.</p>
        </article>
        <article>
          <span>02</span>
          <strong>Review the read</strong>
          <p>The existing dashboard-with-chat shell turns local output into priorities and evidence.</p>
        </article>
        <article>
          <span>03</span>
          <strong>Bring your keys</strong>
          <p>Provider keys are saved only in this browser, ready for later AI plumbing without secret sprawl.</p>
        </article>
      </section>
    </main>
  );
}

type MainContentProps = {
  activePage: string;
  activeWorkspace: LocalWorkspaceRecord | undefined;
  workspaceRegistry: LocalWorkspaceRecord[];
  attachContext: (title: string, detail: string) => void;
  dashboard: DashboardSnapshot | null;
  outputsState: OutputsPageState;
  postInspection: ResolvedPostInspection;
  inspectPost: (source: PostSelectionSource, post: WorkspacePost) => void;
  comparePost: (source: PostSelectionSource, post: WorkspacePost) => void;
  clearPostInspection: () => void;
  setActiveDriverSelection: (value: ActiveDriverSelection | null) => void;
  setActivePage: (value: string) => void;
  setActiveWorkspaceId: (value: string) => void;
  setOutputCampaign: (value: string) => void;
  setOutputChannel: (value: string) => void;
  setOutputLabel: (value: string) => void;
  setOutputMonth: (value: string) => void;
  setOutputPillar: (value: string) => void;
  onAddBrowserWorkspace: (workspace: LocalWorkspaceRecord) => void;
};

function renderMainContent({
  activePage,
  activeWorkspace,
  workspaceRegistry,
  attachContext,
  dashboard,
  outputsState,
  postInspection,
  inspectPost,
  comparePost,
  clearPostInspection,
  setActiveDriverSelection,
  setActivePage,
  setActiveWorkspaceId,
  setOutputCampaign,
  setOutputChannel,
  setOutputLabel,
  setOutputMonth,
  setOutputPillar,
  onAddBrowserWorkspace,
}: MainContentProps) {
  if (workspaceRegistry.length === 0) {
    return <NoWorkspaceState />;
  }

  if (activePage === 'outputs') {
    return (
      <OutputsPage
        attachContext={attachContext}
        clearPostInspection={clearPostInspection}
        comparePost={comparePost}
        inspectPost={inspectPost}
        outputsState={outputsState}
        postInspection={postInspection}
        setActiveDriverSelection={setActiveDriverSelection}
        setOutputCampaign={setOutputCampaign}
        setOutputChannel={setOutputChannel}
        setOutputLabel={setOutputLabel}
        setOutputMonth={setOutputMonth}
        setOutputPillar={setOutputPillar}
        workspace={activeWorkspace}
      />
    );
  }

  if (activePage === 'workspaces') {
    return (
      <WorkspacesPage
        activeWorkspaceId={activeWorkspace?.id ?? null}
        attachContext={attachContext}
        onAddBrowserWorkspace={onAddBrowserWorkspace}
        setActivePage={setActivePage}
        setActiveWorkspaceId={setActiveWorkspaceId}
        workspaceRegistry={workspaceRegistry}
      />
    );
  }

  if (activePage === 'analytics') {
    if (!dashboard || !activeWorkspace?.summary) {
      return <MissingWorkspaceOutputState workspace={activeWorkspace} />;
    }

    return (
      <AnalyticsPage
        attachContext={attachContext}
        dashboard={dashboard}
        inspectPost={inspectPost}
        setActiveDriverSelection={setActiveDriverSelection}
        setActivePage={setActivePage}
        setOutputCampaign={setOutputCampaign}
        setOutputChannel={setOutputChannel}
        setOutputLabel={setOutputLabel}
        setOutputMonth={setOutputMonth}
        setOutputPillar={setOutputPillar}
        workspace={activeWorkspace}
      />
    );
  }

  if (activePage === 'sheets') {
    return (
      <SheetsPage
        attachContext={attachContext}
        outputsState={outputsState}
        workspace={activeWorkspace}
      />
    );
  }

  if (activePage === 'demos') {
    return <DemosPage dashboard={dashboard} outputsState={outputsState} workspace={activeWorkspace} />;
  }

  if (activePage === 'analyst') {
    return (
      <AnalystGuidePage
        attachContext={attachContext}
        dashboard={dashboard}
        outputsState={outputsState}
        postInspection={postInspection}
        workspace={activeWorkspace}
      />
    );
  }

  if (activePage === 'settings') {
    return <SettingsPage attachContext={attachContext} workspace={activeWorkspace} />;
  }

  if (!dashboard || !activeWorkspace?.summary) {
    return <MissingWorkspaceOutputState workspace={activeWorkspace} />;
  }

  return (
    <OverviewPage
      attachContext={attachContext}
      dashboard={dashboard}
      inspectPost={inspectPost}
      setActiveDriverSelection={setActiveDriverSelection}
      setActivePage={setActivePage}
      setOutputCampaign={setOutputCampaign}
      setOutputChannel={setOutputChannel}
      setOutputLabel={setOutputLabel}
      setOutputMonth={setOutputMonth}
      setOutputPillar={setOutputPillar}
      workspace={activeWorkspace}
    />
  );
}

function OverviewPage({
  dashboard,
  workspace,
  attachContext,
  inspectPost,
  setActiveDriverSelection,
  setActivePage,
  setOutputCampaign,
  setOutputChannel,
  setOutputLabel,
  setOutputMonth,
  setOutputPillar,
}: {
  dashboard: DashboardSnapshot;
  workspace: LocalWorkspaceRecord;
  attachContext: (title: string, detail: string) => void;
  inspectPost: (source: PostSelectionSource, post: WorkspacePost) => void;
  setActiveDriverSelection: (value: ActiveDriverSelection | null) => void;
  setActivePage: (value: string) => void;
  setOutputCampaign: (value: string) => void;
  setOutputChannel: (value: string) => void;
  setOutputLabel: (value: string) => void;
  setOutputMonth: (value: string) => void;
  setOutputPillar: (value: string) => void;
}) {
  const [trendMetric, setTrendMetric] = useState<TrendMetricKey>('totalEngagement');
  const [contentAuditFocus, setContentAuditFocus] = useState<ContentAuditFocus | null>(null);
  const [decisionVerdictFilter, setDecisionVerdictFilter] = useState<CampaignDecisionVerdict | 'all'>('all');
  const summary = workspace.summary!;
  const trendMetricOption = trendMetricOptions.find((option) => option.key === trendMetric) ?? trendMetricOptions[0];
  const trendPoints = buildOverviewTrendPoints(summary, trendMetric);
  const monthComparison = buildMonthComparisonState(summary);
  const quadrantMap = buildQuadrantMapState(workspace.posts ?? []);
  const contentAuditLens = buildContentAuditLensState(workspace.posts ?? [], workspace.contentDimensionsFile.payload);
  const campaignDecisionRows = buildCampaignDecisionRows(
    contentAuditLens,
    workspace.posts ?? [],
    workspace.contentDimensionsFile.payload,
  );
  const filteredCampaignDecisionRows =
    decisionVerdictFilter === 'all'
      ? campaignDecisionRows
      : campaignDecisionRows.filter((row) => row.verdict === decisionVerdictFilter);
  const decisionKpis = buildDecisionKpis(summary, monthComparison);
  const dataTrustItems = buildDataTrustItems(workspace, contentAuditLens, campaignDecisionRows);
  const hiddenGemDetail = describeQuadrantOpportunities(quadrantMap.hiddenGems);
  const overviewDeskSignals = buildOverviewDeskSignals(
    summary,
    dashboard,
    workspace,
    monthComparison,
    quadrantMap,
    contentAuditLens,
  );
  const openTrendMonth = (month: string) => {
    setOutputChannel(ALL_CHANNELS);
    setOutputPillar(ALL_PILLARS);
    setOutputCampaign(ALL_CAMPAIGNS);
    setOutputLabel(ALL_LABELS);
    setOutputMonth(month);
    setActiveDriverSelection(null);
    setActivePage('outputs');
  };
  const openChannelComparison = (channel: string) => {
    setOutputChannel(channel);
    setOutputPillar(ALL_PILLARS);
    setOutputCampaign(ALL_CAMPAIGNS);
    setOutputLabel(ALL_LABELS);
    setOutputMonth(monthComparison.currentMonth);
    setActiveDriverSelection({ kind: 'channel', key: channel });
    setActivePage('outputs');
  };
  const openOpportunityPost = (post: WorkspacePost) => {
    const classification = classifyContentAuditPost(post, workspace.contentDimensionsFile.payload);
    setOutputChannel(post.channel || ALL_CHANNELS);
    setOutputPillar(post.pillar || ALL_PILLARS);
    setOutputCampaign(classification.campaign || ALL_CAMPAIGNS);
    setOutputLabel(ALL_LABELS);
    setOutputMonth(post.publishedAt.slice(0, 7) || ALL_MONTHS);
    setActiveDriverSelection(null);
    inspectPost('overview-opportunity', post);
    setActivePage('outputs');
  };
  const openDecisionCampaign = (row: CampaignDecisionRow) => {
    setOutputChannel(ALL_CHANNELS);
    setOutputPillar(ALL_PILLARS);
    setOutputCampaign(row.campaign);
    setOutputLabel(ALL_LABELS);
    setOutputMonth(ALL_MONTHS);
    setActiveDriverSelection(null);
    if (row.topPost) {
      inspectPost('overview-opportunity', row.topPost);
    }
    setActivePage('outputs');
  };
  const attachSelectedAuditFocus = (focus: ContentAuditFocus) => {
    attachContext(contentAuditContextTitle(focus), describeContentAuditFocus(contentAuditLens, focus));
  };

  return (
    <>
      <V4OverviewSurface
        campaignDecisionRows={campaignDecisionRows}
        contentAuditLens={contentAuditLens}
        dashboard={dashboard}
        dataTrustItems={dataTrustItems}
        decisionKpis={decisionKpis}
        onAttachContext={attachContext}
        onOpenChannelComparison={openChannelComparison}
        onOpenDecisionCampaign={openDecisionCampaign}
        onOpenOpportunityPost={openOpportunityPost}
        onOpenTrendMonth={openTrendMonth}
        quadrantMap={quadrantMap}
        workspace={workspace}
      />

      <section className="hero-card overview-desk-card">
        <div className="overview-thesis">
          <p className="eyebrow">Market desk overview</p>
          <h2>{dashboard.headline.title}</h2>
          <p>{dashboard.headline.summary}</p>
        </div>

        <div className="overview-desk-grid" aria-label="Workspace desk signals">
          {overviewDeskSignals.map((signal) => (
            <button
              className={`overview-desk-signal is-${signal.tone}`}
              key={signal.label}
              onClick={() => attachContext(`Desk signal: ${signal.label}`, `${signal.value} - ${signal.detail}`)}
              type="button"
            >
              <span>{signal.label}</span>
              <strong>{signal.value}</strong>
              <small>{signal.detail}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="kpi-grid">
        {dashboard.kpis.map((kpi) => (
          <button
            key={kpi.label}
            className="kpi-card"
            onClick={() => attachContext(kpi.label, `${kpi.value} - ${kpi.detail}`)}
            type="button"
          >
            <span>{kpi.label}</span>
            <strong>{kpi.value}</strong>
            <small className={`delta ${kpi.directionClass}`}>{kpi.detail}</small>
          </button>
        ))}
      </section>

      <DashboardReadinessStrip
        dataTrustItems={dataTrustItems}
        decisionKpis={decisionKpis}
        onAttachReadiness={() =>
          attachContext(
            'Dashboard readiness',
            describeDashboardReadiness(decisionKpis, dataTrustItems),
          )
        }
      />

      <CampaignDecisionTable
        filter={decisionVerdictFilter}
        onAttachDecision={(row) => attachContext(`Decision: ${row.campaign}`, describeCampaignDecisionRow(row))}
        onFilterChange={setDecisionVerdictFilter}
        onOpenCampaign={openDecisionCampaign}
        rows={filteredCampaignDecisionRows}
        totalRows={campaignDecisionRows}
      />

      <section className="analytics-grid">
        <article className="panel analytics-panel analytics-panel-wide">
          <div className="panel-head">
            <div>
              <div className="panel-title">Performance over time</div>
              <div className="panel-subtitle">
                GA-style monthly trend from the generated local summary output
              </div>
            </div>
            <div className="metric-toggle" aria-label="Trend metric">
              {trendMetricOptions.map((option) => (
                <button
                  className={trendMetric === option.key ? 'is-active' : ''}
                  key={option.key}
                  onClick={() => setTrendMetric(option.key)}
                  type="button"
                >
                  {option.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <TrendLineChart metric={trendMetricOption} onSelectMonth={openTrendMonth} points={trendPoints} />
        </article>

        <article className="panel analytics-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Month comparison</div>
              <div className="panel-subtitle">
                {monthComparison.previousLabel
                  ? `${monthComparison.currentLabel} versus ${monthComparison.previousLabel}`
                  : `${monthComparison.currentLabel} has no prior month yet`}
              </div>
            </div>
            <button
              className="attach-chip"
              disabled={!monthComparison.previousLabel}
              onClick={() => attachContext('Month comparison', describeOverviewComparison(monthComparison))}
              type="button"
            >
              Attach comparison
            </button>
          </div>

          <div className="comparison-stat-grid">
            <div>
              <span>Engagement</span>
              <strong className={comparisonToneClass(monthComparison.totalEngagementDelta)}>
                {formatSignedCompactNumber(monthComparison.totalEngagementDelta)}
              </strong>
            </div>
            <div>
              <span>Impressions</span>
              <strong className={comparisonToneClass(monthComparison.impressionsDelta)}>
                {formatSignedCompactNumber(monthComparison.impressionsDelta)}
              </strong>
            </div>
            <div>
              <span>Posts</span>
              <strong className={comparisonToneClass(monthComparison.postsDelta)}>
                {formatSignedCompactNumber(monthComparison.postsDelta)}
              </strong>
            </div>
          </div>

          <ChannelComparisonBars comparison={monthComparison} onSelectChannel={openChannelComparison} />
        </article>
      </section>

      <section className="analytics-grid">
        <article className="panel analytics-panel analytics-panel-wide">
          <div className="panel-head">
            <div>
              <div className="panel-title">Post opportunity map</div>
              <div className="panel-subtitle">
                Quadrant bubble map: reach on the x-axis, engagement rate on the y-axis, bubble size by engagement
              </div>
            </div>
            <button
              className="attach-chip"
              disabled={quadrantMap.hiddenGems.length === 0}
              onClick={() => attachContext('Hidden gem posts', hiddenGemDetail)}
              type="button"
            >
              Attach hidden gems
            </button>
          </div>

          <QuadrantBubbleMap map={quadrantMap} onSelectPost={openOpportunityPost} />
        </article>

        <article className="panel analytics-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Hidden gems</div>
              <div className="panel-subtitle">High engagement, lower reach posts to consider amplifying</div>
            </div>
          </div>

          <div className="opportunity-list">
            {quadrantMap.hiddenGems.length > 0 ? (
              quadrantMap.hiddenGems.slice(0, 4).map((item) => (
                <button
                  className="opportunity-card"
                  key={item.post.sourceId}
                  onClick={() => openOpportunityPost(item.post)}
                  type="button"
                  aria-label={`Inspect hidden gem ${trimSnippet(item.post.description)}`}
                >
                  <span>{labelForChannel(item.post.channel)} / {item.post.pillar ?? 'Unclassified'}</span>
                  <strong>{trimSnippet(item.post.description)}</strong>
                  <small>
                    {formatRate(item.engagementRate)} engagement rate from {formatCompactNumber(item.reach)} reach
                  </small>
                </button>
              ))
            ) : (
              <div className="empty-card">
                <strong>No hidden gems yet.</strong>
                <p>Once a post has above-typical engagement and below-typical reach, it will show up here for amplification.</p>
              </div>
            )}
          </div>
        </article>
      </section>

      <ContentAuditLensPanel
        focus={contentAuditFocus}
        lens={contentAuditLens}
        onAttachBrief={() => attachContext('Content audit brief', describeContentAuditLens(contentAuditLens))}
        onAttachFocus={attachSelectedAuditFocus}
        onInspectPost={openOpportunityPost}
        onSelectFocus={setContentAuditFocus}
      />

      <section className="overview-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Performance overview</div>
              <div className="panel-subtitle">Cross-channel snapshot for the current workspace</div>
            </div>
            <button
              className="attach-chip"
              onClick={() => attachContext('Performance overview', dashboard.headline.summary)}
              type="button"
            >
              Ask analyst
            </button>
          </div>

          <div className="headline-band">
            <div className={`sentiment-pill tone-${dashboard.headline.sentiment}`}>{dashboard.headline.sentiment}</div>
            <h3>{dashboard.secondaryHeadline.title}</h3>
            <p>{dashboard.secondaryHeadline.summary}</p>
          </div>

          <div className="platform-strip">
            {dashboard.channelCards.map((channel) => (
              <article
                key={channel.channel}
                className="platform-card"
                onClick={() => attachContext(channel.title, channel.verdict)}
              >
                <div className="platform-card-head">
                  <span
                    className="platform-badge"
                    style={{
                      background: channel.soft,
                      color: channel.color,
                    }}
                  >
                    {channel.icon}
                  </span>
                  <div>
                    <strong>{channel.title}</strong>
                    <small>{channel.verdict}</small>
                  </div>
                </div>

                <div className="platform-metrics">
                  <div>
                    <span>Posts</span>
                    <strong>{formatCompactNumber(channel.posts)}</strong>
                  </div>
                  <div>
                    <span>Engagement / post</span>
                    <strong>{formatCompactNumber(channel.avgEngagementPerPost)}</strong>
                  </div>
                  <div>
                    <span>Impressions</span>
                    <strong>{formatCompactNumber(channel.impressions)}</strong>
                  </div>
                </div>

                <div className="signal-bar">
                  <div
                    className="signal-bar-fill"
                    style={{
                      width: `${Math.max(channel.signalWidth, 8)}%`,
                      background: channel.color,
                    }}
                  />
                </div>
              </article>
            ))}
          </div>
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Local startup</div>
              <div className="panel-subtitle">Optimized for desktop use</div>
            </div>
          </div>

          <div className="command-list">
            {startupChecklist.map((item) => (
              <div className="command-row" key={item.label}>
                <span>{item.label}</span>
                <code>{item.command}</code>
                <small>{item.note}</small>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Top content</div>
              <div className="panel-subtitle">Highest engagement posts from the current workspace output</div>
            </div>
            <button
              className="attach-chip"
              onClick={() =>
                attachContext(
                  'Top content',
                  dashboard.topPosts[0]?.snippet ?? 'No top-post records were generated yet.',
                )
              }
              type="button"
            >
              Ask analyst
            </button>
          </div>

          <div className="table-list">
            {dashboard.topPosts.map((post, index) => {
              const visual = visualForChannel(post.channel);

              return (
                <div className="table-row" key={`${post.channel}-${post.publishedAt}-${index}`}>
                  <div className="table-rank">{String(index + 1).padStart(2, '0')}</div>
                  <div className="table-main">
                    <strong>{trimSnippet(post.snippet)}</strong>
                    <small>
                      {visual.label} - {formatCompactNumber(post.impressions)} impressions -{' '}
                      {formatCompactNumber(post.totalEngagement)} engagements
                    </small>
                  </div>
                  <div className="table-metric">{formatRate(post.engagementRate)}</div>
                </div>
              );
            })}
          </div>
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Channel reads</div>
              <div className="panel-subtitle">Strengths and risks based on the active workspace output</div>
            </div>
          </div>

          <div className="channel-read-list">
            {dashboard.channelReads.map((channel) => {
              const visual = visualForChannel(channel.channel);

              return (
                <button
                  key={channel.channel}
                  className="channel-read-card"
                  onClick={() => attachContext(`${visual.label} channel read`, `${channel.strength} ${channel.weakness}`)}
                  type="button"
                >
                  <div className="channel-read-head">
                    <span style={{ color: visual.color }}>{visual.label}</span>
                    <strong>{channel.verdict}</strong>
                  </div>
                  <p>{channel.strength}</p>
                  <small>{channel.weakness}</small>
                </button>
              );
            })}
          </div>
        </article>
      </section>

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Analyst cues</div>
              <div className="panel-subtitle">Patterns worth carrying into the next cycle</div>
            </div>
          </div>

          <div className="insight-stack">
            {dashboard.insights.map((insight) => (
              <div className="insight-card" key={insight.label}>
                <span>{insight.label}</span>
                <strong>{insight.title}</strong>
                <p>{insight.detail}</p>
              </div>
            ))}
          </div>
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Recommendations</div>
              <div className="panel-subtitle">Priority actions from the current workspace</div>
            </div>
          </div>

          <div className="recommendation-stack">
            {dashboard.recommendations.map((recommendation) => (
              <button
                className="recommendation-item"
                key={recommendation.priority}
                onClick={() => attachContext(`Recommendation ${recommendation.priority}`, recommendation.rationale)}
                type="button"
              >
                <header>
                  <span>Priority {recommendation.priority}</span>
                  <small>{recommendation.effort} effort</small>
                </header>
                <strong>{recommendation.action}</strong>
                <p>{recommendation.rationale}</p>
              </button>
            ))}
          </div>
        </article>
      </section>
    </>
  );
}

function AnalyticsPage({
  dashboard,
  workspace,
  attachContext,
  inspectPost,
  setActiveDriverSelection,
  setActivePage,
  setOutputCampaign,
  setOutputChannel,
  setOutputLabel,
  setOutputMonth,
  setOutputPillar,
}: {
  dashboard: DashboardSnapshot;
  workspace: LocalWorkspaceRecord;
  attachContext: (title: string, detail: string) => void;
  inspectPost: (source: PostSelectionSource, post: WorkspacePost) => void;
  setActiveDriverSelection: (value: ActiveDriverSelection | null) => void;
  setActivePage: (value: string) => void;
  setOutputCampaign: (value: string) => void;
  setOutputChannel: (value: string) => void;
  setOutputLabel: (value: string) => void;
  setOutputMonth: (value: string) => void;
  setOutputPillar: (value: string) => void;
}) {
  const [decisionVerdictFilter, setDecisionVerdictFilter] = useState<CampaignDecisionVerdict | 'all'>('all');
  const summary = workspace.summary!;
  const posts = workspace.posts ?? [];
  const contentAuditLens = buildContentAuditLensState(posts, workspace.contentDimensionsFile.payload);
  const campaignDecisionRows = buildCampaignDecisionRows(
    contentAuditLens,
    posts,
    workspace.contentDimensionsFile.payload,
  );
  const filteredCampaignDecisionRows =
    decisionVerdictFilter === 'all'
      ? campaignDecisionRows
      : campaignDecisionRows.filter((row) => row.verdict === decisionVerdictFilter);
  const monthComparison = buildMonthComparisonState(summary);
  const quadrantMap = buildQuadrantMapState(posts);
  const decisionKpis = buildDecisionKpis(summary, monthComparison);
  const dataTrustItems = buildDataTrustItems(workspace, contentAuditLens, campaignDecisionRows);
  const timingRows = buildPostingWindowRows(posts);
  const demographicEvidence = workspace.demographics?.decisionEvidence ?? [];
  const topAudienceSignal = demographicEvidence[0] ?? null;
  const openDecisionCampaign = (row: CampaignDecisionRow) => {
    setOutputChannel(ALL_CHANNELS);
    setOutputPillar(ALL_PILLARS);
    setOutputCampaign(row.campaign);
    setOutputLabel(ALL_LABELS);
    setOutputMonth(ALL_MONTHS);
    setActiveDriverSelection(null);
    if (row.topPost) {
      inspectPost('overview-opportunity', row.topPost);
    }
    setActivePage('outputs');
  };

  return (
    <>
      <section className="redesign-desk">
        <div>
          <h2>Analytics</h2>
          <p>
            Campaign-first evidence from local post rows, generated summaries, demographics, and source caveats.
            Paid metrics stay unavailable until the workspace includes spend and conversion exports.
          </p>
        </div>
        <div className="redesign-desk-kpis">
          <div>
            <span>Campaigns</span>
            <strong>{formatCompactNumber(contentAuditLens.campaignRows.length)}</strong>
          </div>
          <div>
            <span>Posts</span>
            <strong>{formatCompactNumber(posts.length)}</strong>
          </div>
          <div>
            <span>Hidden gems</span>
            <strong>{formatCompactNumber(quadrantMap.hiddenGems.length)}</strong>
          </div>
          <div>
            <span>Audience rows</span>
            <strong>{formatCompactNumber(workspace.demographics?.rows.length ?? 0)}</strong>
          </div>
        </div>
      </section>

      <DashboardReadinessStrip
        dataTrustItems={dataTrustItems}
        decisionKpis={decisionKpis}
        onAttachReadiness={() =>
          attachContext('Analytics readiness', describeDashboardReadiness(decisionKpis, dataTrustItems))
        }
      />

      <CampaignDecisionTable
        filter={decisionVerdictFilter}
        onAttachDecision={(row) => attachContext(`Decision: ${row.campaign}`, describeCampaignDecisionRow(row))}
        onFilterChange={setDecisionVerdictFilter}
        onOpenCampaign={openDecisionCampaign}
        rows={filteredCampaignDecisionRows}
        totalRows={campaignDecisionRows}
      />

      <section className="analytics-grid">
        <article className="panel analytics-panel analytics-panel-wide">
          <div className="panel-head">
            <div>
              <div className="panel-title">Campaign evidence</div>
              <div className="panel-subtitle">Share of voice, engagement share, provenance, and top post</div>
            </div>
            <button
              className="attach-chip"
              disabled={contentAuditLens.totals.posts === 0}
              onClick={() => attachContext('Analytics content mix', describeContentAuditLens(contentAuditLens))}
              type="button"
            >
              Attach content mix
            </button>
          </div>

          <div className="redesign-table" role="table" aria-label="Campaign analytics evidence">
            <div className="redesign-table-head" role="row">
              <span role="columnheader">Campaign</span>
              <span role="columnheader">Voice</span>
              <span role="columnheader">Engagement</span>
              <span role="columnheader">Efficiency</span>
              <span role="columnheader">Source</span>
            </div>
            {contentAuditLens.campaignRows.slice(0, 8).map((row) => (
              <button
                className="redesign-table-row"
                key={row.campaign}
                onClick={() =>
                  attachContext(`Campaign evidence: ${row.campaign}`, describeCampaignRow(row))
                }
                role="row"
                type="button"
              >
                <span role="cell">
                  <strong>{row.campaign}</strong>
                  <small>{row.topPost ? trimSnippet(row.topPost.description) : row.role}</small>
                </span>
                <span role="cell">{formatPercent(row.voiceShare)}</span>
                <span role="cell">{formatPercent(row.engagementShare)}</span>
                <span role="cell">{formatEfficiency(row.efficiency)}</span>
                <span role="cell">{sourceLabelForContentAuditSource(row.source)}</span>
              </button>
            ))}
          </div>
        </article>

        <article className="panel analytics-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Audience signal</div>
              <div className="panel-subtitle">Demographic evidence keeps its original grain</div>
            </div>
          </div>

          <div className="redesign-signal-stack">
            {topAudienceSignal ? (
              demographicEvidence.slice(0, 4).map((item) => (
                <button
                  className="redesign-signal"
                  key={item.id}
                  onClick={() =>
                    attachContext(
                      `Audience signal: ${item.segmentLabel}`,
                      `${item.summary} Grain caveat: ${item.grainCaveat}`,
                    )
                  }
                  type="button"
                >
                  <span>{item.signal}</span>
                  <strong>{item.segmentLabel}</strong>
                  <small>{item.summary}</small>
                </button>
              ))
            ) : (
              <div className="empty-card">
                <strong>No audience signal yet.</strong>
                <p>Generate demographic outputs to bring age, gender, location, or audience segment evidence into decisions.</p>
              </div>
            )}
          </div>
        </article>
      </section>

      <section className="analytics-grid">
        <article className="panel analytics-panel analytics-panel-wide">
          <div className="panel-head">
            <div>
              <div className="panel-title">Post opportunity map</div>
              <div className="panel-subtitle">Reach versus engagement, with high-engagement low-reach posts called out</div>
            </div>
            <button
              className="attach-chip"
              disabled={quadrantMap.hiddenGems.length === 0}
              onClick={() => attachContext('Analytics hidden gems', describeQuadrantOpportunities(quadrantMap.hiddenGems))}
              type="button"
            >
              Attach hidden gems
            </button>
          </div>

          <QuadrantBubbleMap
            map={quadrantMap}
            onSelectPost={(post) => {
              const classification = classifyContentAuditPost(post, workspace.contentDimensionsFile.payload);
              setOutputChannel(post.channel || ALL_CHANNELS);
              setOutputPillar(post.pillar || ALL_PILLARS);
              setOutputCampaign(classification.campaign || ALL_CAMPAIGNS);
              setOutputLabel(ALL_LABELS);
              setOutputMonth(post.publishedAt.slice(0, 7) || ALL_MONTHS);
              setActiveDriverSelection(null);
              inspectPost('overview-opportunity', post);
              setActivePage('outputs');
            }}
          />
        </article>

        <article className="panel analytics-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Posting windows</div>
              <div className="panel-subtitle">Best observed local posting days by average engagement</div>
            </div>
          </div>

          <div className="redesign-window-list">
            {timingRows.map((row) => (
              <button
                className="redesign-window-row"
                key={row.label}
                onClick={() =>
                  attachContext(
                    `Posting window: ${row.label}`,
                    `${row.posts} posts averaged ${formatCompactNumber(row.averageEngagement)} engagements.`,
                  )
                }
                type="button"
              >
                <span>{row.label}</span>
                <strong>{formatCompactNumber(row.averageEngagement)}</strong>
                <small>{formatCompactNumber(row.posts)} posts</small>
              </button>
            ))}
          </div>
        </article>
      </section>

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Channel analytics</div>
              <div className="panel-subtitle">Strength and risk reads from generated summaries</div>
            </div>
          </div>

          <div className="channel-read-list">
            {dashboard.channelReads.map((channel) => {
              const visual = visualForChannel(channel.channel);

              return (
                <button
                  className="channel-read-card"
                  key={channel.channel}
                  onClick={() => attachContext(`${visual.label} analytics`, `${channel.strength} ${channel.weakness}`)}
                  type="button"
                >
                  <div className="channel-read-head">
                    <span style={{ color: visual.color }}>{visual.label}</span>
                    <strong>{channel.verdict}</strong>
                  </div>
                  <p>{channel.strength}</p>
                  <small>{channel.weakness}</small>
                </button>
              );
            })}
          </div>
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Benchmark checkpoint</div>
              <div className="panel-subtitle">Unavailable fields are surfaced before recommendation</div>
            </div>
          </div>

          <div className="insight-stack">
            <div className="insight-card">
              <span>Spend</span>
              <strong>Unavailable</strong>
              <p>Paid spend is not present in the current generated post output.</p>
            </div>
            <div className="insight-card">
              <span>Conversions</span>
              <strong>Unavailable</strong>
              <p>Conversion and CPA fields need paid export data before budget decisions are complete.</p>
            </div>
            <div className="insight-card">
              <span>Decision rule</span>
              <strong>Reach x engagement</strong>
              <p>Current verdicts use local reach, engagement efficiency, trend, and classification confidence.</p>
            </div>
          </div>
        </article>
      </section>
    </>
  );
}

function SheetsPage({
  workspace,
  outputsState,
  attachContext,
}: {
  workspace: LocalWorkspaceRecord | undefined;
  outputsState: OutputsPageState;
  attachContext: (title: string, detail: string) => void;
}) {
  const [activeTab, setActiveTab] = useState('master');
  const posts = workspace?.posts ?? [];
  const demographics = workspace?.demographics;
  const tabs = [
    { id: 'master', label: 'Master sheet' },
    { id: 'channels', label: 'Channel sheets' },
    { id: 'demographics', label: 'Demographics' },
    { id: 'pivots', label: 'Pivot summaries' },
    { id: 'raw', label: 'Raw vs cleaned' },
    { id: 'changes', label: 'Change log' },
  ];

  if (!workspace) {
    return <NoWorkspaceState />;
  }

  return (
    <>
      <section className="redesign-desk">
        <div>
          <h2>Sheets</h2>
          <p>
            Workbook-style inspection of the real generated workspace files. Natural-language edits stay in preview
            until a confirmed apply/change-log workflow exists.
          </p>
        </div>
        <div className="redesign-desk-kpis">
          <div>
            <span>Current slice</span>
            <strong>{outputsState.status === 'ready' ? formatCompactNumber(outputsState.filteredPosts.length) : 'n/a'}</strong>
          </div>
          <div>
            <span>Cleaned rows</span>
            <strong>{formatCompactNumber(posts.length)}</strong>
          </div>
          <div>
            <span>Demographics</span>
            <strong>{formatCompactNumber(demographics?.rows.length ?? 0)}</strong>
          </div>
          <div>
            <span>Sources</span>
            <strong>{formatCompactNumber(workspace.config.sources.length)}</strong>
          </div>
        </div>
      </section>

      <div className="sheet-command-bar">
        <input
          aria-label="Sheet edit preview command"
          readOnly
          value="Preview only: merge, rename, group, or inspect rows before applying workbook changes"
        />
        <button
          className="ghost-action"
          onClick={() =>
            attachContext(
              'Sheet edit preview',
              'Natural-language sheet edits are intentionally preview-only until row diff, confirmation, change-log, and recalculation plumbing exists.',
            )
          }
          type="button"
        >
          Preview change
        </button>
        <button
          className="primary-action"
          onClick={() =>
            attachContext(
              'Workbook export checkpoint',
              `Generated workspace files are rooted at ${workspace.outputPath} and ${workspace.postsPath}.`,
            )
          }
          type="button"
        >
          Export workbook
        </button>
      </div>

      <div className="sheet-tabs" role="tablist" aria-label="Workspace sheet tabs">
        {tabs.map((tab) => (
          <button
            aria-selected={activeTab === tab.id}
            className={activeTab === tab.id ? 'sheet-tab is-active' : 'sheet-tab'}
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            role="tab"
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section className="panel sheet-panel">
        {activeTab === 'master' ? (
          <WorkspacePostsSheet posts={posts} />
        ) : activeTab === 'channels' ? (
          <ChannelSheets workspace={workspace} />
        ) : activeTab === 'demographics' ? (
          <DemographicsSheet demographics={demographics} />
        ) : activeTab === 'pivots' ? (
          <PivotSheets workspace={workspace} />
        ) : activeTab === 'raw' ? (
          <RawVsCleanedSheet workspace={workspace} />
        ) : (
          <ChangeLogSheet workspace={workspace} />
        )}
      </section>
    </>
  );
}

function WorkspacePostsSheet({ posts }: { posts: WorkspacePost[] }) {
  return (
    <>
      <div className="panel-head">
        <div>
          <div className="panel-title">Master sheet</div>
          <div className="panel-subtitle">Cleaned post rows from latest-posts.json</div>
        </div>
      </div>
      <div className="redesign-table" role="table" aria-label="Master sheet">
        <div className="redesign-table-head" role="row">
          <span role="columnheader">Post</span>
          <span role="columnheader">Channel</span>
          <span role="columnheader">Campaign</span>
          <span role="columnheader">Engagement</span>
          <span role="columnheader">Date</span>
        </div>
        {posts.slice(0, 12).map((post) => (
          <div className="redesign-table-row" key={post.sourceId} role="row">
            <span role="cell">
              <strong>{trimSnippet(post.description)}</strong>
              <small>{post.sourceFile}</small>
            </span>
            <span role="cell">{labelForChannel(post.channel)}</span>
            <span role="cell">{post.campaign ?? 'Classified by rules'}</span>
            <span role="cell">{formatCompactNumber(post.totalEngagement)}</span>
            <span role="cell">{formatShortDate(post.publishedAt)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function ChannelSheets({ workspace }: { workspace: LocalWorkspaceRecord }) {
  return (
    <>
      <div className="panel-head">
        <div>
          <div className="panel-title">Channel sheets</div>
          <div className="panel-subtitle">Generated channel rollups from latest-summary.json</div>
        </div>
      </div>
      <div className="redesign-table" role="table" aria-label="Channel sheets">
        <div className="redesign-table-head" role="row">
          <span role="columnheader">Channel</span>
          <span role="columnheader">Posts</span>
          <span role="columnheader">Impressions</span>
          <span role="columnheader">Reach</span>
          <span role="columnheader">Engagement</span>
        </div>
        {(workspace.summary?.posts.byChannel ?? []).map((channel) => (
          <div className="redesign-table-row" key={channel.channel} role="row">
            <span role="cell">
              <strong>{labelForChannel(channel.channel)}</strong>
              <small>{workspace.summaryFile.path}</small>
            </span>
            <span role="cell">{formatCompactNumber(channel.posts)}</span>
            <span role="cell">{formatCompactNumber(channel.impressions)}</span>
            <span role="cell">{formatCompactNumber(channel.reach ?? channel.impressions)}</span>
            <span role="cell">{formatCompactNumber(channel.totalEngagement)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function DemographicsSheet({ demographics }: { demographics: DemographicsSummary | undefined }) {
  return (
    <>
      <div className="panel-head">
        <div>
          <div className="panel-title">Demographics</div>
          <div className="panel-subtitle">Audience rows preserve source grain and caveats</div>
        </div>
      </div>
      {demographics && demographics.rows.length > 0 ? (
        <div className="redesign-table" role="table" aria-label="Demographics sheet">
          <div className="redesign-table-head" role="row">
            <span role="columnheader">Segment</span>
            <span role="columnheader">Channel</span>
            <span role="columnheader">Dimension</span>
            <span role="columnheader">Engagement</span>
            <span role="columnheader">Grain</span>
          </div>
          {demographics.rows.slice(0, 12).map((row) => (
            <div className="redesign-table-row" key={row.sourceRowId} role="row">
              <span role="cell">
                <strong>{row.segmentLabel}</strong>
                <small>{row.sourceFile}</small>
              </span>
              <span role="cell">{labelForChannel(row.channel)}</span>
              <span role="cell">{row.dimensionType}</span>
              <span role="cell">{row.metrics.engagements === null ? 'n/a' : formatCompactNumber(row.metrics.engagements)}</span>
              <span role="cell">{row.grain.level}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-card">
          <strong>No demographics sheet yet.</strong>
          <p>Generate demographic exports to populate audience rows without forcing them onto post grain.</p>
        </div>
      )}
    </>
  );
}

function PivotSheets({ workspace }: { workspace: LocalWorkspaceRecord }) {
  const pivots = workspace.demographics?.pivots.bySegment ?? [];

  return (
    <>
      <div className="panel-head">
        <div>
          <div className="panel-title">Pivot summaries</div>
          <div className="panel-subtitle">Audience pivots plus generated monthly and pillar rollups</div>
        </div>
      </div>
      <div className="redesign-table" role="table" aria-label="Pivot summaries">
        <div className="redesign-table-head" role="row">
          <span role="columnheader">Pivot</span>
          <span role="columnheader">Rows</span>
          <span role="columnheader">Impressions</span>
          <span role="columnheader">Reach</span>
          <span role="columnheader">Engagement</span>
        </div>
        {pivots.slice(0, 10).map((pivot) => (
          <div className="redesign-table-row" key={pivot.key} role="row">
            <span role="cell">
              <strong>{pivot.label}</strong>
              <small>{pivot.grainCaveat}</small>
            </span>
            <span role="cell">{formatCompactNumber(pivot.rows)}</span>
            <span role="cell">{formatCompactNumber(pivot.impressions)}</span>
            <span role="cell">{formatCompactNumber(pivot.reach)}</span>
            <span role="cell">{formatCompactNumber(pivot.engagements)}</span>
          </div>
        ))}
        {pivots.length === 0 ? (
          <div className="empty-card">
            <strong>No demographic pivots yet.</strong>
            <p>Monthly channel and pillar pivots are available in summary output; demographic pivots need audience exports.</p>
          </div>
        ) : null}
      </div>
    </>
  );
}

function RawVsCleanedSheet({ workspace }: { workspace: LocalWorkspaceRecord }) {
  return (
    <>
      <div className="panel-head">
        <div>
          <div className="panel-title">Raw vs cleaned</div>
          <div className="panel-subtitle">Source files and the generated files they feed</div>
        </div>
      </div>
      <div className="redesign-table" role="table" aria-label="Raw versus cleaned files">
        <div className="redesign-table-head" role="row">
          <span role="columnheader">Source</span>
          <span role="columnheader">Channel</span>
          <span role="columnheader">Kind</span>
          <span role="columnheader">Status</span>
          <span role="columnheader">Output</span>
        </div>
        {workspace.config.sources.map((source) => (
          <div className="redesign-table-row" key={`${source.channel}-${source.kind}-${source.path}`} role="row">
            <span role="cell">
              <strong>{source.path}</strong>
              <small>{source.dateRangeHint ? formatDateWindow(source.dateRangeHint.from, source.dateRangeHint.to) : 'No date hint'}</small>
            </span>
            <span role="cell">{labelForChannel(source.channel)}</span>
            <span role="cell">{source.kind}</span>
            <span role="cell">{formatOutputState(workspace.postsFile.state)}</span>
            <span role="cell">{workspace.postsPath}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function ChangeLogSheet({ workspace }: { workspace: LocalWorkspaceRecord }) {
  return (
    <>
      <div className="panel-head">
        <div>
          <div className="panel-title">Change log</div>
          <div className="panel-subtitle">Confirmed workbook edits will appear here after preview/apply exists</div>
        </div>
      </div>
      <div className="redesign-signal-stack">
        <div className="redesign-signal">
          <span>Generated</span>
          <strong>{workspace.summary ? formatTimestamp(workspace.summary.generatedAt) : 'Awaiting output'}</strong>
          <small>{workspace.summaryFile.detail}</small>
        </div>
        <div className="redesign-signal">
          <span>Workbook edits</span>
          <strong>Preview only</strong>
          <small>No row-level changes are applied until confirmation, recalculation, and change-log persistence are wired.</small>
        </div>
      </div>
    </>
  );
}

function V4OverviewSurface({
  workspace,
  dashboard,
  contentAuditLens,
  campaignDecisionRows,
  decisionKpis,
  dataTrustItems,
  quadrantMap,
  onAttachContext,
  onOpenDecisionCampaign,
  onOpenTrendMonth,
  onOpenChannelComparison,
  onOpenOpportunityPost,
}: {
  workspace: LocalWorkspaceRecord;
  dashboard: DashboardSnapshot;
  contentAuditLens: ContentAuditLensState;
  campaignDecisionRows: CampaignDecisionRow[];
  decisionKpis: DashboardReadinessItem[];
  dataTrustItems: DashboardReadinessItem[];
  quadrantMap: QuadrantMapState;
  onAttachContext: (title: string, detail: string) => void;
  onOpenDecisionCampaign: (row: CampaignDecisionRow) => void;
  onOpenTrendMonth: (month: string) => void;
  onOpenChannelComparison: (channel: string) => void;
  onOpenOpportunityPost: (post: WorkspacePost) => void;
}) {
  const posts = workspace.posts ?? [];
  const postingWindows = buildPostingWindowRows(posts);
  const audienceSignals = workspace.demographics?.decisionEvidence ?? [];
  const latestMonth = workspace.summary?.monthlyByChannel
    .map((row) => row.month.slice(0, 7))
    .sort()
    .at(-1);
  const fileRows = [
    {
      label: 'latest-posts.json',
      state: workspace.postsFile.state,
      detail: workspace.postsFile.detail,
    },
    {
      label: 'latest-summary.json',
      state: workspace.summaryFile.state,
      detail: workspace.summaryFile.detail,
    },
    {
      label: 'demographics-summary.json',
      state: workspace.demographicsFile?.state ?? 'missing',
      detail: workspace.demographicsFile?.detail ?? 'Audience output is not available yet',
    },
  ];
  const visibleDecisions = campaignDecisionRows.slice(0, 6);
  const priorityDecisions = campaignDecisionRows.slice(0, 3);
  const leadDecision = campaignDecisionRows[0] ?? null;
  const topCampaigns = contentAuditLens.campaignRows.slice(0, 4);
  const leadingChannels = dashboard.channelCards.slice(0, 3);
  const workspaceFreshness = summarizeWorkspaceFreshness(workspace);
  const executiveSummary = leadDecision
    ? `Primary campaign move: ${leadDecision.verdict.toLowerCase()} ${leadDecision.campaign}. Channel context: ${dashboard.headline.summary}`
    : dashboard.headline.summary;
  const evidenceSummary = `${formatCompactNumber(posts.length)} posts / ${formatCompactNumber(contentAuditLens.campaignRows.length)} campaigns / ${formatCompactNumber(quadrantMap.hiddenGems.length)} hidden gems`;

  return (
    <div className="v4-overview">
      <section className="v4-exec-summary">
        <div className="v4-summary-copy">
          <div className="desk-label">What matters now</div>
          <h2>{dashboard.headline.title}</h2>
          <p>{executiveSummary}</p>
          <div className="chips">
            {leadDecision ? (
              <button className="chip" onClick={() => onOpenDecisionCampaign(leadDecision)} type="button">
                Open priority campaign
              </button>
            ) : null}
            <button
              className="chip"
              onClick={() =>
                onAttachContext(
                  'Executive summary',
                  `${dashboard.headline.title}. ${executiveSummary} Evidence base: ${evidenceSummary}.`,
                )
              }
              type="button"
            >
              Attach summary
            </button>
            <button className="chip" onClick={() => latestMonth ? onOpenTrendMonth(latestMonth) : undefined} type="button">
              Open latest month
            </button>
          </div>
        </div>

        <div className="v4-summary-metrics">
          {decisionKpis.slice(1, 4).map((item) => (
            <button
              className={`v4-summary-metric is-${item.tone}`}
              key={item.label}
              onClick={() => onAttachContext(`KPI: ${item.label}`, `${item.value} - ${item.detail}`)}
              type="button"
            >
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.detail}</small>
            </button>
          ))}
          <button
            className="v4-summary-metric is-neutral"
            onClick={() => onAttachContext('Evidence base', evidenceSummary)}
            type="button"
          >
            <span>Evidence base</span>
            <strong>{formatCompactNumber(posts.length)}</strong>
            <small>{evidenceSummary}</small>
          </button>
        </div>
      </section>

      <section className="desk">
        <div className="desk-inner">
          <div className="desk-l">
            <div className="desk-label">Next decision</div>
            <div className="desk-h2">
              {leadDecision ? `${leadDecision.verdict} ${leadDecision.campaign}` : 'Scale campaigns with reach and engagement.'}
            </div>
            <div className="desk-p">
              {leadDecision
                ? leadDecision.reason
                : 'Campaign-first read with post-level evidence. Paid metrics are shown as unavailable where source data does not include spend or conversions.'}
            </div>
            <div className="decision-preview-grid">
              {priorityDecisions.map((row) => (
                <button
                  className="decision-preview-card"
                  key={row.campaign}
                  onClick={() => onOpenDecisionCampaign(row)}
                  type="button"
                >
                  <span className={`vb ${row.verdict.toLowerCase()}`}>{row.verdict}</span>
                  <strong>{row.campaign}</strong>
                  <small>{formatCompactNumber(row.reach)} reach / {formatCompactNumber(row.engagements)} engagements</small>
                </button>
              ))}
            </div>
          </div>
          <div className="desk-r">
            <div className="desk-kpis">
              <div className="dkpi">
                <div className="dkpi-label">Spend</div>
                <div className="dkpi-val neu">n/a</div>
                <div className="dkpi-sub">No paid field</div>
              </div>
              {decisionKpis.slice(1, 4).map((item) => (
                <button
                  className="dkpi"
                  key={item.label}
                  onClick={() => onAttachContext(`KPI: ${item.label}`, `${item.value} - ${item.detail}`)}
                  type="button"
                >
                  <div className="dkpi-label">{item.label}</div>
                  <div className={`dkpi-val ${item.tone === 'positive' ? 'up' : item.tone === 'negative' ? 'dn' : 'neu'}`}>{item.value}</div>
                  <div className="dkpi-sub">{item.detail}</div>
                </button>
              ))}
            </div>
            <details className="v4-detail-panel">
              <summary>
                <span>Data trust details</span>
                <small>{formatOutputState(workspace.postsFile.state)} / {dataTrustItems[0]?.value ?? 'ready'}</small>
              </summary>
              <div className="trust">
                {dataTrustItems.slice(0, 3).map((item) => (
                  <button
                    className="trust-row"
                    key={item.label}
                    onClick={() => onAttachContext(`Data trust: ${item.label}`, `${item.value} - ${item.detail}`)}
                    type="button"
                  >
                    <div className="trust-head">
                      <span className="trust-name">{item.label}</span>
                      <span className={`trust-badge ${item.tone}`}>{item.value}</span>
                    </div>
                    <span className="trust-desc">{item.detail}</span>
                    <span className="trust-bar-wrap" aria-hidden="true">
                      <span
                        className="trust-bar"
                        style={{
                          width: item.tone === 'positive' ? '92%' : item.tone === 'watch' ? '64%' : '38%',
                          background: item.tone === 'positive' ? '#17643d' : item.tone === 'negative' ? '#8a1d1d' : '#7a4b00',
                        }}
                      />
                    </span>
                  </button>
                ))}
              </div>
            </details>
          </div>
        </div>
      </section>

      <details className="v4-detail-panel v4-table-detail">
        <summary>
          <span>Show campaign decision detail</span>
          <small>{formatCompactNumber(visibleDecisions.length)} priority rows / deterministic verdicts</small>
        </summary>
        <div className="dt-wrap">
          <table className="dtable">
            <thead>
              <tr>
                <th>Campaign</th>
                <th>Spend</th>
                <th>Reach</th>
                <th>Eng.</th>
                <th>Trend</th>
                <th>Confidence</th>
                <th>Verdict</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleDecisions.map((row) => (
                <tr key={row.campaign} onClick={() => onOpenDecisionCampaign(row)}>
                  <td>
                    <div className="row-name">{row.campaign}</div>
                    <div className="row-sub">{row.reason}</div>
                  </td>
                  <td className="neu">{row.paidMetrics.spend.label}</td>
                  <td>{formatCompactNumber(row.reach)}</td>
                  <td>
                    {formatCompactNumber(row.engagements)}
                    <div className="row-sub">{formatRate(row.engagementRate)}</div>
                  </td>
                  <td className={row.trendDelta === null ? 'neu' : row.trendDelta >= 0 ? 'up' : 'dn'}>{row.trendLabel}</td>
                  <td>{formatPercent(row.confidence)}</td>
                  <td>
                    <span className={`vb ${row.verdict.toLowerCase()}`}>{row.verdict}</span>
                  </td>
                  <td>
                    <button
                      className="mini-action"
                      onClick={(event) => {
                        event.stopPropagation();
                        onAttachContext(`Decision: ${row.campaign}`, describeCampaignDecisionRow(row));
                      }}
                      type="button"
                    >
                      Attach
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <div className="charts-row">
        <article className="card">
          <div className="card-hdr">
            <span className="card-title">Content mix</span>
            <span className="card-note">share vs engagement</span>
          </div>
          <div className="donut-wrap">
            <div className="donut" aria-hidden="true" style={{ background: buildCampaignDonutGradient(topCampaigns) }} />
            <div className="donut-legend">
              {topCampaigns.map((row, index) => (
                <button
                  className="dl-row"
                  key={row.campaign}
                  onClick={() => onAttachContext(`Campaign evidence: ${row.campaign}`, describeCampaignRow(row))}
                  type="button"
                >
                  <span className={`dl-swatch swatch-${index}`} />
                  <span>{row.campaign}</span>
                  <span className="dl-pct">{formatPercent(row.engagementShare)}</span>
                </button>
              ))}
            </div>
          </div>
        </article>

        <article className="card">
          <div className="card-hdr">
            <span className="card-title">Reach x engagement</span>
            <span className="card-note">post opportunity map</span>
          </div>
          <div className="quad-wrap">
            <div className="quad-inner">
              <span className="qzone tl">HIDDEN GEM</span>
              <span className="qzone tr">BREAKOUT</span>
              <span className="qzone bl">NEEDS REACH</span>
              <span className="qzone br">BROAD QUIET</span>
              {quadrantMap.posts.slice(0, 18).map((item) => (
                <button
                  aria-label={`Inspect ${trimSnippet(item.post.description)}`}
                  className={`qbubble ${classNameForQuadrant(item.quadrant)}`}
                  key={item.post.sourceId}
                  onClick={() => onOpenOpportunityPost(item.post)}
                  style={{
                    left: `${Math.max(7, Math.min(93, item.x * 100))}%`,
                    top: `${Math.max(8, Math.min(92, 100 - item.y * 100))}%`,
                    width: `${clampBubbleSize(item.radius)}px`,
                    height: `${clampBubbleSize(item.radius)}px`,
                  }}
                  title={trimSnippet(item.post.description)}
                  type="button"
                />
              ))}
            </div>
            <div className="quad-axis">
              <span>Lower reach</span>
              <span>Higher reach</span>
            </div>
          </div>
        </article>
      </div>

      <details className="v4-detail-panel v4-supporting-detail">
        <summary>
          <span>Show supporting diagnostics</span>
          <small>{workspaceFreshness.label} / posting windows / audience</small>
        </summary>
      <div className="small-row">
        <article className="small-card">
          <div className="sc-hdr">
            <span className="sc-title">Workspace readiness</span>
            <span className="sc-note">{workspaceFreshness.label}</span>
          </div>
          <div className="sc-body">
            <div className="li-mini">
              <b>Current state</b>
              <span>{workspaceFreshness.detail}</span>
            </div>
            <div className="li-mini">
              <b>{workspaceFreshness.status === 'fresh' ? 'Loaded from' : 'Next local action'}</b>
              <span>{workspaceFreshness.status === 'fresh' ? workspace.outputPath : '.\\Launch-MarketingDashboard.ps1'}</span>
            </div>
            <div className="li-mini">
              <b>Recommended action</b>
              <span>{workspaceFreshness.action}</span>
            </div>
            {workspaceFreshness.status !== 'fresh' ? (
              <div className="li-mini">
                <b>Reload app data</b>
                <span>{reloadDetailForWorkspaceOperations()}</span>
              </div>
            ) : null}
          </div>
        </article>

        <article className="small-card">
          <div className="sc-hdr">
            <span className="sc-title">Share vs engagement</span>
            <span className="sc-note">campaign efficiency</span>
          </div>
          <div className="sc-body">
            {topCampaigns.map((row) => (
              <button
                className="mbar-row"
                key={row.campaign}
                onClick={() => onAttachContext(`Efficiency: ${row.campaign}`, describeCampaignRow(row))}
                type="button"
              >
                <span className="mbar-label">{trimSnippet(row.campaign)}</span>
                <span className="mbar-bg"><span className="mbar-fill" style={{ width: `${Math.min(100, row.efficiency * 45)}%` }} /></span>
                <span className="mbar-val">{formatEfficiency(row.efficiency)}</span>
              </button>
            ))}
          </div>
        </article>

        <article className="small-card">
          <div className="sc-hdr">
            <span className="sc-title">Posting windows</span>
            <span className="sc-note">avg engagement</span>
          </div>
          <div className="sc-body">
            {postingWindows.slice(0, 5).map((row) => (
              <div className="aud-row" key={row.label}>
                <span>{row.label}</span>
                <strong>{formatCompactNumber(row.averageEngagement)}</strong>
              </div>
            ))}
          </div>
        </article>

        <article className="small-card">
          <div className="sc-hdr">
            <span className="sc-title">Audience signal</span>
            <span className="sc-note">grain preserved</span>
          </div>
          <div className="sc-body">
            {audienceSignals.length > 0 ? (
              audienceSignals.slice(0, 3).map((item) => (
                <button
                  className="aud-row"
                  key={item.id}
                  onClick={() => onAttachContext(`Audience: ${item.segmentLabel}`, `${item.summary} ${item.grainCaveat}`)}
                  type="button"
                >
                  <span><i className="aud-bar" />{item.segmentLabel}</span>
                  <strong>{item.signal}</strong>
                </button>
              ))
            ) : (
              <div className="mini-empty">No demographic output yet.</div>
            )}
          </div>
        </article>

        <article className="small-card">
          <div className="sc-hdr">
            <span className="sc-title">Generated files</span>
            <span className="sc-note">local workspace</span>
          </div>
          <div className="sc-body">
            {fileRows.map((row) => (
              <div className="li-mini" key={row.label}>
                <b>{row.label}</b>
                <span>{formatOutputState(row.state)} / {row.detail}</span>
              </div>
            ))}
          </div>
        </article>
      </div>
      </details>

      <div className="small-row channel-small-row">
        {leadingChannels.map((channel) => (
          <button
            className="small-card channel-mini-card"
            key={channel.channel}
            onClick={() => onOpenChannelComparison(channel.channel)}
            type="button"
          >
            <div className="sc-hdr">
              <span className="sc-title">{channel.title}</span>
              <span className="sc-note">{channel.verdict}</span>
            </div>
            <div className="sc-body">
              <div className="channel-mini-metric">
                <strong>{formatCompactNumber(channel.avgEngagementPerPost * channel.posts)}</strong>
                <span>engagements</span>
              </div>
              <p>{channel.verdict}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

const v4ChartColors = ['#146b5c', '#325f8f', '#8aa078', '#b7b1a6'];

function buildCampaignDonutGradient(rows: ContentAuditCampaignRow[]) {
  if (rows.length === 0) {
    return 'conic-gradient(#d7d2c8 0 100%)';
  }

  const total = rows.reduce((sum, row) => sum + Math.max(0, row.engagementShare), 0) || 1;
  let cursor = 0;
  const segments = rows.map((row, index) => {
    const share = Math.max(0, row.engagementShare) / total;
    const start = cursor;
    const end = index === rows.length - 1 ? 100 : cursor + share * 100;
    cursor = end;
    return `${v4ChartColors[index % v4ChartColors.length]} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
  });

  return `conic-gradient(${segments.join(', ')})`;
}

function clampBubbleSize(radius: number) {
  return Math.max(7, Math.min(16, Math.round(radius)));
}

function CampaignDecisionTable({
  filter,
  rows,
  totalRows,
  onAttachDecision,
  onFilterChange,
  onOpenCampaign,
}: {
  filter: CampaignDecisionVerdict | 'all';
  rows: CampaignDecisionRow[];
  totalRows: CampaignDecisionRow[];
  onAttachDecision: (row: CampaignDecisionRow) => void;
  onFilterChange: (value: CampaignDecisionVerdict | 'all') => void;
  onOpenCampaign: (row: CampaignDecisionRow) => void;
}) {
  const priorityRows = rows.slice(0, 8);
  const filters: Array<{ value: CampaignDecisionVerdict | 'all'; label: string; count: number }> = [
    { value: 'all', label: 'All', count: totalRows.length },
    { value: 'Expand', label: 'Expand', count: totalRows.filter((row) => row.verdict === 'Expand').length },
    { value: 'Promote', label: 'Promote', count: totalRows.filter((row) => row.verdict === 'Promote').length },
    { value: 'Improve', label: 'Improve', count: totalRows.filter((row) => row.verdict === 'Improve').length },
    { value: 'Kill', label: 'Kill', count: totalRows.filter((row) => row.verdict === 'Kill').length },
  ];

  return (
    <section className="panel decision-table-panel">
      <div className="panel-head">
        <div>
          <div className="panel-title">Decision table</div>
          <div className="panel-subtitle">
            Campaign verdicts from local reach, engagement, trend, and source confidence
          </div>
        </div>
        <div className="metric-toggle decision-filter" aria-label="Filter decision verdicts">
          {filters.map((item) => (
            <button
              className={filter === item.value ? 'is-active' : ''}
              disabled={item.count === 0 && item.value !== 'all'}
              key={item.value}
              onClick={() => onFilterChange(item.value)}
              type="button"
            >
              {item.label}
              <span>{item.count}</span>
            </button>
          ))}
        </div>
      </div>

      {priorityRows.length > 0 ? (
        <div className="decision-table" role="table" aria-label="Campaign decision table">
          <div className="decision-table-head" role="row">
            <span role="columnheader">Campaign</span>
            <span role="columnheader">Spend</span>
            <span role="columnheader">Reach</span>
            <span role="columnheader">Engagement</span>
            <span role="columnheader">Trend</span>
            <span role="columnheader">Confidence</span>
            <span role="columnheader">Verdict</span>
            <span role="columnheader">Action</span>
          </div>

          {priorityRows.map((row) => (
            <div className="decision-table-row" key={row.campaign} role="row">
              <div className="decision-campaign" role="cell">
                <strong>{row.campaign}</strong>
                <small>{row.reason}</small>
              </div>
              <span role="cell" className="decision-muted">{row.paidMetrics.spend.label}</span>
              <span role="cell">{formatCompactNumber(row.reach)}</span>
              <span role="cell">
                {formatCompactNumber(row.engagements)}
                <small>{formatRate(row.engagementRate)}</small>
              </span>
              <span role="cell" className={row.trendDelta === null ? 'decision-muted' : comparisonToneClass(row.trendDelta)}>
                {row.trendLabel}
              </span>
              <span role="cell">
                {formatPercent(row.confidence)}
                <small>{sourceLabelForContentAuditSource(row.source)}</small>
              </span>
              <span role="cell">
                <strong className={`decision-verdict is-${row.verdict.toLowerCase()}`}>{row.verdict}</strong>
              </span>
              <span role="cell" className="decision-actions">
                <button className="attach-chip" onClick={() => onAttachDecision(row)} type="button">
                  Attach
                </button>
                <button className="attach-chip" onClick={() => onOpenCampaign(row)} type="button">
                  Open
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-card">
          <strong>{filter === 'all' ? 'No campaign decisions yet.' : `No ${filter} decisions yet.`}</strong>
          <p>
            {filter === 'all'
              ? 'Generate post-level workspace outputs so campaigns can be compared before the analyst interprets them.'
              : 'Switch verdict filters to inspect the other campaign decisions in this workspace.'}
          </p>
        </div>
      )}
    </section>
  );
}

function DashboardReadinessStrip({
  decisionKpis,
  dataTrustItems,
  onAttachReadiness,
}: {
  decisionKpis: DashboardReadinessItem[];
  dataTrustItems: DashboardReadinessItem[];
  onAttachReadiness: () => void;
}) {
  return (
    <section className="panel dashboard-readiness-panel">
      <div className="panel-head">
        <div>
          <div className="panel-title">Decision readiness</div>
          <div className="panel-subtitle">Minimal KPIs and data trust before interpretation</div>
        </div>
        <button className="attach-chip" onClick={onAttachReadiness} type="button">
          Attach readiness
        </button>
      </div>

      <div className="readiness-section">
        <div className="readiness-label">Minimal KPI summary</div>
        <div className="readiness-grid">
          {decisionKpis.map((item) => (
            <div className={`readiness-tile is-${item.tone}`} key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.detail}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="readiness-section">
        <div className="readiness-label">Data trust</div>
        <div className="readiness-grid">
          {dataTrustItems.map((item) => (
            <div className={`readiness-tile is-${item.tone}`} key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.detail}</small>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function ContentAuditLensPanel({
  lens,
  focus,
  onSelectFocus,
  onAttachBrief,
  onAttachFocus,
  onInspectPost,
}: {
  lens: ContentAuditLensState;
  focus: ContentAuditFocus | null;
  onSelectFocus: (focus: ContentAuditFocus) => void;
  onAttachBrief: () => void;
  onAttachFocus: (focus: ContentAuditFocus) => void;
  onInspectPost: (post: WorkspacePost) => void;
}) {
  const selectedCampaign =
    focus?.kind === 'campaign' ? lens.campaignRows.find((row) => row.campaign === focus.key) ?? null : null;
  const selectedLabel = focus?.kind === 'label' ? lens.labelRows.find((row) => row.label === focus.key) ?? null : null;
  const detailCampaign = selectedCampaign ?? (!selectedLabel ? lens.campaignRows[0] ?? null : null);
  const detailLabel = selectedLabel ?? (!detailCampaign ? lens.labelRows[0] ?? null : null);
  const detailFocus: ContentAuditFocus | null = detailCampaign
    ? { kind: 'campaign', key: detailCampaign.campaign }
    : detailLabel
      ? { kind: 'label', key: detailLabel.label }
      : null;
  const detailTopPost = detailCampaign?.topPost ?? detailLabel?.topPost ?? null;
  const seasonalityMonths = [
    ...new Set(lens.seasonalityRows.flatMap((row) => row.months.map((month) => month.month))),
  ].sort();

  return (
    <>
      <section className="analytics-grid audit-grid">
        <article className="panel analytics-panel analytics-panel-wide audit-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Content audit lens</div>
              <div className="panel-subtitle">
                Campaign and label reads from latest-posts.json, following the deep-dive artifact's share-of-voice logic
              </div>
            </div>
            <button
              className="attach-chip"
              disabled={lens.totals.posts === 0}
              onClick={onAttachBrief}
              type="button"
            >
              Attach audit brief
            </button>
          </div>

          <div className="audit-source-strip" aria-label="Content audit source coverage">
            <div>
              <span>Explicit fields</span>
              <strong>{formatCompactNumber(lens.sourceCounts.explicit)}</strong>
              <small>campaign or labels found in the local post record</small>
            </div>
            <div>
              <span>Workspace rules</span>
              <strong>{formatCompactNumber(lens.sourceCounts.workspaceRule)}</strong>
              <small>matched from this workspace's content-dimensions sidecar</small>
            </div>
            <div>
              <span>App defaults</span>
              <strong>{formatCompactNumber(lens.sourceCounts.appDefault)}</strong>
              <small>fallback keyword rules when no sidecar rule wins</small>
            </div>
            <div>
              <span>Unassigned</span>
              <strong>{formatCompactNumber(lens.sourceCounts.unlabelled)}</strong>
              <small>no campaign signal found, kept honest</small>
            </div>
          </div>

          <div className="audit-section-head">
            <div>
              <strong>Share of voice vs engagement</strong>
              <small>Rows above 1.0x are earning more engagement share than publishing share.</small>
            </div>
          </div>

          <div className="audit-row-list">
            {lens.campaignRows.length > 0 ? (
              lens.campaignRows.slice(0, 7).map((row) => (
                <button
                  aria-label={`Select campaign ${row.campaign}`}
                  className={`audit-row ${selectedCampaign?.campaign === row.campaign ? 'is-active' : ''}`}
                  key={row.campaign}
                  onClick={() => onSelectFocus({ kind: 'campaign', key: row.campaign })}
                  type="button"
                >
                  <div className="audit-row-main">
                    <span className={`audit-source-badge ${sourceClassForContentAuditSource(row.source)}`}>
                      {sourceLabelForContentAuditSource(row.source)}
                    </span>
                    <strong>{row.campaign}</strong>
                    <small>{row.role}</small>
                  </div>

                  <div className="audit-bars" aria-hidden="true">
                    <div className="audit-bar-line">
                      <span>Voice</span>
                      <div className="audit-bar-track">
                        <i style={{ width: `${Math.max(4, row.voiceShare * 100)}%` }} />
                      </div>
                      <strong>{formatPercent(row.voiceShare)}</strong>
                    </div>
                    <div className="audit-bar-line is-engagement">
                      <span>Eng.</span>
                      <div className="audit-bar-track">
                        <i style={{ width: `${Math.max(4, row.engagementShare * 100)}%` }} />
                      </div>
                      <strong>{formatPercent(row.engagementShare)}</strong>
                    </div>
                  </div>

                  <div className="audit-row-metrics">
                    <span>{formatCompactNumber(row.posts)} posts</span>
                    <strong>{formatEfficiency(row.efficiency)}</strong>
                    <small>{row.leadingChannel ? labelForChannel(row.leadingChannel) : 'No channel'} lead</small>
                  </div>
                </button>
              ))
            ) : (
              <div className="empty-card">
                <strong>No campaign reads yet.</strong>
                <p>The content audit lens needs post-level records in latest-posts.json.</p>
              </div>
            )}
          </div>
        </article>

        <article className="panel analytics-panel audit-detail-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Audit readout</div>
              <div className="panel-subtitle">
                {detailFocus ? 'Click a campaign or label to focus the evidence.' : 'Waiting for campaign or label data.'}
              </div>
            </div>
          </div>

          <div className="audit-detail-card">
            {detailCampaign ? (
              <>
                <span className={`audit-source-badge ${sourceClassForContentAuditSource(detailCampaign.source)}`}>
                  {sourceLabelForContentAuditSource(detailCampaign.source)}
                </span>
                <h3>{detailCampaign.campaign}</h3>
                <p>{describeCampaignRow(detailCampaign)}</p>
                <div className="audit-detail-metrics">
                  <div>
                    <span>Voice</span>
                    <strong>{formatPercent(detailCampaign.voiceShare)}</strong>
                  </div>
                  <div>
                    <span>Engagement</span>
                    <strong>{formatPercent(detailCampaign.engagementShare)}</strong>
                  </div>
                  <div>
                    <span>Efficiency</span>
                    <strong>{formatEfficiency(detailCampaign.efficiency)}</strong>
                  </div>
                </div>
              </>
            ) : detailLabel ? (
              <>
                <span className={`audit-source-badge ${sourceClassForContentAuditSource(detailLabel.source)}`}>
                  {sourceLabelForContentAuditSource(detailLabel.source)}
                </span>
                <h3>{detailLabel.label}</h3>
                <p>{describeLabelRow(detailLabel)}</p>
                <div className="audit-detail-metrics">
                  <div>
                    <span>Posts</span>
                    <strong>{formatCompactNumber(detailLabel.posts)}</strong>
                  </div>
                  <div>
                    <span>Engagement</span>
                    <strong>{formatPercent(detailLabel.engagementShare)}</strong>
                  </div>
                  <div>
                    <span>Avg/post</span>
                    <strong>{formatCompactNumber(detailLabel.avgEngagement)}</strong>
                  </div>
                </div>
              </>
            ) : (
              <>
                <h3>No post-level audit data yet.</h3>
                <p>Generate latest-posts.json for this workspace and the audit lens will classify campaign and label signals locally.</p>
              </>
            )}
          </div>

          <div className="audit-note-stack">
            {lens.strategicNotes.slice(0, 3).map((note) => (
              <div className="audit-note-card" key={note}>
                {note}
              </div>
            ))}
          </div>

          <div className="driver-actions">
            <button
              className="attach-chip"
              disabled={!detailFocus}
              onClick={() => detailFocus ? onAttachFocus(detailFocus) : undefined}
              type="button"
            >
              Attach selected insight
            </button>
            <button
              className="attach-chip"
              disabled={!detailTopPost}
              onClick={() => detailTopPost ? onInspectPost(detailTopPost) : undefined}
              type="button"
            >
              Inspect top post
            </button>
          </div>
        </article>
      </section>

      <section className="analytics-grid audit-secondary-grid">
        <article className="panel analytics-panel analytics-panel-wide audit-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Campaign seasonality</div>
              <div className="panel-subtitle">
                A compact calendar heatmap for spotting campaign spikes and thin always-on months
              </div>
            </div>
          </div>

          {lens.seasonalityRows.length > 0 ? (
            <div className="seasonality-table" style={{ ['--seasonality-columns' as string]: seasonalityMonths.length }}>
              <div className="seasonality-header">
                <span>Campaign</span>
                {seasonalityMonths.map((month) => (
                  <strong key={month}>{formatMonthLabel(month)}</strong>
                ))}
              </div>
              {lens.seasonalityRows.map((row) => (
                <button
                  aria-label={`Select campaign ${row.campaign}`}
                  className="seasonality-row"
                  key={`${row.campaign}-seasonality`}
                  onClick={() => onSelectFocus({ kind: 'campaign', key: row.campaign })}
                  type="button"
                >
                  <span>
                    <strong>{row.campaign}</strong>
                    <small>{formatCompactNumber(row.totalPosts)} posts</small>
                  </span>
                  {seasonalityMonths.map((month) => {
                    const cell = row.months.find((item) => item.month === month);

                    return (
                      <i
                        aria-label={`${cell?.label ?? formatMonthLabel(month)} ${cell?.posts ?? 0} posts`}
                        key={`${row.campaign}-${month}`}
                        style={{ ['--cell-share' as string]: cell ? Math.max(0.08, cell.share) : 0 }}
                        title={`${cell?.label ?? formatMonthLabel(month)}: ${cell?.posts ?? 0} posts`}
                      >
                        {cell?.posts ? formatCompactNumber(cell.posts) : ''}
                      </i>
                    );
                  })}
                </button>
              ))}
            </div>
          ) : (
            <div className="empty-card">
              <strong>No seasonality yet.</strong>
              <p>Campaign seasonality appears once posts have dated campaign groupings.</p>
            </div>
          )}
        </article>

        <article className="panel analytics-panel audit-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Label opportunities</div>
                <div className="panel-subtitle">Sub-themes, formats, and mechanics inferred from explicit labels, workspace rules, or app defaults</div>
            </div>
          </div>

          <div className="audit-label-list">
            {lens.labelRows.length > 0 ? (
              lens.labelRows.slice(0, 7).map((row) => (
                <button
                  aria-label={`Select label ${row.label}`}
                  className={`audit-label-card ${selectedLabel?.label === row.label ? 'is-active' : ''}`}
                  key={row.label}
                  onClick={() => onSelectFocus({ kind: 'label', key: row.label })}
                  type="button"
                >
                  <span className={`audit-source-badge ${sourceClassForContentAuditSource(row.source)}`}>
                    {sourceLabelForContentAuditSource(row.source)}
                  </span>
                  <strong>{row.label}</strong>
                  <small>
                    {formatCompactNumber(row.posts)} posts / {formatPercent(row.engagementShare)} of engagement
                  </small>
                </button>
              ))
            ) : (
              <div className="empty-card">
                <strong>No label signals yet.</strong>
                <p>Explicit labels, workspace rules, or app default rules will appear here.</p>
              </div>
            )}
          </div>
        </article>
      </section>
    </>
  );
}

function TrendLineChart({
  points,
  metric,
  onSelectMonth,
}: {
  points: OverviewTrendPoint[];
  metric: (typeof trendMetricOptions)[number];
  onSelectMonth?: (month: string) => void;
}) {
  if (points.length === 0) {
    return (
      <div className="empty-card">
        <strong>No trend data yet.</strong>
        <p>Monthly summary rows will draw this chart once the workspace has generated output history.</p>
      </div>
    );
  }

  const width = 760;
  const height = 280;
  const padding = { top: 28, right: 28, bottom: 44, left: 58 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(...points.map((point) => point.value), 1);
  const chartPoints = points.map((point, index) => {
    const x = padding.left + (points.length === 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth);
    const y = padding.top + plotHeight - (point.value / maxValue) * plotHeight;
    return { ...point, x, y };
  });
  const pathData = chartPoints
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(' ');
  const areaData = `${pathData} L ${chartPoints.at(-1)?.x ?? padding.left} ${padding.top + plotHeight} L ${chartPoints[0]?.x ?? padding.left} ${padding.top + plotHeight} Z`;
  const latest = chartPoints.at(-1);
  const previous = chartPoints.length > 1 ? chartPoints.at(-2) : null;
  const peak = chartPoints.reduce((leader, point) => (point.value > leader.value ? point : leader), chartPoints[0]);
  const average = points.reduce((total, point) => total + point.value, 0) / points.length;
  const latestDelta = latest && previous ? latest.value - previous.value : 0;
  const activeRangeLabel =
    chartPoints.length > 1 ? `${chartPoints[0].label} to ${chartPoints.at(-1)?.label ?? chartPoints[0].label}` : chartPoints[0].label;

  return (
    <div className="trend-chart-shell">
      <div className="trend-chart-summary">
        <span>{metric.label}</span>
        <strong>{formatChartMetricValue(latest?.value ?? 0, metric.key)}</strong>
        <small>{latest ? `Latest point: ${latest.label}` : 'No latest point'}</small>
      </div>

      <div className="trend-chart-meta">
        <div className="trend-chart-legend">
          <i aria-hidden="true" className="trend-chart-legend-swatch" />
          <span>{metric.label} series</span>
        </div>
        <small>{activeRangeLabel}</small>
        {onSelectMonth ? <small>Click a point to open that month in Outputs.</small> : null}
      </div>

      <div className="trend-benchmark-strip" aria-label={`${metric.label} benchmark stats`}>
        <div>
          <span>Avg</span>
          <strong>{formatChartMetricValue(average, metric.key)}</strong>
        </div>
        <div>
          <span>Peak</span>
          <strong>{formatChartMetricValue(peak.value, metric.key)}</strong>
          <small>{peak.label}</small>
        </div>
        <div>
          <span>Latest delta</span>
          <strong className={comparisonToneClass(latestDelta)}>{formatSignedCompactNumber(latestDelta)}</strong>
          <small>{previous ? `vs ${previous.label}` : 'no prior point'}</small>
        </div>
      </div>

      <div className="trend-chart-frame">
        <svg aria-label={`${metric.label} over time`} className="trend-chart" role="img" viewBox={`0 0 ${width} ${height}`}>
          <defs>
            <linearGradient id={`trend-fill-${metric.key}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#1a73e8" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#1a73e8" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padding.top + plotHeight - ratio * plotHeight;
            return (
              <g key={ratio}>
                <line className="chart-grid-line" x1={padding.left} x2={width - padding.right} y1={y} y2={y} />
                <text className="chart-axis-label" x={padding.left - 12} y={y + 4}>
                  {formatChartMetricValue(maxValue * ratio, metric.key)}
                </text>
              </g>
            );
          })}
          <path className="trend-area" d={areaData} fill={`url(#trend-fill-${metric.key})`} />
          <path className="trend-line" d={pathData} />
          {chartPoints.map((point) => (
            <g key={point.month}>
              <circle className="trend-point" cx={point.x} cy={point.y} r="5" />
              <title>{`${point.label}: ${formatChartMetricValue(point.value, metric.key)}`}</title>
            </g>
          ))}
          {chartPoints.map((point, index) =>
            index === 0 || index === chartPoints.length - 1 || chartPoints.length <= 4 ? (
              <text className="chart-month-label" key={`${point.month}-label`} x={point.x} y={height - 14}>
                {point.label}
              </text>
            ) : null,
          )}
        </svg>
        {onSelectMonth
          ? chartPoints.map((point) => (
              <button
                aria-label={`Open ${point.label} trend slice`}
                className="trend-point-button"
                key={`${point.month}-open`}
                onClick={() => onSelectMonth(point.month)}
                style={{
                  left: `${(point.x / width) * 100}%`,
                  top: `${(point.y / height) * 100}%`,
                }}
                title={`Open ${point.label} in Outputs`}
                type="button"
              />
            ))
          : null}
      </div>
    </div>
  );
}

function ChannelComparisonBars({
  comparison,
  onSelectChannel,
}: {
  comparison: MonthComparisonState;
  onSelectChannel?: (channel: string) => void;
}) {
  const maxValue = Math.max(
    ...comparison.channelRows.flatMap((row) => [row.current, row.previous]),
    1,
  );

  return (
    <div className="comparison-bars">
      {comparison.channelRows.map((row) => (
        <button
          aria-label={`Open ${row.label} comparison slice`}
          className="comparison-bar-row"
          key={row.channel}
          onClick={() => onSelectChannel?.(row.channel)}
          type="button"
        >
          <div className="comparison-bar-label">
            <div className="comparison-bar-channel">
              <strong>{row.label}</strong>
              <small>{`${comparison.currentLabel} vs ${comparison.previousLabel ?? 'Previous month'}`}</small>
            </div>
            <small className={`comparison-bar-delta ${comparisonToneClass(row.delta)}`}>
              {formatSignedCompactNumber(row.delta)}
            </small>
          </div>
          <div className="comparison-bar-values">
            <span>{comparison.currentLabel}: {formatCompactNumber(row.current)}</span>
            <span>{comparison.previousLabel ?? 'Previous'}: {formatCompactNumber(row.previous)}</span>
          </div>
          <div className="comparison-bar-track">
            <span
              className="comparison-bar-fill is-current"
              style={{
                background: row.color,
                width: `${Math.max(3, (row.current / maxValue) * 100)}%`,
              }}
            />
            <span
              className="comparison-bar-fill is-previous"
              style={{
                width: `${Math.max(3, (row.previous / maxValue) * 100)}%`,
              }}
            />
          </div>
        </button>
      ))}
      <div className="comparison-legend">
        <span>{comparison.currentLabel}</span>
        <span>{comparison.previousLabel ?? 'Previous month'}</span>
        {onSelectChannel ? <small>Channel rows drill into the Outputs slice.</small> : null}
      </div>
    </div>
  );
}

function QuadrantBubbleMap({
  map,
  onSelectPost,
}: {
  map: QuadrantMapState;
  onSelectPost?: (post: WorkspacePost) => void;
}) {
  if (map.posts.length === 0) {
    return (
      <div className="empty-card">
        <strong>No post-level data yet.</strong>
        <p>The opportunity map needs `latest-posts.json` records with reach and engagement values.</p>
      </div>
    );
  }

  const width = 760;
  const height = 380;
  const padding = { top: 34, right: 28, bottom: 56, left: 64 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const scaledReachThreshold = Math.log1p(map.reachThreshold) / Math.log1p(map.maxReach);
  const scaledEngagementThreshold = Math.sqrt(map.engagementThreshold / map.maxEngagementRate);
  const thresholdX = padding.left + scaledReachThreshold * plotWidth;
  const thresholdY = padding.top + plotHeight - scaledEngagementThreshold * plotHeight;

  return (
    <div className="quadrant-map-shell">
      <div className="quadrant-map-frame">
        <svg aria-label="Post opportunity quadrant map" className="quadrant-map" role="img" viewBox={`0 0 ${width} ${height}`}>
        <rect className="quadrant-zone zone-hidden" height={thresholdY - padding.top} width={thresholdX - padding.left} x={padding.left} y={padding.top} />
        <rect className="quadrant-zone zone-breakout" height={thresholdY - padding.top} width={width - padding.right - thresholdX} x={thresholdX} y={padding.top} />
        <rect className="quadrant-zone zone-quiet" height={padding.top + plotHeight - thresholdY} width={width - padding.right - thresholdX} x={thresholdX} y={thresholdY} />
        <rect className="quadrant-zone zone-low" height={padding.top + plotHeight - thresholdY} width={thresholdX - padding.left} x={padding.left} y={thresholdY} />

        <line className="quadrant-axis" x1={padding.left} x2={width - padding.right} y1={padding.top + plotHeight} y2={padding.top + plotHeight} />
        <line className="quadrant-axis" x1={padding.left} x2={padding.left} y1={padding.top} y2={padding.top + plotHeight} />
        <line className="quadrant-threshold" x1={thresholdX} x2={thresholdX} y1={padding.top} y2={padding.top + plotHeight} />
        <line className="quadrant-threshold" x1={padding.left} x2={width - padding.right} y1={thresholdY} y2={thresholdY} />

        <text className="quadrant-label" x={padding.left + 12} y={padding.top + 22}>Hidden gems</text>
        <text className="quadrant-label" x={thresholdX + 12} y={padding.top + 22}>Breakouts</text>
        <text className="quadrant-label" x={padding.left + 12} y={padding.top + plotHeight - 12}>Needs reach</text>
        <text className="quadrant-label" x={thresholdX + 12} y={padding.top + plotHeight - 12}>Broad but quiet</text>
        <text className="chart-axis-title" x={width / 2} y={height - 16}>Reach</text>
        <text className="chart-axis-title" transform={`translate(18 ${height / 2}) rotate(-90)`}>Engagement rate</text>

        {map.posts.map((item) => {
          const visual = visualForChannel(item.post.channel);
          const cx = padding.left + item.x * plotWidth;
          const cy = padding.top + plotHeight - item.y * plotHeight;

          return (
            <g className={`bubble-point ${classNameForQuadrant(item.quadrant)}`} key={item.post.sourceId}>
              <circle
                cx={cx}
                cy={cy}
                fill={visual.color}
                r={item.radius}
              />
              <title>
                {`${trimSnippet(item.post.description)} / ${item.quadrant} / ${formatCompactNumber(item.reach)} reach / ${formatRate(item.engagementRate)}`}
              </title>
            </g>
          );
        })}
        </svg>
        {onSelectPost
          ? map.posts.map((item) => {
              const cx = padding.left + item.x * plotWidth;
              const cy = padding.top + plotHeight - item.y * plotHeight;

              return (
                <button
                  aria-label={`Inspect opportunity post ${trimSnippet(item.post.description)}`}
                  className={`bubble-point-button ${classNameForQuadrant(item.quadrant)}`}
                  key={`${item.post.sourceId}-inspect`}
                  onClick={() => onSelectPost(item.post)}
                  style={{
                    height: `${(item.radius * 2.4 / height) * 100}%`,
                    left: `${(cx / width) * 100}%`,
                    top: `${(cy / height) * 100}%`,
                    width: `${(item.radius * 2.4 / width) * 100}%`,
                  }}
                  title={`Inspect ${trimSnippet(item.post.description)}`}
                  type="button"
                />
              );
            })
          : null}
      </div>
    </div>
  );
}

function OutputsPage({
  workspace,
  outputsState,
  postInspection,
  inspectPost,
  comparePost,
  clearPostInspection,
  setActiveDriverSelection,
  setOutputCampaign,
  setOutputChannel,
  setOutputLabel,
  setOutputMonth,
  setOutputPillar,
  attachContext,
}: {
  workspace: LocalWorkspaceRecord | undefined;
  outputsState: OutputsPageState;
  postInspection: ResolvedPostInspection;
  inspectPost: (source: PostSelectionSource, post: WorkspacePost) => void;
  comparePost: (source: PostSelectionSource, post: WorkspacePost) => void;
  clearPostInspection: () => void;
  setActiveDriverSelection: (value: ActiveDriverSelection | null) => void;
  setOutputCampaign: (value: string) => void;
  setOutputChannel: (value: string) => void;
  setOutputLabel: (value: string) => void;
  setOutputMonth: (value: string) => void;
  setOutputPillar: (value: string) => void;
  attachContext: (title: string, detail: string) => void;
}) {
  if (!workspace) {
    return <NoWorkspaceState />;
  }

  if (outputsState.status !== 'ready') {
    return <OutputsUnavailableState outputsState={outputsState} workspace={workspace} />;
  }

  const posts = workspace.posts ?? [];
  const contentDimensions = workspace.contentDimensionsFile.payload;
  const selectedChannelSummary =
    outputsState.selectedChannel !== ALL_CHANNELS
      ? buildChannelSliceSummary(posts, outputsState.selectedChannel)
      : null;
  const selectedPillarSummary =
    outputsState.selectedPillar !== ALL_PILLARS
      ? buildPillarSliceSummary(
          outputsState.selectedChannel === ALL_CHANNELS
            ? posts
            : posts.filter((post) => post.channel === outputsState.selectedChannel),
          outputsState.selectedPillar,
        )
      : null;
  const postsForDimensionSummaries = posts.filter((post) => {
    const channelMatches = outputsState.selectedChannel === ALL_CHANNELS || post.channel === outputsState.selectedChannel;
    const pillarMatches = outputsState.selectedPillar === ALL_PILLARS || (post.pillar ?? 'Unclassified') === outputsState.selectedPillar;
    return channelMatches && pillarMatches;
  });
  const postsForLabelSummary =
    outputsState.selectedCampaign === ALL_CAMPAIGNS
      ? postsForDimensionSummaries
      : postsForDimensionSummaries.filter(
          (post) => classifyContentAuditPost(post, contentDimensions).campaign === outputsState.selectedCampaign,
        );
  const selectedCampaignSummary =
    outputsState.selectedCampaign !== ALL_CAMPAIGNS
      ? buildCampaignSliceSummary(postsForDimensionSummaries, outputsState.selectedCampaign, contentDimensions)
      : null;
  const selectedLabelSummary =
    outputsState.selectedLabel !== ALL_LABELS
      ? buildLabelSliceSummary(postsForLabelSummary, outputsState.selectedLabel, contentDimensions)
      : null;
  const activeSliceDetail = describeOutputsSlice(workspace.displayName, outputsState);
  const activeMonthChangeDetail = outputsState.activeMonthTrend
    ? describeTrendChange(outputsState.activeMonthTrend)
    : null;
  const activeMonthComparison = outputsState.activeMonthTrend?.comparison ?? null;
  const monthDriverAnalysis = outputsState.monthDriverAnalysis;
  const monthDriverDetail = monthDriverAnalysis ? describeMonthDriverAnalysis(monthDriverAnalysis) : null;
  const driverEvidence = outputsState.driverEvidence;
  const driverEvidenceSummary = describeDriverEvidence(driverEvidence);
  const inspectedPostDetail = buildPostDetailSummary(postInspection.inspected);
  const comparedPostDetail = postInspection.comparisonSummary;
  const selectedChannelOption =
    outputsState.channelOptions.find((option) => option.value === outputsState.selectedChannel) ??
    outputsState.channelOptions[0];
  const selectedPillarOption =
    outputsState.pillarOptions.find((option) => option.value === outputsState.selectedPillar) ??
    outputsState.pillarOptions[0];
  const selectedCampaignOption =
    outputsState.campaignOptions.find((option) => option.value === outputsState.selectedCampaign) ??
    outputsState.campaignOptions[0];
  const selectedLabelOption =
    outputsState.labelOptions.find((option) => option.value === outputsState.selectedLabel) ??
    outputsState.labelOptions[0];
  const selectedMonthOption =
    outputsState.monthOptions.find((option) => option.value === outputsState.selectedMonth) ?? outputsState.monthOptions[0];
  const channelComparisonRows = buildChannelComparisonDeskRows(posts, outputsState, contentDimensions);
  const campaignComparisonRows = buildCampaignComparisonDeskRows(posts, outputsState, contentDimensions);
  const labelComparisonRows = buildLabelComparisonDeskRows(posts, outputsState, contentDimensions);
  const monthComparisonRows = buildMonthComparisonDeskRows(outputsState);
  const postComparisonSnapshot = buildPostComparisonSnapshot(postInspection, contentDimensions);

  return (
    <>
      <section className="hero-card">
        <div>
          <p className="eyebrow">Real local outputs</p>
          <h2>{workspace.displayName} outputs are scanning directly from `latest-posts.json`.</h2>
          <p>
            The Outputs page is reading {outputsState.filteredPosts.length} posts from{' '}
            {outputsState.selectedChannel === ALL_CHANNELS ? 'all active channels' : labelForChannel(outputsState.selectedChannel)}
            {outputsState.selectedPillar === ALL_PILLARS ? '' : ` in ${outputsState.selectedPillar}`}
            {outputsState.selectedCampaign === ALL_CAMPAIGNS ? '' : ` for ${outputsState.selectedCampaign}`}
            {outputsState.selectedLabel === ALL_LABELS ? '' : ` tagged ${outputsState.selectedLabel}`}
            {outputsState.selectedMonth === ALL_MONTHS ? '' : ` during ${outputsState.activeMonthTrend?.label ?? outputsState.selectedMonth}`}. The shell,
            filters, attachments, inspection, and analyst evidence all stay on the same local workspace rails.
          </p>
          <div className="outputs-hero-strip">
            <div className="outputs-hero-chip">
              <span>Posts in view</span>
              <strong>{formatCompactNumber(outputsState.filteredPosts.length)}</strong>
              <small>{outputsState.topPost ? `${labelForChannel(outputsState.topPost.channel)} leads` : 'No top post yet'}</small>
            </div>
            <div className="outputs-hero-chip">
              <span>Active month</span>
              <strong>{outputsState.activeMonthTrend?.label ?? 'All months'}</strong>
              <small>{activeMonthComparison ? formatTrendComparisonShort(outputsState.activeMonthTrend!) : 'No prior month'}</small>
            </div>
            <div className="outputs-hero-chip">
              <span>Campaign coverage</span>
              <strong>{formatCompactNumber(outputsState.campaignOptions.length - 1)}</strong>
              <small>{formatCompactNumber(outputsState.contentDimensionCoverage.explicit)} explicit records</small>
            </div>
            <div className="outputs-hero-chip">
              <span>Label coverage</span>
              <strong>{formatCompactNumber(outputsState.labelOptions.length - 1)}</strong>
              <small>{formatCompactNumber(outputsState.contentDimensionCoverage.workspaceRule)} workspace-rule matches</small>
            </div>
          </div>
        </div>

        <div className="principle-grid">
          <article className="principle-card">
            <span>Channel filter</span>
            <label className="filter-label" htmlFor="channel-filter">
              Current slice
            </label>
            <select
              className="filter-select"
              id="channel-filter"
              onChange={(event) => {
                setOutputChannel(event.target.value);
                setOutputPillar(ALL_PILLARS);
                setOutputCampaign(ALL_CAMPAIGNS);
                setOutputLabel(ALL_LABELS);
                setOutputMonth(ALL_MONTHS);
                setActiveDriverSelection(null);
              }}
              value={outputsState.selectedChannel}
            >
              {outputsState.channelOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.posts})
                </option>
              ))}
            </select>
            <small>{describeDimensionOptionMeta(selectedChannelOption.posts, selectedChannelOption.totalEngagement)}</small>
          </article>

          <article className="principle-card">
            <span>Pillar filter</span>
            <label className="filter-label" htmlFor="pillar-filter">
              Tagged theme
            </label>
            <select
              className="filter-select"
              id="pillar-filter"
              onChange={(event) => {
                setOutputPillar(event.target.value);
                setOutputCampaign(ALL_CAMPAIGNS);
                setOutputLabel(ALL_LABELS);
                setOutputMonth(ALL_MONTHS);
                setActiveDriverSelection(null);
              }}
              value={outputsState.selectedPillar}
            >
              {outputsState.pillarOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.posts})
                </option>
              ))}
            </select>
            <small>{describePillarOptionMeta(selectedPillarOption.posts, selectedPillarOption.classified)}</small>
          </article>

          <article className="principle-card">
            <span>Campaign dimension</span>
            <label className="filter-label" htmlFor="campaign-filter">
              Campaign
            </label>
            <select
              className="filter-select"
              id="campaign-filter"
              onChange={(event) => {
                setOutputCampaign(event.target.value);
                setOutputLabel(ALL_LABELS);
                setOutputMonth(ALL_MONTHS);
                setActiveDriverSelection(null);
              }}
              value={outputsState.selectedCampaign}
            >
              {outputsState.campaignOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.posts})
                </option>
              ))}
            </select>
            <small>
              {describeDimensionOptionMeta(selectedCampaignOption.posts, selectedCampaignOption.totalEngagement)} ·{' '}
              {outputsState.selectedCampaign === ALL_CAMPAIGNS
                ? 'Flexible: explicit fields, workspace rules, app defaults, and unassigned posts'
                : sourceLabelForContentAuditSource(selectedCampaignOption.source)}
            </small>
          </article>

          <article className="principle-card">
            <span>Label dimension</span>
            <label className="filter-label" htmlFor="label-filter">
              Label
            </label>
            <select
              className="filter-select"
              id="label-filter"
              onChange={(event) => {
                setOutputLabel(event.target.value);
                setOutputMonth(ALL_MONTHS);
                setActiveDriverSelection(null);
              }}
              value={outputsState.selectedLabel}
            >
              {outputsState.labelOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.posts})
                </option>
              ))}
            </select>
            <small>
              {describeDimensionOptionMeta(selectedLabelOption.posts, selectedLabelOption.totalEngagement)} ·{' '}
              {outputsState.selectedLabel === ALL_LABELS
                ? 'Evolving labels remain visible even when rule-matched'
                : sourceLabelForContentAuditSource(selectedLabelOption.source)}
            </small>
          </article>

          <article className="principle-card">
            <span>Month drilldown</span>
            <label className="filter-label" htmlFor="month-filter">
              Trend window
            </label>
            <select
              className="filter-select"
              id="month-filter"
              onChange={(event) => {
                setOutputMonth(event.target.value);
                setActiveDriverSelection(null);
              }}
              value={outputsState.selectedMonth}
            >
              {outputsState.monthOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.posts})
                </option>
              ))}
            </select>
            <small>{describeDimensionOptionMeta(selectedMonthOption.posts, selectedMonthOption.totalEngagement)}</small>
          </article>

          <article className="principle-card principle-card-wide">
            <span>Attach slices</span>
            <div className="filter-actions">
              <button className="attach-chip" onClick={() => attachContext('Active outputs slice', activeSliceDetail)} type="button">
                Attach active slice
              </button>
              <button
                className="attach-chip"
                disabled={!selectedChannelSummary}
                onClick={() =>
                  selectedChannelSummary
                    ? attachContext(
                        `${labelForChannel(selectedChannelSummary.channel)} channel slice`,
                        `${labelForChannel(selectedChannelSummary.channel)} has ${selectedChannelSummary.posts} posts, ${formatCompactNumber(
                          selectedChannelSummary.impressions,
                        )} impressions, and ${formatCompactNumber(
                          selectedChannelSummary.totalEngagement,
                        )} engagements in the current workspace.`,
                      )
                    : undefined
                }
                type="button"
              >
                Attach channel slice
              </button>
              <button
                className="attach-chip"
                disabled={!selectedPillarSummary}
                onClick={() =>
                  selectedPillarSummary
                    ? attachContext(
                        `${selectedPillarSummary.pillar} pillar slice`,
                        `${selectedPillarSummary.pillar} spans ${selectedPillarSummary.posts} posts with ${formatCompactNumber(
                          selectedPillarSummary.totalEngagement,
                        )} engagements. ${selectedPillarSummary.topChannel ? `${selectedPillarSummary.topChannel} is the leading channel for this slice.` : ''}`.trim(),
                      )
                    : undefined
                }
                type="button"
              >
                Attach pillar slice
              </button>
              <button
                className="attach-chip"
                disabled={!selectedCampaignSummary}
                onClick={() =>
                  selectedCampaignSummary
                    ? attachContext(
                        `${selectedCampaignSummary.campaign} campaign slice`,
                        `${selectedCampaignSummary.campaign} is a first-class flexible dimension with ${selectedCampaignSummary.posts} posts, ${formatCompactNumber(
                          selectedCampaignSummary.totalEngagement,
                        )} engagements, and ${sourceLabelForContentAuditSource(
                          selectedCampaignSummary.source,
                        )} provenance. ${selectedCampaignSummary.detail} ${
                          selectedCampaignSummary.topChannel ? `${selectedCampaignSummary.topChannel} is the leading channel.` : ''
                        }`.trim(),
                      )
                    : undefined
                }
                type="button"
              >
                Attach campaign slice
              </button>
              <button
                className="attach-chip"
                disabled={!selectedLabelSummary}
                onClick={() =>
                  selectedLabelSummary
                    ? attachContext(
                        `${selectedLabelSummary.label} label slice`,
                        `${selectedLabelSummary.label} is a first-class flexible label with ${selectedLabelSummary.posts} posts, ${formatCompactNumber(
                          selectedLabelSummary.totalEngagement,
                        )} engagements, and ${sourceLabelForContentAuditSource(
                          selectedLabelSummary.source,
                        )} provenance. ${selectedLabelSummary.detail} ${
                          selectedLabelSummary.topCampaign ? `It most often ladders up to ${selectedLabelSummary.topCampaign}.` : ''
                        }`.trim(),
                      )
                    : undefined
                }
                type="button"
              >
                Attach label slice
              </button>
              <button
                className="attach-chip"
                disabled={outputsState.selectedMonth === ALL_MONTHS}
                onClick={() => {
                  setOutputMonth(ALL_MONTHS);
                  setActiveDriverSelection(null);
                }}
                type="button"
              >
                Clear month
              </button>
              <button
                className="attach-chip"
                disabled={!activeMonthChangeDetail}
                onClick={() =>
                  activeMonthChangeDetail
                    ? attachContext(
                        `${outputsState.activeMonthTrend?.label ?? 'Current'} month change`,
                        activeMonthChangeDetail,
                      )
                    : undefined
                }
                type="button"
              >
                Attach month change
              </button>
              <button
                className="attach-chip"
                disabled={!monthDriverDetail}
                onClick={() =>
                  monthDriverDetail
                    ? attachContext(
                        `${outputsState.activeMonthTrend?.label ?? 'Current'} driver brief`,
                        monthDriverDetail,
                      )
                    : undefined
                }
                type="button"
              >
                Attach driver brief
              </button>
            </div>
          </article>
        </div>
      </section>

      <section className="panel slice-summary-panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">Active slice</div>
            <div className="panel-subtitle">What the analyst sees right now from the Outputs page</div>
          </div>
          <button className="attach-chip" onClick={() => attachContext('Active outputs slice', activeSliceDetail)} type="button">
            Attach to analyst
          </button>
        </div>

        <div className="slice-summary-grid">
          <div className="slice-summary-card">
            <span>Channel</span>
            <strong>
              {outputsState.selectedChannel === ALL_CHANNELS ? 'All channels' : labelForChannel(outputsState.selectedChannel)}
            </strong>
            <small>{outputsState.channelOptions.length - 1} available channel slices</small>
          </div>
          <div className="slice-summary-card">
            <span>Pillar</span>
            <strong>{outputsState.selectedPillar === ALL_PILLARS ? 'All pillars' : outputsState.selectedPillar}</strong>
            <small>{outputsState.pillarOptions.length - 1} available pillar slices</small>
          </div>
          <div className="slice-summary-card">
            <span>Campaign</span>
            <strong>{outputsState.selectedCampaign === ALL_CAMPAIGNS ? 'All campaigns' : outputsState.selectedCampaign}</strong>
            <small>
              {outputsState.selectedCampaign === ALL_CAMPAIGNS
                ? `${outputsState.campaignOptions.length - 1} flexible campaign slices`
                : sourceLabelForContentAuditSource(
                    outputsState.campaignOptions.find((option) => option.value === outputsState.selectedCampaign)?.source ?? 'mixed',
                  )}
            </small>
          </div>
          <div className="slice-summary-card">
            <span>Label</span>
            <strong>{outputsState.selectedLabel === ALL_LABELS ? 'All labels' : outputsState.selectedLabel}</strong>
            <small>
              {outputsState.selectedLabel === ALL_LABELS
                ? `${outputsState.labelOptions.length - 1} flexible label slices`
                : sourceLabelForContentAuditSource(
                    outputsState.labelOptions.find((option) => option.value === outputsState.selectedLabel)?.source ?? 'mixed',
                  )}
            </small>
          </div>
          <div className="slice-summary-card">
            <span>Month</span>
            <strong>
              {outputsState.selectedMonth === ALL_MONTHS ? 'All months' : outputsState.activeMonthTrend?.label ?? outputsState.selectedMonth}
            </strong>
            <small>{outputsState.monthOptions.length - 1} trend windows available</small>
          </div>
          <div className="slice-summary-card">
            <span>Posts in view</span>
            <strong>{formatCompactNumber(outputsState.filteredPosts.length)}</strong>
            <small>
              {outputsState.topPost
                ? `${labelForChannel(outputsState.topPost.channel)} leads the current slice`
                : 'No top post in the current slice'}
            </small>
          </div>
        </div>

        <div className="dimension-source-strip">
          <span className="audit-source-badge is-explicit">
            {formatCompactNumber(outputsState.contentDimensionCoverage.explicit)} explicit
          </span>
          <span className="audit-source-badge is-workspace-rule">
            {formatCompactNumber(outputsState.contentDimensionCoverage.workspaceRule)} workspace rule
          </span>
          <span className="audit-source-badge is-app-default">
            {formatCompactNumber(outputsState.contentDimensionCoverage.appDefault)} app default
          </span>
          <span className="audit-source-badge is-unlabelled">
            {formatCompactNumber(outputsState.contentDimensionCoverage.unlabelled)} unassigned
          </span>
          <small>
            Campaign and label are now first-class dimensions, but the taxonomy remains flexible: explicit local fields win,
            workspace sidecar rules adapt the brand language, app defaults bridge older files, and unmatched posts stay visible.
            {' '}
            {workspace.contentDimensionsFile.detail}
          </small>
        </div>
      </section>

      <section className="panel comparison-desk-panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">Comparison desk</div>
            <div className="panel-subtitle">Dense channel, campaign, label, and month reads around the active Outputs frame</div>
          </div>
          <button
            className="attach-chip"
            onClick={() =>
              attachContext(
                'Outputs comparison desk',
                `${activeSliceDetail} ${monthDriverDetail ?? ''}`.trim(),
              )
            }
            type="button"
          >
            Attach desk brief
          </button>
        </div>

        <div className="comparison-desk-grid">
          <ComparisonDeskColumn
            attachContext={attachContext}
            emptyCopy="No channel comparisons are available for the current slice."
            rows={channelComparisonRows}
            subtitle="Cross-channel read with the current pillar, campaign, label, and month frame applied."
            title="Channel scan"
          />
          <ComparisonDeskColumn
            attachContext={attachContext}
            emptyCopy="No campaign comparisons are available for this filter frame."
            rows={campaignComparisonRows}
            subtitle="Campaign comparisons remain honest about explicit, workspace-rule, app-default, and unassigned provenance."
            title="Campaign scan"
          />
          <ComparisonDeskColumn
            attachContext={attachContext}
            emptyCopy="No label comparisons are available for this filter frame."
            rows={labelComparisonRows}
            subtitle="Label comparisons stay visible even when labels were inferred from sidecar or app-default rules."
            title="Label scan"
          />
          <ComparisonDeskColumn
            attachContext={attachContext}
            emptyCopy="Only one month is in view, so there is no month ladder to scan."
            rows={monthComparisonRows}
            subtitle="Month ladder for the active channel, pillar, campaign, and label frame."
            title="Month scan"
          />
        </div>
      </section>

      {outputsState.activeMonthTrend ? (
        <section className="panel comparison-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Month change brief</div>
              <div className="panel-subtitle">
                {outputsState.selectedMonth === ALL_MONTHS
                  ? 'Latest month compared with the prior month in this slice'
                  : 'Active month compared with the previous month in this slice'}
              </div>
            </div>
            <button
              className="attach-chip"
              disabled={!activeMonthChangeDetail}
              onClick={() =>
                activeMonthChangeDetail
                  ? attachContext(
                      `${outputsState.activeMonthTrend?.label ?? 'Current'} month change`,
                      activeMonthChangeDetail,
                    )
                  : undefined
              }
              type="button"
            >
              Attach change brief
            </button>
          </div>

          {activeMonthComparison ? (
            <>
              <p className="comparison-copy">{activeMonthChangeDetail}</p>
              <div className="comparison-grid">
                <div className="comparison-card">
                  <span>Engagement</span>
                  <strong>{formatCompactNumber(outputsState.activeMonthTrend.totalEngagement)}</strong>
                  <small className={comparisonToneClass(activeMonthComparison.totalEngagementDelta)}>
                    {formatSignedCompactNumber(activeMonthComparison.totalEngagementDelta)} vs{' '}
                    {activeMonthComparison.previousLabel}
                  </small>
                </div>
                <div className="comparison-card">
                  <span>Impressions</span>
                  <strong>{formatCompactNumber(outputsState.activeMonthTrend.impressions)}</strong>
                  <small className={comparisonToneClass(activeMonthComparison.impressionsDelta)}>
                    {formatSignedCompactNumber(activeMonthComparison.impressionsDelta)} vs{' '}
                    {activeMonthComparison.previousLabel}
                  </small>
                </div>
                <div className="comparison-card">
                  <span>Post volume</span>
                  <strong>{outputsState.activeMonthTrend.posts}</strong>
                  <small className={comparisonToneClass(activeMonthComparison.postsDelta)}>
                    {formatSignedCompactNumber(activeMonthComparison.postsDelta)} vs{' '}
                    {activeMonthComparison.previousLabel}
                  </small>
                </div>
                <div className="comparison-card">
                  <span>Avg engagement / post</span>
                  <strong>{formatCompactNumber(outputsState.activeMonthTrend.averageEngagementPerPost)}</strong>
                  <small className={comparisonToneClass(activeMonthComparison.averageEngagementPerPostDelta)}>
                    {formatSignedCompactNumber(activeMonthComparison.averageEngagementPerPostDelta)} vs{' '}
                    {activeMonthComparison.previousLabel}
                  </small>
                </div>
              </div>
            </>
          ) : (
            <div className="empty-card">
              <strong>No previous month is available for comparison yet.</strong>
              <p>{activeMonthChangeDetail}</p>
            </div>
          )}
        </section>
      ) : null}

      {monthDriverAnalysis ? (
        <section className="panel driver-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">What moved</div>
              <div className="panel-subtitle">Channel and pillar drivers behind the current month shift</div>
            </div>
            <div className="driver-actions">
              <button
                className="attach-chip"
                disabled={!monthDriverDetail}
                onClick={() =>
                  monthDriverDetail
                    ? attachContext(
                        `${monthDriverAnalysis.currentLabel} driver brief`,
                        monthDriverDetail,
                      )
                    : undefined
                }
                type="button"
              >
                Attach driver brief
              </button>
              <button
                className="attach-chip"
                disabled={!monthDriverAnalysis.topPositiveChannelDriver}
                onClick={() =>
                  monthDriverAnalysis.topPositiveChannelDriver
                    ? attachContext(
                        `Top positive driver: ${monthDriverAnalysis.topPositiveChannelDriver.label}`,
                        describeDriverDelta(
                          monthDriverAnalysis.topPositiveChannelDriver,
                          monthDriverAnalysis.previousLabel,
                        ),
                      )
                    : undefined
                }
                type="button"
              >
                Attach positive driver
              </button>
              <button
                className="attach-chip"
                disabled={!monthDriverAnalysis.topNegativeChannelDriver}
                onClick={() =>
                  monthDriverAnalysis.topNegativeChannelDriver
                    ? attachContext(
                        `Top negative driver: ${monthDriverAnalysis.topNegativeChannelDriver.label}`,
                        describeDriverDelta(
                          monthDriverAnalysis.topNegativeChannelDriver,
                          monthDriverAnalysis.previousLabel,
                        ),
                      )
                    : undefined
                }
                type="button"
              >
                Attach negative driver
              </button>
            </div>
          </div>

          <p className="comparison-copy">{monthDriverDetail}</p>

          {monthDriverAnalysis.status === 'no-previous-month' ? (
            <div className="empty-card">
              <strong>No driver read is available yet.</strong>
              <p>The current slice only has one month in view, so there is no prior month to compare against.</p>
            </div>
          ) : (
            <>
              {monthDriverAnalysis.status === 'thin-slice' ? (
                <div className="empty-card">
                  <strong>Driver read is directional, not robust.</strong>
                  <p>This filtered slice only has one clear moving part, so treat the driver summary as a narrow clue rather than a broad explanation.</p>
                </div>
              ) : null}

              <div className="driver-highlight-grid">
                <div className="driver-highlight-card is-positive">
                  <span>Leading positive driver</span>
                  <strong>{monthDriverAnalysis.topPositiveChannelDriver?.label ?? 'No positive driver in this slice'}</strong>
                  <p>
                    {monthDriverAnalysis.topPositiveChannelDriver
                      ? describeDriverDelta(
                          monthDriverAnalysis.topPositiveChannelDriver,
                          monthDriverAnalysis.previousLabel,
                        )
                      : 'No channel increased engagement versus the previous month in the current slice.'}
                  </p>
                </div>
                <div className="driver-highlight-card is-negative">
                  <span>Leading negative driver</span>
                  <strong>{monthDriverAnalysis.topNegativeChannelDriver?.label ?? 'No negative driver in this slice'}</strong>
                  <p>
                    {monthDriverAnalysis.topNegativeChannelDriver
                      ? describeDriverDelta(
                          monthDriverAnalysis.topNegativeChannelDriver,
                          monthDriverAnalysis.previousLabel,
                        )
                      : 'No channel lost engagement versus the previous month in the current slice.'}
                  </p>
                </div>
              </div>

              <div className="content-grid driver-grid">
                <article className="panel driver-list-panel">
                  <div className="panel-head">
                    <div>
                      <div className="panel-title">Channel drivers</div>
                      <div className="panel-subtitle">Who pushed the month up or down</div>
                    </div>
                  </div>

                  <div className="driver-list">
                    {monthDriverAnalysis.channelDrivers.map((driver) => (
                      <button
                        className={
                          outputsState.activeDriverSelection?.kind === 'channel' &&
                          outputsState.activeDriverSelection.key === driver.key
                            ? 'driver-row is-selected'
                            : 'driver-row'
                        }
                        key={`channel-${driver.key}`}
                        onClick={() => setActiveDriverSelection({ kind: 'channel', key: driver.key })}
                        type="button"
                      >
                        <div>
                          <strong>{driver.label}</strong>
                          <small>
                            {formatSignedCompactNumber(driver.totalEngagementDelta)} engagement vs{' '}
                            {monthDriverAnalysis.previousLabel ?? 'previous month'}
                          </small>
                        </div>
                        <div className="driver-row-metrics">
                          <span className={comparisonToneClass(driver.totalEngagementDelta)}>
                            {formatSignedCompactNumber(driver.totalEngagementDelta)} eng.
                          </span>
                          <small>{formatSignedCompactNumber(driver.postsDelta)} posts</small>
                        </div>
                      </button>
                    ))}
                  </div>
                </article>

                <article className="panel driver-list-panel">
                  <div className="panel-head">
                    <div>
                      <div className="panel-title">Pillar drivers</div>
                      <div className="panel-subtitle">Theme shifts when taxonomy coverage allows</div>
                    </div>
                  </div>

                  {monthDriverAnalysis.hasPillarDrivers ? (
                    <div className="driver-list">
                      {monthDriverAnalysis.pillarDrivers.map((driver) => (
                        <button
                          className={
                            outputsState.activeDriverSelection?.kind === 'pillar' &&
                            outputsState.activeDriverSelection.key === driver.key
                              ? 'driver-row is-selected'
                              : 'driver-row'
                          }
                          key={`pillar-${driver.key}`}
                          onClick={() => setActiveDriverSelection({ kind: 'pillar', key: driver.key })}
                          type="button"
                        >
                          <div>
                            <strong>{driver.label}</strong>
                            <small>
                              {formatSignedCompactNumber(driver.totalEngagementDelta)} engagement vs{' '}
                              {monthDriverAnalysis.previousLabel ?? 'previous month'}
                            </small>
                          </div>
                          <div className="driver-row-metrics">
                            <span className={comparisonToneClass(driver.totalEngagementDelta)}>
                              {formatSignedCompactNumber(driver.totalEngagementDelta)} eng.
                            </span>
                            <small>{formatSignedCompactNumber(driver.postsDelta)} posts</small>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="empty-card">
                      <strong>Pillar driver read is not available for this slice.</strong>
                      <p>There is not enough named pillar coverage across the two months to make a useful pillar-level comparison.</p>
                    </div>
                  )}
                </article>
              </div>
            </>
          )}
        </section>
      ) : null}

      <section className="panel evidence-panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">Driver evidence</div>
            <div className="panel-subtitle">Select a channel or pillar driver to see the posts behind the shift</div>
          </div>
          <div className="driver-actions">
            <button
              className="attach-chip"
              disabled={driverEvidence.status !== 'ready'}
              onClick={() =>
                driverEvidence.status === 'ready'
                  ? attachContext(
                      `${driverEvidence.selectedDriver?.label ?? 'Selected'} driver evidence`,
                      driverEvidenceSummary,
                    )
                  : undefined
              }
              type="button"
            >
              Attach evidence pack
            </button>
            <button
              className="attach-chip"
              disabled={driverEvidence.status !== 'ready' || driverEvidence.current.posts.length === 0}
              onClick={() =>
                driverEvidence.status === 'ready' && driverEvidence.current.posts.length > 0
                  ? attachContext(
                      `${driverEvidence.current.label ?? 'Current'} evidence posts`,
                      describeDriverEvidencePeriod(driverEvidence, 'current'),
                    )
                  : undefined
              }
              type="button"
            >
              Attach current evidence
            </button>
            <button
              className="attach-chip"
              disabled={driverEvidence.status !== 'ready' || driverEvidence.previous.posts.length === 0}
              onClick={() =>
                driverEvidence.status === 'ready' && driverEvidence.previous.posts.length > 0
                  ? attachContext(
                      `${driverEvidence.previous.label ?? 'Previous'} evidence posts`,
                      describeDriverEvidencePeriod(driverEvidence, 'previous'),
                    )
                  : undefined
              }
              type="button"
            >
              Attach previous evidence
            </button>
          </div>
        </div>

        {driverEvidence.status === 'no-comparison' ? (
          <div className="empty-card">
            <strong>Driver evidence needs a month comparison first.</strong>
            <p>
              Pick a month with a valid previous-month comparison in this slice, then choose a driver row to inspect the
              posts behind it.
            </p>
          </div>
        ) : driverEvidence.status === 'no-selection' ? (
          <div className="empty-card">
            <strong>Select a driver row to open the evidence drilldown.</strong>
            <p>
              Channel and pillar driver rows now work as drilldowns. Pick one to compare current-month posts against the
              previous month for that driver.
            </p>
          </div>
        ) : (
          <>
            <div className="evidence-summary-card">
              <div>
                <span className="evidence-kicker">
                  {driverEvidence.selection?.kind === 'pillar' ? 'Pillar driver' : 'Channel driver'}
                </span>
                <h3>{driverEvidence.selectedDriver?.label ?? 'Selected driver'}</h3>
                <p>{driverEvidenceSummary}</p>
              </div>
              <div className="evidence-summary-metrics">
                <div className="comparison-card">
                  <span>Engagement delta</span>
                  <strong>{formatSignedCompactNumber(driverEvidence.selectedDriver?.totalEngagementDelta ?? 0)}</strong>
                  <small className={comparisonToneClass(driverEvidence.selectedDriver?.totalEngagementDelta ?? 0)}>
                    vs {driverEvidence.previous.label ?? 'previous month'}
                  </small>
                </div>
                <div className="comparison-card">
                  <span>Post delta</span>
                  <strong>{formatSignedCompactNumber(driverEvidence.selectedDriver?.postsDelta ?? 0)}</strong>
                  <small className={comparisonToneClass(driverEvidence.selectedDriver?.postsDelta ?? 0)}>
                    current month vs prior
                  </small>
                </div>
              </div>
            </div>

            <div className="evidence-grid">
              <DriverEvidenceColumn
                attachContext={attachContext}
                comparePost={comparePost}
                contentDimensions={contentDimensions}
                evidence={driverEvidence}
                inspectPost={inspectPost}
                inspection={postInspection}
                period="current"
              />
              <DriverEvidenceColumn
                attachContext={attachContext}
                comparePost={comparePost}
                contentDimensions={contentDimensions}
                evidence={driverEvidence}
                inspectPost={inspectPost}
                inspection={postInspection}
                period="previous"
              />
            </div>
          </>
        )}
      </section>

      <section className="panel inspection-panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">Post inspection</div>
            <div className="panel-subtitle">Single-post detail first, with optional current-vs-previous evidence comparison</div>
          </div>
          <div className="driver-actions">
            <button
              className="attach-chip"
              disabled={!postInspection.inspected}
              onClick={() =>
                postInspection.inspected ? attachContext('Inspected post detail', inspectedPostDetail) : undefined
              }
              type="button"
            >
              Attach inspected post
            </button>
            <button
              className="attach-chip"
              disabled={!postInspection.comparison}
              onClick={() =>
                postInspection.comparison && comparedPostDetail
                  ? attachContext('Inspected post comparison', comparedPostDetail)
                  : undefined
              }
              type="button"
            >
              Attach compare pair
            </button>
            <button
              className="attach-chip"
              disabled={!postInspection.comparison || !comparedPostDetail}
              onClick={() =>
                postInspection.comparison && comparedPostDetail
                  ? attachContext('What changed between these posts?', comparedPostDetail)
                  : undefined
              }
              type="button"
            >
              Attach what changed
            </button>
            <button
              className="attach-chip"
              disabled={!postInspection.inspected && !postInspection.comparison}
              onClick={clearPostInspection}
              type="button"
            >
              Reset inspection
            </button>
          </div>
        </div>

        <PostInspectionPanel
          attachContext={attachContext}
          comparisonSnapshot={postComparisonSnapshot}
          contentDimensions={contentDimensions}
          inspection={postInspection}
          inspectedPostDetail={inspectedPostDetail}
        />
      </section>

      {!outputsState.classificationCoverage.hasTaggedPillars ? (
        <section className="panel status-panel status-warning">
          <div className="panel-head">
            <div>
              <div className="panel-title">Pillar coverage missing</div>
              <div className="panel-subtitle">Posts are loaded, but none are tagged to a named pillar yet</div>
            </div>
          </div>
          <p className="status-copy">
            The recent posts and channel slices are still usable, but pillar filtering will stay broad until taxonomy rules
            classify at least one post.
          </p>
        </section>
      ) : outputsState.classificationCoverage.unclassified > 0 ? (
        <section className="panel status-panel status-warning">
          <div className="panel-head">
            <div>
              <div className="panel-title">Classification gaps</div>
              <div className="panel-subtitle">
                {outputsState.classificationCoverage.unclassified} posts are still unclassified in the active workspace
              </div>
            </div>
          </div>
          <p className="status-copy">
            Pillar insights are grounded in real output files, but the unclassified share means some content mix reads are still
            incomplete.
          </p>
        </section>
      ) : null}

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Top post highlight</div>
              <div className="panel-subtitle">Highest-engagement post in the current outputs slice</div>
            </div>
            <div className="driver-actions">
              <button
                className="attach-chip"
                disabled={!outputsState.topPost}
                onClick={() =>
                  outputsState.topPost
                    ? attachContext(
                        'Attached post',
                        describePost(outputsState.topPost),
                      )
                    : undefined
                }
                type="button"
              >
                Attach post
              </button>
              <button
                className="attach-chip"
                disabled={!outputsState.topPost}
                onClick={() => (outputsState.topPost ? inspectPost('top-post', outputsState.topPost) : undefined)}
                type="button"
              >
                Inspect top post
              </button>
            </div>
          </div>

          {outputsState.topPost ? (
            <div className="top-post-highlight">
              <div className="top-post-header">
                <span className="sentiment-pill tone-positive">{labelForChannel(outputsState.topPost.channel)}</span>
                <strong>{outputsState.topPost.pillar ?? 'Unclassified'}</strong>
              </div>
              <h3>{trimSnippet(outputsState.topPost.description)}</h3>
              <p>{describePost(outputsState.topPost)}</p>
              <div className="top-post-metrics">
                <div>
                  <span>Published</span>
                  <strong>{formatShortDate(outputsState.topPost.publishedAt)}</strong>
                </div>
                <div>
                  <span>Engagement</span>
                  <strong>{formatCompactNumber(outputsState.topPost.totalEngagement)}</strong>
                </div>
                <div>
                  <span>Impressions</span>
                  <strong>{formatCompactNumber(outputsState.topPost.impressions)}</strong>
                </div>
                <div>
                  <span>Rate</span>
                  <strong>{formatRate(outputsState.topPost.engagementRate)}</strong>
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-card">
              <strong>No post matches the current filters.</strong>
              <p>{outputsState.emptyMessage ?? 'Clear one of the filters to bring posts back into view.'}</p>
            </div>
          )}
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Monthly trend summary</div>
              <div className="panel-subtitle">Recent grouped output based on the active filters</div>
            </div>
          </div>

          <div className="trend-list">
            {outputsState.monthlyTrends.map((trend) => (
              <button
                className={trend.month === outputsState.selectedMonth ? 'trend-row is-selected' : 'trend-row'}
                key={trend.month}
                onClick={() => {
                  setOutputMonth(trend.month);
                  setActiveDriverSelection(null);
                }}
                type="button"
              >
                <div>
                  <strong>{trend.label}</strong>
                  <small>
                    {trend.posts} posts - {formatCompactNumber(trend.totalEngagement)} engagements -{' '}
                    {formatCompactNumber(trend.impressions)} impressions
                  </small>
                </div>
                <div className="trend-side">
                  <span>{trend.topChannel ? labelForChannel(trend.topChannel) : 'No lead channel'}</span>
                  <small>
                    {trend.topPillar ?? 'No tagged pillar'}
                    {trend.comparison ? ` - ${formatTrendComparisonShort(trend)}` : ' - First month in view'}
                  </small>
                </div>
                <span className="trend-action">{trend.month === outputsState.selectedMonth ? 'Active' : 'Drill in'}</span>
              </button>
            ))}
          </div>
        </article>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">Recent posts</div>
            <div className="panel-subtitle">Real post-level output for the active workspace</div>
          </div>
        </div>

        {outputsState.recentPosts.length > 0 ? (
          <div className="table-list">
            {outputsState.recentPosts.map((post, index) => (
              <PostListCard
                className="recent-post-card"
                compareLabel={null}
                contentDimensions={contentDimensions}
                detailLabel={`Recent post ${index + 1}`}
                inspectLabel={`Inspect recent post ${trimSnippet(post.description)}`}
                isCompared={false}
                isInspected={postInspection.inspected?.post.sourceId === post.sourceId}
                key={`${post.channel}-${post.sourceId}-${index}`}
                onAttach={() => attachContext(`Post ${index + 1}`, describePost(post))}
                onCompare={undefined}
                onInspect={() => inspectPost('recent-posts', post)}
                post={post}
                rank={index + 1}
              />
            ))}
          </div>
        ) : (
          <div className="empty-card">
            <strong>No posts match the active filter combination.</strong>
            <p>{outputsState.emptyMessage ?? 'Switch the filters to widen the result set.'}</p>
          </div>
        )}
      </section>
    </>
  );
}

function DriverEvidenceColumn({
  evidence,
  period,
  attachContext,
  inspection,
  inspectPost,
  comparePost,
  contentDimensions,
}: {
  evidence: DriverEvidenceState;
  period: 'current' | 'previous';
  attachContext: (title: string, detail: string) => void;
  inspection: ResolvedPostInspection;
  inspectPost: (source: PostSelectionSource, post: WorkspacePost) => void;
  comparePost: (source: PostSelectionSource, post: WorkspacePost) => void;
  contentDimensions?: LocalWorkspaceContentDimensions;
}) {
  const evidencePeriod = evidence[period];
  const periodLabel = evidencePeriod.label ?? (period === 'current' ? 'Current month' : 'Previous month');
  const inspectionSource = period === 'current' ? 'driver-current' : 'driver-previous';

  return (
    <article className="panel evidence-period-panel">
      <div className="panel-head">
        <div>
          <div className="panel-title">{period === 'current' ? 'Current month' : 'Previous month'}</div>
          <div className="panel-subtitle">{periodLabel}</div>
        </div>
        <button
          className="attach-chip"
          disabled={evidencePeriod.posts.length === 0}
          onClick={() =>
            evidencePeriod.posts.length > 0
              ? attachContext(`${periodLabel} evidence posts`, describeDriverEvidencePeriod(evidence, period))
              : undefined
          }
          type="button"
        >
          Attach posts
        </button>
      </div>

      <div className="evidence-period-metrics">
        <div className="slice-summary-card">
          <span>Posts</span>
          <strong>{formatCompactNumber(evidencePeriod.posts.length)}</strong>
          <small>{evidence.selectedDriver?.label ?? 'Selected driver'} posts in {periodLabel}</small>
        </div>
        <div className="slice-summary-card">
          <span>Engagement</span>
          <strong>{formatCompactNumber(evidencePeriod.totalEngagement)}</strong>
          <small>Combined from supporting posts in this period</small>
        </div>
        <div className="slice-summary-card">
          <span>Impressions</span>
          <strong>{formatCompactNumber(evidencePeriod.impressions)}</strong>
          <small>Real local post-level reach signal for this driver</small>
        </div>
      </div>

      {evidencePeriod.topPost ? (
        <div className="evidence-top-post">
          <div className="top-post-header">
            <span className="sentiment-pill tone-positive">{labelForChannel(evidencePeriod.topPost.channel)}</span>
            <strong>{evidencePeriod.topPost.pillar ?? 'Unclassified'}</strong>
          </div>
          <h3>{trimSnippet(evidencePeriod.topPost.description)}</h3>
          <p>{describePost(evidencePeriod.topPost)}</p>
        </div>
      ) : (
        <div className="empty-card">
          <strong>No supporting posts were found in {periodLabel}.</strong>
          <p>This driver exists in the comparison, but that side of the period has no posts in the current local output.</p>
        </div>
      )}

      {evidencePeriod.posts.length > 0 ? (
        <div className="evidence-post-list">
          {evidencePeriod.posts.map((post, index) => (
            <PostListCard
              canCompare={canCompareEvidencePost(inspection, inspectionSource, post.sourceId)}
              className="recent-post-card evidence-post-card"
              compareLabel={`${period === 'current' ? 'Compare current evidence post' : 'Compare previous evidence post'} ${trimSnippet(post.description)}`}
              contentDimensions={contentDimensions}
              detailLabel={`${periodLabel} post ${index + 1}`}
              inspectLabel={`${period === 'current' ? 'Inspect current evidence post' : 'Inspect previous evidence post'} ${trimSnippet(post.description)}`}
              isCompared={inspection.comparison?.post.sourceId === post.sourceId}
              isInspected={inspection.inspected?.post.sourceId === post.sourceId}
              key={`${period}-${post.sourceId}-${index}`}
              onAttach={() => attachContext(`${periodLabel} post ${index + 1}`, describePost(post))}
              onCompare={() => comparePost(inspectionSource, post)}
              onInspect={() => inspectPost(inspectionSource, post)}
              post={post}
              rank={index + 1}
            />
          ))}
        </div>
      ) : null}
    </article>
  );
}

function canCompareEvidencePost(
  inspection: ResolvedPostInspection,
  source: Extract<PostSelectionSource, 'driver-current' | 'driver-previous'>,
  postId: string,
) {
  if (!inspection.inspected || inspection.inspected.post.sourceId === postId) {
    return false;
  }

  const inspectedPeriod = inspection.inspected.period;
  const candidatePeriod = periodForPostSelectionSource(source);

  return inspectedPeriod !== 'neutral' && candidatePeriod !== 'neutral' && inspectedPeriod !== candidatePeriod;
}

function buildComparisonSlotMessage(inspection: ResolvedPostInspection) {
  if (!inspection.inspected) {
    return 'Inspect one post first, then the comparison slot can be filled from evidence.';
  }

  if (inspection.inspected.period === 'current') {
    return 'Pick one previous-month evidence post from the driver evidence list to compare against the current inspected post.';
  }

  if (inspection.inspected.period === 'previous') {
    return 'Pick one current-month evidence post from the driver evidence list to compare against the previous inspected post.';
  }

  return 'Comparison is only available from current-vs-previous driver evidence. Inspect an evidence post to unlock the compare action.';
}

function describeDimensionOptionMeta(posts: number, totalEngagement: number) {
  return `${formatCompactNumber(posts)} posts · ${formatCompactNumber(totalEngagement)} eng.`;
}

function normaliseOutputPillar(pillar?: string | null) {
  const trimmed = pillar?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'Unclassified';
}

function describePillarOptionMeta(posts: number, classified: boolean) {
  return `${formatCompactNumber(posts)} posts · ${classified ? 'named taxonomy slice' : 'unclassified pillar bucket'}`;
}

function buildChannelComparisonDeskRows(
  posts: WorkspacePost[],
  outputsState: OutputsPageState,
  contentDimensions?: LocalWorkspaceContentDimensions,
) {
  const scopedPosts = buildScopedComparisonPosts(posts, outputsState, contentDimensions, 'channel');
  const grouped = new Map<
    string,
    {
      posts: number;
      totalEngagement: number;
      impressions: number;
      pillars: Map<string, number>;
    }
  >();

  for (const post of scopedPosts) {
    const current = grouped.get(post.channel) ?? {
      posts: 0,
      totalEngagement: 0,
      impressions: 0,
      pillars: new Map<string, number>(),
    };
    current.posts += 1;
    current.totalEngagement += post.totalEngagement;
    current.impressions += post.impressions;
    const pillar = normaliseOutputPillar(post.pillar);
    current.pillars.set(pillar, (current.pillars.get(pillar) ?? 0) + 1);
    grouped.set(post.channel, current);
  }

  return [...grouped.entries()]
    .map(([channel, value]) => {
      const averageEngagementPerPost = value.posts > 0 ? value.totalEngagement / value.posts : 0;
      const topPillar = [...value.pillars.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]?.[0];
      return {
        key: channel,
        label: labelForChannel(channel),
        posts: value.posts,
        totalEngagement: value.totalEngagement,
        detail: `${formatCompactNumber(averageEngagementPerPost)} avg/post · ${formatCompactNumber(value.impressions)} impr.`,
        secondaryMetric: `${topPillar ?? 'No tagged pillar'} lead`,
        comparisonNote: outputsState.selectedChannel === channel ? 'active slice' : undefined,
        badgeLabel: outputsState.selectedChannel === channel ? 'Active' : undefined,
        badgeClassName: outputsState.selectedChannel === channel ? 'comparison-state-badge is-active' : undefined,
        isActive: outputsState.selectedChannel === channel,
        attachTitle: `${labelForChannel(channel)} channel comparison`,
        attachDetail: `${labelForChannel(channel)} contributes ${value.posts} posts, ${formatCompactNumber(
          value.totalEngagement,
        )} engagements, and ${formatCompactNumber(value.impressions)} impressions in the current comparison frame. ${
          topPillar ? `${topPillar} is the leading pillar inside this channel.` : ''
        }`.trim(),
      } satisfies ComparisonDeskRow;
    })
    .sort((left, right) => right.totalEngagement - left.totalEngagement || right.posts - left.posts || left.label.localeCompare(right.label));
}

function buildCampaignComparisonDeskRows(
  posts: WorkspacePost[],
  outputsState: OutputsPageState,
  contentDimensions?: LocalWorkspaceContentDimensions,
) {
  const scopedPosts = buildScopedComparisonPosts(posts, outputsState, contentDimensions, 'campaign');
  const grouped = new Map<
    string,
    {
      posts: number;
      totalEngagement: number;
      source: ReturnType<typeof classifyContentAuditPost>['campaignSource'];
      leadingChannelTotals: Map<string, number>;
    }
  >();

  for (const post of scopedPosts) {
    const classification = classifyContentAuditPost(post, contentDimensions);
    const current = grouped.get(classification.campaign) ?? {
      posts: 0,
      totalEngagement: 0,
      source: classification.campaignSource,
      leadingChannelTotals: new Map<string, number>(),
    };
    current.posts += 1;
    current.totalEngagement += post.totalEngagement;
    current.source = combineContentAuditSource(current.source, classification.campaignSource);
    current.leadingChannelTotals.set(post.channel, (current.leadingChannelTotals.get(post.channel) ?? 0) + post.totalEngagement);
    grouped.set(classification.campaign, current);
  }

  return [...grouped.entries()]
    .map(([campaign, value]) => {
      const leadingChannel =
        [...value.leadingChannelTotals.entries()].sort(
          (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]),
        )[0]?.[0] ?? null;
      return {
        key: campaign,
        label: campaign,
        posts: value.posts,
        totalEngagement: value.totalEngagement,
        detail: `${formatCompactNumber(value.totalEngagement / Math.max(value.posts, 1))} avg/post · ${
          leadingChannel ? `${labelForChannel(leadingChannel)} lead` : 'No lead channel'
        }`,
        secondaryMetric: sourceLabelForContentAuditSource(value.source),
        badgeLabel: sourceLabelForContentAuditSource(value.source),
        badgeClassName: `audit-source-badge ${sourceClassForContentAuditSource(value.source)}`,
        comparisonNote: outputsState.selectedCampaign === campaign ? 'active slice' : undefined,
        isActive: outputsState.selectedCampaign === campaign,
        attachTitle: `${campaign} campaign comparison`,
        attachDetail: `${campaign} contributes ${value.posts} posts and ${formatCompactNumber(
          value.totalEngagement,
        )} engagements inside the current comparison frame. Its provenance is ${sourceLabelForContentAuditSource(
          value.source,
        ).toLowerCase()}${leadingChannel ? `, with ${labelForChannel(leadingChannel)} leading the response.` : '.'}`,
      } satisfies ComparisonDeskRow;
    })
    .sort((left, right) => right.totalEngagement - left.totalEngagement || right.posts - left.posts || left.label.localeCompare(right.label));
}

function buildLabelComparisonDeskRows(
  posts: WorkspacePost[],
  outputsState: OutputsPageState,
  contentDimensions?: LocalWorkspaceContentDimensions,
) {
  const scopedPosts = buildScopedComparisonPosts(posts, outputsState, contentDimensions, 'label');
  const grouped = new Map<
    string,
    {
      posts: number;
      totalEngagement: number;
      source: ReturnType<typeof classifyContentAuditPost>['labels'][number]['source'];
      campaigns: Map<string, number>;
    }
  >();

  for (const post of scopedPosts) {
    const classification = classifyContentAuditPost(post, contentDimensions);
    for (const label of classification.labels) {
      const current = grouped.get(label.label) ?? {
        posts: 0,
        totalEngagement: 0,
        source: label.source,
        campaigns: new Map<string, number>(),
      };
      current.posts += 1;
      current.totalEngagement += post.totalEngagement;
      current.source = combineContentAuditSource(current.source, label.source);
      current.campaigns.set(classification.campaign, (current.campaigns.get(classification.campaign) ?? 0) + post.totalEngagement);
      grouped.set(label.label, current);
    }
  }

  return [...grouped.entries()]
    .map(([label, value]) => {
      const topCampaign =
        [...value.campaigns.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]?.[0] ?? null;
      return {
        key: label,
        label,
        posts: value.posts,
        totalEngagement: value.totalEngagement,
        detail: `${formatCompactNumber(value.totalEngagement / Math.max(value.posts, 1))} avg/post · ${
          topCampaign ? `${topCampaign} lead` : 'No campaign lead'
        }`,
        secondaryMetric: sourceLabelForContentAuditSource(value.source),
        badgeLabel: sourceLabelForContentAuditSource(value.source),
        badgeClassName: `audit-source-badge ${sourceClassForContentAuditSource(value.source)}`,
        comparisonNote: outputsState.selectedLabel === label ? 'active slice' : undefined,
        isActive: outputsState.selectedLabel === label,
        attachTitle: `${label} label comparison`,
        attachDetail: `${label} shows up on ${value.posts} posts and ${formatCompactNumber(
          value.totalEngagement,
        )} engagements in the current comparison frame. It is currently coming from ${sourceLabelForContentAuditSource(
          value.source,
        ).toLowerCase()}${topCampaign ? `, most often alongside ${topCampaign}.` : '.'}`,
      } satisfies ComparisonDeskRow;
    })
    .sort((left, right) => right.totalEngagement - left.totalEngagement || right.posts - left.posts || left.label.localeCompare(right.label));
}

function buildMonthComparisonDeskRows(outputsState: OutputsPageState) {
  return outputsState.monthlyTrends.map((trend) => ({
    key: trend.month,
    label: trend.label,
    posts: trend.posts,
    totalEngagement: trend.totalEngagement,
    detail: `${formatCompactNumber(trend.impressions)} impr. · ${
      trend.topChannel ? `${labelForChannel(trend.topChannel)} lead` : 'No channel lead'
    }`,
    secondaryMetric: formatCompactNumber(trend.averageEngagementPerPost),
    comparisonNote: trend.comparison ? formatTrendComparisonShort(trend) : 'first month in view',
    comparisonClassName: trend.comparison ? comparisonToneClass(trend.comparison.totalEngagementDelta) : undefined,
    badgeLabel: outputsState.selectedMonth === trend.month ? 'Active' : undefined,
    badgeClassName: outputsState.selectedMonth === trend.month ? 'comparison-state-badge is-active' : undefined,
    isActive: outputsState.selectedMonth === trend.month,
    attachTitle: `${trend.label} month comparison`,
    attachDetail: describeTrend(trend),
  }));
}

function buildScopedComparisonPosts(
  posts: WorkspacePost[],
  outputsState: OutputsPageState,
  contentDimensions: LocalWorkspaceContentDimensions | undefined,
  skip: 'channel' | 'campaign' | 'label',
) {
  return posts.filter((post) => {
    if (skip !== 'channel' && outputsState.selectedChannel !== ALL_CHANNELS && post.channel !== outputsState.selectedChannel) {
      return false;
    }
    if (outputsState.selectedPillar !== ALL_PILLARS && normaliseOutputPillar(post.pillar) !== outputsState.selectedPillar) {
      return false;
    }
    if (skip !== 'campaign' && outputsState.selectedCampaign !== ALL_CAMPAIGNS && !postMatchesCampaign(post, outputsState.selectedCampaign, contentDimensions)) {
      return false;
    }
    if (skip !== 'label' && outputsState.selectedLabel !== ALL_LABELS && !postMatchesLabel(post, outputsState.selectedLabel, contentDimensions)) {
      return false;
    }
    if (outputsState.selectedMonth !== ALL_MONTHS && post.publishedAt.slice(0, 7) !== outputsState.selectedMonth) {
      return false;
    }
    return true;
  });
}

function buildPostComparisonSnapshot(
  inspection: ResolvedPostInspection,
  contentDimensions?: LocalWorkspaceContentDimensions,
) {
  if (!inspection.inspected || !inspection.comparison) {
    return [];
  }

  const inspected = inspection.inspected.post;
  const comparison = inspection.comparison.post;
  const inspectedClassification = classifyContentAuditPost(inspected, contentDimensions);
  const comparisonClassification = classifyContentAuditPost(comparison, contentDimensions);
  const rateDelta = inspected.engagementRate - comparison.engagementRate;

  return [
    {
      key: 'engagement-delta',
      label: 'Engagement delta',
      posts: 0,
      totalEngagement: 0,
      detail: `${formatCompactNumber(inspected.totalEngagement)} current vs ${formatCompactNumber(comparison.totalEngagement)} previous`,
      secondaryMetric: formatSignedCompactNumber(inspected.totalEngagement - comparison.totalEngagement),
      comparisonClassName: comparisonToneClass(inspected.totalEngagement - comparison.totalEngagement),
    },
    {
      key: 'impressions-delta',
      label: 'Impression delta',
      posts: 0,
      totalEngagement: 0,
      detail: `${formatCompactNumber(inspected.impressions)} current vs ${formatCompactNumber(comparison.impressions)} previous`,
      secondaryMetric: formatSignedCompactNumber(inspected.impressions - comparison.impressions),
      comparisonClassName: comparisonToneClass(inspected.impressions - comparison.impressions),
    },
    {
      key: 'rate-delta',
      label: 'Rate delta',
      posts: 0,
      totalEngagement: 0,
      detail: `${formatRate(inspected.engagementRate)} current vs ${formatRate(comparison.engagementRate)} previous`,
      secondaryMetric: formatSignedRatePointDelta(rateDelta),
      comparisonClassName: comparisonToneClass(rateDelta),
    },
    {
      key: 'campaign-shift',
      label: 'Campaign shift',
      posts: 0,
      totalEngagement: 0,
      detail: `${comparisonClassification.campaign} -> ${inspectedClassification.campaign}`,
      secondaryMetric:
        inspected.format === comparison.format ? `Stayed ${inspected.format}` : `${comparison.format} -> ${inspected.format}`,
      comparisonNote: `${formatShortDate(comparison.publishedAt)} -> ${formatShortDate(inspected.publishedAt)}`,
    },
  ];
}

function OutputsUnavailableState({
  workspace,
  outputsState,
}: {
  workspace: LocalWorkspaceRecord;
  outputsState: OutputsPageState;
}) {
  const workspaceFreshness = summarizeWorkspaceFreshness(workspace);
  const heading =
    outputsState.status === 'workspace-awaiting-generation'
      ? `${workspace.displayName} has not been generated yet.`
      : outputsState.status === 'missing-posts-file'
        ? `${workspace.displayName} is missing latest-posts.json.`
        : 'latest-posts.json is present but empty.';

  const copy =
    outputsState.status === 'workspace-awaiting-generation'
      ? 'The workspace config is available, but neither the summary nor post outputs were found. Run the launcher or outputs-only refresh to generate them, then reload the shell data.'
      : outputsState.status === 'missing-posts-file'
        ? 'The summary file exists, so overview data can still render, but the Outputs tab needs the post-level JSON file before it can show real rows.'
        : 'The post file loaded successfully, but it does not contain any post records yet.';

  return (
    <>
      <section className="hero-card">
        <div>
          <p className="eyebrow">Outputs waiting on local files</p>
          <h2>{heading}</h2>
          <p>{copy}</p>
        </div>

        <div className="command-list">
          <div className="command-row">
            <span>Workspace config</span>
            <code>{workspace.workspacePath}</code>
            <small>This workspace is already registered locally.</small>
          </div>
          <div className="command-row">
            <span>Summary file</span>
            <code>{workspace.outputPath}</code>
            <small>{workspace.summaryFile.detail}</small>
          </div>
          <div className="command-row">
            <span>Posts file</span>
            <code>{workspace.postsPath}</code>
            <small>{workspace.postsFile.detail}</small>
          </div>
          <div className="command-row">
            <span>Reload reminder</span>
            <code>Topbar &gt; Reload app data</code>
            <small>{reloadDetailForWorkspaceOperations()}</small>
          </div>
        </div>
      </section>

      <WorkspaceOperationsDesk
        eyebrow="Workspace recovery focus"
        outputsState={outputsState}
        subtitle="Use the same local recovery flow whether the missing piece is the summary, posts, or an optional sidecar rule file."
        title="Repair this workspace without leaving the current shell"
        workspace={workspace}
        workspaceFreshness={workspaceFreshness}
      />
    </>
  );
}

function ComparisonDeskColumn({
  title,
  subtitle,
  rows,
  emptyCopy,
  attachContext,
}: {
  title: string;
  subtitle: string;
  rows: ComparisonDeskRow[];
  emptyCopy: string;
  attachContext: (title: string, detail: string) => void;
}) {
  return (
    <article className="comparison-desk-card">
      <div className="comparison-desk-head">
        <div>
          <strong>{title}</strong>
          <small>{subtitle}</small>
        </div>
        <span>{rows.length}</span>
      </div>

      {rows.length > 0 ? (
        <div className="comparison-desk-list">
          {rows.slice(0, 5).map((row) => (
            <button
              aria-label={`Attach ${title.toLowerCase()} for ${row.label}`}
              className={`comparison-desk-row${row.isActive ? ' is-active' : ''}`}
              key={`${title}-${row.key}`}
              onClick={() => attachContext(row.attachTitle ?? row.label, row.attachDetail ?? row.detail)}
              type="button"
            >
              <div className="comparison-desk-main">
                <div className="comparison-desk-label-line">
                  <strong>{row.label}</strong>
                  {row.badgeLabel ? <span className={row.badgeClassName}>{row.badgeLabel}</span> : null}
                </div>
                <small>{row.detail}</small>
              </div>
              <div className="comparison-desk-metrics">
                <span>{formatCompactNumber(row.totalEngagement)} eng.</span>
                <strong>{formatCompactNumber(row.posts)} posts</strong>
                <small className={row.comparisonClassName}>{row.secondaryMetric}</small>
                {row.comparisonNote ? <small>{row.comparisonNote}</small> : null}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="empty-card comparison-desk-empty">
          <strong>Nothing to compare yet.</strong>
          <p>{emptyCopy}</p>
        </div>
      )}
    </article>
  );
}

function PostInspectionPanel({
  inspection,
  inspectedPostDetail,
  comparisonSnapshot,
  attachContext,
  contentDimensions,
}: {
  inspection: ResolvedPostInspection;
  inspectedPostDetail: string;
  comparisonSnapshot: ComparisonDeskRow[];
  attachContext: (title: string, detail: string) => void;
  contentDimensions?: LocalWorkspaceContentDimensions;
}) {
  if (!inspection.inspected) {
    return (
      <div className="empty-card">
        <strong>No post is being inspected yet.</strong>
        <p>Open any recent post, top post, or driver evidence post to load a full post detail view inside the shell.</p>
      </div>
    );
  }

  const inspected = inspection.inspected.post;
  const comparison = inspection.comparison?.post ?? null;
  const inspectedClassification = classifyContentAuditPost(inspected, contentDimensions);
  const comparisonClassification = comparison ? classifyContentAuditPost(comparison, contentDimensions) : null;

  return (
    <div className="inspection-grid">
      <article className="inspection-card">
        <div className="top-post-header">
          <span className="evidence-kicker">{inspection.inspected.sourceLabel}</span>
          <span className="sentiment-pill tone-positive">{labelForChannel(inspected.channel)}</span>
          <strong>{inspected.pillar ?? 'Unclassified'}</strong>
        </div>
        <h3>{trimSnippet(inspected.description)}</h3>
        <p>{inspected.description || 'Description is missing from the local output.'}</p>

        <div className="inspection-meta-grid">
          <MetadataValue label="Published" value={formatShortDate(inspected.publishedAt)} />
          <MetadataValue label="Format" value={inspected.format || 'Missing in local output'} />
          <MetadataValue label="Engagement" value={formatCompactNumber(inspected.totalEngagement)} />
          <MetadataValue label="Impressions" value={formatCompactNumber(inspected.impressions)} />
          <MetadataValue label="Rate" value={formatRate(inspected.engagementRate)} />
          <MetadataValue label="Campaign" value={`${inspectedClassification.campaign} (${sourceLabelForContentAuditSource(inspectedClassification.campaignSource)})`} />
          <MetadataValue label="Labels" value={inspectedClassification.labels.map((label) => label.label).join(', ')} />
          <MetadataValue label="Source file" value={inspected.sourceFile || 'Missing in local output'} />
          <MetadataValue label="Post link" value={inspected.postLink || 'Missing in local output'} />
        </div>

        <div className="inspection-actions">
          <button className="attach-chip" onClick={() => attachContext('Inspected post detail', inspectedPostDetail)} type="button">
            Attach detail
          </button>
        </div>
      </article>

      <article className="inspection-card inspection-compare-card">
        <div className="top-post-header">
          <span className="evidence-kicker">Optional comparison</span>
          <strong>{comparison ? inspection.comparison?.sourceLabel : 'Comparison slot empty'}</strong>
        </div>

        {comparison && inspection.comparisonSummary ? (
          <>
            <h3>{trimSnippet(comparison.description)}</h3>
            <p>{inspection.comparisonSummary}</p>
            {comparisonSnapshot.length > 0 ? (
              <div className="post-compare-snapshot">
                <div className="post-compare-head">
                  <strong>Post comparison snapshot</strong>
                  <small>Current evidence versus previous evidence, pulled from the active inspection pair.</small>
                </div>
                <div className="post-compare-grid">
                  {comparisonSnapshot.map((metric) => (
                    <div className="comparison-card post-compare-card" key={metric.key}>
                      <span>{metric.label}</span>
                      <strong>{metric.secondaryMetric}</strong>
                      <small className={metric.comparisonClassName}>{metric.detail}</small>
                      {metric.comparisonNote ? <small>{metric.comparisonNote}</small> : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="inspection-meta-grid">
              <MetadataValue label="Published" value={formatShortDate(comparison.publishedAt)} />
              <MetadataValue label="Format" value={comparison.format || 'Missing in local output'} />
              <MetadataValue label="Engagement" value={formatCompactNumber(comparison.totalEngagement)} />
              <MetadataValue label="Impressions" value={formatCompactNumber(comparison.impressions)} />
              <MetadataValue label="Campaign" value={`${comparisonClassification?.campaign ?? 'Missing'} (${sourceLabelForContentAuditSource(comparisonClassification?.campaignSource ?? 'unlabelled')})`} />
              <MetadataValue label="Labels" value={comparisonClassification?.labels.map((label) => label.label).join(', ') ?? 'Missing'} />
              <MetadataValue label="Source file" value={comparison.sourceFile || 'Missing in local output'} />
              <MetadataValue label="Post link" value={comparison.postLink || 'Missing in local output'} />
            </div>
            <div className="inspection-actions">
              <button
                className="attach-chip"
                onClick={() => attachContext('What changed between these posts?', inspection.comparisonSummary ?? '')}
                type="button"
              >
                Attach change brief
              </button>
            </div>
          </>
        ) : (
          <div className="empty-card">
            <strong>Comparison slot is empty.</strong>
            <p>{buildComparisonSlotMessage(inspection)}</p>
          </div>
        )}
      </article>
    </div>
  );
}

function MetadataValue({ label, value }: { label: string; value: string }) {
  const looksLikeLink = /^https?:\/\//i.test(value);

  return (
    <div className="inspection-meta-card">
      <span>{label}</span>
      {looksLikeLink ? (
        <a href={value} rel="noreferrer" target="_blank">
          {value}
        </a>
      ) : (
        <strong>{value}</strong>
      )}
    </div>
  );
}

function PostListCard({
  className,
  rank,
  post,
  contentDimensions,
  detailLabel,
  inspectLabel,
  compareLabel,
  isInspected,
  isCompared,
  canCompare = false,
  onAttach,
  onInspect,
  onCompare,
}: {
  className: string;
  rank: number;
  post: WorkspacePost;
  contentDimensions?: LocalWorkspaceContentDimensions;
  detailLabel: string;
  inspectLabel: string;
  compareLabel: string | null;
  isInspected: boolean;
  isCompared: boolean;
  canCompare?: boolean;
  onAttach: () => void;
  onInspect: () => void;
  onCompare?: () => void;
}) {
  const classification = classifyContentAuditPost(post, contentDimensions);
  const labelPreview = classification.labels.map((label) => label.label).join(', ');

  return (
    <article className={`${className}${isInspected ? ' is-inspected' : ''}${isCompared ? ' is-compared' : ''}`}>
      <div className="table-rank">{String(rank).padStart(2, '0')}</div>
      <div className="table-main">
        <strong>{trimSnippet(post.description)}</strong>
        <small>
          {labelForChannel(post.channel)} - {post.pillar ?? 'Unclassified'} - {formatShortDate(post.publishedAt)}
        </small>
        <small>
          {classification.campaign} / {labelPreview} / {sourceLabelForContentAuditSource(classification.campaignSource)}
        </small>
      </div>
      <div className="recent-post-meta">
        <span>{formatCompactNumber(post.totalEngagement)} eng.</span>
        <strong>{formatRate(post.engagementRate)}</strong>
      </div>
      <div className="post-row-actions">
        <button aria-label={`Attach ${detailLabel}`} className="attach-chip" onClick={onAttach} type="button">
          Attach
        </button>
        <button aria-label={inspectLabel} className="attach-chip" onClick={onInspect} type="button">
          {isInspected ? 'Inspecting' : 'Inspect'}
        </button>
        {compareLabel ? (
          <button
            aria-label={compareLabel}
            className="attach-chip"
            disabled={!canCompare || isCompared || !onCompare}
            onClick={onCompare}
            type="button"
          >
            {isCompared ? 'Compared' : 'Compare'}
          </button>
        ) : null}
      </div>
    </article>
  );
}

function WorkspacesPage({
  activeWorkspaceId,
  attachContext,
  onAddBrowserWorkspace,
  setActiveWorkspaceId,
  setActivePage,
  workspaceRegistry,
}: {
  activeWorkspaceId: string | null;
  attachContext: (title: string, detail: string) => void;
  onAddBrowserWorkspace: (workspace: LocalWorkspaceRecord) => void;
  setActiveWorkspaceId: (value: string) => void;
  setActivePage: (value: string) => void;
  workspaceRegistry: LocalWorkspaceRecord[];
}) {
  const [browserImportName, setBrowserImportName] = useState('Browser upload workspace');
  const [browserImportStatus, setBrowserImportStatus] = useState<string | null>(null);
  const activeWorkspace =
    workspaceRegistry.find((workspace) => workspace.id === activeWorkspaceId) ?? workspaceRegistry[0] ?? null;
  const activeFreshness = summarizeWorkspaceFreshness(activeWorkspace ?? undefined);
  const activeWorkspaceOutputsState = buildOutputsPageState(
    activeWorkspace ?? undefined,
    ALL_CHANNELS,
    ALL_PILLARS,
    ALL_CAMPAIGNS,
    ALL_LABELS,
    ALL_MONTHS,
    null,
  );
  const workspaceRecoveryBrief = activeWorkspace
    ? buildWorkspaceRecoveryBrief(activeWorkspace, activeFreshness, activeWorkspaceOutputsState)
    : null;
  const handleBrowserUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const selectedFiles = Array.from(input.files ?? []);

    if (selectedFiles.length === 0) {
      return;
    }

    setBrowserImportStatus(`Reading ${selectedFiles.length} upload${selectedFiles.length === 1 ? '' : 's'}...`);

    const files = await Promise.all(
      selectedFiles.map(async (file) => ({
        name: file.name,
        bytes: await readBrowserFileBytes(file),
      })),
    );
    const result = buildBrowserWorkspaceFromFiles({
      displayName: browserImportName.trim() || 'Browser upload workspace',
      files,
    });

    if (!result.success) {
      setBrowserImportStatus(result.normalise.userMessage);
      input.value = '';
      return;
    }

    onAddBrowserWorkspace(result.workspace);
    attachContext(
      'Browser workspace import',
      `${result.workspace.displayName} was created from ${result.normalise.files.length} browser upload${result.normalise.files.length === 1 ? '' : 's'} with ${result.workspace.posts?.length ?? 0} normalised rows.`,
    );
    setBrowserImportStatus(
      `${result.workspace.displayName} is ready from ${result.workspace.posts?.length ?? 0} normalised rows.`,
    );
    input.value = '';
  };

  return (
    <>
      <section className="hero-card">
        <div>
          <p className="eyebrow">Local workspace registry</p>
          <h2>Every brand stays in one reusable desktop workflow.</h2>
          <p>
            Workspaces are discovered from `brand-workspaces/*/workspace.json` and paired with local summary and post outputs
            from the matching `outputs/{'{brand}'}` folder.
          </p>
        </div>

        <div className="command-list">
          {startupChecklist.map((item) => (
            <div className="command-row" key={item.label}>
              <span>{item.label}</span>
              <code>{item.command}</code>
              <small>{item.note}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="browser-import-panel" aria-label="Browser upload workspace">
        <div>
          <p className="eyebrow">Browser alpha path</p>
          <h2>Create a workspace from uploads.</h2>
          <p>
            Normalise CSV exports in the browser, add the generated workspace to this shell, and keep the desktop file
            workflow intact for existing brands.
          </p>
        </div>
        <div className="browser-import-controls">
          <label>
            Workspace name
            <input
              onChange={(event) => setBrowserImportName(event.target.value)}
              type="text"
              value={browserImportName}
            />
          </label>
          <label className="file-upload-control">
            Upload CSV exports
            <input accept=".csv,.tsv,.txt" multiple onChange={handleBrowserUpload} type="file" />
          </label>
          {browserImportStatus ? <p className="browser-import-status">{browserImportStatus}</p> : null}
        </div>
      </section>

      <section className="workspace-grid">
        {workspaceRegistry.map((workspace) => {
          const freshness = summarizeWorkspaceFreshness(workspace);

          return (
            <article
              className={workspace.id === activeWorkspaceId ? 'workspace-card is-active' : 'workspace-card'}
              key={workspace.id}
            >
              <div className="workspace-card-head">
                <div>
                  <strong>{workspace.displayName}</strong>
                  <small>{freshness.cardDetail}</small>
                </div>
                <button
                  className="attach-chip"
                  onClick={() => {
                    setActiveWorkspaceId(workspace.id);
                    setActivePage('outputs');
                  }}
                  type="button"
                >
                  Open outputs
                </button>
              </div>

              <div className={`freshness-inline is-${freshness.tone}`}>
                <span>{freshness.label}</span>
                <small>{freshness.detail}</small>
              </div>

              <div className="workspace-card-meta">
                <div>
                  <span>Summary</span>
                  <strong>{formatOutputState(workspace.summaryFile.state)}</strong>
                  <small>{workspace.summaryFile.path}</small>
                </div>
                <div>
                  <span>Posts</span>
                  <strong>{formatOutputState(workspace.postsFile.state)}</strong>
                  <small>{workspace.postsFile.path}</small>
                </div>
                <div>
                  <span>Workspace</span>
                  <strong>{workspace.config.sources.length} sources</strong>
                  <small>{workspace.workspacePath}</small>
                </div>
                <div>
                  <span>Content dimensions</span>
                  <strong>{formatOutputState(workspace.contentDimensionsFile.state)}</strong>
                  <small>{workspace.contentDimensionsFile.path}</small>
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {activeWorkspace ? (
        <WorkspaceOperationsDesk
          attachContext={attachContext}
          eyebrow="Selected workspace operations"
          outputsState={activeWorkspaceOutputsState}
          recoveryBrief={workspaceRecoveryBrief}
          subtitle="Ground the next repair step in the exact summary, posts, and sidecar files the shell can currently see."
          title={`Active workspace operations for ${activeWorkspace.displayName}`}
          workspace={activeWorkspace}
          workspaceFreshness={activeFreshness}
        />
      ) : null}
    </>
  );
}

async function readBrowserFileBytes(file: File) {
  const fileWithModernReaders = file as File & {
    arrayBuffer?: () => Promise<ArrayBuffer>;
    text?: () => Promise<string>;
  };

  if (typeof fileWithModernReaders.arrayBuffer === 'function') {
    return fileWithModernReaders.arrayBuffer();
  }

  if (typeof fileWithModernReaders.text === 'function') {
    return new TextEncoder().encode(await fileWithModernReaders.text());
  }

  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read uploaded file.'));
    reader.onload = () => {
      const result = reader.result;

      if (typeof result === 'string') {
        resolve(new TextEncoder().encode(result));
        return;
      }

      resolve(new Uint8Array(result ?? new ArrayBuffer(0)));
    };
    reader.readAsArrayBuffer(file);
  });
}

function WorkspaceOperationsDesk({
  workspace,
  workspaceFreshness,
  outputsState,
  title,
  subtitle,
  eyebrow,
  recoveryBrief,
  attachContext,
}: {
  workspace: LocalWorkspaceRecord;
  workspaceFreshness: WorkspaceFreshness;
  outputsState: OutputsPageState;
  title: string;
  subtitle: string;
  eyebrow: string;
  recoveryBrief?: string | null;
  attachContext?: (title: string, detail: string) => void;
}) {
  const actions = buildWorkspaceOperationActions(workspace, workspaceFreshness);
  const diagnostics = buildWorkspaceFileDiagnostics(workspace);

  return (
    <section className="content-grid">
      <article className="panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">{title}</div>
            <div className="panel-subtitle">{subtitle}</div>
          </div>
          {attachContext && recoveryBrief ? (
            <button
              className="attach-chip"
              onClick={() => attachContext('Workspace recovery brief', recoveryBrief)}
              type="button"
            >
              Attach recovery brief
            </button>
          ) : null}
        </div>

        <div className="workspace-operations-summary">
          <p className="eyebrow">{eyebrow}</p>
          <strong>{workspaceFreshness.label}</strong>
          <p>{workspaceFreshness.detail}</p>
          <small>
            {outputsState.status === 'ready'
              ? `${outputsState.filteredPosts.length} posts are currently usable in the active Outputs slice.`
              : outputsState.emptyMessage ?? 'Outputs are still waiting on local files.'}
          </small>
        </div>

        <WorkspaceCommandList actions={actions} />
      </article>

      <article className="panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">File diagnostics</div>
            <div className="panel-subtitle">Required summary and post outputs plus the optional rule sidecar</div>
          </div>
        </div>

        <WorkspaceDiagnosticsList diagnostics={diagnostics} />
      </article>
    </section>
  );
}

function WorkspaceCommandList({ actions }: { actions: ReturnType<typeof buildWorkspaceOperationActions> }) {
  return (
    <div className="command-list">
      {actions.map((action) => (
        <div className={`command-row workspace-command-row is-${action.tone}`} key={action.key}>
          <span>{action.label}</span>
          <code>{action.command}</code>
          <small>{action.detail}</small>
        </div>
      ))}
    </div>
  );
}

function WorkspaceDiagnosticsList({ diagnostics }: { diagnostics: WorkspaceFileDiagnostic[] }) {
  return (
    <div className="command-list">
      {diagnostics.map((diagnostic) => (
        <div className={`command-row workspace-diagnostic-row is-${diagnostic.tone}`} key={diagnostic.key}>
          <div className="workspace-diagnostic-head">
            <span>{diagnostic.label}</span>
            <strong>{diagnostic.stateLabel}</strong>
          </div>
          <code>{diagnostic.path}</code>
          <small>{diagnostic.detail}</small>
          <small>{diagnostic.impact}</small>
          <small>{diagnostic.recovery}</small>
        </div>
      ))}
    </div>
  );
}

function WorkspaceFreshnessBanner({
  workspace,
  freshness,
}: {
  workspace: LocalWorkspaceRecord;
  freshness: WorkspaceFreshness;
}) {
  const isFresh = freshness.status === 'fresh';
  const actions = buildWorkspaceOperationActions(workspace, freshness);

  return (
    <section
      aria-label={`Active workspace freshness: ${freshness.label}`}
      className={`freshness-banner is-${freshness.tone}`}
    >
      <div>
        <p className="freshness-kicker">Active workspace readiness</p>
        <strong>{freshness.label}</strong>
        <p>{freshness.detail}</p>
      </div>

      <div className="freshness-command-stack">
        <div className="command-row">
          <span>{isFresh ? 'Loaded from' : 'Next local action'}</span>
          <code>{isFresh ? workspace.outputPath : '.\\Launch-MarketingDashboard.ps1'}</code>
          <small>{freshness.action}</small>
        </div>
        <div className="command-row">
          <span>{actions[1]?.label ?? 'Generate outputs only'}</span>
          <code>{actions[1]?.command ?? 'npm.cmd run workspace:all'}</code>
          <small>{actions[1]?.detail ?? 'Rebuilds latest-summary.json and latest-posts.json without reopening the app.'}</small>
        </div>
        {!isFresh ? (
          <div className="command-row">
            <span>After generating</span>
            <code>Topbar &gt; Reload app data</code>
            <small>{reloadDetailForWorkspaceOperations()}</small>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function AnalystGuidePage({
  workspace,
  dashboard,
  outputsState,
  postInspection,
  attachContext,
}: {
  workspace: LocalWorkspaceRecord | undefined;
  dashboard: DashboardSnapshot | null;
  outputsState: OutputsPageState;
  postInspection: ResolvedPostInspection;
  attachContext: (title: string, detail: string) => void;
}) {
  const latestTrend = outputsState.monthlyTrends[0];
  const trendAttachment = outputsState.activeMonthTrend ?? latestTrend ?? null;
  const driverAnalysis = outputsState.monthDriverAnalysis;
  const driverAttachmentDetail = driverAnalysis ? describeMonthDriverAnalysis(driverAnalysis) : null;
  const driverEvidence = outputsState.driverEvidence;
  const driverEvidenceDetail = describeDriverEvidence(driverEvidence);
  const inspectedPostDetail = buildPostDetailSummary(postInspection.inspected);
  const comparedPostDetail = postInspection.comparisonSummary;
  const selectedChannelSummary =
    workspace?.posts && outputsState.selectedChannel !== ALL_CHANNELS
      ? buildChannelSliceSummary(workspace.posts, outputsState.selectedChannel)
      : null;
  const selectedPillarSummary =
    workspace?.posts && outputsState.selectedPillar !== ALL_PILLARS
      ? buildPillarSliceSummary(
          outputsState.selectedChannel === ALL_CHANNELS
            ? workspace.posts
            : workspace.posts.filter((post) => post.channel === outputsState.selectedChannel),
          outputsState.selectedPillar,
        )
      : null;

  return (
    <>
      <section className="hero-card">
        <div>
          <p className="eyebrow">Analyst context</p>
          <h2>The analyst panel now follows the active workspace, its posts, and the current outputs filters.</h2>
          <p>
            Resetting the active workspace clears stale context, and any attached post, channel slice, pillar slice, trend
            summary, driver brief, or driver evidence pack becomes part of the next analyst reply.
          </p>
        </div>

        <div className="principle-grid">
          <article className="principle-card">
            <span>Summary context</span>
            <small>
              {workspace?.summary
                ? `${workspace.displayName} summary loaded across ${workspace.summary.posts.total} posts.`
                : 'Summary file not available for this workspace yet.'}
            </small>
          </article>
          <article className="principle-card">
            <span>Post context</span>
            <small>
              {outputsState.status === 'ready'
                ? `${outputsState.filteredPosts.length} posts are in the current analyst slice.`
                : outputsState.emptyMessage ?? 'Posts are not ready for analyst use yet.'}
            </small>
          </article>
          <article className="principle-card">
            <span>Current filters</span>
            <small>
              {outputsState.selectedChannel === ALL_CHANNELS ? 'All channels' : labelForChannel(outputsState.selectedChannel)}
              {' / '}
              {outputsState.selectedPillar === ALL_PILLARS ? 'All pillars' : outputsState.selectedPillar}
              {' / '}
              {outputsState.selectedCampaign === ALL_CAMPAIGNS ? 'All campaigns' : outputsState.selectedCampaign}
              {' / '}
              {outputsState.selectedLabel === ALL_LABELS ? 'All labels' : outputsState.selectedLabel}
              {' / '}
              {outputsState.selectedMonth === ALL_MONTHS
                ? 'All months'
                : outputsState.activeMonthTrend?.label ?? outputsState.selectedMonth}
            </small>
          </article>
        </div>
      </section>

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Quick attachments</div>
              <div className="panel-subtitle">Pin useful slices into the analyst chat before you ask a question</div>
            </div>
          </div>

          <div className="channel-read-list">
            <button
              className="channel-read-card"
              disabled={!dashboard}
              onClick={() =>
                dashboard ? attachContext('Workspace summary', dashboard.headline.summary) : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>Summary</span>
                <strong>{workspace?.displayName ?? 'No workspace'}</strong>
              </div>
              <p>{dashboard?.headline.summary ?? 'Summary output is missing for this workspace.'}</p>
              <small>Attach the overview-level story before asking for recommendations.</small>
            </button>

            <button
              className="channel-read-card"
              disabled={!postInspection.inspected}
              onClick={() =>
                postInspection.inspected
                  ? attachContext('Inspected post detail', inspectedPostDetail)
                  : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>Inspected post</span>
                <strong>{postInspection.inspected ? labelForChannel(postInspection.inspected.post.channel) : 'Inspect a post'}</strong>
              </div>
              <p>
                {postInspection.inspected
                  ? inspectedPostDetail
                  : 'Inspect a post from recent posts or driver evidence in Outputs, then attach that detail here.'}
              </p>
              <small>Best for metadata-grounded questions about one specific post.</small>
            </button>

            <button
              className="channel-read-card"
              disabled={!postInspection.comparison || !comparedPostDetail}
              onClick={() =>
                postInspection.comparison && comparedPostDetail
                  ? attachContext('Inspected post comparison', comparedPostDetail)
                  : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>Compare pair</span>
                <strong>{postInspection.comparison ? 'Current vs previous' : 'Build a pair'}</strong>
              </div>
              <p>
                {postInspection.comparison && comparedPostDetail
                  ? comparedPostDetail
                  : 'Inspect one evidence post first, then promote an opposite-period evidence post into comparison.'}
              </p>
              <small>Best for attaching a concrete post-to-post pair into the analyst.</small>
            </button>

            <button
              className="channel-read-card"
              disabled={!postInspection.comparison || !comparedPostDetail}
              onClick={() =>
                postInspection.comparison && comparedPostDetail
                  ? attachContext('What changed between these posts?', comparedPostDetail)
                  : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>What changed</span>
                <strong>{postInspection.comparison ? 'Comparison brief ready' : 'No compare pair yet'}</strong>
              </div>
              <p>
                {postInspection.comparison && comparedPostDetail
                  ? comparedPostDetail
                  : 'Once a current and previous evidence post are paired, this becomes an analyst-ready change brief.'}
              </p>
              <small>Use this for “what changed between these posts?” questions.</small>
            </button>

            <button
              className="channel-read-card"
              disabled={!selectedChannelSummary}
              onClick={() =>
                selectedChannelSummary
                  ? attachContext(
                      `${labelForChannel(selectedChannelSummary.channel)} channel slice`,
                      `${labelForChannel(selectedChannelSummary.channel)} has ${selectedChannelSummary.posts} posts and ${formatCompactNumber(
                        selectedChannelSummary.totalEngagement,
                      )} engagements in the active workspace.`,
                    )
                  : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>Channel slice</span>
                <strong>{selectedChannelSummary ? labelForChannel(selectedChannelSummary.channel) : 'Select a channel'}</strong>
              </div>
              <p>
                {selectedChannelSummary
                  ? `${selectedChannelSummary.posts} posts, ${formatCompactNumber(selectedChannelSummary.impressions)} impressions, ${formatCompactNumber(selectedChannelSummary.totalEngagement)} engagements.`
                  : 'Choose a channel on the Outputs page, then attach its slice here.'}
              </p>
              <small>Useful for channel-specific action planning.</small>
            </button>

            <button
              className="channel-read-card"
              disabled={!selectedPillarSummary}
              onClick={() =>
                selectedPillarSummary
                  ? attachContext(
                      `${selectedPillarSummary.pillar} pillar slice`,
                      `${selectedPillarSummary.pillar} has ${selectedPillarSummary.posts} posts and ${formatCompactNumber(
                        selectedPillarSummary.totalEngagement,
                      )} engagements in the current slice.`,
                    )
                  : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>Pillar slice</span>
                <strong>{selectedPillarSummary?.pillar ?? 'Select a pillar'}</strong>
              </div>
              <p>
                {selectedPillarSummary
                  ? `${selectedPillarSummary.posts} posts with ${selectedPillarSummary.topChannel ?? 'no single lead channel'} driving the strongest response.`
                  : 'Choose a pillar on the Outputs page to attach a focused theme slice.'}
              </p>
              <small>Helpful for taxonomy-led readouts and creative planning.</small>
            </button>

            <button
              className="channel-read-card"
              disabled={!driverAttachmentDetail}
              onClick={() =>
                driverAttachmentDetail
                  ? attachContext(
                      `${driverAnalysis?.currentLabel ?? 'Current'} driver brief`,
                      driverAttachmentDetail,
                    )
                  : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>Driver brief</span>
                <strong>{driverAnalysis?.currentLabel ?? 'Unavailable'}</strong>
              </div>
              <p>
                {driverAttachmentDetail
                  ? driverAttachmentDetail
                  : 'Open the Outputs view with a month comparison to attach a month-driver read.'}
              </p>
              <small>Best for questions about what actually caused a month to rise or fall.</small>
            </button>

            <button
              className="channel-read-card"
              disabled={driverEvidence.status !== 'ready'}
              onClick={() =>
                driverEvidence.status === 'ready'
                  ? attachContext(
                      `${driverEvidence.selectedDriver?.label ?? 'Selected'} driver evidence`,
                      driverEvidenceDetail,
                    )
                  : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>Evidence pack</span>
                <strong>{driverEvidence.selectedDriver?.label ?? 'Select a driver'}</strong>
              </div>
              <p>
                {driverEvidence.status === 'ready'
                  ? driverEvidenceDetail
                  : 'Pick a channel or pillar driver in Outputs to attach the evidence-backed post comparison.'}
              </p>
              <small>Best for asking which posts caused the increase or what dropped off.</small>
            </button>

            <button
              className="channel-read-card"
              disabled={driverEvidence.status !== 'ready' || driverEvidence.current.posts.length === 0}
              onClick={() =>
                driverEvidence.status === 'ready' && driverEvidence.current.posts.length > 0
                  ? attachContext(
                      `${driverEvidence.current.label ?? 'Current'} evidence posts`,
                      describeDriverEvidencePeriod(driverEvidence, 'current'),
                    )
                  : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>Current evidence</span>
                <strong>{driverEvidence.current.label ?? 'Unavailable'}</strong>
              </div>
              <p>
                {driverEvidence.status === 'ready'
                  ? driverEvidence.current.posts.length > 0
                    ? `${driverEvidence.current.posts.length} supporting posts with ${formatCompactNumber(driverEvidence.current.totalEngagement)} engagements.`
                    : 'This selected driver has no current-month posts in the local output.'
                  : 'Choose a driver drilldown first to attach the current-month supporting posts.'}
              </p>
              <small>Useful for “which posts caused the increase?” questions.</small>
            </button>

            <button
              className="channel-read-card"
              disabled={driverEvidence.status !== 'ready' || driverEvidence.previous.posts.length === 0}
              onClick={() =>
                driverEvidence.status === 'ready' && driverEvidence.previous.posts.length > 0
                  ? attachContext(
                      `${driverEvidence.previous.label ?? 'Previous'} evidence posts`,
                      describeDriverEvidencePeriod(driverEvidence, 'previous'),
                    )
                  : undefined
              }
              type="button"
            >
              <div className="channel-read-head">
                <span>Previous evidence</span>
                <strong>{driverEvidence.previous.label ?? 'Unavailable'}</strong>
              </div>
              <p>
                {driverEvidence.status === 'ready'
                  ? driverEvidence.previous.posts.length > 0
                    ? `${driverEvidence.previous.posts.length} supporting posts with ${formatCompactNumber(driverEvidence.previous.totalEngagement)} engagements.`
                    : 'This selected driver has no previous-month posts in the local output.'
                  : 'Choose a driver drilldown first to attach the previous-month comparison posts.'}
              </p>
              <small>Useful for “what content dropped off?” questions.</small>
            </button>
          </div>
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Trend attachment</div>
              <div className="panel-subtitle">Monthly summaries and month-over-month shifts can be passed into the chat</div>
            </div>
          </div>

          {trendAttachment ? (
            <button
              className="trend-feature"
              onClick={() => attachContext(`${trendAttachment.label} trend summary`, describeTrend(trendAttachment))}
              type="button"
            >
              <span>{trendAttachment.label}</span>
              <strong>{formatCompactNumber(trendAttachment.totalEngagement)} engagements</strong>
              <p>{describeTrend(trendAttachment)}</p>
            </button>
          ) : (
            <div className="empty-card">
              <strong>No monthly trend summary is available yet.</strong>
              <p>Open the Outputs view once post-level files are ready and attach the trend there.</p>
            </div>
          )}
        </article>
      </section>
    </>
  );
}

function DemosPage({
  workspace,
  dashboard,
  outputsState,
}: {
  workspace: LocalWorkspaceRecord | undefined;
  dashboard: DashboardSnapshot | null;
  outputsState: OutputsPageState;
}) {
  const workspaceName = workspace?.displayName ?? 'Demo workspace';
  const postsInScope = outputsState.status === 'ready' ? outputsState.filteredPosts : workspace?.posts ?? [];
  const totalEngagement = postsInScope.reduce((sum, post) => sum + post.totalEngagement, 0);
  const totalImpressions = postsInScope.reduce((sum, post) => sum + post.impressions, 0);
  const topPost = outputsState.topPost ?? postsInScope[0] ?? null;
  const leadChannel = dashboard?.channelCards[0] ?? null;
  const latestTrend = outputsState.monthlyTrends[0] ?? null;
  const previousTrend = outputsState.monthlyTrends[1] ?? null;
  const dateWindow = formatDateWindow(
    workspace?.summary?.dateRange.from ?? null,
    workspace?.summary?.dateRange.to ?? null,
  );
  const leadChannelLabel = leadChannel?.title ?? (topPost ? labelForChannel(topPost.channel) : 'Lead channel');
  const leadPillar = topPost?.pillar ?? latestTrend?.topPillar ?? 'Top theme';
  const topPostSnippet = topPost ? trimSnippet(topPost.description) : 'Generate latest-posts.json to populate the live example.';
  const demoKpis = [
    {
      label: 'Posts',
      value: formatCompactNumber(postsInScope.length),
      detail: outputsState.status === 'ready' ? 'From current slice' : 'Waiting on posts',
    },
    {
      label: 'Engagement',
      value: formatCompactNumber(totalEngagement),
      detail: topPost ? `${formatCompactNumber(topPost.totalEngagement)} on top post` : 'No post leader yet',
    },
    {
      label: 'Impressions',
      value: formatCompactNumber(totalImpressions),
      detail: totalImpressions > 0 ? `${formatRate(totalEngagement / Math.max(totalImpressions, 1))} engagement rate` : 'No reach data yet',
    },
    {
      label: 'Window',
      value: latestTrend?.label ?? 'Awaiting data',
      detail: previousTrend ? `Previous: ${previousTrend.label}` : dateWindow,
    },
  ];
  const workflowRows = [
    {
      before: 'Exports live across downloads and hand-built spreadsheets.',
      after: `Workspace file points ${workspaceName} at stable local source paths.`,
    },
    {
      before: 'Weekly readouts require manual screenshots and copied metrics.',
      after: 'latest-summary.json and latest-posts.json feed the dashboard directly.',
    },
    {
      before: 'Top-post evidence is easy to lose between reports.',
      after: topPost ? `"${topPostSnippet}" stays attached to the analyst flow.` : 'Post evidence appears as soon as local outputs are generated.',
    },
  ];
  const pricingRows = [
    {
      name: 'Quick demo',
      price: '$750',
      detail: 'One workspace, one landing-page proof, and a client-ready quote.',
      emphasis: 'Best for first call',
    },
    {
      name: 'Report sprint',
      price: '$1.8k',
      detail: 'Generated dashboard, WhatsApp handoff, and before/after workflow.',
      emphasis: 'Most likely fit',
    },
    {
      name: 'Local desk',
      price: '$3.2k',
      detail: 'Repeatable onboarding flow, saved briefs, and monthly evidence pack.',
      emphasis: 'For retained work',
    },
  ];
  const onboardingRows = [
    {
      label: 'Create workspace',
      command: '.\\New-BrandWorkspace.ps1 <brand-id> "<Display Name>"',
      detail: 'Start only when a new brand or project arrives.',
    },
    {
      label: 'Generate outputs',
      command: 'npm.cmd run workspace:all',
      detail: 'Build fresh summary and post files from local exports.',
    },
    {
      label: 'Open dashboard',
      command: '.\\Launch-MarketingDashboard.ps1',
      detail: 'Refresh local files and launch the desktop shell.',
    },
    {
      label: 'Reuse demo kit',
      command: 'Demos view',
      detail: 'Use the same proof surfaces after every workspace refresh.',
    },
  ];

  return (
    <>
      <section className="hero-card demo-kit-hero">
        <div>
          <p className="eyebrow">Lightweight demo kit</p>
          <h2>{workspaceName} now has seven ready-to-show demo surfaces.</h2>
          <p>
            Each example stays inside the dashboard-with-chat shell and uses the active workspace where local outputs are
            available, so the demo feels like a real client walkthrough instead of a placeholder deck.
          </p>
        </div>

        <div className="demo-kit-index">
          {['WhatsApp mock-up', 'Landing page', 'Quote output', 'Before/after', 'Pricing', 'Dashboard', 'Onboarding'].map(
            (item, index) => (
              <div className="demo-index-item" key={item}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <strong>{item}</strong>
              </div>
            ),
          )}
        </div>
      </section>

      <section className="demo-kit-grid" aria-label="Lightweight demo examples">
        <article className="panel demo-card demo-card-whatsapp">
          <div className="panel-head">
            <div>
              <div className="panel-title">WhatsApp conversation mock-up</div>
              <div className="panel-subtitle">Fast client handoff from the current workspace read</div>
            </div>
          </div>

          <div className="whatsapp-frame" aria-label="WhatsApp conversation mock-up">
            <div className="whatsapp-header">
              <div className="whatsapp-avatar">{workspaceInitials(workspaceName)}</div>
              <div>
                <strong>{workspaceName}</strong>
                <small>Marketing check-in</small>
              </div>
            </div>
            <div className="whatsapp-thread">
              <div className="whatsapp-bubble is-client">Can you send the quick read before the call?</div>
              <div className="whatsapp-bubble is-us">
                Yes. {leadChannelLabel} is the lead signal, with {formatCompactNumber(totalEngagement)} engagements
                across {formatCompactNumber(postsInScope.length)} posts in the current local slice.
              </div>
              <div className="whatsapp-bubble is-us">
                The strongest example is "{topPostSnippet}"{topPost ? ` from ${formatShortDate(topPost.publishedAt)}.` : '.'}
              </div>
              <div className="whatsapp-bubble is-client">Perfect. Send the quote and the before/after workflow too.</div>
            </div>
          </div>
        </article>

        <article className="panel demo-card demo-card-landing">
          <div className="panel-head">
            <div>
              <div className="panel-title">Landing page</div>
              <div className="panel-subtitle">A compact first-viewport pitch for the local reporting product</div>
            </div>
          </div>

          <div className="landing-demo">
            <nav className="landing-demo-nav" aria-label="Landing page demo navigation">
              <strong>Local Marketing Desk</strong>
              <span>Dashboard</span>
              <span>Evidence</span>
              <button type="button">Book demo</button>
            </nav>
            <div className="landing-demo-body">
              <div>
                <h3>Turn local social exports into a board-ready marketing read.</h3>
                <p>
                  For {workspaceName}, the live demo can show {formatCompactNumber(postsInScope.length)} posts,
                  {formatCompactNumber(totalEngagement)} engagements, and a reusable analyst handoff in one desktop flow.
                </p>
                <div className="landing-demo-actions">
                  <button type="button">View dashboard</button>
                  <span>{dateWindow}</span>
                </div>
              </div>
              <div className="landing-product-shot" aria-label="Dashboard product preview">
                {demoKpis.slice(0, 3).map((metric) => (
                  <div key={metric.label}>
                    <span>{metric.label}</span>
                    <strong>{metric.value}</strong>
                  </div>
                ))}
                <div className="landing-chart-bars">
                  {(outputsState.monthlyTrends.length > 0 ? outputsState.monthlyTrends.slice(0, 4) : [null, null, null]).map(
                    (trend, index) => (
                      <i
                        key={trend?.month ?? `empty-${index}`}
                        style={{
                          height: `${trend ? Math.max(22, Math.min(90, trend.totalEngagement / Math.max(totalEngagement, 1) * 120)) : 28}px`,
                        }}
                      />
                    ),
                  )}
                </div>
              </div>
            </div>
          </div>
        </article>

        <article className="panel demo-card">
          <div className="panel-head">
            <div>
              <div className="panel-title">Quote output example</div>
              <div className="panel-subtitle">A short proposal block generated from the workspace story</div>
            </div>
          </div>

          <div className="quote-demo">
            <div className="quote-demo-meta">
              <span>Draft quote</span>
              <strong>{workspaceName} reporting sprint</strong>
            </div>
            <p>
              Build a lightweight local reporting demo for {workspaceName}, including a dashboard snapshot, WhatsApp-ready
              handoff copy, and a before/after workflow around {leadPillar}. The first pass uses the current local output
              window: {dateWindow}.
            </p>
            <div className="quote-demo-total">
              <span>Example total</span>
              <strong>$1.8k</strong>
            </div>
          </div>
        </article>

        <article className="panel demo-card">
          <div className="panel-head">
            <div>
              <div className="panel-title">Before/after workflow</div>
              <div className="panel-subtitle">How the local-first flow changes the reporting routine</div>
            </div>
          </div>

          <div className="before-after-list">
            {workflowRows.map((row) => (
              <div className="before-after-row" key={row.before}>
                <div>
                  <span>Before</span>
                  <p>{row.before}</p>
                </div>
                <div>
                  <span>After</span>
                  <p>{row.after}</p>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="panel demo-card demo-card-pricing">
          <div className="panel-head">
            <div>
              <div className="panel-title">Pricing screen</div>
              <div className="panel-subtitle">Simple example tiers for a demo packaging conversation</div>
            </div>
          </div>

          <div className="pricing-demo-grid">
            {pricingRows.map((row) => (
              <div className="pricing-demo-card" key={row.name}>
                <span>{row.emphasis}</span>
                <strong>{row.name}</strong>
                <b>{row.price}</b>
                <p>{row.detail}</p>
              </div>
            ))}
          </div>
        </article>

        <article className="panel demo-card demo-card-dashboard">
          <div className="panel-head">
            <div>
              <div className="panel-title">Simple dashboard</div>
              <div className="panel-subtitle">A smaller snapshot for quick pitch calls</div>
            </div>
          </div>

          <div className="simple-dashboard-demo">
            {demoKpis.map((metric) => (
              <div className="simple-dashboard-kpi" key={metric.label}>
                <span>{metric.label}</span>
                <strong>{metric.value}</strong>
                <small>{metric.detail}</small>
              </div>
            ))}
            <div className="simple-dashboard-feature">
              <span>Lead evidence</span>
              <strong>{leadChannelLabel}</strong>
              <p>{topPostSnippet}</p>
            </div>
          </div>
        </article>

        <article className="panel demo-card demo-card-onboarding">
          <div className="panel-head">
            <div>
              <div className="panel-title">Onboarding flow</div>
              <div className="panel-subtitle">A lightweight path from new brand to reusable demos</div>
            </div>
          </div>

          <div className="onboarding-demo-list">
            {onboardingRows.map((row, index) => (
              <div className="onboarding-demo-row" key={row.label}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <strong>{row.label}</strong>
                  <code>{row.command}</code>
                  <small>{row.detail}</small>
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>
    </>
  );
}

function SettingsPage({
  workspace,
  attachContext,
}: {
  workspace: LocalWorkspaceRecord | undefined;
  attachContext: (title: string, detail: string) => void;
}) {
  const contentDimensions = workspace?.contentDimensionsFile.payload;
  const contentAuditLens = workspace ? buildContentAuditLensState(workspace.posts ?? [], contentDimensions) : null;
  const contentAuditRulebook = buildContentAuditRulebook(contentDimensions);
  const sidecarStatusLabel = labelForContentDimensionsState(workspace);
  const sidecarStatusDetail = describeContentDimensionsState(workspace, contentAuditRulebook);
  const campaignRuleExamples = contentAuditRulebook.campaignRules.slice(0, 4);
  const labelRuleExamples = contentAuditRulebook.labelRules.slice(0, 4);
  const workspaceRuleExamples = [...campaignRuleExamples, ...labelRuleExamples].filter(
    (rule) => rule.source === 'workspace-rule',
  );
  const ruleDeskDetail =
    workspace && contentAuditLens
      ? describeContentDimensionsDesk(workspace, contentAuditLens, contentAuditRulebook)
      : null;
  const [apiKeySettings, setApiKeySettings] = useState<ApiKeySettings>(() => loadApiKeySettings());
  const [apiKeyStatus, setApiKeyStatus] = useState(() => summarizeApiKeySettings(loadApiKeySettings()));

  function updateApiKeySetting(key: keyof ApiKeySettings, value: string) {
    setApiKeySettings((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function saveApiKeySettings() {
    persistApiKeySettings(apiKeySettings);
    setApiKeySettings(loadApiKeySettings());
    setApiKeyStatus(`${summarizeApiKeySettings(apiKeySettings)} Secrets stay in this browser only.`);
  }

  function resetApiKeySettings() {
    clearApiKeySettings();
    setApiKeySettings(emptyApiKeySettings);
    setApiKeyStatus('Local provider keys cleared from this browser.');
  }

  return (
    <>
      <section className="hero-card">
        <div>
          <p className="eyebrow">Desktop workflow</p>
          <h2>Keep launch simple, onboarding lightweight, and output generation local.</h2>
          <p>
            The startup path stays launcher-first. Everyday use refreshes every existing workspace before the UI opens, while
            onboarding is still a one-time brand setup when a new project lands.
          </p>
        </div>

        <div className="command-list">
          {startupChecklist.map((item) => (
            <div className="command-row" key={item.label}>
              <span>{item.label}</span>
              <code>{item.command}</code>
              <small>{item.note}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="content-grid settings-config-grid">
        <article className="panel api-key-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">API key configuration</div>
              <div className="panel-subtitle">Local-only provider keys for open-source forks and future analyst plumbing</div>
            </div>
          </div>

          <div className="api-key-warning" role="note">
            <strong>Keys are not written to the repository.</strong>
            <span>
              This form saves secrets in this browser's local storage. Use environment variables or your host's secret store
              when you deploy a fork.
            </span>
          </div>

          <div className="api-key-grid">
            {apiKeyProviders.map((provider) => (
              <label className="api-key-field" key={provider.id}>
                <span>{provider.label}</span>
                <input
                  autoComplete="off"
                  onChange={(event) => updateApiKeySetting(provider.id, event.target.value)}
                  placeholder={provider.placeholder}
                  type="password"
                  value={apiKeySettings[provider.id]}
                />
                <small>
                  {provider.help} Current: {maskSecret(apiKeySettings[provider.id])}
                </small>
              </label>
            ))}
          </div>

          <div className="api-key-grid api-key-grid-secondary">
            <label className="api-key-field">
              <span>Custom API base URL</span>
              <input
                onChange={(event) => updateApiKeySetting('baseUrl', event.target.value)}
                placeholder="https://api.openai.com/v1"
                type="url"
                value={apiKeySettings.baseUrl}
              />
              <small>Optional endpoint override for local forks or proxy gateways.</small>
            </label>
            <label className="api-key-field">
              <span>Preferred model</span>
              <input
                onChange={(event) => updateApiKeySetting('preferredModel', event.target.value)}
                placeholder="gpt-4.1-mini"
                type="text"
                value={apiKeySettings.preferredModel}
              />
              <small>Stored as a preference only. The current analyst panel remains deterministic until API plumbing lands.</small>
            </label>
          </div>

          <div className="api-key-actions">
            <button className="primary-action" onClick={saveApiKeySettings} type="button">
              Save API key settings
            </button>
            <button className="ghost-action" onClick={resetApiKeySettings} type="button">
              Clear local keys
            </button>
            <span>{apiKeyStatus}</span>
          </div>
        </article>

        <article className="panel open-source-panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Open-source operating mode</div>
              <div className="panel-subtitle">What contributors should expect before adding provider calls</div>
            </div>
          </div>

          <div className="insight-stack">
            <div className="insight-card">
              <span>Secret boundary</span>
              <strong>Local storage for browser use, `.env.local` for local server experiments.</strong>
              <p>Example files can document variables, but real keys must stay out of git history.</p>
            </div>
            <div className="insight-card">
              <span>Current analyst</span>
              <strong>Deterministic and file-backed.</strong>
              <p>Saving keys does not send data anywhere yet; it only prepares the configuration surface.</p>
            </div>
            <div className="insight-card">
              <span>Contributor path</span>
              <strong>Wire provider calls behind a narrow adapter.</strong>
              <p>Keep dashboard parsing local and make model usage explicit, optional, and easy to disable.</p>
            </div>
          </div>
        </article>
      </section>

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Workspace principles</div>
              <div className="panel-subtitle">Guardrails for the local-first setup</div>
            </div>
          </div>

          <div className="insight-stack">
            {workspacePrinciples.map((principle) => (
              <div className="insight-card" key={principle.title}>
                <span>{principle.title}</span>
                <strong>{principle.detail}</strong>
                <p>{workspace?.displayName ? `${workspace.displayName} follows the same local shell and output flow.` : 'Applies to every workspace in the registry.'}</p>
              </div>
            ))}
          </div>
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Active output paths</div>
              <div className="panel-subtitle">Current workspace file targets</div>
            </div>
          </div>

          <div className="command-list">
            <div className="command-row">
              <span>Workspace config</span>
              <code>{workspace?.workspacePath ?? './brand-workspaces'}</code>
              <small>Local workspace metadata lives here.</small>
            </div>
            <div className="command-row">
              <span>Summary output</span>
              <code>{workspace?.outputPath ?? './outputs/<brand>/latest-summary.json'}</code>
              <small>{workspace?.summaryFile.detail ?? 'This file powers the overview dashboard.'}</small>
            </div>
            <div className="command-row">
              <span>Posts output</span>
              <code>{workspace?.postsPath ?? './outputs/<brand>/latest-posts.json'}</code>
              <small>{workspace?.postsFile.detail ?? 'This file powers the Outputs page and analyst slices.'}</small>
            </div>
            <div className="command-row">
              <span>Content dimensions</span>
              <code>{workspace?.contentDimensionsFile.path ?? './brand-workspaces/<brand>/content-dimensions.json'}</code>
              <small>
                {workspace?.contentDimensionsFile.detail ??
                  'Optional sidecar rules let each workspace adapt campaign and label discovery without changing app defaults.'}
              </small>
            </div>
          </div>
        </article>
      </section>

      <section className="content-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Content dimension rule desk</div>
              <div className="panel-subtitle">A local read on sidecar discovery, fallback behavior, and effective rule coverage</div>
            </div>
            <button
              className="attach-chip"
              disabled={!ruleDeskDetail}
              onClick={() => (ruleDeskDetail ? attachContext('Content dimension rule desk', ruleDeskDetail) : undefined)}
              type="button"
            >
              Attach rule desk
            </button>
          </div>

          <div className="slice-summary-grid">
            <div className="slice-summary-card">
              <span>Sidecar state</span>
              <strong>{sidecarStatusLabel}</strong>
              <small>{workspace?.contentDimensionsFile.detail ?? 'No workspace is selected yet.'}</small>
            </div>
            <div className="slice-summary-card">
              <span>Workspace campaign rules</span>
              <strong>{formatCompactNumber(contentAuditRulebook.workspaceCampaignRules)}</strong>
              <small>{formatCompactNumber(contentAuditRulebook.campaignRules.length)} total campaign patterns in effect</small>
            </div>
            <div className="slice-summary-card">
              <span>Workspace label rules</span>
              <strong>{formatCompactNumber(contentAuditRulebook.workspaceLabelRules)}</strong>
              <small>{formatCompactNumber(contentAuditRulebook.labelRules.length)} total label patterns in effect</small>
            </div>
            <div className="slice-summary-card">
              <span>Workspace-rule matches</span>
              <strong>{formatCompactNumber(contentAuditLens?.sourceCounts.workspaceRule ?? 0)}</strong>
              <small>Posts currently classified by this workspace's sidecar rules</small>
            </div>
            <div className="slice-summary-card">
              <span>App-default bridge</span>
              <strong>{formatCompactNumber(contentAuditLens?.sourceCounts.appDefault ?? 0)}</strong>
              <small>Posts still relying on shared fallback rules</small>
            </div>
            <div className="slice-summary-card">
              <span>Still unassigned</span>
              <strong>{formatCompactNumber(contentAuditLens?.sourceCounts.unlabelled ?? 0)}</strong>
              <small>Posts with no explicit field or matching rule yet</small>
            </div>
          </div>

          <div className="dimension-source-strip">
            <span className={`audit-source-badge ${classNameForContentDimensionsState(workspace)}`}>{sidecarStatusLabel}</span>
            <span className="audit-source-badge is-explicit">
              {formatCompactNumber(contentAuditLens?.sourceCounts.explicit ?? 0)} explicit
            </span>
            <span className="audit-source-badge is-workspace-rule">
              {formatCompactNumber(contentAuditLens?.sourceCounts.workspaceRule ?? 0)} workspace rule
            </span>
            <span className="audit-source-badge is-app-default">
              {formatCompactNumber(contentAuditLens?.sourceCounts.appDefault ?? 0)} app default
            </span>
            <span className="audit-source-badge is-unlabelled">
              {formatCompactNumber(contentAuditLens?.sourceCounts.unlabelled ?? 0)} unassigned
            </span>
            <small>{sidecarStatusDetail}</small>
          </div>
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Rule order and examples</div>
              <div className="panel-subtitle">Keep the rule workflow practical: local sidecar where needed, app defaults where good enough, unmatched posts left visible</div>
            </div>
          </div>

          <div className="insight-stack">
            <div className="insight-card">
              <span>Rule order</span>
              <strong>{'Explicit fields -> workspace sidecar -> app defaults -> unassigned'}</strong>
              <p>
                Explicit `campaign` and `labels` fields from `latest-posts.json` win first. If they are missing, the
                workspace sidecar gets first pass, shared app defaults bridge older content, and unmatched posts stay
                visible instead of being guessed into a bucket.
              </p>
            </div>
            <div className="insight-card">
              <span>
                {workspaceRuleExamples.length > 0 ? 'Workspace rule examples' : 'Shared fallback examples'}
              </span>
              <strong>
                {workspaceRuleExamples.length > 0
                  ? workspaceRuleExamples.slice(0, 2).map((rule) => rule.name).join(' / ')
                  : 'App defaults are carrying this workspace right now'}
              </strong>
              <p>
                {workspaceRuleExamples.length > 0
                  ? workspaceRuleExamples
                      .slice(0, 3)
                      .map((rule) => `${rule.name}: ${summarizeContentAuditRule(rule)}`)
                      .join(' ')
                  : campaignRuleExamples
                      .slice(0, 2)
                      .map((rule) => `${rule.name}: ${summarizeContentAuditRule(rule)}`)
                      .join(' ')}
              </p>
            </div>
            <div className="insight-card">
              <span>Campaign patterns in effect</span>
              <strong>
                {campaignRuleExamples.length > 0
                  ? campaignRuleExamples.slice(0, 3).map((rule) => rule.name).join(' / ')
                  : 'No campaign patterns loaded'}
              </strong>
              <p>
                {campaignRuleExamples.length > 0
                  ? campaignRuleExamples
                      .slice(0, 3)
                      .map((rule) => `${sourceLabelForContentAuditSource(rule.source)}: ${summarizeContentAuditRule(rule)}`)
                      .join(' ')
                  : 'Add campaign entries to content-dimensions.json when brand language needs a tighter local campaign read.'}
              </p>
            </div>
            <div className="insight-card">
              <span>Label patterns in effect</span>
              <strong>
                {labelRuleExamples.length > 0
                  ? labelRuleExamples.slice(0, 3).map((rule) => rule.name).join(' / ')
                  : 'No label patterns loaded'}
              </strong>
              <p>
                {labelRuleExamples.length > 0
                  ? labelRuleExamples
                      .slice(0, 3)
                      .map((rule) => `${sourceLabelForContentAuditSource(rule.source)}: ${summarizeContentAuditRule(rule)}`)
                      .join(' ')
                  : 'Add label entries to content-dimensions.json when the workspace needs better local format or sub-theme reads.'}
              </p>
            </div>
          </div>
        </article>
      </section>
    </>
  );
}

function buildAnalystResponse(
  prompt: string,
  contexts: ChatContext[],
  workspace: LocalWorkspaceRecord | undefined,
  dashboard: DashboardSnapshot | null,
  outputsState: OutputsPageState,
  postInspection: ResolvedPostInspection,
) {
  if (!workspace) {
    return 'No local workspace was discovered yet. Run the onboarding script for a new brand, then relaunch the app.';
  }

  const lower = prompt.toLowerCase();
  const posts = workspace.posts ?? [];
  const contentDimensions = workspace.contentDimensionsFile.payload;
  const filteredPosts = outputsState.filteredPosts;
  const summary = workspace.summary;
  const driverEvidenceResponse = buildDriverEvidenceResponse(lower, outputsState.driverEvidence);
  const postInspectionResponse = buildPostInspectionResponse(lower, postInspection);
  const attachedContextResponse = buildAttachedContextResponse(lower, contexts, dashboard);
  const demographicResponse = buildDemographicAnalystResponse(lower, workspace.demographics);

  if (lower.includes('startup') || lower.includes('local') || lower.includes('launcher')) {
    return 'Use the desktop launcher first: it refreshes every existing workspace before the UI opens. The daily flow stays one click, while onboarding only happens when a fresh brand needs its own workspace.';
  }

  if (lower.includes('reload')) {
    return 'Reload app data only rereads the current local workspace, summary, posts, and sidecar files that are already on disk. Use .\\Launch-MarketingDashboard.ps1 or npm.cmd run workspace:all when you need new generated outputs first.';
  }

  if (lower.includes('sidecar') || lower.includes('content dimension') || lower.includes('campaign rule') || lower.includes('label rule')) {
    return `${describeContentDimensionsState(workspace, buildContentAuditRulebook(contentDimensions))} The expected sidecar path is ${workspace.contentDimensionsFile.path}.`;
  }

  if (workspace.summaryFile.state === 'missing' && workspace.postsFile.state === 'missing') {
    return `The ${workspace.displayName} workspace is registered, but neither generated output file exists yet. Run .\\Launch-MarketingDashboard.ps1 or npm.cmd run workspace:all to create ${workspace.outputPath} and ${workspace.postsPath}, then reload the app.`;
  }

  if (workspace.summaryFile.state === 'missing') {
    return `The ${workspace.displayName} workspace is missing its summary output, so the overview dashboard is not ready yet. Generate ${workspace.outputPath}, then use Reload app data so the current shell rereads it.`;
  }

  if (demographicResponse) {
    return demographicResponse;
  }

  if (attachedContextResponse) {
    return attachedContextResponse;
  }

  if (driverEvidenceResponse) {
    return driverEvidenceResponse;
  }

  if (postInspectionResponse) {
    return postInspectionResponse;
  }

  if (lower.includes('workspace') || lower.includes('switch')) {
    return `${workspace.displayName} is active right now. Summary status is ${workspace.summaryFile.state}, posts status is ${workspace.postsFile.state}, and the current outputs slice contains ${filteredPosts.length} posts.`;
  }

  if (workspace.postsFile.state === 'missing') {
    return `The ${workspace.displayName} summary is available, but latest-posts.json is missing. Open the overview for summary-level insight, then generate ${workspace.postsPath} and reload the current shell to unlock the Outputs view and richer analyst context.`;
  }

  if (workspace.postsFile.state === 'empty') {
    return `latest-posts.json exists for ${workspace.displayName}, but it does not contain any post rows yet. The dashboard can still explain setup and summary-level context, but post-level reads will stay empty until new output is generated.`;
  }

  const matchingChannel = outputsState.channelOptions.find(
    (option) => option.value !== ALL_CHANNELS && lower.includes(option.value.toLowerCase()),
  );
  if (matchingChannel) {
    const channelSummary = buildChannelSliceSummary(posts, matchingChannel.value);
    if (channelSummary) {
      return `${labelForChannel(channelSummary.channel)} currently has ${channelSummary.posts} posts, ${formatCompactNumber(channelSummary.impressions)} impressions, and ${formatCompactNumber(channelSummary.totalEngagement)} total engagements. ${channelSummary.topPillar ? `${channelSummary.topPillar} is the leading pillar in that slice.` : ''}`.trim();
    }
  }

  const matchingPillar = outputsState.pillarOptions.find(
    (option) => option.value !== ALL_PILLARS && lower.includes(option.value.toLowerCase()),
  );
  if (matchingPillar) {
    const pillarSummary = buildPillarSliceSummary(posts, matchingPillar.value);
    if (pillarSummary) {
      return `${pillarSummary.pillar} spans ${pillarSummary.posts} posts with ${formatCompactNumber(pillarSummary.totalEngagement)} engagements. ${pillarSummary.topChannel ? `${pillarSummary.topChannel} is leading that pillar right now.` : ''}`.trim();
    }
  }

  const matchingCampaign = outputsState.campaignOptions.find(
    (option) => option.value !== ALL_CAMPAIGNS && lower.includes(option.value.toLowerCase()),
  );
  if (matchingCampaign) {
    const campaignSummary = buildCampaignSliceSummary(posts, matchingCampaign.value, contentDimensions);
    if (campaignSummary) {
      return `${campaignSummary.campaign} is available as a first-class flexible campaign dimension. It contains ${campaignSummary.posts} posts, ${formatCompactNumber(campaignSummary.totalEngagement)} engagements, and ${sourceLabelForContentAuditSource(campaignSummary.source)} provenance. ${campaignSummary.detail}`;
    }
  }

  const matchingLabel = outputsState.labelOptions.find(
    (option) => option.value !== ALL_LABELS && lower.includes(option.value.toLowerCase()),
  );
  if (matchingLabel) {
    const labelSummary = buildLabelSliceSummary(posts, matchingLabel.value, contentDimensions);
    if (labelSummary) {
      return `${labelSummary.label} is available as a first-class flexible label dimension. It contains ${labelSummary.posts} posts, ${formatCompactNumber(labelSummary.totalEngagement)} engagements, and ${sourceLabelForContentAuditSource(labelSummary.source)} provenance. ${labelSummary.detail}`;
    }
  }

  if (
    lower.includes('driver') ||
    lower.includes('drove') ||
    lower.includes('cause') ||
    lower.includes('caused') ||
    lower.includes('increase') ||
    lower.includes('drop') ||
    lower.includes('decline') ||
    (lower.includes('shift') && (lower.includes('channel') || lower.includes('pillar')))
  ) {
    if (!outputsState.monthDriverAnalysis) {
      return 'No month driver analysis is available yet for the current outputs slice.';
    }

    return describeMonthDriverAnalysis(outputsState.monthDriverAnalysis);
  }

  if (lower.includes('change') || lower.includes('previous') || lower.includes('shift')) {
    const comparisonTrend = outputsState.selectedMonth !== ALL_MONTHS ? outputsState.activeMonthTrend : outputsState.monthlyTrends[0];
    if (!comparisonTrend) {
      return 'No month-over-month comparison is available yet for the current outputs slice.';
    }

    return describeTrendChange(comparisonTrend);
  }

  if (lower.includes('trend') || lower.includes('month')) {
    const latestTrend = outputsState.monthlyTrends[0];
    if (!latestTrend) {
      return 'No monthly trend summary is available yet for the current outputs slice.';
    }

    if (outputsState.selectedMonth !== ALL_MONTHS && outputsState.activeMonthTrend) {
      return `${describeTrend(outputsState.activeMonthTrend)} This is also the active month drill-down in the Outputs view.`;
    }

    return describeTrend(latestTrend);
  }

  if (lower.includes('top') || lower.includes('post') || lower.includes('content')) {
    const topPost = outputsState.topPost;
    if (!topPost) {
      return 'No top post is available for the current outputs slice.';
    }

    return `${labelForChannel(topPost.channel)} owns the current top post. ${describePost(topPost)}`;
  }

  if (lower.includes('filter') || lower.includes('slice')) {
    return describeOutputsSlice(workspace.displayName, outputsState);
  }

  if (lower.includes('recommend') || lower.includes('next')) {
    if (!dashboard) {
      return 'The summary dashboard is not available yet, so I would start by generating outputs and reviewing the Outputs tab for the current workspace.';
    }

    return dashboard.recommendations
      .map(
        (recommendation) =>
          `Priority ${recommendation.priority}: ${recommendation.action} ${recommendation.rationale}`,
      )
      .join('\n\n');
  }

  if (lower.includes('classification') || lower.includes('pillar') || lower.includes('campaign') || lower.includes('label')) {
    if (!outputsState.classificationCoverage.hasTaggedPillars) {
      return 'Posts are loaded, but pillar classification has not tagged any named theme yet. Channel-level reads are still usable, but pillar comparisons are not ready.';
    }

    return `${outputsState.classificationCoverage.classified} posts are classified and ${outputsState.classificationCoverage.unclassified} remain unclassified. The current pillar filter has ${outputsState.pillarOptions.length - 1} available named options. Campaign/label dimensions are first-class but flexible: ${outputsState.contentDimensionCoverage.explicit} posts use explicit local fields, ${outputsState.contentDimensionCoverage.workspaceRule} are bridged by workspace sidecar rules, ${outputsState.contentDimensionCoverage.appDefault} use app defaults, and ${outputsState.contentDimensionCoverage.unlabelled} stay unassigned/unlabelled.`;
  }

  if (dashboard && summary) {
    return `${dashboard.headline.summary} The current outputs slice contains ${filteredPosts.length} posts${outputsState.topPost ? `, led by a ${labelForChannel(outputsState.topPost.channel)} post in ${outputsState.topPost.pillar ?? 'Unclassified'}.` : '.'}`;
  }

  return `The ${workspace.displayName} workspace is active and its posts file is ready with ${filteredPosts.length} posts in the current slice. Ask about a specific channel, pillar, trend, or post and I will narrow it down.`;
}

function buildAttachedContextResponse(
  prompt: string,
  contexts: ChatContext[],
  dashboard: DashboardSnapshot | null,
) {
  if (contexts.length === 0) {
    return null;
  }

  const orderedContexts = sortContextsForAnalyst(contexts);
  const compareContext = orderedContexts.find((context) => isComparisonContext(context));
  const evidenceContext = orderedContexts.find((context) => isEvidenceContext(context));
  const asksForChange =
    prompt.includes('what changed') ||
    prompt.includes('difference') ||
    (prompt.includes('compare') && prompt.includes('post')) ||
    prompt.includes('between these posts');
  const asksForNextStep = prompt.includes('what should i do next') || prompt.includes('recommend') || prompt.includes('next');
  const asksForSummary =
    prompt.includes('what is happening') ||
    prompt.includes('summary') ||
    prompt.includes('summarise') ||
    prompt.includes('summarize') ||
    prompt.includes('brief');
  const mixNote = buildContextMixNote(orderedContexts);

  if (asksForChange && compareContext) {
    return `${compareContext.detail}${evidenceContext && evidenceContext.id !== compareContext.id ? ` Supporting evidence: ${trimSnippet(evidenceContext.detail)}` : ''}${mixNote ? ` ${mixNote}` : ''}`.trim();
  }

  if (asksForNextStep) {
    const evidenceLead = orderedContexts
      .slice(0, 3)
      .map((context) => `${context.title}: ${trimSnippet(context.detail)}`)
      .join(' ');
    const recommendation = dashboard?.recommendations[0];

    if (recommendation) {
      return `From the attached evidence: ${evidenceLead}${mixNote ? ` ${mixNote}` : ''} Next step: ${recommendation.action} ${recommendation.rationale}`;
    }

    return `From the attached evidence: ${evidenceLead}${mixNote ? ` ${mixNote}` : ''}`.trim();
  }

  if (asksForSummary || orderedContexts.length > 1) {
    return `Attached evidence brief:\n\n${orderedContexts
      .slice(0, 4)
      .map((context) => `${context.title}: ${trimSnippet(context.detail)}`)
      .join('\n\n')}${mixNote ? `\n\n${mixNote}` : ''}`;
  }

  return `Attached evidence: ${orderedContexts[0].title}. ${orderedContexts[0].detail}`;
}

function buildPostInspectionResponse(prompt: string, inspection: ResolvedPostInspection) {
  const asksAboutComparedPosts =
    prompt.includes('what changed between these posts') ||
    prompt.includes('between these posts') ||
    ((prompt.includes('compare') || prompt.includes('difference')) && prompt.includes('post'));

  if (asksAboutComparedPosts) {
    if (!inspection.inspected) {
      return 'No post is currently being inspected. Open a post from the Outputs view first.';
    }

    if (!inspection.comparison || !inspection.comparisonSummary) {
      return 'A comparison pair is not ready yet. Inspect one evidence post first, then add an opposite-period evidence post to compare against it.';
    }

    return inspection.comparisonSummary;
  }

  if (
    inspection.inspected &&
    (prompt.includes('this post') ||
      prompt.includes('inspected post') ||
      (prompt.includes('post detail') && !prompt.includes('top post')))
  ) {
    return buildPostDetailSummary(inspection.inspected);
  }

  return null;
}

function sortContextsForAnalyst(contexts: ChatContext[]) {
  return [...contexts].sort((left, right) => contextPriority(left) - contextPriority(right) || left.title.localeCompare(right.title));
}

function contextPriority(context: ChatContext) {
  const lower = context.title.toLowerCase();

  if (lower.includes('what changed between these posts')) {
    return 0;
  }

  if (lower.includes('comparison')) {
    return 1;
  }

  if (lower.includes('evidence')) {
    return 2;
  }

  if (lower.includes('driver brief')) {
    return 3;
  }

  if (lower.includes('inspected post')) {
    return 4;
  }

  return 10;
}

function isComparisonContext(context: ChatContext) {
  const lower = context.title.toLowerCase();
  return lower.includes('what changed between these posts') || lower.includes('comparison');
}

function isEvidenceContext(context: ChatContext) {
  return context.title.toLowerCase().includes('evidence');
}

function buildContextMixNote(contexts: ChatContext[]) {
  const details = contexts.map((context) => context.detail.toLowerCase());
  const hasPositiveSignal = details.some((detail) => detail.includes('rose by') || detail.includes('increase'));
  const hasNegativeSignal = details.some((detail) => detail.includes('fell by') || detail.includes('drop'));

  if (hasPositiveSignal && hasNegativeSignal) {
    return 'The attached evidence is mixed, so read this as a combined picture rather than a single-direction story.';
  }

  return null;
}

function buildDriverEvidenceResponse(prompt: string, evidence: DriverEvidenceState) {
  const asksAboutEvidence =
    prompt.includes('which posts') ||
    prompt.includes('driver evidence') ||
    prompt.includes('supporting posts') ||
    prompt.includes('inside this driver') ||
    (prompt.includes('cause') && prompt.includes('post')) ||
    (prompt.includes('caused') && prompt.includes('increase')) ||
    prompt.includes('dropped off') ||
    (prompt.includes('drop') && prompt.includes('content'));

  if (!asksAboutEvidence) {
    return null;
  }

  if (evidence.status === 'no-comparison') {
    return 'Driver evidence is only available when the active Outputs slice has a month-over-month comparison.';
  }

  if (evidence.status === 'no-selection') {
    return 'Select a channel or pillar driver in the Outputs view first, then I can explain which posts caused the increase, what dropped off, and what changed inside that driver.';
  }

  if (prompt.includes('drop') || prompt.includes('dropped off') || prompt.includes('decline')) {
    return describeDroppedOffEvidence(evidence);
  }

  if (prompt.includes('which posts') || prompt.includes('cause') || prompt.includes('caused') || prompt.includes('increase')) {
    return describeCurrentDriverPosts(evidence);
  }

  return describeDriverEvidenceChange(evidence);
}

function buildDemographicAnalystResponse(prompt: string, summary: DemographicsSummary | undefined) {
  const asksAboutDemographics =
    prompt.includes('demographic') ||
    prompt.includes('audience') ||
    prompt.includes('segment') ||
    prompt.includes('age') ||
    prompt.includes('gender') ||
    prompt.includes('location');

  if (!asksAboutDemographics) {
    return null;
  }

  if (!summary) {
    return 'No demographics-summary.json file is available for this workspace yet. Generate workspace outputs after adding a demographic export, or use the deterministic fixture output only for workbook plumbing.';
  }

  const leadEvidence = summary.decisionEvidence[0];
  const sourceLabel = summary.source === 'export' ? 'source export' : 'deterministic fixture';
  const warningLead = summary.mappingWarnings[0]?.message;
  const caveat = leadEvidence?.grainCaveat ?? summary.caveats[0] ?? 'Audience rows keep their source grain.';

  if (!leadEvidence) {
    return `${summary.displayName} has ${summary.rows.length} demographic rows from ${sourceLabel}, but no audience decision evidence is ready yet. ${caveat}`;
  }

  return `${summary.displayName} has ${summary.rows.length} demographic rows from ${sourceLabel}. Top audience evidence: ${leadEvidence.summary} Caveat: ${caveat}${warningLead ? ` Mapping warning: ${warningLead}` : ''}`;
}

function buildInitialMessages(workspace: LocalWorkspaceRecord | undefined, outputsState: OutputsPageState): ChatMessage[] {
  if (!workspace) {
    return [
      {
        role: 'assistant',
        content:
          'No local workspaces were found yet. Create one with .\\New-BrandWorkspace.ps1, then restart the launcher so the shell can pick it up.',
      },
    ];
  }

  if (workspace.summaryFile.state === 'missing' && workspace.postsFile.state === 'missing') {
    return [
      {
        role: 'assistant',
        content: `I found the ${workspace.displayName} workspace, but its generated outputs are missing. Ask me about startup, onboarding, or how to refresh the local files.`,
      },
    ];
  }

  if (workspace.postsFile.state === 'missing') {
    return [
      {
        role: 'assistant',
        content: `I loaded the ${workspace.displayName} summary, but latest-posts.json is still missing. Ask about overview insight, startup flow, or how to generate the post-level output.`,
      },
    ];
  }

  if (workspace.postsFile.state === 'empty') {
    return [
      {
        role: 'assistant',
        content: `I found latest-posts.json for ${workspace.displayName}, but it is empty right now. Ask about setup, summary context, or how to refresh the local outputs.`,
      },
    ];
  }

  return [
    {
      role: 'assistant',
      content: `I have loaded the ${workspace.displayName} workspace with ${outputsState.filteredPosts.length} posts in the current outputs slice. Ask about channel performance, pillar patterns, recent posts, what changed month to month, what drove the change, or what to do next and I will answer from the local files.`,
    },
  ];
}

function buildDashboardSnapshot(summary: WorkspaceSummary): DashboardSnapshot {
  const totalImpressions = summary.posts.byChannel.reduce((sum, channel) => sum + channel.impressions, 0);
  const totalEngagement = summary.posts.byChannel.reduce((sum, channel) => sum + channel.totalEngagement, 0);
  const maxImpressions = Math.max(...summary.posts.byChannel.map((channel) => channel.impressions), 1);
  const sortedChannels = [...summary.posts.byChannel].sort(
    (left, right) => right.totalEngagement - left.totalEngagement,
  );
  const strongestChannel = sortedChannels[0];
  const widestChannel =
    [...summary.posts.byChannel].sort((left, right) => right.impressions - left.impressions)[0] ??
    strongestChannel;
  const topPillar = [...summary.pillarMix].sort(
    (left, right) => right.posts - left.posts || right.totalEngagement - left.totalEngagement,
  )[0];
  const monthsCovered = new Set(summary.monthlyByChannel.map((entry) => entry.month.slice(0, 7))).size;
  const coverageTotal = summary.taxonomyCoverage.classified + summary.taxonomyCoverage.unclassified;
  const coverageRate = coverageTotal > 0 ? summary.taxonomyCoverage.classified / coverageTotal : 0;
  const concentration =
    strongestChannel && totalEngagement > 0 ? strongestChannel.totalEngagement / totalEngagement : 0;
  const sentiment: DashboardSnapshot['headline']['sentiment'] =
    coverageRate >= 0.8 ? (concentration > 0.65 ? 'mixed' : 'positive') : coverageRate >= 0.55 ? 'mixed' : 'neutral';

  const headlineTitle =
    strongestChannel && widestChannel && strongestChannel.channel === widestChannel.channel
      ? `${labelForChannel(strongestChannel.channel)} is leading this workspace across both reach and engagement.`
      : `${labelForChannel(strongestChannel?.channel)} is driving the strongest response while ${labelForChannel(widestChannel?.channel)} carries the widest footprint.`;

  const headlineSummary = `${summary.displayName} currently includes ${summary.posts.total} posts across ${summary.posts.byChannel.length} channels from ${formatDateRangeForSentence(
    summary.dateRange.from,
    summary.dateRange.to,
  )}. Taxonomy coverage is ${formatPercent(coverageRate)}, so the dashboard is grounded in the generated local summary files.`;

  return {
    headline: {
      title: headlineTitle,
      summary: headlineSummary,
      sentiment,
    },
    secondaryHeadline: {
      title: `${labelForChannel(strongestChannel?.channel)} has the clearest momentum in the current local snapshot.`,
      summary: `${labelForChannel(strongestChannel?.channel)} contributes ${formatPercent(
        totalEngagement > 0 && strongestChannel ? strongestChannel.totalEngagement / totalEngagement : 0,
      )} of all recorded engagement, while ${labelForChannel(widestChannel?.channel)} contributes the biggest impression base.`,
    },
    kpis: [
      {
        label: 'Posts tracked',
        value: formatCompactNumber(summary.posts.total),
        detail: `${summary.posts.byChannel.length} active channels in this workspace`,
        directionClass: 'delta-neutral',
      },
      {
        label: 'Impressions',
        value: formatCompactNumber(totalImpressions),
        detail: `${labelForChannel(widestChannel?.channel)} is carrying the broadest footprint`,
        directionClass: 'delta-neutral',
      },
      {
        label: 'Engagements',
        value: formatCompactNumber(totalEngagement),
        detail: `${labelForChannel(strongestChannel?.channel)} leads the response volume`,
        directionClass: 'delta-neutral',
      },
      {
        label: 'Taxonomy coverage',
        value: formatPercent(coverageRate),
        detail: `${summary.taxonomyCoverage.unclassified} posts still need classification review`,
        directionClass: coverageRate >= 0.8 ? 'delta-up' : coverageRate >= 0.55 ? 'delta-neutral' : 'delta-down',
      },
      {
        label: 'Active months',
        value: String(monthsCovered),
        detail: `Latest refresh ${formatTimestamp(summary.generatedAt)}`,
        directionClass: 'delta-neutral',
      },
    ],
    channelCards: summary.posts.byChannel.map((channel) => {
      const visual = visualForChannel(channel.channel);
      const avgEngagementPerPost = channel.posts > 0 ? channel.totalEngagement / channel.posts : 0;
      const engagementShare = totalEngagement > 0 ? channel.totalEngagement / totalEngagement : 0;

      return {
        channel: channel.channel,
        title: visual.label,
        icon: visual.icon,
        color: visual.color,
        soft: visual.soft,
        verdict: `${formatPercent(engagementShare)} of total engagement`,
        posts: channel.posts,
        avgEngagementPerPost,
        impressions: channel.impressions,
        signalWidth: (channel.impressions / maxImpressions) * 100,
      };
    }),
    channelReads: buildChannelReads(summary.posts.byChannel, totalEngagement, summary.posts.total),
    topPosts: summary.topPosts.slice(0, 5),
    insights: [
      {
        label: 'Top performer',
        title: labelForChannel(summary.topPosts[0]?.channel),
        detail: summary.topPosts[0]
          ? `The strongest post landed in ${summary.topPosts[0].pillar} and delivered ${formatCompactNumber(summary.topPosts[0].totalEngagement)} engagements.`
          : 'No top-post data is available yet for this workspace.',
      },
      {
        label: 'Pattern',
        title: topPillar?.pillar ?? 'No dominant pillar yet',
        detail: topPillar
          ? `${topPillar.pillar} is the most frequent tagged pillar, accounting for ${formatPercent(topPillar.pct)} of ${labelForChannel(topPillar.channel)} output.`
          : 'The current output does not yet include pillar mix records.',
      },
      {
        label: 'Watch-out',
        title: coverageRate < 0.8 ? 'Classification gaps' : 'Channel concentration',
        detail:
          coverageRate < 0.8
            ? `${summary.taxonomyCoverage.unclassified} posts are still unclassified, so some dashboard reads may understate the true content mix.`
            : `${labelForChannel(strongestChannel?.channel)} currently carries ${formatPercent(concentration)} of all engagement, so performance is concentrated in one channel.`,
      },
    ],
    recommendations: buildRecommendations(summary, strongestChannel, widestChannel, coverageRate),
  };
}

function buildOverviewTrendPoints(summary: WorkspaceSummary, metric: TrendMetricKey): OverviewTrendPoint[] {
  const monthlyRows = new Map<
    string,
    {
      posts: number;
      impressions: number;
      totalEngagement: number;
    }
  >();

  for (const row of summary.monthlyByChannel) {
    const month = row.month.slice(0, 7);
    const current = monthlyRows.get(month) ?? {
      posts: 0,
      impressions: 0,
      totalEngagement: 0,
    };

    monthlyRows.set(month, {
      posts: current.posts + row.posts,
      impressions: current.impressions + row.impressions,
      totalEngagement: current.totalEngagement + row.totalEngagement,
    });
  }

  return [...monthlyRows.entries()]
    .sort(([leftMonth], [rightMonth]) => leftMonth.localeCompare(rightMonth))
    .map(([month, row]) => ({
      month,
      label: formatMonthLabel(month),
      value: valueForTrendMetric(row, metric),
    }));
}

function buildMonthComparisonState(summary: WorkspaceSummary): MonthComparisonState {
  const months = [...new Set(summary.monthlyByChannel.map((row) => row.month.slice(0, 7)))].sort();
  const currentMonth = months.at(-1) ?? summary.dateRange.to?.slice(0, 7) ?? 'current';
  const previousMonth = months.length > 1 ? months.at(-2) ?? null : null;
  const currentRows = summary.monthlyByChannel.filter((row) => row.month.slice(0, 7) === currentMonth);
  const previousRows = previousMonth
    ? summary.monthlyByChannel.filter((row) => row.month.slice(0, 7) === previousMonth)
    : [];
  const currentTotals = summarizeMonthlyRows(currentRows);
  const previousTotals = summarizeMonthlyRows(previousRows);
  const channels = [...new Set([...currentRows, ...previousRows].map((row) => row.channel))].sort((left, right) => {
    const leftCurrent = currentRows.find((row) => row.channel === left)?.totalEngagement ?? 0;
    const rightCurrent = currentRows.find((row) => row.channel === right)?.totalEngagement ?? 0;
    return rightCurrent - leftCurrent;
  });

  return {
    currentMonth,
    currentLabel: formatMonthLabel(currentMonth),
    previousMonth,
    previousLabel: previousMonth ? formatMonthLabel(previousMonth) : null,
    currentTotals,
    previousTotals,
    totalEngagementDelta: currentTotals.totalEngagement - previousTotals.totalEngagement,
    impressionsDelta: currentTotals.impressions - previousTotals.impressions,
    postsDelta: currentTotals.posts - previousTotals.posts,
    channelRows: channels.map((channel) => {
      const visual = visualForChannel(channel);
      const current = currentRows.find((row) => row.channel === channel)?.totalEngagement ?? 0;
      const previous = previousRows.find((row) => row.channel === channel)?.totalEngagement ?? 0;

      return {
        channel,
        label: visual.label,
        color: visual.color,
        current,
        previous,
        delta: current - previous,
      };
    }),
  };
}

function summarizeMonthlyRows(rows: WorkspaceSummary['monthlyByChannel']) {
  return rows.reduce(
    (totals, row) => ({
      posts: totals.posts + row.posts,
      impressions: totals.impressions + row.impressions,
      totalEngagement: totals.totalEngagement + row.totalEngagement,
    }),
    {
      posts: 0,
      impressions: 0,
      totalEngagement: 0,
    },
  );
}

function buildOverviewDeskSignals(
  summary: WorkspaceSummary,
  dashboard: DashboardSnapshot,
  workspace: LocalWorkspaceRecord,
  monthComparison: MonthComparisonState,
  quadrantMap: QuadrantMapState,
  contentAuditLens: ContentAuditLensState,
): OverviewDeskSignal[] {
  const leadChannel = [...summary.posts.byChannel].sort(
    (left, right) => right.totalEngagement - left.totalEngagement,
  )[0];
  const coverageTotal = summary.taxonomyCoverage.classified + summary.taxonomyCoverage.unclassified;
  const coverageRate = coverageTotal > 0 ? summary.taxonomyCoverage.classified / coverageTotal : 0;
  const dimensionsState =
    workspace.contentDimensionsFile.state === 'ready'
      ? 'Sidecar live'
      : workspace.contentDimensionsFile.state === 'empty'
        ? 'Empty sidecar'
        : 'Defaults only';

  return [
    {
      label: 'MoM engagement',
      value: monthComparison.previousLabel
        ? formatSignedCompactNumber(monthComparison.totalEngagementDelta)
        : 'Baseline',
      detail: monthComparison.previousLabel
        ? `${monthComparison.currentLabel} vs ${monthComparison.previousLabel}`
        : `${monthComparison.currentLabel} has no prior month`,
      tone: monthComparison.previousLabel
        ? monthComparison.totalEngagementDelta > 0
          ? 'positive'
          : monthComparison.totalEngagementDelta < 0
            ? 'negative'
            : 'neutral'
        : 'neutral',
    },
    {
      label: 'Lead channel',
      value: labelForChannel(leadChannel?.channel),
      detail: `${formatCompactNumber(leadChannel?.totalEngagement ?? 0)} engagements in the workspace`,
      tone: 'positive',
    },
    {
      label: 'Hidden gems',
      value: formatCompactNumber(quadrantMap.hiddenGems.length),
      detail: 'High-engagement lower-reach posts queued for amplification',
      tone: quadrantMap.hiddenGems.length > 0 ? 'watch' : 'neutral',
    },
    {
      label: 'Dimension rules',
      value: dimensionsState,
      detail: `${formatCompactNumber(contentAuditLens.sourceCounts.workspaceRule)} workspace matches / ${formatCompactNumber(contentAuditLens.sourceCounts.appDefault)} app-default matches`,
      tone: workspace.contentDimensionsFile.state === 'ready' ? 'positive' : 'watch',
    },
    {
      label: 'Taxonomy coverage',
      value: dashboard.kpis.find((kpi) => kpi.label === 'Taxonomy coverage')?.value ?? formatPercent(coverageRate),
      detail: `${formatCompactNumber(summary.taxonomyCoverage.unclassified)} posts still need classification review`,
      tone: coverageRate >= 0.8 ? 'positive' : coverageRate >= 0.55 ? 'watch' : 'negative',
    },
  ];
}

function buildDecisionKpis(
  summary: WorkspaceSummary,
  monthComparison: MonthComparisonState,
): DashboardReadinessItem[] {
  const totalEngagement = summary.posts.byChannel.reduce((sum, channel) => sum + channel.totalEngagement, 0);
  const totalReach = summary.posts.byChannel.reduce(
    (sum, channel) => sum + (channel.reach ?? channel.impressions),
    0,
  );
  const engagementRate = totalReach > 0 ? totalEngagement / totalReach : 0;

  return [
    {
      label: 'Spend',
      value: 'n/a',
      detail: 'Paid spend is not present in latest-posts.json yet.',
      tone: 'watch',
    },
    {
      label: 'Engagement rate',
      value: formatRate(engagementRate),
      detail: `${formatCompactNumber(totalEngagement)} engagements from ${formatCompactNumber(totalReach)} reach/impressions.`,
      tone: engagementRate > 0 ? 'positive' : 'neutral',
    },
    {
      label: 'Conversions / CPA',
      value: 'n/a',
      detail: 'Conversion and CPA fields are not present in the current local workspace output.',
      tone: 'watch',
    },
    {
      label: 'Trend',
      value: monthComparison.previousLabel
        ? formatSignedCompactNumber(monthComparison.totalEngagementDelta)
        : 'Baseline',
      detail: monthComparison.previousLabel
        ? `${monthComparison.currentLabel} vs ${monthComparison.previousLabel} engagement change.`
        : `${monthComparison.currentLabel} has no prior month in the generated summary.`,
      tone: monthComparison.previousLabel
        ? monthComparison.totalEngagementDelta > 0
          ? 'positive'
          : monthComparison.totalEngagementDelta < 0
            ? 'negative'
            : 'neutral'
        : 'neutral',
    },
  ];
}

function buildDataTrustItems(
  workspace: LocalWorkspaceRecord,
  lens: ContentAuditLensState,
  decisionRows: CampaignDecisionRow[],
): DashboardReadinessItem[] {
  const totalClassified =
    lens.sourceCounts.explicit + lens.sourceCounts.workspaceRule + lens.sourceCounts.appDefault;
  const classificationCoverage = lens.totals.posts > 0 ? totalClassified / lens.totals.posts : 0;
  const averageConfidence =
    decisionRows.length > 0
      ? decisionRows.reduce((sum, row) => sum + row.confidence, 0) / decisionRows.length
      : 0;
  const contentSource =
    workspace.contentDimensionsFile.state === 'ready'
      ? 'Sidecar'
      : workspace.contentDimensionsFile.state === 'empty'
        ? 'Defaults'
        : 'Fallback';

  return [
    {
      label: 'Cleaned rows',
      value: formatCompactNumber(workspace.posts?.length ?? 0),
      detail: `${workspace.postsFile.detail} from latest-posts.json.`,
      tone: workspace.postsFile.state === 'ready' ? 'positive' : 'negative',
    },
    {
      label: 'Freshness',
      value: formatOutputState(workspace.summaryFile.state),
      detail: workspace.summaryFile.detail,
      tone: workspace.summaryFile.state === 'ready' ? 'positive' : 'negative',
    },
    {
      label: 'Classification',
      value: formatPercent(classificationCoverage),
      detail: `${contentSource} campaign/label rules, ${formatPercent(averageConfidence)} average decision confidence.`,
      tone: classificationCoverage >= 0.8 ? 'positive' : classificationCoverage >= 0.55 ? 'watch' : 'negative',
    },
    {
      label: 'Paid metrics',
      value: 'Missing',
      detail: 'Spend, conversions, and CPA require paid export fields before budget decisions are complete.',
      tone: 'watch',
    },
  ];
}

function buildQuadrantMapState(posts: WorkspacePost[]): QuadrantMapState {
  const usablePosts = posts.filter((post) => {
    const reach = reachForPost(post);
    const engagementRate = engagementRateForPost(post);
    return reach > 0 && engagementRate > 0;
  });
  const reaches = usablePosts.map(reachForPost);
  const engagementRates = usablePosts.map(engagementRateForPost);
  const reachThreshold = median(reaches);
  const engagementThreshold = median(engagementRates);
  const maxReach = Math.max(...reaches, 1);
  const maxEngagementRate = Math.max(...engagementRates, 0.01);
  const maxEngagement = Math.max(...usablePosts.map((post) => post.totalEngagement), 1);
  const quadrantPosts = usablePosts
    .map((post) => {
      const reach = reachForPost(post);
      const engagementRate = engagementRateForPost(post);
      const quadrant = quadrantForPost(reach, engagementRate, reachThreshold, engagementThreshold);

      return {
        post,
        reach,
        engagementRate,
        radius: 7 + Math.sqrt(post.totalEngagement / maxEngagement) * 16,
        x: Math.log1p(reach) / Math.log1p(maxReach),
        y: Math.sqrt(engagementRate / maxEngagementRate),
        quadrant,
      };
    })
    .sort((left, right) => right.post.totalEngagement - left.post.totalEngagement);
  const hiddenGems = quadrantPosts
    .filter((item) => item.quadrant === 'Hidden gem')
    .sort(
      (left, right) =>
        right.engagementRate * right.post.totalEngagement - left.engagementRate * left.post.totalEngagement,
    );

  return {
    posts: quadrantPosts,
    hiddenGems,
    reachThreshold,
    engagementThreshold,
    maxReach,
    maxEngagementRate,
  };
}

function buildPostingWindowRows(posts: WorkspacePost[]) {
  const byDay = new Map<string, { posts: number; totalEngagement: number }>();

  for (const post of posts) {
    const date = new Date(post.publishedAt);
    const label = Number.isNaN(date.getTime())
      ? 'Unknown'
      : date.toLocaleDateString('en-GB', { weekday: 'short' });
    const current = byDay.get(label) ?? { posts: 0, totalEngagement: 0 };
    byDay.set(label, {
      posts: current.posts + 1,
      totalEngagement: current.totalEngagement + post.totalEngagement,
    });
  }

  return [...byDay.entries()]
    .map(([label, row]) => ({
      label,
      posts: row.posts,
      averageEngagement: row.posts > 0 ? row.totalEngagement / row.posts : 0,
    }))
    .sort(
      (left, right) =>
        right.averageEngagement - left.averageEngagement ||
        right.posts - left.posts ||
        left.label.localeCompare(right.label),
    )
    .slice(0, 7);
}

function valueForTrendMetric(
  row: {
    posts: number;
    impressions: number;
    totalEngagement: number;
  },
  metric: TrendMetricKey,
) {
  if (metric === 'posts') {
    return row.posts;
  }

  if (metric === 'impressions') {
    return row.impressions;
  }

  if (metric === 'avgEngagementPerPost') {
    return row.posts > 0 ? row.totalEngagement / row.posts : 0;
  }

  return row.totalEngagement;
}

function describeOverviewComparison(comparison: MonthComparisonState) {
  if (!comparison.previousLabel) {
    return `${comparison.currentLabel} is the earliest generated month in this workspace, so there is no previous month to compare yet.`;
  }

  const strongestIncrease = [...comparison.channelRows].sort((left, right) => right.delta - left.delta)[0];
  const strongestDecline = [...comparison.channelRows].sort((left, right) => left.delta - right.delta)[0];
  const channelEvidence = comparison.channelRows
    .map(
      (row) =>
        `${row.label}: ${formatCompactNumber(row.current)} current engagement vs ${formatCompactNumber(row.previous)} previous (${formatSignedCompactNumber(row.delta)})`,
    )
    .join('; ');

  return `${comparison.currentLabel} versus ${comparison.previousLabel} from latest-summary.json. Channel evidence: ${channelEvidence}. Current totals were ${formatCompactNumber(comparison.currentTotals.totalEngagement)} engagements, ${formatCompactNumber(comparison.currentTotals.impressions)} impressions, and ${formatCompactNumber(comparison.currentTotals.posts)} posts; previous totals were ${formatCompactNumber(comparison.previousTotals.totalEngagement)} engagements, ${formatCompactNumber(comparison.previousTotals.impressions)} impressions, and ${formatCompactNumber(comparison.previousTotals.posts)} posts. Net movement: engagement ${describeDeltaShift(comparison.totalEngagementDelta)}, impressions ${describeDeltaShift(comparison.impressionsDelta)}, and post volume ${describeDeltaShift(comparison.postsDelta)}. ${strongestIncrease ? `${strongestIncrease.label} added the most engagement (${formatSignedCompactNumber(strongestIncrease.delta)}).` : ''} ${strongestDecline && strongestDecline.delta < 0 ? `${strongestDecline.label} was the clearest decline (${formatSignedCompactNumber(strongestDecline.delta)}).` : ''}`.trim();
}

function describeDashboardReadiness(
  decisionKpis: DashboardReadinessItem[],
  dataTrustItems: DashboardReadinessItem[],
) {
  const kpiEvidence = decisionKpis
    .map((item) => `${item.label}: ${item.value} (${item.detail})`)
    .join('; ');
  const trustEvidence = dataTrustItems
    .map((item) => `${item.label}: ${item.value} (${item.detail})`)
    .join('; ');

  return `Dashboard readiness from local workspace files. Minimal KPI summary: ${kpiEvidence}. Data trust: ${trustEvidence}. Treat unavailable paid metrics as blockers for final budget allocation, not as zero values.`;
}

function describeCampaignDecisionRow(row: CampaignDecisionRow) {
  const trend =
    row.trendDelta === null
      ? 'no prior campaign month available'
      : `latest campaign engagement changed by ${formatSignedCompactNumber(row.trendDelta)}`;
  const topPost = row.topPost ? ` Top evidence post: "${trimSnippet(row.topPost.description)}".` : '';

  return `${row.campaign} decision table verdict: ${row.verdict}. ${row.reason} Evidence from latest-posts.json: ${formatCompactNumber(row.posts)} posts, ${formatCompactNumber(row.reach)} reach/impressions proxy, ${formatCompactNumber(row.engagements)} engagements, ${formatRate(row.engagementRate)} engagement rate, ${trend}, and ${formatPercent(row.confidence)} confidence from ${sourceLabelForContentAuditSource(row.source)} classification. Paid metrics are unavailable: ${row.paidMetrics.spend.caveat} ${row.paidMetrics.conversions.caveat} ${row.paidMetrics.cpa.caveat} They are not inferred or treated as zero.${topPost}`;
}

function describeQuadrantOpportunities(hiddenGems: QuadrantPost[]) {
  if (hiddenGems.length === 0) {
    return 'No high-engagement, low-reach hidden gem posts were found in the current local output.';
  }

  return `Hidden gem posts combine above-typical engagement rate with below-typical reach. ${hiddenGems
    .slice(0, 4)
    .map(
      (item) =>
        `"${trimSnippet(item.post.description)}" has ${formatRate(item.engagementRate)} engagement rate from ${formatCompactNumber(item.reach)} reach on ${labelForChannel(item.post.channel)}`,
    )
    .join('; ')}. These are good candidates for amplification or cross-channel reuse.`;
}

function describeContentAuditLens(lens: ContentAuditLensState) {
  if (lens.totals.posts === 0) {
    return 'Content audit brief from latest-posts.json: no post-level records were available, so campaign and label reads could not be built.';
  }

  const campaignEvidence = lens.campaignRows
    .slice(0, 5)
    .map(
      (row) =>
        `${row.campaign}: ${formatPercent(row.voiceShare)} voice, ${formatPercent(
          row.engagementShare,
        )} engagement, ${formatEfficiency(row.efficiency)} efficiency, ${sourceLabelForContentAuditSource(row.source)}`,
    )
    .join('; ');
  const labelEvidence = lens.labelRows
    .slice(0, 5)
    .map(
      (row) =>
        `${row.label}: ${formatCompactNumber(row.posts)} posts, ${formatPercent(
          row.engagementShare,
        )} engagement share, ${sourceLabelForContentAuditSource(row.source)}`,
    )
    .join('; ');

  return `Content audit brief from latest-posts.json. Discovery semantics: explicit campaign/label fields are used first, workspace content-dimensions rules are used next, app default rules provide fallback coverage, and unmatched posts stay unassigned rather than being guessed. Source coverage: ${formatCompactNumber(
    lens.sourceCounts.explicit,
  )} explicit, ${formatCompactNumber(lens.sourceCounts.workspaceRule)} workspace-rule, ${formatCompactNumber(
    lens.sourceCounts.appDefault,
  )} app-default, ${formatCompactNumber(
    lens.sourceCounts.unlabelled,
  )} unassigned posts. Share of voice versus engagement: ${campaignEvidence}. Label opportunities: ${
    labelEvidence || 'No label signals were found.'
  }. Strategic notes: ${lens.strategicNotes.join(' ')}`;
}

function describeContentAuditFocus(lens: ContentAuditLensState, focus: ContentAuditFocus) {
  if (focus.kind === 'campaign') {
    const campaign = lens.campaignRows.find((row) => row.campaign === focus.key);
    return campaign ? describeCampaignRow(campaign) : `Campaign insight for ${focus.key} is no longer present in the active workspace.`;
  }

  const label = lens.labelRows.find((row) => row.label === focus.key);
  return label ? describeLabelRow(label) : `Label insight for ${focus.key} is no longer present in the active workspace.`;
}

function contentAuditContextTitle(focus: ContentAuditFocus) {
  return focus.kind === 'campaign' ? `${focus.key} campaign insight` : `${focus.key} label insight`;
}

function describeCampaignRow(row: ContentAuditCampaignRow) {
  const topPost = row.topPost ? ` Top supporting post: "${trimSnippet(row.topPost.description)}".` : '';
  const monthWindow =
    row.months.length > 0
      ? ` Active months: ${row.months.map((month) => formatMonthLabel(month)).join(', ')}.`
      : '';

  return `${row.campaign} from latest-posts.json is marked as ${sourceLabelForContentAuditSource(
    row.source,
  )}. It accounts for ${formatPercent(row.voiceShare)} of posts, ${formatPercent(
    row.engagementShare,
  )} of engagement, and ${formatPercent(row.impressionShare)} of impressions, giving it ${formatEfficiency(
    row.efficiency,
  )} share-of-voice efficiency. It averages ${formatCompactNumber(
    row.avgEngagement,
  )} engagements per post, led by ${row.leadingChannel ? labelForChannel(row.leadingChannel) : 'no single channel'}.${monthWindow}${topPost}`;
}

function describeLabelRow(row: ContentAuditLabelRow) {
  const topPost = row.topPost ? ` Top supporting post: "${trimSnippet(row.topPost.description)}".` : '';
  return `${row.label} from latest-posts.json is marked as ${sourceLabelForContentAuditSource(
    row.source,
  )}. It appears on ${formatCompactNumber(row.posts)} posts, contributes ${formatPercent(
    row.engagementShare,
  )} of engagement, and averages ${formatCompactNumber(row.avgEngagement)} engagements per post.${
    row.topCampaign ? ` It most often ladders up to ${row.topCampaign}.` : ''
  } ${row.role}${topPost}`.trim();
}

function reachForPost(post: WorkspacePost) {
  return post.reach > 0 ? post.reach : post.impressions;
}

function engagementRateForPost(post: WorkspacePost) {
  return post.engagementRate > 0
    ? post.engagementRate
    : post.impressions > 0
      ? post.totalEngagement / post.impressions
      : 0;
}

function quadrantForPost(
  reach: number,
  engagementRate: number,
  reachThreshold: number,
  engagementThreshold: number,
): QuadrantLabel {
  if (engagementRate >= engagementThreshold && reach < reachThreshold) {
    return 'Hidden gem';
  }

  if (engagementRate >= engagementThreshold && reach >= reachThreshold) {
    return 'Breakout';
  }

  if (engagementRate < engagementThreshold && reach < reachThreshold) {
    return 'Needs reach';
  }

  return 'Broad but quiet';
}

function median(values: number[]) {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function buildChannelReads(
  channels: WorkspaceChannelSummary[],
  totalEngagement: number,
  totalPosts: number,
) {
  return [...channels]
    .sort((left, right) => right.totalEngagement - left.totalEngagement)
    .map((channel) => {
      const engagementShare = totalEngagement > 0 ? channel.totalEngagement / totalEngagement : 0;
      const postShare = totalPosts > 0 ? channel.posts / totalPosts : 0;
      const avgEngagementPerPost = channel.posts > 0 ? channel.totalEngagement / channel.posts : 0;
      const verdict =
        engagementShare > postShare + 0.05
          ? 'Punching above content volume'
          : engagementShare + 0.05 < postShare
            ? 'High volume, lighter response'
            : 'Balanced contribution';

      return {
        channel: channel.channel,
        verdict,
        strength: `${labelForChannel(channel.channel)} contributes ${formatPercent(engagementShare)} of all engagement from ${channel.posts} posts, averaging ${formatCompactNumber(avgEngagementPerPost)} engagements per post.`,
        weakness:
          postShare > engagementShare
            ? 'Its share of output is ahead of its share of engagement, so creative efficiency is worth reviewing.'
            : 'The channel is converting its publishing volume well, but continued scale still depends on keeping fresh content moving through the workspace.',
      };
    });
}

function buildRecommendations(
  summary: WorkspaceSummary,
  strongestChannel: WorkspaceChannelSummary | undefined,
  widestChannel: WorkspaceChannelSummary | undefined,
  coverageRate: number,
) {
  const topPost = summary.topPosts[0];

  return [
    {
      action: `Push the next content cycle toward ${labelForChannel(strongestChannel?.channel)} while the response curve is still strongest there.`,
      rationale: `${labelForChannel(strongestChannel?.channel)} is currently leading on total engagement, so it is the clearest place to compound what is already working in the local output.`,
      effort: 'low' as const,
      priority: 1,
    },
    {
      action: topPost
        ? `Repurpose the best-performing ${topPost.pillar} theme into new executions for ${labelForChannel(widestChannel?.channel)}.`
        : 'Repurpose the best-performing content themes into the widest-reach channel next.',
      rationale: topPost
        ? 'The leading post already gives you a concrete theme to reuse, which makes the next test cycle more grounded than starting from a blank creative brief.'
        : 'The workspace has enough published volume to start cross-channel creative reuse even before richer benchmarks are added.',
      effort: 'medium' as const,
      priority: 2,
    },
    {
      action:
        coverageRate < 0.8
          ? 'Tighten taxonomy rules or review unclassified posts before relying on pillar-level comparisons.'
          : `Review whether ${labelForChannel(widestChannel?.channel)} is converting its reach into enough engagement relative to its footprint.`,
      rationale:
        coverageRate < 0.8
          ? 'The dashboard is now reading real outputs, so cleaning up classification gaps will make the next layer of insight more trustworthy.'
          : 'The widest channel has the most exposure, which makes it the next place to inspect for under-performance or creative fatigue.',
      effort: coverageRate < 0.8 ? ('medium' as const) : ('low' as const),
      priority: 3,
    },
  ];
}

function buildPromptSuggestions(
  workspace: LocalWorkspaceRecord,
  dashboard: DashboardSnapshot | null,
  outputsState: OutputsPageState,
  postInspection: ResolvedPostInspection,
) {
  const leadChannel = outputsState.channelOptions[1]?.label ?? dashboard?.channelCards[0]?.title ?? 'the lead channel';
  const leadPillar = outputsState.pillarOptions[1]?.label ?? 'the strongest pillar';
  const leadCampaign = outputsState.campaignOptions[1]?.label ?? 'the strongest campaign';
  const changePrompt = outputsState.monthDriverAnalysis?.previousLabel
    ? `What drove the change in ${outputsState.monthDriverAnalysis.currentLabel} versus ${outputsState.monthDriverAnalysis.previousLabel}?`
    : 'What changed month to month in this workspace?';
  const inspectionPrompt = postInspection.comparison
    ? 'What changed between these posts?'
    : postInspection.inspected
      ? 'What stands out about this inspected post?'
      : `Which ${leadPillar} posts are working best?`;

  return [
    `What should ${workspace.displayName} do next?`,
    `Why is ${leadChannel} outperforming right now?`,
    `What is happening in ${leadCampaign}?`,
    inspectionPrompt,
    changePrompt,
  ];
}

function analystStatusLabel(workspace: LocalWorkspaceRecord | undefined, outputsState: OutputsPageState) {
  if (!workspace) {
    return 'Waiting for a local workspace';
  }

  if (outputsState.status === 'ready') {
    return 'Ready with summary, posts, and filter context';
  }

  if (workspace.summaryFile.state !== 'missing') {
    return 'Ready with summary context, waiting on posts';
  }

  return 'Waiting for generated outputs';
}

function NoWorkspaceState() {
  return (
    <section className="hero-card">
      <div>
        <p className="eyebrow">No local workspaces yet</p>
        <h2>Create a brand workspace once, then reuse the same dashboard shell every day.</h2>
        <p>
          The UI shell is ready, but there is no `brand-workspaces/*/workspace.json` file to bind to yet. Onboard the first
          brand locally, then relaunch the app so the registry can pick it up.
        </p>
      </div>

      <div className="command-list">
        {startupChecklist.map((item) => (
          <div className="command-row" key={item.label}>
            <span>{item.label}</span>
            <code>{item.command}</code>
            <small>{item.note}</small>
          </div>
        ))}
      </div>
    </section>
  );
}

function MissingWorkspaceOutputState({ workspace }: { workspace: LocalWorkspaceRecord | undefined }) {
  const workspaceFreshness = summarizeWorkspaceFreshness(workspace);
  const outputsState = buildOutputsPageState(
    workspace,
    ALL_CHANNELS,
    ALL_PILLARS,
    ALL_CAMPAIGNS,
    ALL_LABELS,
    ALL_MONTHS,
    null,
  );

  return (
    <>
      <section className="hero-card">
        <div>
          <p className="eyebrow">Workspace awaiting summary</p>
          <h2>{workspace?.displayName ?? 'Workspace'} is registered, but the summary output is not ready yet.</h2>
          <p>
            The workspace config exists locally, but the shell could not find the generated summary file it needs for the
            overview dashboard. Run the launcher or outputs-only refresh to generate it, then reload the app data in the
            current shell.
          </p>
        </div>

        <div className="command-list">
          <div className="command-row">
            <span>Workspace config</span>
            <code>{workspace?.workspacePath ?? './brand-workspaces'}</code>
            <small>This file is already discoverable by the registry.</small>
          </div>
          <div className="command-row">
            <span>Expected summary</span>
            <code>{workspace?.outputPath ?? './outputs/<brand>/latest-summary.json'}</code>
            <small>{workspace?.summaryFile.detail ?? 'The overview becomes live as soon as this summary exists.'}</small>
          </div>
          <div className="command-row">
            <span>Expected posts</span>
            <code>{workspace?.postsPath ?? './outputs/<brand>/latest-posts.json'}</code>
            <small>{workspace?.postsFile.detail ?? 'Post-level outputs drive the Outputs page and analyst slices.'}</small>
          </div>
          <div className="command-row">
            <span>Reload reminder</span>
            <code>Topbar &gt; Reload app data</code>
            <small>{reloadDetailForWorkspaceOperations()}</small>
          </div>
        </div>
      </section>

      {workspace ? (
        <WorkspaceOperationsDesk
          eyebrow="Summary repair focus"
          outputsState={outputsState}
          subtitle="Check summary, posts, and sidecar readiness together so the next recovery step stays local and obvious."
          title={`Overview recovery for ${workspace.displayName}`}
          workspace={workspace}
          workspaceFreshness={workspaceFreshness}
        />
      ) : null}
    </>
  );
}

function describePost(post: WorkspacePost) {
  return `${labelForChannel(post.channel)} post from ${formatShortDate(post.publishedAt)} in ${post.pillar ?? 'Unclassified'} delivered ${formatCompactNumber(post.totalEngagement)} engagements from ${formatCompactNumber(post.impressions)} impressions at a ${formatRate(post.engagementRate)} engagement rate.`;
}

function describeTrend(trend: MonthlyTrendGrouping) {
  return `${trend.label} includes ${trend.posts} posts with ${formatCompactNumber(trend.totalEngagement)} engagements and ${formatCompactNumber(trend.impressions)} impressions. ${trend.topChannel ? `${labelForChannel(trend.topChannel)} led the channel mix.` : ''} ${trend.topPillar ? `${trend.topPillar} was the leading pillar.` : ''} ${describeTrendChange(trend)}`.trim();
}

function describeTrendChange(trend: MonthlyTrendGrouping) {
  if (!trend.comparison) {
    return `${trend.label} is the earliest month in the current slice, so there is no prior month to compare yet.`;
  }

  return `${trend.label} versus ${trend.comparison.previousLabel}: engagements ${describeDeltaShift(trend.comparison.totalEngagementDelta)}, impressions ${describeDeltaShift(trend.comparison.impressionsDelta)}, and post volume ${describeDeltaShift(trend.comparison.postsDelta)}. Average engagement per post ${describeDeltaShift(trend.comparison.averageEngagementPerPostDelta)}.`;
}

function describeMonthDriverAnalysis(analysis: MonthDriverAnalysis) {
  if (analysis.status === 'no-previous-month') {
    return `${analysis.currentLabel} is the earliest month in the current slice, so there is no prior month to compare yet.`;
  }

  if (analysis.status === 'thin-slice') {
    const onlyDriver =
      analysis.topPositiveChannelDriver ??
      analysis.topNegativeChannelDriver ??
      analysis.topPositivePillarDriver ??
      analysis.topNegativePillarDriver;

    return `${analysis.currentLabel} versus ${analysis.previousLabel}: this slice is too narrow for a broad driver read. ${onlyDriver ? `${onlyDriver.label} is the one clear moving part, with engagement ${describeDeltaShift(onlyDriver.totalEngagementDelta)} and post volume ${describeDeltaShift(onlyDriver.postsDelta)}.` : 'There is not enough variation across the two months to isolate a strong driver.'}`;
  }

  const positiveDriver = analysis.topPositiveChannelDriver;
  const negativeDriver = analysis.topNegativeChannelDriver;
  const pillarDriver = analysis.topPositivePillarDriver ?? analysis.topNegativePillarDriver;

  return `${analysis.currentLabel} versus ${analysis.previousLabel}: ${positiveDriver ? `${positiveDriver.label} was the strongest positive channel driver, with engagement ${describeDeltaShift(positiveDriver.totalEngagementDelta)}.` : 'No channel increased engagement versus the prior month.'} ${negativeDriver ? `${negativeDriver.label} was the strongest negative channel driver, with engagement ${describeDeltaShift(negativeDriver.totalEngagementDelta)}.` : 'No channel declined versus the prior month.'} ${pillarDriver ? `${pillarDriver.label} was the clearest pillar shift in the same window.` : 'Pillar tagging is not strong enough to isolate a named pillar driver in this slice.'}`.trim();
}

function describeDriverDelta(driver: MonthDriverDelta, previousLabel: string | null) {
  return `${driver.label} versus ${previousLabel ?? 'the previous month'}: engagement ${describeDeltaShift(driver.totalEngagementDelta)}, impressions ${describeDeltaShift(driver.impressionsDelta)}, and post volume ${describeDeltaShift(driver.postsDelta)}. Average engagement per post ${describeDeltaShift(driver.averageEngagementPerPostDelta)}.`;
}

function describeDriverEvidence(evidence: DriverEvidenceState) {
  if (evidence.status === 'no-comparison') {
    return 'Driver evidence is not available until the active slice has a current month and previous month to compare.';
  }

  if (evidence.status === 'no-selection') {
    return 'Select a channel or pillar driver row to compare the supporting posts behind that movement.';
  }

  const driver = evidence.selectedDriver;
  return `${driver?.label ?? 'Selected driver'} shows ${formatSignedCompactNumber(driver?.totalEngagementDelta ?? 0)} engagement and ${formatSignedCompactNumber(driver?.postsDelta ?? 0)} posts in ${evidence.current.label ?? 'the current month'} versus ${evidence.previous.label ?? 'the previous month'}. ${describeEvidencePeriodSummary(evidence, 'current')} ${describeEvidencePeriodSummary(evidence, 'previous')}`.trim();
}

function describeDriverEvidencePeriod(
  evidence: DriverEvidenceState,
  period: 'current' | 'previous',
) {
  const evidencePeriod = evidence[period];
  const periodLabel = evidencePeriod.label ?? (period === 'current' ? 'Current month' : 'Previous month');
  if (evidence.status !== 'ready') {
    return `${periodLabel} evidence is not available because no driver drilldown is active yet.`;
  }

  if (evidencePeriod.posts.length === 0) {
    return `${periodLabel} has no supporting posts for ${evidence.selectedDriver?.label ?? 'the selected driver'} in the current local output.`;
  }

  return `${periodLabel} for ${evidence.selectedDriver?.label ?? 'the selected driver'} contains ${evidencePeriod.posts.length} posts, ${formatCompactNumber(evidencePeriod.totalEngagement)} engagements, and ${formatCompactNumber(evidencePeriod.impressions)} impressions. ${formatEvidencePostList(evidencePeriod.posts)}`;
}

function describeDriverEvidenceChange(evidence: DriverEvidenceState) {
  if (evidence.status !== 'ready') {
    return describeDriverEvidence(evidence);
  }

  return `${describeDriverEvidence(evidence)} ${topEvidenceComparisonLine(evidence)}`.trim();
}

function describeCurrentDriverPosts(evidence: DriverEvidenceState) {
  if (evidence.status !== 'ready') {
    return describeDriverEvidence(evidence);
  }

  if (evidence.current.posts.length === 0) {
    return `${evidence.selectedDriver?.label ?? 'This driver'} does not have any current-month evidence posts in ${evidence.current.label ?? 'the active month'}.`;
  }

  return `${evidence.current.label ?? 'Current month'} is being carried by ${formatEvidencePostList(evidence.current.posts)} ${topEvidenceComparisonLine(evidence)}`.trim();
}

function describeDroppedOffEvidence(evidence: DriverEvidenceState) {
  if (evidence.status !== 'ready') {
    return describeDriverEvidence(evidence);
  }

  if (evidence.previous.posts.length === 0) {
    return `${evidence.selectedDriver?.label ?? 'This driver'} does not have any previous-month evidence posts to compare against.`;
  }

  return `${evidence.previous.label ?? 'Previous month'} was anchored by ${formatEvidencePostList(evidence.previous.posts)} ${evidence.current.posts.length === 0 ? `There are no current-month posts in ${evidence.current.label ?? 'the current month'} replacing that activity.` : `In ${evidence.current.label ?? 'the current month'}, the mix shifted toward ${formatEvidencePostList(evidence.current.posts)}.`}`.trim();
}

function describeEvidencePeriodSummary(evidence: DriverEvidenceState, period: 'current' | 'previous') {
  const evidencePeriod = evidence[period];
  const periodLabel = evidencePeriod.label ?? (period === 'current' ? 'Current month' : 'Previous month');
  if (evidencePeriod.posts.length === 0) {
    return `${periodLabel} has no supporting posts.`;
  }

  return `${periodLabel} has ${evidencePeriod.posts.length} posts and ${formatCompactNumber(evidencePeriod.totalEngagement)} engagements, led by ${trimSnippet(evidencePeriod.topPost?.description ?? 'no top post')}.`;
}

function topEvidenceComparisonLine(evidence: DriverEvidenceState) {
  const currentTop = evidence.current.topPost ? trimSnippet(evidence.current.topPost.description) : null;
  const previousTop = evidence.previous.topPost ? trimSnippet(evidence.previous.topPost.description) : null;

  if (currentTop && previousTop) {
    return `The strongest current post is "${currentTop}" versus "${previousTop}" in the prior month.`;
  }

  if (currentTop) {
    return `The strongest current post is "${currentTop}".`;
  }

  if (previousTop) {
    return `The prior month was led by "${previousTop}".`;
  }

  return 'Neither side has a clear top evidence post yet.';
}

function formatEvidencePostList(posts: WorkspacePost[]) {
  return posts
    .slice(0, 3)
    .map(
      (post) =>
        `"${trimSnippet(post.description)}" (${formatCompactNumber(post.totalEngagement)} eng., ${labelForChannel(post.channel)})`,
    )
    .join('; ');
}

function describeOutputsSlice(workspaceName: string, outputsState: OutputsPageState) {
  const channelLabel =
    outputsState.selectedChannel === ALL_CHANNELS ? 'all channels' : labelForChannel(outputsState.selectedChannel);
  const pillarLabel = outputsState.selectedPillar === ALL_PILLARS ? 'all pillars' : outputsState.selectedPillar;
  const campaignLabel =
    outputsState.selectedCampaign === ALL_CAMPAIGNS ? 'all campaigns' : outputsState.selectedCampaign;
  const labelLabel = outputsState.selectedLabel === ALL_LABELS ? 'all labels' : outputsState.selectedLabel;
  const campaignSource =
    outputsState.selectedCampaign === ALL_CAMPAIGNS
      ? 'mixed explicit/workspace-rule/app-default/unassigned dimensions'
      : sourceLabelForContentAuditSource(
          outputsState.campaignOptions.find((option) => option.value === outputsState.selectedCampaign)?.source ?? 'mixed',
        );
  const labelSource =
    outputsState.selectedLabel === ALL_LABELS
      ? 'mixed explicit/workspace-rule/app-default/unlabelled dimensions'
      : sourceLabelForContentAuditSource(
          outputsState.labelOptions.find((option) => option.value === outputsState.selectedLabel)?.source ?? 'mixed',
        );
  const monthLabel =
    outputsState.selectedMonth === ALL_MONTHS
      ? 'all months'
      : outputsState.activeMonthTrend?.label ?? outputsState.selectedMonth;

  const comparisonDetail =
    outputsState.selectedMonth !== ALL_MONTHS && outputsState.activeMonthTrend
      ? ` ${describeTrendChange(outputsState.activeMonthTrend)}`
      : '';

  return `${workspaceName} is currently filtered to ${channelLabel}, ${pillarLabel}, ${campaignLabel} (${campaignSource}), ${labelLabel} (${labelSource}), and ${monthLabel}, leaving ${outputsState.filteredPosts.length} posts in view.${outputsState.topPost ? ` ${labelForChannel(outputsState.topPost.channel)} is leading the slice with the current top post.` : ''}${comparisonDetail}`;
}

function formatCompactNumber(value: number) {
  if (!Number.isFinite(value)) {
    return '0';
  }

  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(1)}m`;
  }

  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  }

  return String(Math.round(value * 10) / 10);
}

function formatSignedCompactNumber(value: number) {
  if (value === 0) {
    return '0';
  }

  return `${value > 0 ? '+' : '-'}${formatCompactNumber(Math.abs(value))}`;
}

function describeDeltaShift(value: number) {
  if (value === 0) {
    return 'was flat';
  }

  return `${value > 0 ? 'rose' : 'fell'} by ${formatCompactNumber(Math.abs(value))}`;
}

function formatTrendComparisonShort(trend: MonthlyTrendGrouping) {
  if (!trend.comparison) {
    return 'no prior month';
  }

  return `${formatSignedCompactNumber(trend.comparison.totalEngagementDelta)} eng. vs ${trend.comparison.previousLabel}`;
}

function comparisonToneClass(value: number) {
  if (value > 0) {
    return 'comparison-delta is-up';
  }

  if (value < 0) {
    return 'comparison-delta is-down';
  }

  return 'comparison-delta is-flat';
}

function formatRate(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function formatSignedRatePointDelta(value: number) {
  const points = value * 100;
  const sign = points > 0 ? '+' : '';
  return `${sign}${points.toFixed(1)} pts`;
}

function formatChartMetricValue(value: number, metric: TrendMetricKey) {
  if (metric === 'avgEngagementPerPost') {
    return formatCompactNumber(value);
  }

  return formatCompactNumber(value);
}

function formatMonthLabel(value: string) {
  const timestamp = new Date(`${value.length === 7 ? `${value}-01` : value}T00:00:00.000Z`);
  if (Number.isNaN(timestamp.getTime())) {
    return value;
  }

  return timestamp.toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
  });
}

function classNameForQuadrant(quadrant: QuadrantLabel) {
  switch (quadrant) {
    case 'Hidden gem':
      return 'is-hidden-gem';
    case 'Breakout':
      return 'is-breakout';
    case 'Needs reach':
      return 'is-needs-reach';
    case 'Broad but quiet':
      return 'is-broad-quiet';
    default:
      return 'is-broad-quiet';
  }
}

function formatDateWindow(from: string | null, to: string | null) {
  if (!from || !to) {
    return 'No generated window';
  }

  return `${formatShortDate(from)} - ${formatShortDate(to)}`;
}

function summarizeWorkspaceFreshness(workspace: LocalWorkspaceRecord | undefined): WorkspaceFreshness {
  if (!workspace) {
    return {
      status: 'unknown',
      label: 'No workspace',
      switcherLabel: 'No workspace output',
      detail: 'No local workspace is registered yet.',
      cardDetail: 'No local workspace is registered yet.',
      action: 'Create a workspace before output freshness can be checked.',
      tone: 'neutral',
    };
  }

  const dateWindow = formatDateWindow(
    workspace.summary?.dateRange.from ?? null,
    workspace.summary?.dateRange.to ?? null,
  );

  if (workspace.summaryFile.state === 'missing' && workspace.postsFile.state === 'missing') {
    return {
      status: 'missing',
      label: 'Needs generation',
      switcherLabel: 'Needs generation',
      detail: 'No generated summary or post outputs were found for this workspace.',
      cardDetail: 'No generated outputs found',
      action: 'Generate the workspace outputs, then reload the app data.',
      tone: 'danger',
    };
  }

  if (workspace.summaryFile.state === 'missing' || workspace.postsFile.state === 'missing') {
    const missingPart = workspace.summaryFile.state === 'missing' ? 'summary' : 'posts';

    return {
      status: 'incomplete',
      label: 'Incomplete output',
      switcherLabel: `Incomplete output / missing ${missingPart}`,
      detail: `The workspace is only partially available because the ${missingPart} file is missing.`,
      cardDetail: `Missing ${missingPart} file`,
      action: 'Regenerate outputs so latest-summary.json and latest-posts.json are both present.',
      tone: 'danger',
    };
  }

  if (workspace.summaryFile.state === 'empty' || workspace.postsFile.state === 'empty') {
    return {
      status: 'empty',
      label: 'Empty output',
      switcherLabel: 'Empty output',
      detail: 'The expected output files were found, but they do not contain usable post rows yet.',
      cardDetail: 'Output files exist but are empty',
      action: 'Regenerate after confirming the local source exports contain rows.',
      tone: 'warn',
    };
  }

  const generatedAge = workspace.summary?.generatedAt
    ? describeGeneratedAge(workspace.summary.generatedAt)
    : null;

  if (!generatedAge) {
    return {
      status: 'unknown',
      label: 'Freshness unknown',
      switcherLabel: 'Freshness unknown',
      detail: 'latest-summary.json is ready, but its generatedAt timestamp is missing or unreadable.',
      cardDetail: 'Generated timestamp unavailable',
      action: 'Regenerate if you need a trustworthy timestamp before analysis.',
      tone: 'neutral',
    };
  }

  if (generatedAge.ageMs > WORKSPACE_STALE_AFTER_MS) {
    return {
      status: 'stale',
      label: 'Stale output',
      switcherLabel: `Stale output / ${generatedAge.label}`,
      detail: `Generated ${generatedAge.label} for ${dateWindow}. Refresh before time-sensitive analysis.`,
      cardDetail: `Generated ${generatedAge.label}`,
      action: 'Run the launcher before relying on time-sensitive reads.',
      tone: 'warn',
    };
  }

  return {
    status: 'fresh',
    label: 'Fresh output',
    switcherLabel: `Fresh output / ${dateWindow}`,
    detail: `Generated ${generatedAge.label} for ${dateWindow}. Loaded from local summary and post files.`,
    cardDetail: `Generated ${generatedAge.label}`,
    action: 'Summary and posts were both found locally.',
    tone: 'good',
  };
}

function describeGeneratedAge(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return null;
  }

  const rawAgeMs = Date.now() - timestamp.getTime();
  const ageMs = Math.max(0, rawAgeMs);

  return {
    ageMs,
    label: formatAgeLabel(ageMs),
  };
}

function formatAgeLabel(ageMs: number) {
  const minuteMs = 60 * 1000;
  const hourMs = 60 * minuteMs;
  const dayMs = 24 * hourMs;

  if (ageMs < minuteMs) {
    return 'just now';
  }

  if (ageMs < hourMs) {
    const minutes = Math.max(1, Math.round(ageMs / minuteMs));
    return `${minutes}m ago`;
  }

  if (ageMs < 2 * dayMs) {
    const hours = Math.max(1, Math.round(ageMs / hourMs));
    return `${hours}h ago`;
  }

  const days = Math.max(2, Math.round(ageMs / dayMs));
  return `${days}d ago`;
}

function labelForPage(page: string) {
  return appNavigation.find((item) => item.key === page)?.label ?? 'Overview';
}

function formatShortDate(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return value.slice(0, 10);
  }

  return timestamp.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateRangeForSentence(from: string | null, to: string | null) {
  if (!from || !to) {
    return 'the current local reporting window';
  }

  return `${formatShortDate(from)} to ${formatShortDate(to)}`;
}

function formatTimestamp(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return 'just now';
  }

  return timestamp.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPercent(value: number) {
  return `${(value * 100).toFixed(0)}%`;
}

function formatEfficiency(value: number) {
  if (!Number.isFinite(value)) {
    return '0.0x';
  }

  return `${value.toFixed(1)}x`;
}

function labelForChannel(channel?: string) {
  if (!channel) {
    return 'This workspace';
  }

  return visualForChannel(channel).label;
}

function visualForChannel(channel: string) {
  return channelVisuals[channel] ?? {
    label: capitalise(channel),
    short: capitalise(channel).slice(0, 2),
    icon: capitalise(channel).slice(0, 2),
    color: '#3f4a56',
    soft: '#f0f2f4',
  };
}

function capitalise(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function trimSnippet(value: string) {
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned.length <= 160 ? cleaned : `${cleaned.slice(0, 157)}...`;
}

function workspaceInitials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

function formatOutputState(state: LocalWorkspaceRecord['summaryFile']['state']) {
  if (state === 'ready') {
    return 'Ready';
  }

  if (state === 'empty') {
    return 'Empty';
  }

  return 'Missing';
}

function mergeSavedBriefCollections(current: InvestigationBrief[], rediscovered: InvestigationBrief[]) {
  const merged = new Map(current.map((brief) => [brief.id, brief]));

  for (const brief of rediscovered) {
    merged.set(brief.id, {
      ...(merged.get(brief.id) ?? brief),
      ...brief,
      fileRecord: brief.fileRecord,
      resolvedContent: brief.resolvedContent ?? merged.get(brief.id)?.resolvedContent,
    });
  }

  return [...merged.values()];
}

function summarizeSavedBriefRail(briefs: InvestigationBrief[]) {
  if (briefs.length === 0) {
    return 'No saved brief yet';
  }

  const available = briefs.filter((brief) => brief.fileRecord.state === 'available').length;
  const remembered = briefs.filter((brief) => brief.fileRecord.state === 'remembered').length;
  const missing = briefs.filter((brief) => brief.fileRecord.state === 'missing').length;
  const segments = [
    available > 0 ? `${available} found locally` : null,
    remembered > 0 ? `${remembered} remembered only` : null,
    missing > 0 ? `${missing} missing file${missing === 1 ? '' : 's'}` : null,
  ].filter(Boolean);

  return segments.join(' / ');
}

function labelForContentDimensionsState(workspace: LocalWorkspaceRecord | undefined) {
  if (!workspace) {
    return 'No workspace';
  }

  if (workspace.contentDimensionsFile.state === 'ready') {
    return 'Sidecar live';
  }

  if (workspace.contentDimensionsFile.state === 'empty') {
    return 'Empty sidecar';
  }

  return 'Defaults only';
}

function classNameForContentDimensionsState(workspace: LocalWorkspaceRecord | undefined) {
  if (!workspace) {
    return 'is-unlabelled';
  }

  if (workspace.contentDimensionsFile.state === 'ready') {
    return 'is-workspace-rule';
  }

  if (workspace.contentDimensionsFile.state === 'empty') {
    return 'is-explicit';
  }

  return 'is-app-default';
}

function describeContentDimensionsState(
  workspace: LocalWorkspaceRecord | undefined,
  rulebook: ReturnType<typeof buildContentAuditRulebook>,
) {
  if (!workspace) {
    return 'Pick a workspace to inspect local sidecar rules, fallback coverage, and unassigned content.';
  }

  if (workspace.contentDimensionsFile.state === 'ready') {
    return `${workspace.displayName} is using ${rulebook.workspaceCampaignRules} workspace campaign rule${rulebook.workspaceCampaignRules === 1 ? '' : 's'} and ${rulebook.workspaceLabelRules} workspace label rule${rulebook.workspaceLabelRules === 1 ? '' : 's'}. Shared app defaults still remain available where the sidecar does not override them.`;
  }

  if (workspace.contentDimensionsFile.state === 'empty') {
    return `The sidecar file exists for ${workspace.displayName}, but it is not changing campaign or label discovery yet. Shared app defaults are still doing the work until rules are added.`;
  }

  return `No content-dimensions.json file was found for ${workspace.displayName}, so campaign and label discovery currently falls back to the shared app-default rulebook.`;
}

function summarizeContentAuditRule(
  rule: ReturnType<typeof buildContentAuditRulebook>['campaignRules'][number],
) {
  return `${rule.role} Keywords: ${rule.keywords.slice(0, 3).join(', ')}.`;
}

function describeContentDimensionsDesk(
  workspace: LocalWorkspaceRecord,
  lens: ContentAuditLensState,
  rulebook: ReturnType<typeof buildContentAuditRulebook>,
) {
  return `${workspace.displayName} content dimension rule desk. ${describeContentDimensionsState(
    workspace,
    rulebook,
  )} Current source coverage: ${formatCompactNumber(lens.sourceCounts.explicit)} explicit, ${formatCompactNumber(
    lens.sourceCounts.workspaceRule,
  )} workspace-rule, ${formatCompactNumber(lens.sourceCounts.appDefault)} app-default, and ${formatCompactNumber(
    lens.sourceCounts.unlabelled,
  )} unassigned posts.`;
}

function countSavedBriefStates(briefs: InvestigationBrief[]) {
  return briefs.reduce(
    (counts, brief) => {
      counts[brief.fileRecord.state] += 1;
      return counts;
    },
    { available: 0, remembered: 0, missing: 0 },
  );
}

function describeSavedBriefFilterResults(
  visible: number,
  total: number,
  search: string,
  stateFilter: 'all' | 'available' | 'remembered' | 'missing',
) {
  const searchNote = search.trim() ? `search "${search.trim()}"` : null;
  const stateNote =
    stateFilter === 'all'
      ? null
      : stateFilter === 'available'
        ? 'found locally'
        : stateFilter === 'remembered'
          ? 'remembered only'
          : 'missing files';
  const qualifiers = [searchNote, stateNote].filter(Boolean);

  if (qualifiers.length === 0) {
    return `${formatCompactNumber(visible)} of ${formatCompactNumber(total)} visible`;
  }

  return `${formatCompactNumber(visible)} of ${formatCompactNumber(total)} for ${qualifiers.join(' / ')}`;
}

function labelForSavedBriefState(brief: InvestigationBrief) {
  if (brief.fileRecord.state === 'available') {
    return 'Found locally';
  }

  if (brief.fileRecord.state === 'missing') {
    return 'File missing';
  }

  return 'Remembered only';
}

function describeSavedBriefState(brief: InvestigationBrief) {
  const locationLabel = brief.fileRecord.locationLabel || brief.fileName;

  if (brief.fileRecord.state === 'available') {
    const verifiedLabel = brief.fileRecord.lastVerifiedAt
      ? ` Verified ${formatSavedTimestamp(brief.fileRecord.lastVerifiedAt)}.`
      : '';
    return `Rediscovered from the local filesystem as ${locationLabel}.${verifiedLabel}`;
  }

  if (brief.fileRecord.state === 'missing') {
    return `The app still remembers ${locationLabel}, but the file was not found at the remembered save location on the latest check.`;
  }

  if (brief.savedVia === 'download') {
    return `This brief is remembered from app state only because it was saved via download, not a picked local file handle.`;
  }

  return `The app still remembers ${locationLabel}, but it has not reconnected to a local file for this brief yet.`;
}

function resolveSavedBriefContent(brief: InvestigationBrief) {
  return (
    brief.resolvedContent ?? {
      title: brief.title,
      prompt: brief.prompt,
      answer: brief.answer,
      contexts: brief.contexts,
      source: 'app-index' as const,
    }
  );
}

function labelForSavedBriefContentSource(brief: InvestigationBrief) {
  return resolveSavedBriefContent(brief).source === 'filesystem' ? 'Preview from markdown' : 'Preview from app index';
}

function describeSavedBriefContentSource(brief: InvestigationBrief) {
  const content = resolveSavedBriefContent(brief);

  if (content.source === 'filesystem') {
    return `Preview content is coming from the markdown file, so external edits to that brief will be reflected here when the file is available.`;
  }

  return `Preview content is falling back to the app index because the markdown file is unavailable or could not be read.`;
}

function summarizeAttachedContextRail(contexts: ChatContext[]) {
  const lead = summarizeContextTitleList(contexts);
  return `${formatCompactNumber(contexts.length)} pinned evidence item${contexts.length === 1 ? '' : 's'} / ${lead}`;
}

function describeInvestigationEvidenceUsage(contexts: InvestigationBriefContext[]) {
  if (contexts.length === 0) {
    return 'The latest answer came from the active workspace and current slice without extra pinned evidence.';
  }

  const comparisonCount = contexts.filter((context) => isComparisonContext({ id: context.title, title: context.title, detail: context.detail })).length;
  const evidenceCount = contexts.filter((context) => isEvidenceContext({ id: context.title, title: context.title, detail: context.detail })).length;
  const supportingCount = contexts.length - comparisonCount - evidenceCount;
  const segments = [
    comparisonCount > 0 ? `${comparisonCount} comparison brief${comparisonCount === 1 ? '' : 's'}` : null,
    evidenceCount > 0 ? `${evidenceCount} evidence pack${evidenceCount === 1 ? '' : 's'}` : null,
    supportingCount > 0 ? `${supportingCount} supporting context${supportingCount === 1 ? '' : 's'}` : null,
  ].filter(Boolean);

  return `Built from ${segments.join(' / ')} before the answer was saved or cleared.`;
}

function titleForInvestigationDraft(
  draft: InvestigationDraft,
  latestDraftSavedBrief: InvestigationBrief | null,
) {
  if (draft.source === 'saved-brief-filesystem') {
    return 'Loaded from markdown brief';
  }

  if (draft.source === 'saved-brief-app-index') {
    return 'Loaded from app index brief';
  }

  return latestDraftSavedBrief ? 'Latest exchange saved' : 'Latest exchange live';
}

function describeInvestigationDraft(
  draft: InvestigationDraft,
  latestDraftSavedBrief: InvestigationBrief | null,
) {
  if (draft.source === 'saved-brief-filesystem') {
    return 'This investigation was restored from a rediscovered markdown brief and is now live again in the rail.';
  }

  if (draft.source === 'saved-brief-app-index') {
    return 'This investigation was restored from the app index because the markdown brief is not currently available.';
  }

  return latestDraftSavedBrief
    ? `The newest question is already reusable as ${latestDraftSavedBrief.fileName}.`
    : 'The newest question is still live in the transcript only. Save it to keep a reusable local brief.';
}

function labelForInvestigationDraftSource(draft: InvestigationDraft) {
  if (draft.source === 'saved-brief-filesystem') {
    return 'Markdown brief';
  }

  if (draft.source === 'saved-brief-app-index') {
    return 'App index fallback';
  }

  return 'Live transcript';
}

function describeInvestigationDraftSource(draft: InvestigationDraft) {
  if (draft.source === 'saved-brief-filesystem') {
    return 'The markdown file is the active source of truth for this restored investigation.';
  }

  if (draft.source === 'saved-brief-app-index') {
    return 'The app index is acting as the source of truth until the markdown brief is available again.';
  }

  return 'The current investigation comes from the active chat transcript and can be saved into a local brief.';
}

function labelForInvestigationDraftBadge(
  draft: InvestigationDraft,
  latestDraftSavedBrief: InvestigationBrief | null,
) {
  if (draft.source === 'saved-brief-filesystem') {
    return 'Markdown source';
  }

  if (draft.source === 'saved-brief-app-index') {
    return 'App index source';
  }

  return latestDraftSavedBrief ? 'Saved in library' : 'Not saved yet';
}

function classNameForInvestigationDraftBadge(
  draft: InvestigationDraft,
  latestDraftSavedBrief: InvestigationBrief | null,
) {
  if (draft.source === 'saved-brief-filesystem') {
    return 'is-source-filesystem';
  }

  if (draft.source === 'saved-brief-app-index') {
    return 'is-source-app-index';
  }

  return latestDraftSavedBrief ? 'is-source-filesystem' : 'is-remembered';
}

function titleForInvestigationAnswer(
  draft: InvestigationDraft,
  latestDraftSavedBrief: InvestigationBrief | null,
) {
  if (draft.source === 'saved-brief-filesystem') {
    return 'Markdown-backed answer restored';
  }

  if (draft.source === 'saved-brief-app-index') {
    return 'App-index answer restored';
  }

  return latestDraftSavedBrief ? 'Reusable answer ready' : 'Answer ready to save';
}

function summarizeContextTitleList<T extends { title: string }>(contexts: T[]) {
  if (contexts.length === 0) {
    return 'No attached evidence';
  }

  return contexts
    .slice(0, 3)
    .map((context) => context.title)
    .join(' / ');
}

function describeResearchConsoleFocus(activePage: string, outputsState: OutputsPageState) {
  if (activePage !== 'outputs' || outputsState.status !== 'ready') {
    return `${labelForPage(activePage)} surface`;
  }

  return outputsState.selectedMonth === ALL_MONTHS
    ? 'Outputs multi-month scan'
    : `Outputs focus on ${outputsState.activeMonthTrend?.label ?? outputsState.selectedMonth}`;
}

function describeCurrentOutputsFocus(outputsState: OutputsPageState) {
  if (outputsState.status !== 'ready') {
    return 'Outputs are waiting on local files before slice context becomes available.';
  }

  const channel =
    outputsState.selectedChannel === ALL_CHANNELS ? 'All channels' : labelForChannel(outputsState.selectedChannel);
  const pillar = outputsState.selectedPillar === ALL_PILLARS ? 'All pillars' : outputsState.selectedPillar;
  const campaign = outputsState.selectedCampaign === ALL_CAMPAIGNS ? 'All campaigns' : outputsState.selectedCampaign;
  const label = outputsState.selectedLabel === ALL_LABELS ? 'All labels' : outputsState.selectedLabel;
  const month = outputsState.selectedMonth === ALL_MONTHS ? 'All months' : outputsState.activeMonthTrend?.label ?? outputsState.selectedMonth;

  return `${channel} / ${pillar} / ${campaign} / ${label} / ${month}`;
}

function describeBriefOutputsSlice(brief: InvestigationBrief) {
  const channel = brief.outputsSlice.channel === ALL_CHANNELS ? 'All channels' : labelForChannel(brief.outputsSlice.channel);
  const pillar = brief.outputsSlice.pillar === ALL_PILLARS ? 'All pillars' : brief.outputsSlice.pillar;
  const month = brief.outputsSlice.month === ALL_MONTHS ? 'All months' : formatMonthLabel(brief.outputsSlice.month);

  return `${channel} / ${pillar} / ${month}`;
}

async function saveBriefFile(filename: string, content: string) {
  const pickerWindow = window as Window & {
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
      types?: Array<{
        description?: string;
        accept: Record<string, string[]>;
      }>;
    }) => Promise<{
      name?: string;
      getFile?: () => Promise<File>;
      createWritable: () => Promise<{
        write: (value: string) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };

  if (pickerWindow.showSaveFilePicker) {
    const handle = await pickerWindow.showSaveFilePicker({
      suggestedName: filename,
      types: [
        {
          description: 'Markdown brief',
          accept: {
            'text/markdown': ['.md'],
          },
        },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
    return {
      mode: 'file-picker' as const,
      fileHandle: handle as FileSystemFileHandle,
    };
  }

  downloadText(filename, content, 'text/markdown');
  return {
    mode: 'download' as const,
    fileHandle: null,
  };
}

async function pickExistingBriefFile() {
  const pickerWindow = window as Window & {
    showOpenFilePicker?: (options?: {
      excludeAcceptAllOption?: boolean;
      multiple?: boolean;
      types?: Array<{
        description?: string;
        accept: Record<string, string[]>;
      }>;
    }) => Promise<FileSystemFileHandle[]>;
  };

  if (!pickerWindow.showOpenFilePicker) {
    throw new Error('Open file picker is not available');
  }

  const handles = await pickerWindow.showOpenFilePicker({
    excludeAcceptAllOption: false,
    multiple: false,
    types: [
      {
        description: 'Markdown brief',
        accept: {
          'text/markdown': ['.md'],
          'text/plain': ['.md'],
        },
      },
    ],
  });

  const handle = handles[0];
  if (!handle) {
    throw new Error('No file selected');
  }

  return handle;
}

function supportsFilePicker() {
  return typeof window !== 'undefined' && 'showSaveFilePicker' in window;
}

function supportsOpenBriefPicker() {
  return typeof window !== 'undefined' && 'showOpenFilePicker' in window;
}

function buildTopbarExportState(
  activePage: string,
  workspace: LocalWorkspaceRecord | undefined,
  outputsState: OutputsPageState,
  workspaceRecoverySnapshot: ReturnType<typeof buildWorkspaceRecoverySnapshot> | null,
) {
  if (!workspace) {
    return null;
  }

  if (
    activePage === 'workspaces' ||
    activePage === 'settings' ||
    (activePage === 'outputs' && outputsState.status !== 'ready') ||
    (activePage !== 'outputs' && workspace.summaryFile.state !== 'ready')
  ) {
    return workspaceRecoverySnapshot
      ? {
          label: 'Export workspace check',
          filename: `${workspace.id}-workspace-check.json`,
          payload: workspaceRecoverySnapshot,
        }
      : null;
  }

  if (activePage === 'outputs' && workspace.postsFile.state !== 'missing') {
    return {
      label: 'Export posts',
      filename: `${workspace.id}-latest-posts.json`,
      payload: workspace.posts,
    };
  }

  return workspace.summary
    ? {
        label: 'Export snapshot',
        filename: `${workspace.id}-latest-summary.json`,
        payload: workspace.summary,
      }
    : workspaceRecoverySnapshot
      ? {
          label: 'Export workspace check',
          filename: `${workspace.id}-workspace-check.json`,
          payload: workspaceRecoverySnapshot,
        }
      : null;
}

function downloadJson(filename: string, data: unknown) {
  downloadText(filename, JSON.stringify(data, null, 2), 'application/json');
}

function downloadText(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
