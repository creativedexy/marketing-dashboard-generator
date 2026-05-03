import type { LocalWorkspaceRecord, OutputsPageState } from './types';

export type WorkspaceOperationTone = 'good' | 'warn' | 'danger' | 'neutral';

export type WorkspaceFreshnessLike = {
  status: string;
  label: string;
  detail: string;
  action: string;
};

export type WorkspaceFileDiagnostic = {
  key: 'workspace-config' | 'summary' | 'posts' | 'content-dimensions';
  label: string;
  state: 'ready' | 'missing' | 'empty';
  stateLabel: string;
  required: boolean;
  path: string;
  detail: string;
  impact: string;
  recovery: string;
  tone: WorkspaceOperationTone;
};

export type WorkspaceOperationAction = {
  key: 'launcher' | 'generate' | 'reload';
  label: string;
  command: string;
  detail: string;
  tone: WorkspaceOperationTone;
};

export type WorkspaceRecoverySnapshot = {
  exportType: 'workspace-recovery-check';
  exportedAt: string;
  activePage: string;
  workspace: {
    id: string;
    displayName: string;
    status: string;
    sources: number;
    workspacePath: string;
    summaryPath: string;
    postsPath: string;
    contentDimensionsPath: string;
  };
  freshness: WorkspaceFreshnessLike;
  outputs: {
    status: OutputsPageState['status'];
    filteredPosts: number;
    selection: string;
    emptyMessage: string | null;
  };
  files: WorkspaceFileDiagnostic[];
  issues: Array<{
    label: string;
    detail: string;
    recovery: string;
  }>;
  nextActions: WorkspaceOperationAction[];
};

const RELOAD_DETAIL =
  'Rereads current local workspace, summary, posts, and sidecar files in the shell only. It does not generate replacement outputs.';

export function buildWorkspaceFileDiagnostics(workspace: LocalWorkspaceRecord): WorkspaceFileDiagnostic[] {
  return [
    {
      key: 'workspace-config',
      label: 'Workspace config',
      state: 'ready',
      stateLabel: 'Ready',
      required: true,
      path: workspace.workspacePath,
      detail: `${workspace.config.sources.length} source${workspace.config.sources.length === 1 ? '' : 's'} configured for this workspace.`,
      impact: 'This is the registry file the app discovers at launch before it looks for outputs.',
      recovery: 'Edit this file when local source paths or taxonomy setup need to change.',
      tone: 'good',
    },
    buildSummaryDiagnostic(workspace),
    buildPostsDiagnostic(workspace),
    buildContentDimensionsDiagnostic(workspace),
  ];
}

export function buildWorkspaceOperationActions(
  workspace: LocalWorkspaceRecord,
  freshness: WorkspaceFreshnessLike,
): WorkspaceOperationAction[] {
  return [
    {
      key: 'launcher',
      label: freshness.status === 'fresh' ? 'Refresh after source changes' : 'Recommended first move',
      command: '.\\Launch-MarketingDashboard.ps1',
      detail:
        freshness.status === 'fresh'
          ? `Regenerates every workspace and reopens the shell when ${workspace.displayName}'s source exports have changed.`
          : 'Daily local path: regenerates every workspace and opens the shell with the refreshed files.',
      tone:
        freshness.status === 'missing' || freshness.status === 'incomplete'
          ? 'danger'
          : freshness.status === 'stale' || freshness.status === 'empty'
            ? 'warn'
            : 'good',
    },
    {
      key: 'generate',
      label: 'Generate outputs only',
      command: 'npm.cmd run workspace:all',
      detail: 'Rebuilds latest-summary.json and latest-posts.json for every workspace without reopening the app.',
      tone: 'neutral',
    },
    {
      key: 'reload',
      label: 'Reload current shell',
      command: 'Topbar > Reload app data',
      detail: RELOAD_DETAIL,
      tone: 'warn',
    },
  ];
}

