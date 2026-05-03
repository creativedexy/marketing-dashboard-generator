import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resetApiKeySettingsForTests } from './api-key-settings';
import { resetBrowserWorkspacesForTests } from './browser-workspaces';
import { registerSavedBriefHandle, resetSavedBriefPersistenceForTests } from './investigation-briefs';
import type {
  LocalWorkspaceContentDimensions,
  LocalWorkspaceRecord,
  WorkspacePost,
  WorkspaceSummary,
} from './types';

function makePost({
  brandId,
  channel,
  publishedAt,
  description,
  pillar,
  totalEngagement,
  impressions,
  campaign,
  labels,
  format = 'Fixture',
}: {
  brandId: string;
  channel: string;
  publishedAt: string;
  description: string;
  pillar: string;
  totalEngagement: number;
  impressions: number;
  campaign?: string | null;
  labels?: string[];
  format?: string;
}): WorkspacePost {
  return {
    kind: 'post',
    brandId,
    channel,
    sourceKind: `${channel}-fixture`,
    sourceFile: `C:/fixtures/${brandId}-${channel}.json`,
    sourceId: `${brandId}-${channel}-${publishedAt}`,
    publishedAt,
    description,
    format,
    impressions,
    reach: Math.round(impressions * 0.7),
    clicks: Math.round(totalEngagement * 0.4),
    reactions: Math.round(totalEngagement * 0.5),
    comments: Math.round(totalEngagement * 0.1),
    shares: Math.round(totalEngagement * 0.05),
    saves: Math.round(totalEngagement * 0.02),
    totalEngagement,
    engagementRate: impressions > 0 ? totalEngagement / impressions : 0,
    postLink: `https://example.com/${brandId}/${channel}`,
    pillar,
    campaign,
    labels,
  };
}

function makeSummary(brandId: string, displayName: string, posts: WorkspacePost[]): WorkspaceSummary {
  const postsByChannel = new Map<string, WorkspacePost[]>();
  const postsByMonthChannel = new Map<string, WorkspacePost[]>();
  const postsByChannelPillar = new Map<string, WorkspacePost[]>();

  for (const post of posts) {
    postsByChannel.set(post.channel, [...(postsByChannel.get(post.channel) ?? []), post]);
    const monthKey = `${post.publishedAt.slice(0, 7)}:${post.channel}`;
    postsByMonthChannel.set(monthKey, [...(postsByMonthChannel.get(monthKey) ?? []), post]);
    const pillarKey = `${post.channel}:${post.pillar}`;
    postsByChannelPillar.set(pillarKey, [...(postsByChannelPillar.get(pillarKey) ?? []), post]);
  }

  const sortedTopPosts = [...posts]
    .sort((left, right) => right.totalEngagement - left.totalEngagement)
    .slice(0, 5)
    .map((post) => ({
      channel: post.channel,
      pillar: post.pillar ?? 'Unclassified',
      publishedAt: post.publishedAt,
      format: post.format,
      totalEngagement: post.totalEngagement,
      impressions: post.impressions,
      engagementRate: post.engagementRate,
      snippet: post.description,
      postLink: post.postLink,
    }));

  return {
    brandId,
    displayName,
    generatedAt: '2026-04-24T14:35:04.272Z',
    dateRange: {
      from: posts[posts.length - 1]?.publishedAt ?? '2026-04-01T00:00:00.000Z',
      to: posts[0]?.publishedAt ?? '2026-04-24T00:00:00.000Z',
    },
    posts: {
      total: posts.length,
      byChannel: [...postsByChannel.entries()].map(([channel, channelPosts]) => ({
        channel,
        posts: channelPosts.length,
        impressions: channelPosts.reduce((sum, post) => sum + post.impressions, 0),
        totalEngagement: channelPosts.reduce((sum, post) => sum + post.totalEngagement, 0),
      })),
    },
    topPosts: sortedTopPosts,
    monthlyByChannel: [...postsByMonthChannel.entries()].map(([key, monthPosts]) => {
      const [month, channel] = key.split(':');
      return {
        month: `${month}-01`,
        channel,
        posts: monthPosts.length,
        impressions: monthPosts.reduce((sum, post) => sum + post.impressions, 0),
        reach: monthPosts.reduce((sum, post) => sum + post.reach, 0),
        totalEngagement: monthPosts.reduce((sum, post) => sum + post.totalEngagement, 0),
        avgEngagementPerPost:
          monthPosts.reduce((sum, post) => sum + post.totalEngagement, 0) / monthPosts.length,
      };
    }),
    pillarMix: [...postsByChannelPillar.entries()].map(([key, pillarPosts]) => {
      const [channel, pillar] = key.split(':');
      return {
        channel,
        pillar,
        posts: pillarPosts.length,
        impressions: pillarPosts.reduce((sum, post) => sum + post.impressions, 0),
        totalEngagement: pillarPosts.reduce((sum, post) => sum + post.totalEngagement, 0),
        pct: pillarPosts.length / posts.length,
        avgEngagementPerPost:
          pillarPosts.reduce((sum, post) => sum + post.totalEngagement, 0) / pillarPosts.length,
      };
    }),
    linkedInDaily: [],
    taxonomyCoverage: {
      classified: posts.filter((post) => post.pillar && post.pillar !== 'Unclassified').length,
      unclassified: posts.filter((post) => !post.pillar || post.pillar === 'Unclassified').length,
    },
  };
}

function makeReadyWorkspace(id: string, displayName: string, posts: WorkspacePost[]): LocalWorkspaceRecord {
  const summary = makeSummary(id, displayName, posts);

  return {
    id,
    displayName,
    status: 'ready',
    config: {
      brandId: id,
      displayName,
      outputDir: `./outputs/${id}`,
      sources: [],
      taxonomy: [],
    },
    summaryFile: {
      path: `./outputs/${id}/latest-summary.json`,
      state: 'ready',
      detail: 'Summary ready',
      payload: summary,
    },
    postsFile: {
      path: `./outputs/${id}/latest-posts.json`,
      state: 'ready',
      detail: `${posts.length} posts loaded`,
      payload: posts,
    },
    contentDimensionsFile: {
      path: `./brand-workspaces/${id}/content-dimensions.json`,
      state: 'missing',
      detail: 'Optional sidecar not found - app default campaign and label rules are in use',
    },
    summary,
    posts,
    workspacePath: `./brand-workspaces/${id}/workspace.json`,
    outputPath: `./outputs/${id}/latest-summary.json`,
    postsPath: `./outputs/${id}/latest-posts.json`,
    statusDetail: 'Ready - 24 Apr',
  };
}

function withContentDimensions(
  workspace: LocalWorkspaceRecord,
  contentDimensions: LocalWorkspaceContentDimensions,
): LocalWorkspaceRecord {
  const campaignRules = contentDimensions.campaigns?.length ?? 0;
  const labelRules = contentDimensions.labels?.length ?? 0;

  return {
    ...workspace,
    contentDimensionsFile: {
      path: `./brand-workspaces/${workspace.id}/content-dimensions.json`,
      state: campaignRules + labelRules > 0 ? 'ready' : 'empty',
      detail:
        campaignRules + labelRules > 0
          ? `${campaignRules} campaign rules and ${labelRules} label rules loaded`
          : 'Optional sidecar is present but has no campaign or label rules',
      payload: contentDimensions,
    },
  };
}

function withGeneratedAt(workspace: LocalWorkspaceRecord, generatedAt: string): LocalWorkspaceRecord {
  const summary = workspace.summary ? { ...workspace.summary, generatedAt } : undefined;

  return {
    ...workspace,
    summary,
    summaryFile: summary
      ? {
          ...workspace.summaryFile,
          detail: `Summary ready - ${generatedAt}`,
          payload: summary,
        }
      : workspace.summaryFile,
  };
}

function makeMissingWorkspace(id: string, displayName: string): LocalWorkspaceRecord {
  return {
    id,
    displayName,
    status: 'missing-output',
    config: {
      brandId: id,
      displayName,
      outputDir: `./outputs/${id}`,
      sources: [],
      taxonomy: [],
    },
    summaryFile: {
      path: `./outputs/${id}/latest-summary.json`,
      state: 'missing',
      detail: 'File missing - run the launcher to generate it',
    },
    postsFile: {
      path: `./outputs/${id}/latest-posts.json`,
      state: 'missing',
      detail: 'File missing - run the launcher to generate it',
    },
    contentDimensionsFile: {
      path: `./brand-workspaces/${id}/content-dimensions.json`,
      state: 'missing',
      detail: 'Optional sidecar not found - app default campaign and label rules are in use',
    },
    workspacePath: `./brand-workspaces/${id}/workspace.json`,
    outputPath: `./outputs/${id}/latest-summary.json`,
    postsPath: `./outputs/${id}/latest-posts.json`,
    statusDetail: 'No generated outputs yet',
  };
}