export function buildWorkspaceRecoveryBrief(
  workspace: LocalWorkspaceRecord,
  freshness: WorkspaceFreshnessLike,
  outputsState: OutputsPageState,
) {
  const diagnostics = buildWorkspaceFileDiagnostics(workspace);
  const summary = diagnostics.find((diagnostic) => diagnostic.key === 'summary');
  const posts = diagnostics.find((diagnostic) => diagnostic.key === 'posts');
  const sidecar = diagnostics.find((diagnostic) => diagnostic.key === 'content-dimensions');

  return [
    `${workspace.displayName} is currently ${freshness.label.toLowerCase()}.`,
    summary ? `${summary.label} is ${summary.stateLabel.toLowerCase()} at ${summary.path}. ${summary.impact}` : null,
    posts ? `${posts.label} is ${posts.stateLabel.toLowerCase()} at ${posts.path}. ${posts.impact}` : null,
    sidecar ? `${sidecar.label} is ${sidecar.stateLabel.toLowerCase()} at ${sidecar.path}. ${sidecar.impact}` : null,
    outputsState.status === 'ready'
      ? `${outputsState.filteredPosts.length} posts are in the current Outputs slice.`
      : outputsState.emptyMessage ?? 'Outputs are waiting on local files before the active slice becomes usable.',
    `Next: .\\Launch-MarketingDashboard.ps1 or npm.cmd run workspace:all, then use Reload app data to reread the local files without generating again.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function buildWorkspaceRecoverySnapshot(
  workspace: LocalWorkspaceRecord,
  freshness: WorkspaceFreshnessLike,
  outputsState: OutputsPageState,
  activePage: string,
): WorkspaceRecoverySnapshot {
  const files = buildWorkspaceFileDiagnostics(workspace);
  const nextActions = buildWorkspaceOperationActions(workspace, freshness);
  const issues = files
    .filter((file) => file.tone !== 'good' && (file.required || file.state === 'empty'))
    .map((file) => ({
      label: file.label,
      detail: file.impact,
      recovery: file.recovery,
    }));

  if (freshness.status === 'stale' || freshness.status === 'unknown') {
    issues.unshift({
      label: freshness.label,
      detail: freshness.detail,
      recovery: freshness.action,
    });
  }

  return {
    exportType: 'workspace-recovery-check',
    exportedAt: new Date().toISOString(),
    activePage,
    workspace: {
      id: workspace.id,
      displayName: workspace.displayName,
      status: workspace.status,
      sources: workspace.config.sources.length,
      workspacePath: workspace.workspacePath,
      summaryPath: workspace.outputPath,
      postsPath: workspace.postsPath,
      contentDimensionsPath: workspace.contentDimensionsFile.path,
    },
    freshness: {
      status: freshness.status,
      label: freshness.label,
      detail: freshness.detail,
      action: freshness.action,
    },
    outputs: {
      status: outputsState.status,
      filteredPosts: outputsState.filteredPosts.length,
      selection: buildOutputsSelection(outputsState),
      emptyMessage: outputsState.emptyMessage ?? null,
    },
    files,
    issues,
    nextActions,
  };
}

function buildSummaryDiagnostic(workspace: LocalWorkspaceRecord): WorkspaceFileDiagnostic {
  if (workspace.summaryFile.state === 'missing') {
    return {
      key: 'summary',
      label: 'Summary output',
      state: 'missing',
      stateLabel: 'Missing',
      required: true,
      path: workspace.outputPath,
      detail: workspace.summaryFile.detail,
      impact: 'Overview and freshness cannot trust the workspace snapshot until latest-summary.json exists again.',
      recovery:
        'Run .\\Launch-MarketingDashboard.ps1 or npm.cmd run workspace:all to recreate latest-summary.json, then use Reload app data.',
      tone: 'danger',
    };
  }

  if (workspace.summaryFile.state === 'empty') {
    return {
      key: 'summary',
      label: 'Summary output',
      state: 'empty',
      stateLabel: 'Empty',
      required: true,
      path: workspace.outputPath,
      detail: workspace.summaryFile.detail,
      impact: 'Overview can open, but the summary does not yet contain usable post rows for a trustworthy read.',
      recovery: 'Check that the source exports contain rows in the expected window, then regenerate the workspace outputs.',
      tone: 'warn',
    };
  }

  return {
    key: 'summary',
    label: 'Summary output',
    state: 'ready',
    stateLabel: 'Ready',
    required: true,
    path: workspace.outputPath,
    detail: workspace.summaryFile.detail,
    impact: 'Overview, freshness, and summary-based snapshot export all read from latest-summary.json.',
    recovery: 'Regenerate when the underlying local exports change, then reload the shell data.',
    tone: 'good',
  };
}

function buildPostsDiagnostic(workspace: LocalWorkspaceRecord): WorkspaceFileDiagnostic {
  if (workspace.postsFile.state === 'missing') {
    return {
      key: 'posts',
      label: 'Posts output',
      state: 'missing',
      stateLabel: 'Missing',
      required: true,
      path: workspace.postsPath,
      detail: workspace.postsFile.detail,
      impact: 'Outputs, analyst slices, and post inspection stay blocked until latest-posts.json returns.',
      recovery:
        'Run .\\Launch-MarketingDashboard.ps1 or npm.cmd run workspace:all to recreate latest-posts.json, then use Reload app data.',
      tone: 'danger',
    };
  }

  if (workspace.postsFile.state === 'empty') {
    return {
      key: 'posts',
      label: 'Posts output',
      state: 'empty',
      stateLabel: 'Empty',
      required: true,
      path: workspace.postsPath,
      detail: workspace.postsFile.detail,
      impact: 'Outputs can open, but there are no post rows for filters, month trends, or driver evidence yet.',
      recovery: 'Confirm the source exports still contain post rows, then regenerate the workspace outputs.',
      tone: 'warn',
    };
  }

  return {
    key: 'posts',
    label: 'Posts output',
    state: 'ready',
    stateLabel: 'Ready',
    required: true,
    path: workspace.postsPath,
    detail: workspace.postsFile.detail,
    impact: 'Outputs, analyst slices, and evidence panels all read from latest-posts.json.',
    recovery: 'Regenerate when the source exports move forward, then reload the shell data.',
    tone: 'good',
  };
}

function buildContentDimensionsDiagnostic(workspace: LocalWorkspaceRecord): WorkspaceFileDiagnostic {
  if (workspace.contentDimensionsFile.state === 'missing') {
    return {
      key: 'content-dimensions',
      label: 'Content dimensions sidecar',
      state: 'missing',
      stateLabel: 'Missing',
      required: false,
      path: workspace.contentDimensionsFile.path,
      detail: workspace.contentDimensionsFile.detail,
      impact: 'Optional. Campaign and label reading falls back to app default rules until a sidecar is added.',
      recovery: 'Create content-dimensions.json only when this workspace needs brand-specific campaign or label matching.',
      tone: 'neutral',
    };
  }

  if (workspace.contentDimensionsFile.state === 'empty') {
    return {
      key: 'content-dimensions',
      label: 'Content dimensions sidecar',
      state: 'empty',
      stateLabel: 'Empty',
      required: false,
      path: workspace.contentDimensionsFile.path,
      detail: workspace.contentDimensionsFile.detail,
      impact: 'Optional sidecar is present, but it is not changing campaign or label discovery yet.',
      recovery: 'Add campaign or label rules only when the default rulebook stops matching the brand language well enough.',
      tone: 'warn',
    };
  }

  return {
    key: 'content-dimensions',
    label: 'Content dimensions sidecar',
    state: 'ready',
    stateLabel: 'Ready',
    required: false,
    path: workspace.contentDimensionsFile.path,
    detail: workspace.contentDimensionsFile.detail,
    impact: 'Brand-specific campaign and label rules are active for Outputs, Settings, and analyst responses.',
    recovery: 'Edit the sidecar when local campaign or label language changes.',
    tone: 'good',
  };
}

function buildOutputsSelection(outputsState: OutputsPageState) {
  return [
    outputsState.selectedChannel,
    outputsState.selectedPillar,
    outputsState.selectedCampaign,
    outputsState.selectedLabel,
    outputsState.selectedMonth,
  ].join(' / ');
}

export function reloadDetailForWorkspaceOperations() {
  return RELOAD_DETAIL;
}