function makeMissingPostsWorkspace(
  id: string,
  displayName: string,
  posts: WorkspacePost[],
): LocalWorkspaceRecord {
  const summary = makeSummary(id, displayName, posts);

  return {
    id,
    displayName,
    status: 'partial-output',
    config: {
      brandId: id,
      displayName,
      outputDir: `./outputs/${id}`,
      sources: [],
      taxonomy: [],
    },
    summaryFile: {
      path: `./outputs/${id}/latest-summary.json`,
      state: 'ready',
      detail: 'Summary ready',
      payload: summary,
    },
    postsFile: {
      path: `./outputs/${id}/latest-posts.json`,
      state: 'missing',
      detail: 'File missing - run the launcher to generate it',
    },
    contentDimensionsFile: {
      path: `./brand-workspaces/${id}/content-dimensions.json`,
      state: 'missing',
      detail: 'Optional sidecar not found - app default campaign and label rules are in use',
    },
    summary,
    workspacePath: `./brand-workspaces/${id}/workspace.json`,
    outputPath: `./outputs/${id}/latest-summary.json`,
    postsPath: `./outputs/${id}/latest-posts.json`,
    statusDetail: 'Posts missing - outputs view is unavailable',
  };
}

async function renderApp(workspaces: LocalWorkspaceRecord[]) {
  vi.resetModules();
  window.localStorage.setItem('marketing-dashboard-generator.has-entered-app.v1', 'true');
  vi.doMock('./workspace-loader', () => ({
    loadWorkspaceRegistry: () => workspaces,
    getInitialActiveWorkspaceId: () => workspaces[0]?.id ?? null,
  }));

  const { App } = await import('./App');
  const user = userEvent.setup();

  return {
    user,
    ...render(<App />),
  };
}

function mockFileSavePicker() {
  const savedFiles = new Map<
    string,
    {
      content: string;
      missing: boolean;
    }
  >();
  const write = vi.fn(async (_value: string) => undefined);
  const close = vi.fn(async () => undefined);
  const createWritable = vi.fn(async () => ({
    write: async (value: string) => {
      write(value);
      savedFiles.set('latest', {
        content: value,
        missing: false,
      });
    },
    close,
  }));
  const handle = {
    name: 'saved-investigation-brief.md',
    createWritable,
    getFile: vi.fn(async () => {
      const latest = savedFiles.get('latest');
      if (!latest || latest.missing) {
        throw new DOMException('File not found', 'NotFoundError');
      }

      return {
        text: async () => latest.content,
      } as File;
    }),
  };
  const showSaveFilePicker = vi.fn(async () => handle);

  Object.defineProperty(window, 'showSaveFilePicker', {
    configurable: true,
    value: showSaveFilePicker,
  });

  return {
    showSaveFilePicker,
    write,
    close,
    handle,
    replaceContent(content: string) {
      savedFiles.set('latest', {
        content,
        missing: false,
      });
    },
    markMissing() {
      const latest = savedFiles.get('latest');
      if (latest) {
        latest.missing = true;
      }
    },
  };
}

function mockOpenFilePicker(fileName = 'relinked-brief.md', content = '# Relinked brief') {
  const handle = {
    name: fileName,
    getFile: vi.fn(async () =>
      ({
        text: async () => content,
      }) as File,
    ),
  };
  const showOpenFilePicker = vi.fn(async () => [handle]);

  Object.defineProperty(window, 'showOpenFilePicker', {
    configurable: true,
    value: showOpenFilePicker,
  });

  return {
    showOpenFilePicker,
    handle,
  };
}

function getTrendButton(label: string) {
  return screen
    .getAllByRole('button')
    .find(
      (element) =>
        element.className.includes('trend-row') &&
        element.textContent?.trim().startsWith(label),
    ) as HTMLButtonElement;
}

function getDriverRow(label: string) {
  return screen
    .getAllByRole('button')
    .find(
      (element) =>
        element.className.includes('driver-row') &&
        element.textContent?.trim().startsWith(label),
    ) as HTMLButtonElement;
}

describe('App workspace outputs flow', () => {
  beforeEach(async () => {
    await resetSavedBriefPersistenceForTests();
    resetApiKeySettingsForTests();
    resetBrowserWorkspacesForTests();
    window.localStorage.removeItem('marketing-dashboard-generator.has-entered-app.v1');
    window.history.replaceState(null, '', '/');
    Reflect.deleteProperty(window, 'showSaveFilePicker');
  });

  const alphaPosts = [
    makePost({
      brandId: 'alpha',
      channel: 'linkedin',
      publishedAt: '2026-04-22T09:00:00.000Z',
      description: 'Alpha hero campaign post',
      pillar: 'Thought Leadership',
      totalEngagement: 120,
      impressions: 1200,
    }),
    makePost({
      brandId: 'alpha',
      channel: 'facebook',
      publishedAt: '2026-04-18T09:00:00.000Z',
      description: 'Alpha community spotlight',
      pillar: 'Community',
      totalEngagement: 80,
      impressions: 1000,
    }),
    makePost({
      brandId: 'alpha',
      channel: 'linkedin',
      publishedAt: '2026-03-15T09:00:00.000Z',
      description: 'Alpha spring update',
      pillar: 'Thought Leadership',
      totalEngagement: 60,
      impressions: 900,
    }),
    makePost({
      brandId: 'alpha',
      channel: 'facebook',
      publishedAt: '2026-03-04T09:00:00.000Z',
      description: 'Alpha March community recap',
      pillar: 'Community',
      totalEngagement: 100,
      impressions: 950,
    }),
  ];

  const betaPosts = [
    makePost({
      brandId: 'beta',
      channel: 'instagram',
      publishedAt: '2026-04-20T12:00:00.000Z',
      description: 'Beta retention reel',
      pillar: 'Customer Story',
      totalEngagement: 140,
      impressions: 1500,
    }),
    makePost({
      brandId: 'beta',
      channel: 'facebook',
      publishedAt: '2026-04-10T12:00:00.000Z',
      description: 'Beta event recap',
      pillar: 'Events',
      totalEngagement: 45,
      impressions: 800,
    }),
  ];

  const deltaPosts = [
    makePost({
      brandId: 'delta',
      channel: 'linkedin',
      publishedAt: '2026-04-14T12:00:00.000Z',
      description: 'Delta founder note',
      pillar: 'Unclassified',
      totalEngagement: 90,
      impressions: 1000,
    }),
    makePost({
      brandId: 'delta',
      channel: 'facebook',
      publishedAt: '2026-04-02T12:00:00.000Z',
      description: 'Delta April update',
      pillar: 'Unclassified',
      totalEngagement: 40,
      impressions: 700,
    }),
    makePost({
      brandId: 'delta',
      channel: 'linkedin',
      publishedAt: '2026-03-08T12:00:00.000Z',
      description: 'Delta March update',
      pillar: 'Unclassified',
      totalEngagement: 70,
      impressions: 900,
    }),
  ];

  const auditPosts = [
    makePost({
      brandId: 'audit',
      channel: 'linkedin',
      publishedAt: '2026-04-12T09:00:00.000Z',
      description: 'Pay it Forward launch invites local charities to share community stories',
      pillar: 'Community',
      totalEngagement: 240,
      impressions: 1800,
      format: 'Static image',
    }),
    makePost({
      brandId: 'audit',
      channel: 'facebook',
      publishedAt: '2026-05-02T09:00:00.000Z',
      description: 'Pay it Forward winner story celebrates a charity supporter',
      pillar: 'Community',
      totalEngagement: 160,
      impressions: 900,
      format: 'Video',
    }),
    makePost({
      brandId: 'audit',
      channel: 'linkedin',
      publishedAt: '2026-04-20T09:00:00.000Z',
      description: 'Broker risk resilience briefing from the CEO at an industry conference',
      pillar: 'Thought Leadership',
      totalEngagement: 90,
      impressions: 2100,
      campaign: 'Business & Industry',
      labels: ['Boardroom proof'],
    }),
    makePost({
      brandId: 'audit',
      channel: 'instagram',
      publishedAt: '2026-05-10T09:00:00.000Z',
      description: 'Quiet office update from the week',
      pillar: 'Unclassified',
      totalEngagement: 20,
      impressions: 700,
    }),
  ];

  it('updates outputs content and resets filters when the active workspace changes', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const beta = makeReadyWorkspace('beta', 'Beta Org', betaPosts);
    const { user } = await renderApp([alpha, beta]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));

    expect(screen.getAllByText('Alpha hero campaign post').length).toBeGreaterThan(0);

    await user.selectOptions(screen.getByLabelText('Current slice'), 'linkedin');
    await user.selectOptions(screen.getByLabelText('Tagged theme'), 'Thought Leadership');
    await user.click(getTrendButton('Mar 2026'));

    expect(screen.getByLabelText('Current slice')).toHaveValue('linkedin');
    expect(screen.getByLabelText('Tagged theme')).toHaveValue('Thought Leadership');
    expect(screen.getByLabelText('Trend window')).toHaveValue('2026-03');

    await user.click(screen.getByRole('button', { name: /Beta Org/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Beta retention reel').length).toBeGreaterThan(0);
    });

    expect(screen.getByLabelText('Current slice')).toHaveValue('all');
    expect(screen.getByLabelText('Tagged theme')).toHaveValue('all');
    expect(screen.getByLabelText('Trend window')).toHaveValue('all');
  });

  it('shows a clear missing outputs state for workspaces that have not been generated yet', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const gamma = makeMissingWorkspace('gamma', 'Gamma Team');
    const { user } = await renderApp([alpha, gamma]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(screen.getByRole('button', { name: /Gamma Team/i }));

    await waitFor(() => {
      expect(screen.getByText('Gamma Team has not been generated yet.')).toBeInTheDocument();
    });
    expect(screen.getByText(/neither the summary nor post outputs were found/i)).toBeInTheDocument();
    expect(screen.getAllByText('./outputs/gamma/latest-posts.json').length).toBeGreaterThan(0);
  });

  it('shows current workspace outputs as fresh when generated recently', async () => {
    const alpha = withGeneratedAt(
      makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts),
      new Date().toISOString(),
    );

    await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getAllByLabelText('Active workspace freshness: Fresh output').length).toBeGreaterThan(0);
    });
    expect(screen.getByText(/Loaded from local summary and post files/i)).toBeInTheDocument();
    expect(screen.getByText(/Summary and posts were both found locally/i)).toBeInTheDocument();
  });

  it('shows stale workspace guidance without implying a reload regenerates files', async () => {
    const staleGeneratedAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const alpha = withGeneratedAt(makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts), staleGeneratedAt);

    await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getAllByLabelText('Active workspace freshness: Stale output').length).toBeGreaterThan(0);
    });
    expect(screen.getByText(/Refresh before time-sensitive analysis/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Rereads current local workspace, summary, posts, and sidecar files in the shell only/i),
    ).toBeInTheDocument();
  });

  it('shows a workspace operations desk with file recovery detail and a workspace-check export', async () => {
    const gamma = makeMissingPostsWorkspace('gamma', 'Gamma Team', alphaPosts);
    const { user } = await renderApp([gamma]);

    await user.click(screen.getByRole('button', { name: /Workspaces/ }));

    expect(screen.getByRole('button', { name: 'Export workspace check' })).toBeInTheDocument();
    expect(screen.getByText(/Active workspace operations for Gamma Team/i)).toBeInTheDocument();
    expect(screen.getAllByText('Generate outputs only').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Topbar > Reload app data').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/It does not generate replacement outputs/i).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Outputs, analyst slices, and post inspection stay blocked until latest-posts\.json returns/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Optional\. Campaign and label reading falls back to app default rules until a sidecar is added/i),
    ).toBeInTheDocument();
  });

  it('creates a browser workspace from uploaded CSV files and opens it in the dashboard shell', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);
    const csv = [
      'Date,Impressions (organic),Unique impressions (organic),Clicks (organic),Reactions (organic),Comments (organic),Shares (organic),Post ID',
      '2026-04-12,1000,800,50,80,10,5,Launch Post',
    ].join('\n');

    await user.click(screen.getByRole('button', { name: /Workspaces/ }));
    await user.clear(screen.getByLabelText('Workspace name'));
    await user.type(screen.getByLabelText('Workspace name'), 'Online Alpha');
    await user.upload(
      screen.getByLabelText('Upload CSV exports'),
      new File([csv], 'linkedin.csv', { type: 'text/csv' }),
    );

    await waitFor(() => {
      expect(screen.getByText(/Online Alpha \/ Overview/i)).toBeInTheDocument();
    });
    expect(screen.getAllByText('Online Alpha').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Browser upload LinkedIn item li_launch_post/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Fresh output \/ 12 Apr 2026 - 12 Apr 2026/i).length).toBeGreaterThan(0);
  });

  it('shows the public landing page and routes into CSV import onboarding', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    vi.resetModules();
    vi.doMock('./workspace-loader', () => ({
      loadWorkspaceRegistry: () => [alpha],
      getInitialActiveWorkspaceId: () => alpha.id,
    }));
    const { App } = await import('./App');
    const user = userEvent.setup();

    render(<App />);

    expect(screen.getByRole('heading', { name: /Local marketing dashboards from messy social exports/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Local app highlights')).toHaveTextContent('1local workspace detected');

    await user.click(screen.getByRole('button', { name: 'Import CSVs' }));

    expect(screen.getByText(/Alpha Co \/ Workspaces/i)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Browser upload workspace' })).toBeInTheDocument();
    expect(window.localStorage.getItem('marketing-dashboard-generator.has-entered-app.v1')).toBe('true');
  });

  it('saves and clears local API key settings from the Settings page', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    vi.resetModules();
    vi.doMock('./workspace-loader', () => ({
      loadWorkspaceRegistry: () => [alpha],
      getInitialActiveWorkspaceId: () => alpha.id,
    }));
    const { App } = await import('./App');
    const user = userEvent.setup();

    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Configure keys' }));

    await user.type(screen.getByLabelText(/OpenAI API key/i), 'sk-test-1234567890');
    await user.type(screen.getByLabelText(/Preferred model/i), 'gpt-test-model');
    await user.click(screen.getByRole('button', { name: 'Save API key settings' }));

    expect(screen.getByText(/1 provider key saved locally/i)).toBeInTheDocument();
    expect(window.localStorage.getItem('marketing-dashboard-generator.api-key-settings.v1')).toContain('sk-test-1234567890');

    await user.click(screen.getByRole('button', { name: 'Clear local keys' }));

    expect(screen.getByText(/Local provider keys cleared from this browser/i)).toBeInTheDocument();
    expect(window.localStorage.getItem('marketing-dashboard-generator.api-key-settings.v1')).toBeNull();
  });

  it('renders the redesigned Analytics and Sheets surfaces from active workspace outputs', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Analytics/ }));

    expect(screen.getAllByRole('heading', { name: 'Analytics' }).length).toBeGreaterThan(0);
    expect(screen.getByText(/Campaign-first evidence from local post rows/i)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Campaign analytics evidence/i })).toBeInTheDocument();
    expect(screen.getByText('Benchmark checkpoint')).toBeInTheDocument();
    expect(screen.getByText(/Paid spend is not present in the current generated post output/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Sheets/ }));

    expect(screen.getAllByRole('heading', { name: 'Sheets' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('tab', { name: 'Master sheet' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Master sheet' })).toBeInTheDocument();
    expect(screen.getAllByText(/Alpha hero campaign post/i).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: 'Raw vs cleaned' }));

    expect(screen.getByRole('table', { name: 'Raw versus cleaned files' })).toBeInTheDocument();
    expect(screen.getByText(/Source files and the generated files they feed/i)).toBeInTheDocument();
  });

  it('keeps freshness guidance scoped to the active workspace', async () => {
    const staleGeneratedAt = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const alpha = withGeneratedAt(makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts), staleGeneratedAt);
    const beta = withGeneratedAt(makeReadyWorkspace('beta', 'Beta Org', betaPosts), new Date().toISOString());
    const { user } = await renderApp([alpha, beta]);

    expect(screen.getAllByLabelText('Active workspace freshness: Stale output').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /Beta Org/i }));

    await waitFor(() => {
      expect(screen.getAllByLabelText('Active workspace freshness: Fresh output').length).toBeGreaterThan(0);
    });
  });

  it('lets you tuck away and reopen the analyst chat panel', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    expect(screen.getByRole('complementary', { name: /Analyst panel/i })).toBeInTheDocument();

    const tuckButton = screen.getByRole('button', { name: /Tuck away analyst chat panel/i });
    expect(tuckButton).toHaveAttribute('aria-expanded', 'true');

    await user.click(tuckButton);

    expect(screen.queryByRole('complementary', { name: /Analyst panel/i })).not.toBeInTheDocument();

    const showButton = screen.getByRole('button', { name: /Show analyst chat panel/i });
    expect(showButton).toHaveAttribute('aria-expanded', 'false');

    await user.click(showButton);

    expect(screen.getByRole('complementary', { name: /Analyst panel/i })).toBeInTheDocument();
  });

  it('marks missing workspace freshness as needing generation', async () => {
    const gamma = makeMissingWorkspace('gamma', 'Gamma Team');

    await renderApp([gamma]);

    await waitFor(() => {
      expect(screen.getAllByLabelText('Active workspace freshness: Needs generation').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/No generated summary or post outputs were found for this workspace/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText('.\\Launch-MarketingDashboard.ps1').length).toBeGreaterThan(0);
  });

  it('renders GA-style overview modules for trends, comparisons, and post opportunities', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getByText('Performance over time')).toBeInTheDocument();
    });
    expect(screen.getByText('Market desk overview')).toBeInTheDocument();
    expect(screen.getByText('MoM engagement')).toBeInTheDocument();
    expect(screen.getByText('Dimension rules')).toBeInTheDocument();
    expect(screen.getByText('Latest delta')).toBeInTheDocument();
    expect(screen.getByText('Month comparison')).toBeInTheDocument();
    expect(screen.getByText('Post opportunity map')).toBeInTheDocument();
    expect(screen.getByText('Content audit lens')).toBeInTheDocument();
    expect(screen.getAllByText('Hidden gems').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Impr.' })).toBeInTheDocument();
    expect(screen.getAllByText('Alpha March community recap').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Impr.' }));

    expect(screen.getByLabelText('Impressions over time')).toBeInTheDocument();
  });

  it('renders campaign and label audit reads with honest local source semantics', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);

    await renderApp([audit]);

    await waitFor(() => {
      expect(screen.getByText('Content audit lens')).toBeInTheDocument();
    });
    expect(screen.getByText('Share of voice vs engagement')).toBeInTheDocument();
    expect(screen.getAllByText('Pay it Forward').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Business & Industry').length).toBeGreaterThan(0);
    expect(screen.getAllByText('App default').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Explicit field').length).toBeGreaterThan(0);
    expect(screen.getByText('Campaign seasonality')).toBeInTheDocument();
    expect(screen.getByText('Label opportunities')).toBeInTheDocument();
    expect(screen.getByText('Boardroom proof')).toBeInTheDocument();
  });

  it('puts minimal KPIs and data trust before the decision table', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);
    const { user } = await renderApp([audit]);

    await waitFor(() => {
      expect(screen.getByText('Decision readiness')).toBeInTheDocument();
    });
    expect(screen.getByText('Minimal KPI summary')).toBeInTheDocument();
    expect(screen.getAllByText('Data trust').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Conversions / CPA').length).toBeGreaterThan(0);
    expect(screen.getByText('Paid metrics')).toBeInTheDocument();
    expect(screen.getByText(/Spend, conversions, and CPA require paid export fields/i)).toBeInTheDocument();
    expect(screen.getByText('Decision table')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Attach readiness' }));

    expect(screen.getByText('Attached context')).toBeInTheDocument();
    expect(screen.getAllByText('Dashboard readiness').length).toBeGreaterThan(0);
  });

  it('renders a deterministic decision table with honest unavailable spend data', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);
    const { user } = await renderApp([audit]);

    await waitFor(() => {
      expect(screen.getByText('Decision table')).toBeInTheDocument();
    });
    expect(screen.getByText(/Campaign verdicts from local reach, engagement, trend, and source confidence/i)).toBeInTheDocument();
    expect(screen.getAllByText('Spend').length).toBeGreaterThan(0);
    expect(screen.getAllByText('n/a').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pay it Forward').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Expand').length).toBeGreaterThan(0);

    await user.click(screen.getAllByRole('button', { name: 'Attach' })[0]);

    expect(screen.getByText('Attached context')).toBeInTheDocument();
    expect(screen.getByText(/decision table verdict/i)).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Open' })[0]);

    expect(screen.getByRole('heading', { name: 'Outputs' })).toBeInTheDocument();
    expect(screen.getByLabelText('Campaign')).toHaveValue('Business & Industry');
  });

  it('attaches selected campaign audit evidence for analyst follow-up', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);
    const { user } = await renderApp([audit]);

    await user.click(screen.getAllByRole('button', { name: 'Select campaign Pay it Forward' })[0]);
    await user.click(screen.getByRole('button', { name: 'Attach selected insight' }));

    expect(screen.getByText('Attached context')).toBeInTheDocument();
    expect(screen.getAllByText('Pay it Forward campaign insight').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/from latest-posts\.json/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/share-of-voice efficiency/i).length).toBeGreaterThan(0);
  });

  it('opens the selected audit top post in the Outputs inspection panel', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);
    const { user } = await renderApp([audit]);

    await user.click(screen.getAllByRole('button', { name: 'Select campaign Pay it Forward' })[0]);
    await user.click(screen.getByRole('button', { name: 'Inspect top post' }));

    expect(screen.getByRole('heading', { name: 'Outputs' })).toBeInTheDocument();
    expect(screen.getByLabelText('Current slice')).toHaveValue('linkedin');
    expect(screen.getByLabelText('Trend window')).toHaveValue('2026-04');
    expect(screen.getByText('Post inspection')).toBeInTheDocument();
    expect(screen.getAllByText('Pay it Forward launch invites local charities to share community stories').length).toBeGreaterThan(0);
  });

  it('treats campaign and label as first-class flexible Outputs filters', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);
    const { user } = await renderApp([audit]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));

    expect(screen.getByLabelText('Campaign')).toBeInTheDocument();
    expect(screen.getByLabelText('Label')).toBeInTheDocument();
    expect(screen.getByText(/first-class dimensions, but the taxonomy remains flexible/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Campaign'), 'Pay it Forward');

    expect(screen.getByLabelText('Campaign')).toHaveValue('Pay it Forward');
    expect(screen.getAllByText('Pay it Forward launch invites local charities to share community stories').length).toBeGreaterThan(0);
    expect(screen.queryByText('Broker risk resilience briefing from the CEO at an industry conference')).not.toBeInTheDocument();
    expect(screen.getAllByText('App default').length).toBeGreaterThan(0);

    await user.selectOptions(screen.getByLabelText('Label'), 'Video');

    expect(screen.getByLabelText('Label')).toHaveValue('Video');
    expect(screen.getAllByText('Pay it Forward winner story celebrates a charity supporter').length).toBeGreaterThan(0);
    expect(screen.queryByText('Pay it Forward launch invites local charities to share community stories')).not.toBeInTheDocument();
  });

  it('falls back to app default campaign and label rules when the sidecar is missing', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);
    const { user } = await renderApp([audit]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.selectOptions(screen.getByLabelText('Campaign'), 'Pay it Forward');

    expect(screen.getAllByText('App default').length).toBeGreaterThan(0);
    expect(screen.getByText(/Optional sidecar not found - app default campaign and label rules are in use/i)).toBeInTheDocument();
    expect(screen.getAllByText('Pay it Forward launch invites local charities to share community stories').length).toBeGreaterThan(0);
  });

  it('uses workspace content-dimensions sidecar rules for campaign and label filters', async () => {
    const sidecarPosts = [
      makePost({
        brandId: 'sidecar',
        channel: 'linkedin',
        publishedAt: '2026-04-18T09:00:00.000Z',
        description: 'Arc Renewal open day invited alumni donors into a stewardship circle',
        pillar: 'Community',
        totalEngagement: 180,
        impressions: 1300,
      }),
      makePost({
        brandId: 'sidecar',
        channel: 'facebook',
        publishedAt: '2026-04-08T09:00:00.000Z',
        description: 'Routine office update from the local team',
        pillar: 'Unclassified',
        totalEngagement: 18,
        impressions: 600,
      }),
    ];
    const sidecar = withContentDimensions(makeReadyWorkspace('sidecar', 'Sidecar Org', sidecarPosts), {
      version: 1,
      campaigns: [
        {
          name: 'Arc Renewal',
          matchAny: ['arc renewal'],
          role: 'Workspace campaign rule for the renewal push.',
        },
      ],
      labels: [
        {
          name: 'Legacy donor',
          matchAny: ['alumni donors', 'stewardship circle'],
          role: 'Workspace label rule for donor crossover posts.',
        },
      ],
    });
    const { user } = await renderApp([sidecar]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.selectOptions(screen.getByLabelText('Campaign'), 'Arc Renewal');

    expect(screen.getByLabelText('Campaign')).toHaveValue('Arc Renewal');
    expect(screen.getAllByText('Workspace rule').length).toBeGreaterThan(0);
    expect(screen.getByText(/1 campaign rules and 1 label rules loaded/i)).toBeInTheDocument();
    expect(screen.getAllByText('Arc Renewal open day invited alumni donors into a stewardship circle').length).toBeGreaterThan(0);

    await user.selectOptions(screen.getByLabelText('Label'), 'Legacy donor');

    expect(screen.getByLabelText('Label')).toHaveValue('Legacy donor');
    expect(screen.queryByText('Routine office update from the local team')).not.toBeInTheDocument();
  });

  it('keeps sidecar rules scoped by workspace and lets explicit campaign fields win', async () => {
    const sharedPostCopy = 'Arc Renewal open day invited alumni donors into a stewardship circle';
    const sidecar = withContentDimensions(
      makeReadyWorkspace('sidecar', 'Sidecar Org', [
        makePost({
          brandId: 'sidecar',
          channel: 'linkedin',
          publishedAt: '2026-04-18T09:00:00.000Z',
          description: sharedPostCopy,
          pillar: 'Community',
          totalEngagement: 180,
          impressions: 1300,
        }),
      ]),
      {
        campaigns: [{ name: 'Arc Renewal', matchAny: ['arc renewal'] }],
        labels: [{ name: 'Legacy donor', matchAny: ['alumni donors'] }],
      },
    );
    const plain = makeReadyWorkspace('plain', 'Plain Org', [
      makePost({
        brandId: 'plain',
        channel: 'linkedin',
        publishedAt: '2026-04-18T09:00:00.000Z',
        description: sharedPostCopy,
        pillar: 'Community',
        totalEngagement: 90,
        impressions: 900,
      }),
    ]);
    const explicit = withContentDimensions(
      makeReadyWorkspace('explicit', 'Explicit Org', [
        makePost({
          brandId: 'explicit',
          channel: 'linkedin',
          publishedAt: '2026-04-20T09:00:00.000Z',
          description: 'Arc Renewal launch update from the campaign office',
          pillar: 'Community',
          totalEngagement: 150,
          impressions: 1000,
          campaign: 'Official Launch',
        }),
      ]),
      {
        campaigns: [{ name: 'Arc Renewal', matchAny: ['arc renewal'] }],
      },
    );
    const { user } = await renderApp([sidecar, plain, explicit]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));

    expect(screen.getByLabelText('Campaign').textContent).toContain('Arc Renewal');

    await user.click(screen.getByRole('button', { name: /Plain Org/i }));

    expect(screen.getByLabelText('Campaign').textContent).not.toContain('Arc Renewal');

    await user.click(screen.getByRole('button', { name: /Explicit Org/i }));

    expect(screen.getByLabelText('Campaign').textContent).toContain('Official Launch');
    expect(screen.getByLabelText('Campaign').textContent).not.toContain('Arc Renewal');

    await user.selectOptions(screen.getByLabelText('Campaign'), 'Official Launch');

    expect(screen.getAllByText('Explicit field').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Arc Renewal launch update from the campaign office').length).toBeGreaterThan(0);
  });

  it('turns Settings into a practical defaults-only rule desk when the sidecar is missing', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);
    const { user } = await renderApp([audit]);

    await user.click(screen.getAllByRole('button', { name: /Settings/ })[0]);

    expect(screen.getByText('Content dimension rule desk')).toBeInTheDocument();
    expect(screen.getAllByText('Defaults only').length).toBeGreaterThan(0);
    expect(screen.getByText(/No content-dimensions\.json file was found for Audit Org/i)).toBeInTheDocument();
    expect(screen.getByText(/Explicit fields -> workspace sidecar -> app defaults -> unassigned/i)).toBeInTheDocument();
  });

  it('shows live workspace rule examples and fallback counts inside the Settings rule desk', async () => {
    const sidecar = withContentDimensions(
      makeReadyWorkspace('sidecar', 'Sidecar Org', [
        makePost({
          brandId: 'sidecar',
          channel: 'linkedin',
          publishedAt: '2026-04-18T09:00:00.000Z',
          description: 'Arc Renewal community update with trusted local partners',
          pillar: 'Community',
          totalEngagement: 180,
          impressions: 1300,
        }),
      ]),
      {
        version: 1,
        campaigns: [
          {
            name: 'Arc Renewal',
            matchAny: ['arc renewal'],
            role: 'Workspace campaign rule for the renewal push.',
          },
        ],
        labels: [
          {
            name: 'Trusted partner',
            matchAny: ['trusted local partners'],
            role: 'Workspace label rule for partner-led proof.',
          },
        ],
      },
    );
    const { user } = await renderApp([sidecar]);

    await user.click(screen.getAllByRole('button', { name: /Settings/ })[0]);

    expect(screen.getAllByText('Sidecar live').length).toBeGreaterThan(0);
    expect(screen.getByText(/Workspace campaign rules/i)).toBeInTheDocument();
    expect(screen.getByText(/Workspace label rules/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Arc Renewal/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Trusted partner/i).length).toBeGreaterThan(0);
  });

  it('distinguishes an empty sidecar from a missing one inside the Settings rule desk', async () => {
    const emptySidecar = withContentDimensions(makeReadyWorkspace('empty', 'Empty Org', auditPosts), {
      version: 1,
      campaigns: [],
      labels: [],
    });
    const { user } = await renderApp([emptySidecar]);

    await user.click(screen.getAllByRole('button', { name: /Settings/ })[0]);

    expect(screen.getAllByText('Empty sidecar').length).toBeGreaterThan(0);
    expect(screen.getByText(/The sidecar file exists for Empty Org, but it is not changing campaign or label discovery yet/i)).toBeInTheDocument();
  });

  it('attaches campaign and label slices with source provenance', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);
    const { user } = await renderApp([audit]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.selectOptions(screen.getByLabelText('Campaign'), 'Pay it Forward');
    await user.click(screen.getByRole('button', { name: 'Attach campaign slice' }));

    expect(screen.getByText('Attached context')).toBeInTheDocument();
    expect(screen.getAllByText('Pay it Forward campaign slice').length).toBeGreaterThan(0);
    expect(screen.getByText(/first-class flexible dimension/i)).toBeInTheDocument();
    expect(screen.getByText(/App default provenance/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Label'), 'Video');
    await user.click(screen.getByRole('button', { name: 'Attach label slice' }));

    expect(screen.getAllByText('Video label slice').length).toBeGreaterThan(0);
    expect(screen.getByText(/first-class flexible label/i)).toBeInTheDocument();
  });

  it('lets you attach hidden-gem quadrant posts as analyst context', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: 'Attach hidden gems' }));

    expect(screen.getByText('Attached context')).toBeInTheDocument();
    expect(screen.getAllByText('Hidden gem posts').length).toBeGreaterThan(0);
    expect(screen.getByText(/above-typical engagement rate/i)).toBeInTheDocument();
  });

  it('opens an Outputs month slice from the overview trend chart', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: 'Open Mar 2026 trend slice' }));

    expect(screen.getByRole('heading', { name: 'Outputs' })).toBeInTheDocument();
    expect(screen.getByLabelText('Trend window')).toHaveValue('2026-03');
    expect(screen.getAllByText('Alpha spring update').length).toBeGreaterThan(0);
    expect(screen.queryByText('Alpha hero campaign post')).not.toBeInTheDocument();
  });

  it('opens an Outputs driver evidence slice from an overview channel comparison row', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: 'Open LinkedIn comparison slice' }));

    expect(screen.getByRole('heading', { name: 'Outputs' })).toBeInTheDocument();
    expect(screen.getByLabelText('Current slice')).toHaveValue('linkedin');
    expect(screen.getByLabelText('Trend window')).toHaveValue('2026-04');
    expect(screen.getByText(/LinkedIn shows \+60 engagement and 0 posts in Apr 2026 versus Mar 2026/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Attach evidence pack' })).toBeEnabled();
  });

  it('opens hidden-gem overview posts in the Outputs post inspection panel', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Inspect hidden gem Alpha March community recap/i }));

    expect(screen.getByRole('heading', { name: 'Outputs' })).toBeInTheDocument();
    expect(screen.getByLabelText('Current slice')).toHaveValue('facebook');
    expect(screen.getByLabelText('Trend window')).toHaveValue('2026-03');
    expect(screen.getByText('Post inspection')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha March community recap').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Attach inspected post' })).toBeEnabled();
  });

  it('attaches richer overview month comparison evidence for analyst follow-up', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: 'Attach comparison' }));

    expect(screen.getByText('Attached context')).toBeInTheDocument();
    expect(screen.getAllByText('Month comparison').length).toBeGreaterThan(0);
    expect(screen.getByText(/from latest-summary\.json/i)).toBeInTheDocument();
    expect(screen.getByText(/Channel evidence: LinkedIn/i)).toBeInTheDocument();
  });

  it('renders outputs from local fixture posts including trends and the recent post list', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));

    expect(screen.getByText('Top post highlight')).toBeInTheDocument();
    expect(screen.getByText('Recent posts')).toBeInTheDocument();
    expect(screen.getByText('Monthly trend summary')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha hero campaign post').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Apr 2026').length).toBeGreaterThan(0);
  });

  it('renders a denser comparison desk for channels, campaigns, labels, and months', async () => {
    const audit = makeReadyWorkspace('audit', 'Audit Org', auditPosts);
    const { user } = await renderApp([audit]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));

    expect(screen.getByText('Comparison desk')).toBeInTheDocument();
    expect(screen.getByText('Channel scan')).toBeInTheDocument();
    expect(screen.getByText('Campaign scan')).toBeInTheDocument();
    expect(screen.getByText('Label scan')).toBeInTheDocument();
    expect(screen.getByText('Month scan')).toBeInTheDocument();
    expect(screen.getAllByText('Pay it Forward').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Business & Industry').length).toBeGreaterThan(0);
    expect(screen.getAllByText('May 2026').length).toBeGreaterThan(0);
  });

  it('lets you drill into a month trend and narrows the visible posts for that slice', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getTrendButton('Mar 2026'));

    expect(screen.getByLabelText('Trend window')).toHaveValue('2026-03');
    expect(screen.getByText('Active slice')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha spring update').length).toBeGreaterThan(0);
    expect(screen.queryByText('Alpha hero campaign post')).not.toBeInTheDocument();
  });

  it('shows month driver analysis from real trend data and lets you attach it', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));

    expect(screen.getByText('Month change brief')).toBeInTheDocument();
    expect(screen.getByText(/Apr 2026 versus Mar 2026: engagements rose by 40/i)).toBeInTheDocument();
    expect(screen.getByText('What moved')).toBeInTheDocument();
    expect(screen.getByText('Leading positive driver')).toBeInTheDocument();
    expect(screen.getByText('Leading negative driver')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Attach driver brief' })[0]);

    expect(screen.getAllByText('Apr 2026 driver brief').length).toBeGreaterThan(0);
  });

  it('lets you select a driver row and opens the evidence drilldown for that slice', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));

    expect(screen.getByText(/Select a driver row to open the evidence drilldown/i)).toBeInTheDocument();

    await user.click(getDriverRow('LinkedIn'));

    expect(screen.getByText(/LinkedIn shows \+60 engagement and 0 posts in Apr 2026 versus Mar 2026/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Attach evidence pack' })).toBeEnabled();
    expect(screen.getAllByText('Alpha spring update').length).toBeGreaterThan(0);
  });

  it('answers analyst questions from the selected driver evidence posts', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));
    await user.type(screen.getByRole('textbox'), 'Which posts caused the increase?{enter}');

    expect(screen.getByText(/Apr 2026 is being carried by "Alpha hero campaign post"/i)).toBeInTheDocument();
    expect(screen.getByText(/The strongest current post is "Alpha hero campaign post" versus "Alpha spring update" in the prior month/i)).toBeInTheDocument();
  });

  it('opens a detailed inspection view from the recent post list', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(screen.getByRole('button', { name: /Inspect recent post Alpha hero campaign post/i }));

    expect(screen.getByText('Post inspection')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha hero campaign post').length).toBeGreaterThan(0);
    expect(screen.getByText('C:/fixtures/alpha-linkedin.json')).toBeInTheDocument();
    expect(screen.getByText(/Comparison slot is empty/i)).toBeInTheDocument();
  });

  it('lets you promote a current and previous evidence post into a compare pair', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));
    await user.click(screen.getByRole('button', { name: /Inspect current evidence post Alpha hero campaign post/i }));
    await user.click(screen.getByRole('button', { name: /Compare previous evidence post Alpha spring update/i }));

    expect(
      screen.getByText(
        /Current evidence \(Apr 2026\) "Alpha hero campaign post" versus Previous evidence \(Mar 2026\) "Alpha spring update"/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Format stayed Fixture/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Attach what changed' })).toBeEnabled();
  });

  it('shows a compact post comparison snapshot once a compare pair is loaded', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));
    await user.click(screen.getByRole('button', { name: /Inspect current evidence post Alpha hero campaign post/i }));
    await user.click(screen.getByRole('button', { name: /Compare previous evidence post Alpha spring update/i }));

    expect(screen.getByText('Post comparison snapshot')).toBeInTheDocument();
    expect(screen.getAllByText('Engagement delta').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Impression delta').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rate delta').length).toBeGreaterThan(0);
  });

  it('answers analyst questions about what changed between compared posts', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));
    await user.click(screen.getByRole('button', { name: /Inspect current evidence post Alpha hero campaign post/i }));
    await user.click(screen.getByRole('button', { name: /Compare previous evidence post Alpha spring update/i }));
    await user.type(screen.getByRole('textbox'), 'What changed between these posts?{enter}');

    expect(screen.getByText('What changed between these posts?')).toBeInTheDocument();
    expect(
      screen.getAllByText(
        /Current evidence \(Apr 2026\) "Alpha hero campaign post" versus Previous evidence \(Mar 2026\) "Alpha spring update"/i,
      ).length,
    ).toBeGreaterThan(1);
  });

  it('answers a change question from an attached compare brief even after inspection is reset', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));
    await user.click(screen.getByRole('button', { name: /Inspect current evidence post Alpha hero campaign post/i }));
    await user.click(screen.getByRole('button', { name: /Compare previous evidence post Alpha spring update/i }));
    await user.click(screen.getByRole('button', { name: 'Attach what changed' }));
    await user.click(screen.getByRole('button', { name: 'Reset inspection' }));
    await user.type(screen.getByRole('textbox'), 'What changed between these posts?{enter}');

    expect(screen.getByText('What changed between these posts?')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Current evidence \(Apr 2026\) "Alpha hero campaign post" versus Previous evidence \(Mar 2026\) "Alpha spring update"/i,
      ),
    ).toBeInTheDocument();
  });

  it('synthesizes multiple attached contexts into one evidence brief response', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));
    await user.click(screen.getAllByRole('button', { name: 'Attach driver brief' })[0]);
    await user.click(screen.getByRole('button', { name: /Inspect current evidence post Alpha hero campaign post/i }));
    await user.click(screen.getByRole('button', { name: /Compare previous evidence post Alpha spring update/i }));
    await user.click(screen.getByRole('button', { name: 'Attach what changed' }));
    await user.type(screen.getByRole('textbox'), 'What is happening here?{enter}');

    expect(screen.getByText(/Attached evidence brief:/i)).toBeInTheDocument();
    expect(screen.getByText(/Apr 2026 driver brief:/i)).toBeInTheDocument();
    expect(screen.getByText(/What changed between these posts\?:/i)).toBeInTheDocument();
  });

  it('uses attached evidence to answer a next-step question with a grounded recommendation', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));
    await user.click(screen.getByRole('button', { name: /Inspect current evidence post Alpha hero campaign post/i }));
    await user.click(screen.getByRole('button', { name: 'Attach inspected post' }));
    await user.click(screen.getAllByRole('button', { name: 'Attach driver brief' })[0]);
    await user.type(screen.getByRole('textbox'), 'What should I do next?{enter}');

    expect(screen.getByText(/Next step:/i)).toBeInTheDocument();
    expect(screen.getByText(/Push the next content cycle toward LinkedIn/i)).toBeInTheDocument();
  });

  it('saves the latest analyst exchange as a local markdown brief and surfaces it in the shell', async () => {
    const picker = mockFileSavePicker();
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(screen.getAllByRole('button', { name: 'Attach driver brief' })[0]);
    await user.type(screen.getByRole('textbox'), 'Summarize this evidence{enter}');
    await user.click(screen.getAllByRole('button', { name: 'Save latest brief' })[0]);

    await waitFor(() => {
      expect(picker.showSaveFilePicker).toHaveBeenCalled();
    });

    expect(picker.write).toHaveBeenCalledWith(expect.stringContaining('# Summarize this evidence'));
    expect(picker.write).toHaveBeenCalledWith(expect.stringContaining('## Analyst Answer'));
    expect(picker.write).toHaveBeenCalledWith(expect.stringContaining('## Apr 2026 driver brief'));
    expect(screen.getAllByText('Summarize this evidence').length).toBeGreaterThan(0);
    expect(screen.getByText(/Saved and indexed saved-investigation-brief\.md/i)).toBeInTheDocument();
  });

  it('lets you reopen a saved brief preview without rebuilding the investigation', async () => {
    const picker = mockFileSavePicker();
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.type(screen.getByRole('textbox'), 'What should I watch?{enter}');
    await user.click(screen.getAllByRole('button', { name: 'Save latest brief' })[0]);
    await waitFor(() => expect(picker.showSaveFilePicker).toHaveBeenCalled());

    await user.type(screen.getByRole('textbox'), 'What should I do next?{enter}');
    await user.click(screen.getAllByRole('button', { name: 'Save latest brief' })[0]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /What should I watch\?/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /What should I watch\?/i }));

    expect(screen.getAllByText(/What should I watch\?/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/The current outputs slice contains 4 posts/i).length).toBeGreaterThan(0);
  });

  it('can resume a saved markdown brief back into the current investigation', async () => {
    const picker = mockFileSavePicker();
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(screen.getAllByRole('button', { name: 'Attach driver brief' })[0]);
    await user.type(screen.getByRole('textbox'), 'Summarize this evidence{enter}');
    await user.click(screen.getAllByRole('button', { name: 'Save latest brief' })[0]);
    await waitFor(() => expect(picker.showSaveFilePicker).toHaveBeenCalled());

    await user.type(screen.getByRole('textbox'), 'What should I watch?{enter}');
    await user.click(screen.getByRole('button', { name: /Summarize this evidence/i }));
    await user.click(screen.getByRole('button', { name: 'Resume investigation' }));

    expect(screen.getByText('Loaded from markdown brief')).toBeInTheDocument();
    expect(screen.getByText('Markdown brief')).toBeInTheDocument();
    expect(screen.getAllByText('Summarize this evidence').length).toBeGreaterThan(1);
    expect(screen.getByText(/Loaded .* back into the current investigation from the markdown brief/i)).toBeInTheDocument();
  });

  it('rediscovers a saved brief on relaunch and marks it as found locally', async () => {
    const picker = mockFileSavePicker();
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    let rendered = await renderApp([alpha]);

    await rendered.user.type(screen.getByRole('textbox'), 'What should I watch?{enter}');
    await rendered.user.click(screen.getAllByRole('button', { name: 'Save latest brief' })[0]);
    await waitFor(() => expect(picker.showSaveFilePicker).toHaveBeenCalled());

    rendered.unmount();
    rendered = await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getByText(/1 found locally/i)).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /What should I watch\?/i })).toBeInTheDocument();
    expect(screen.getAllByText(/Found locally/i).length).toBeGreaterThan(0);
  });

  it('shows app-index fallback as the source of truth when a remembered brief is resumed', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);

    window.localStorage.setItem(
      'marketing-dashboard-generator.saved-briefs.v2',
      JSON.stringify([
        {
          id: 'alpha-remembered-resume',
          workspaceId: 'alpha',
          workspaceName: 'Alpha Co',
          createdAt: '2026-04-24T14:35:04.272Z',
          title: 'Remembered reuse brief',
          fileName: 'remembered-reuse.md',
          prompt: 'What should I watch?',
          answer: 'Watch the current outputs slice for concentration risk.',
          contexts: [],
          outputsSlice: {
            channel: 'all',
            pillar: 'all',
            month: 'all',
          },
          savedVia: 'download',
          fileRecord: {
            state: 'remembered',
            source: 'app-index',
            locationLabel: 'remembered-reuse.md',
            lastVerifiedAt: null,
          },
        },
      ]),
    );

    const { user } = await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Remembered reuse brief/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Remembered reuse brief/i }));
    await user.click(screen.getByRole('button', { name: 'Resume investigation' }));

    expect(screen.getByText('Loaded from app index brief')).toBeInTheDocument();
    expect(screen.getByText('App index fallback')).toBeInTheDocument();
    expect(screen.getByText(/app index is acting as the source of truth/i)).toBeInTheDocument();
  });

  it('uses markdown file content as the saved brief source of truth on relaunch', async () => {
    const picker = mockFileSavePicker();
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    let rendered = await renderApp([alpha]);

    await rendered.user.type(screen.getByRole('textbox'), 'What should I watch?{enter}');
    await rendered.user.click(screen.getAllByRole('button', { name: 'Save latest brief' })[0]);
    await waitFor(() => expect(picker.showSaveFilePicker).toHaveBeenCalled());

    picker.replaceContent(`# Edited from disk

- Workspace: Alpha Co (alpha)
- Saved: 24 Apr 2026, 14:35
- Channel slice: all
- Pillar slice: all
- Month slice: all

## Question

What changed on disk?

## Analyst Answer

Disk content should win over the old indexed answer.

## Evidence imported from disk

Fresh markdown note.
`);

    rendered.unmount();
    rendered = await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Edited from disk/i })).toBeInTheDocument();
    });

    expect(screen.getByText(/Disk content should win over the old indexed answer/i)).toBeInTheDocument();
    expect(screen.getByText(/Preview from markdown/i)).toBeInTheDocument();
    expect(screen.getByText(/external edits to that brief will be reflected here/i)).toBeInTheDocument();
    expect(screen.getByText(/Evidence imported from disk/i)).toBeInTheDocument();
  });

  it('keeps saved briefs scoped to the active workspace in the shell', async () => {
    const picker = mockFileSavePicker();
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const beta = makeReadyWorkspace('beta', 'Beta Org', betaPosts);
    const { user } = await renderApp([alpha, beta]);

    await user.type(screen.getByRole('textbox'), 'What should I watch?{enter}');
    await user.click(screen.getAllByRole('button', { name: 'Save latest brief' })[0]);
    await waitFor(() => expect(picker.showSaveFilePicker).toHaveBeenCalled());

    expect(screen.getByRole('button', { name: /What should I watch\?/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Beta Org/i }));

    await waitFor(() => {
      expect(screen.getByText(/No saved brief yet/i)).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /What should I watch\?/i })).not.toBeInTheDocument();
  });

  it('shows when a remembered brief file is missing on a later launch', async () => {
    const picker = mockFileSavePicker();
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    let rendered = await renderApp([alpha]);

    await rendered.user.type(screen.getByRole('textbox'), 'What should I watch?{enter}');
    await rendered.user.click(screen.getAllByRole('button', { name: 'Save latest brief' })[0]);
    await waitFor(() => expect(picker.showSaveFilePicker).toHaveBeenCalled());

    picker.markMissing();
    rendered.unmount();
    rendered = await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getByText(/1 missing file/i)).toBeInTheDocument();
    });

    expect(screen.getAllByText(/File missing/i).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/the file was not found at the remembered save location on the latest check/i),
    ).toBeInTheDocument();
  });

  it('lets you relink a missing brief file from the saved brief rail', async () => {
    const picker = mockFileSavePicker();
    const relinkPicker = mockOpenFilePicker('alpha-relinked-brief.md');
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    let rendered = await renderApp([alpha]);

    await rendered.user.type(screen.getByRole('textbox'), 'What should I watch?{enter}');
    await rendered.user.click(screen.getAllByRole('button', { name: 'Save latest brief' })[0]);
    await waitFor(() => expect(picker.showSaveFilePicker).toHaveBeenCalled());

    picker.markMissing();
    rendered.unmount();
    rendered = await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getByText(/1 missing file/i)).toBeInTheDocument();
    });

    await rendered.user.click(screen.getByRole('button', { name: 'Relink file' }));

    await waitFor(() => {
      expect(relinkPicker.showOpenFilePicker).toHaveBeenCalled();
    });

    expect(screen.getByText(/Relinked alpha-relinked-brief\.md for later relaunch discovery/i)).toBeInTheDocument();
    expect(screen.getByText(/1 found locally/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Found locally/i).length).toBeGreaterThan(0);
  });

  it('can upgrade a remembered-only brief into a rediscoverable local file', async () => {
    const relinkPicker = mockOpenFilePicker(
      'remembered-brief.md',
      `# Relinked markdown brief

- Workspace: Alpha Co (alpha)
- Saved: 24 Apr 2026, 14:35
- Channel slice: all
- Pillar slice: all
- Month slice: all

## Question

What should I watch after relinking?

## Analyst Answer

The markdown file now owns this preview.

## Evidence imported from disk

Relinked disk context.
`,
    );
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);

    window.localStorage.setItem(
      'marketing-dashboard-generator.saved-briefs.v2',
      JSON.stringify([
        {
          id: 'alpha-remembered-brief',
          workspaceId: 'alpha',
          workspaceName: 'Alpha Co',
          createdAt: '2026-04-24T14:35:04.272Z',
          title: 'Remembered brief',
          fileName: 'remembered-brief.md',
          prompt: 'What should I watch?',
          answer: 'The app remembered this answer from local state.',
          contexts: [],
          outputsSlice: {
            channel: 'all',
            pillar: 'all',
            month: 'all',
          },
          savedVia: 'download',
          fileRecord: {
            state: 'remembered',
            source: 'app-index',
            locationLabel: 'remembered-brief.md',
            lastVerifiedAt: null,
          },
        },
      ]),
    );

    const { user } = await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getByText(/1 remembered only/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/Preview from app index/i)).toBeInTheDocument();
    expect(screen.getByText(/The app remembered this answer from local state/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Relink file' }));

    await waitFor(() => {
      expect(relinkPicker.showOpenFilePicker).toHaveBeenCalled();
    });

    expect(screen.getByText(/Relinked remembered-brief\.md for later relaunch discovery/i)).toBeInTheDocument();
    expect(screen.getByText(/1 found locally/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Relinked markdown brief/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/The markdown file now owns this preview/i)).toBeInTheDocument();
    expect(screen.getByText(/Preview from markdown/i)).toBeInTheDocument();
  });

  it('lets you filter saved briefs inside the active workspace library', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);

    window.localStorage.setItem(
      'marketing-dashboard-generator.saved-briefs.v2',
      JSON.stringify([
        {
          id: 'alpha-driver-brief',
          workspaceId: 'alpha',
          workspaceName: 'Alpha Co',
          createdAt: '2026-04-24T14:35:04.272Z',
          title: 'Driver drift brief',
          fileName: 'driver-drift.md',
          prompt: 'What changed in the driver mix?',
          answer: 'This brief tracks the driver mix.',
          contexts: [],
          outputsSlice: {
            channel: 'all',
            pillar: 'all',
            month: 'all',
          },
          savedVia: 'download',
          fileRecord: {
            state: 'remembered',
            source: 'app-index',
            locationLabel: 'driver-drift.md',
            lastVerifiedAt: null,
          },
        },
        {
          id: 'alpha-campaign-brief',
          workspaceId: 'alpha',
          workspaceName: 'Alpha Co',
          createdAt: '2026-04-24T15:35:04.272Z',
          title: 'Campaign loss brief',
          fileName: 'campaign-loss.md',
          prompt: 'Why is the campaign file missing?',
          answer: 'This brief tracks the missing file.',
          contexts: [],
          outputsSlice: {
            channel: 'all',
            pillar: 'all',
            month: 'all',
          },
          savedVia: 'download',
          fileRecord: {
            state: 'missing',
            source: 'app-index',
            locationLabel: 'campaign-loss.md',
            lastVerifiedAt: '2026-04-24T16:00:00.000Z',
          },
        },
      ]),
    );
    await registerSavedBriefHandle(
      'alpha-campaign-brief',
      {
        name: 'campaign-loss.md',
        getFile: async () => {
          throw new DOMException('File not found', 'NotFoundError');
        },
      } as unknown as FileSystemFileHandle,
    );

    const { user } = await renderApp([alpha]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Campaign loss brief/i })).toBeInTheDocument();
    });

    await user.selectOptions(screen.getByLabelText('Brief status'), 'missing');

    expect(screen.getByRole('button', { name: /Campaign loss brief/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Driver drift brief/i })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Brief status'), 'all');
    await user.type(screen.getByLabelText('Search saved briefs'), 'driver');

    expect(screen.getByRole('button', { name: /Driver drift brief/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Campaign loss brief/i })).not.toBeInTheDocument();
  });

  it('surfaces the current investigation with workspace focus and latest answer context', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.type(screen.getByRole('textbox'), 'What should I watch?{enter}');

    expect(screen.getByText('Current investigation')).toBeInTheDocument();
    expect(screen.getByText('Latest question')).toBeInTheDocument();
    expect(screen.getByText('Latest exchange live')).toBeInTheDocument();
    expect(screen.getByText('Answer context')).toBeInTheDocument();
    expect(screen.getByText('All channels / All pillars / All campaigns / All labels / All months')).toBeInTheDocument();
    expect(screen.getByText('Latest answer')).toBeInTheDocument();
    expect(screen.getByText('Answer ready to save')).toBeInTheDocument();
  });

  it('keeps attached evidence pinned above compose until it is cleared', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(screen.getByRole('button', { name: 'Attach active slice' }));

    expect(screen.getByText('Attached context')).toBeInTheDocument();
    expect(screen.getAllByText('Active outputs slice').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Clear pinned evidence' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear pinned evidence' }));

    expect(screen.getByText(/Nothing is pinned right now/i)).toBeInTheDocument();
  });

  it('resets the driver evidence selection when the active month changes', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));

    expect(screen.getByText(/LinkedIn shows \+60 engagement and 0 posts in Apr 2026 versus Mar 2026/i)).toBeInTheDocument();

    await user.click(getTrendButton('Mar 2026'));

    expect(screen.getByText(/Driver evidence needs a month comparison first/i)).toBeInTheDocument();
    expect(screen.queryByText(/LinkedIn shows \+60 engagement and 0 posts in Apr 2026 versus Mar 2026/i)).not.toBeInTheDocument();
  });

  it('answers month-driver analyst questions from the active workspace outputs', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const { user } = await renderApp([alpha]);

    await user.type(screen.getByRole('textbox'), 'What drove the change in Apr 2026 versus Mar 2026?{enter}');

    expect(screen.getByText(/LinkedIn was the strongest positive channel driver/i)).toBeInTheDocument();
    expect(screen.getByText(/Facebook was the strongest negative channel driver/i)).toBeInTheDocument();
  });

  it('shows a channel-only fallback when pillar driver coverage is missing', async () => {
    const delta = makeReadyWorkspace('delta', 'Delta Team', deltaPosts);
    const { user } = await renderApp([delta]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));

    expect(screen.getByText('What moved')).toBeInTheDocument();
    expect(screen.getByText(/Pillar driver read is not available for this slice/i)).toBeInTheDocument();
  });

  it('resets analyst state and attached driver context when the workspace changes', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const beta = makeReadyWorkspace('beta', 'Beta Org', betaPosts);
    const { user } = await renderApp([alpha, beta]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(screen.getByRole('button', { name: 'Attach positive driver' }));

    expect(screen.getAllByText('Top positive driver: LinkedIn').length).toBeGreaterThan(0);

    await user.type(screen.getByRole('textbox'), 'What is happening here?{enter}');
    expect(screen.getByText('What is happening here?')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Beta Org/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/I have loaded the Beta Org workspace with 2 posts in the current outputs slice/i),
      ).toBeInTheDocument();
    });

    expect(screen.queryByText('Top positive driver: LinkedIn')).not.toBeInTheDocument();
    expect(screen.queryByText('What is happening here?')).not.toBeInTheDocument();
  });

  it('clears inspected post state when the workspace changes', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const beta = makeReadyWorkspace('beta', 'Beta Org', betaPosts);
    const { user } = await renderApp([alpha, beta]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));
    await user.click(screen.getByRole('button', { name: /Inspect current evidence post Alpha hero campaign post/i }));
    await user.click(screen.getByRole('button', { name: /Compare previous evidence post Alpha spring update/i }));

    expect(
      screen.getByText(
        /Current evidence \(Apr 2026\) "Alpha hero campaign post" versus Previous evidence \(Mar 2026\) "Alpha spring update"/i,
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Beta Org/i }));

    await waitFor(() => {
      expect(screen.getByText(/No post is being inspected yet/i)).toBeInTheDocument();
    });

    expect(screen.queryByText(/engagement rose by 60/i)).not.toBeInTheDocument();
  });

  it('clears the active driver evidence when the workspace changes', async () => {
    const alpha = makeReadyWorkspace('alpha', 'Alpha Co', alphaPosts);
    const beta = makeReadyWorkspace('beta', 'Beta Org', betaPosts);
    const { user } = await renderApp([alpha, beta]);

    await user.click(screen.getByRole('button', { name: /Outputs/ }));
    await user.click(getDriverRow('LinkedIn'));

    expect(screen.getByText(/LinkedIn shows \+60 engagement and 0 posts in Apr 2026 versus Mar 2026/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Beta Org/i }));

    await waitFor(() => {
      expect(screen.getByText(/Driver evidence needs a month comparison first/i)).toBeInTheDocument();
    });

    expect(screen.queryByText(/LinkedIn shows \+60 engagement and 0 posts in Apr 2026 versus Mar 2026/i)).not.toBeInTheDocument();
  });
});
