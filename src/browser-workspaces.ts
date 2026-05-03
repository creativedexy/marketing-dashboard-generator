import type {
  CanonicalRow,
  LocalWorkspaceConfig,
  LocalWorkspaceContentDimensions,
  LocalWorkspaceRecord,
  WorkspacePost,
  WorkspaceSummary,
} from './types';
import { normaliseMany, type NormaliseFileInput, type MultiFileNormaliseOutcome } from './normaliser';

const BROWSER_WORKSPACE_STORAGE_KEY = 'marketing-dashboard-generator.browser-workspaces.v1';
const BROWSER_WORKSPACE_PREFIX = 'browser://workspaces';

export interface BrowserWorkspaceBuildResult {
  success: true;
  workspace: LocalWorkspaceRecord;
  normalise: Extract<MultiFileNormaliseOutcome, { success: true }>;
}

export interface BrowserWorkspaceBuildError {
  success: false;
  normalise: Extract<MultiFileNormaliseOutcome, { success: false }>;
}

export type BrowserWorkspaceBuildOutcome = BrowserWorkspaceBuildResult | BrowserWorkspaceBuildError;

export function buildBrowserWorkspaceFromFiles({
  displayName,
  files,
  currency = 'GBP',
}: {
  displayName: string;
  files: NormaliseFileInput[];
  currency?: string;
}): BrowserWorkspaceBuildOutcome {
  const normalise = normaliseMany(files, currency);

  if (!normalise.success) {
    return { success: false, normalise };
  }

  const brandId = createBrowserWorkspaceId(displayName);
  const rows = normalise.files.flatMap((file) =>
    file.rows.map((row) => ({
      row,
      fileName: file.fileName ?? 'browser-upload.csv',
    })),
  );
  const posts = rows.map(({ row, fileName }, index) => canonicalRowToWorkspacePost(row, {
    brandId,
    fileName,
    index,
  }));
  const summary = buildBrowserWorkspaceSummary({
    brandId,
    displayName,
    generatedAt: normalise.data.meta.generated_at,
    posts,
  });
  const config = buildBrowserWorkspaceConfig({
    brandId,
    displayName,
    files,
  });
  const contentDimensions: LocalWorkspaceContentDimensions = {
    version: 1,
    campaigns: [],
    labels: [],
  };

  return {
    success: true,
    normalise,
    workspace: {
      id: brandId,
      displayName,
      status: 'ready',
      config,
      summaryFile: {
        path: `${BROWSER_WORKSPACE_PREFIX}/${brandId}/latest-summary.json`,
        state: 'ready',
        detail: `Browser workspace ready - ${normalise.files.length} uploads normalised`,
        payload: summary,
      },
      postsFile: {
        path: `${BROWSER_WORKSPACE_PREFIX}/${brandId}/latest-posts.json`,
        state: posts.length > 0 ? 'ready' : 'empty',
        detail: `${posts.length} browser-normalised posts loaded`,
        payload: posts,
      },
      demographicsFile: {
        path: `${BROWSER_WORKSPACE_PREFIX}/${brandId}/demographics-summary.json`,
        state: 'missing',
        detail: 'Audience output is not available for browser uploads yet',
      },
      contentDimensionsFile: {
        path: `${BROWSER_WORKSPACE_PREFIX}/${brandId}/content-dimensions.json`,
        state: 'empty',
        detail: 'Browser workspace is using app default campaign and label rules',
        payload: contentDimensions,
      },
      summary,
      posts,
      workspacePath: `${BROWSER_WORKSPACE_PREFIX}/${brandId}/workspace.json`,
      outputPath: `${BROWSER_WORKSPACE_PREFIX}/${brandId}/latest-summary.json`,
      postsPath: `${BROWSER_WORKSPACE_PREFIX}/${brandId}/latest-posts.json`,
      demographicsPath: `${BROWSER_WORKSPACE_PREFIX}/${brandId}/demographics-summary.json`,
      statusDetail: `Ready from ${normalise.files.length} browser upload${normalise.files.length === 1 ? '' : 's'}`,
    },
  };
}

export function loadBrowserWorkspaces(): LocalWorkspaceRecord[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const stored = window.localStorage.getItem(BROWSER_WORKSPACE_STORAGE_KEY);
    const parsed = stored ? JSON.parse(stored) : [];

    return Array.isArray(parsed) ? parsed.filter(isPersistedWorkspace) : [];
  } catch {
    return [];
  }
}

export function persistBrowserWorkspaces(workspaces: LocalWorkspaceRecord[]) {
  if (typeof window === 'undefined') {
    return;
  }

  const browserWorkspaces = workspaces.filter(isBrowserWorkspace);
  window.localStorage.setItem(BROWSER_WORKSPACE_STORAGE_KEY, JSON.stringify(browserWorkspaces));
}

export function mergeWorkspaceRegistries(
  localWorkspaces: LocalWorkspaceRecord[],
  browserWorkspaces: LocalWorkspaceRecord[],
) {
  const localIds = new Set(localWorkspaces.map((workspace) => workspace.id));
  const uniqueBrowserWorkspaces = browserWorkspaces.filter((workspace) => !localIds.has(workspace.id));

  return [...uniqueBrowserWorkspaces, ...localWorkspaces];
}

export function isBrowserWorkspace(workspace: LocalWorkspaceRecord) {
  return workspace.workspacePath.startsWith(BROWSER_WORKSPACE_PREFIX);
}

export function resetBrowserWorkspacesForTests() {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(BROWSER_WORKSPACE_STORAGE_KEY);
  }
}

function canonicalRowToWorkspacePost(
  row: CanonicalRow,
  {
    brandId,
    fileName,
    index,
  }: {
    brandId: string;
    fileName: string;
    index: number;
  },
): WorkspacePost {
  const sourceId = `${row.content_id}_${index + 1}`;
  const channel = row.platform;
  const totalEngagement = row.engagements;

  return {
    kind: 'post',
    brandId,
    channel,
    sourceKind: row.exportType,
    sourceFile: fileName,
    sourceId,
    publishedAt: `${row.date}T09:00:00.000Z`,
    description: `Browser upload ${labelForPlatform(row.platform)} item ${row.content_id}`,
    format: row.exportType.replace(/_/g, ' '),
    impressions: row.impressions,
    reach: row.reach || row.impressions,
    clicks: row.clicks,
    reactions: totalEngagement,
    comments: 0,
    shares: 0,
    saves: 0,
    totalEngagement,
    engagementRate: row.impressions > 0 ? totalEngagement / row.impressions : 0,
    postLink: '',
    pillar: 'Browser upload',
    campaign: humaniseIdentifier(row.content_id),
    labels: [labelForPlatform(row.platform)],
  };
}

function buildBrowserWorkspaceSummary({
  brandId,
  displayName,
  generatedAt,
  posts,
}: {
  brandId: string;
  displayName: string;
  generatedAt: string;
  posts: WorkspacePost[];
}): WorkspaceSummary {
  const byChannel = new Map<string, WorkspacePost[]>();
  const byMonthChannel = new Map<string, WorkspacePost[]>();
  const byPillarChannel = new Map<string, WorkspacePost[]>();

  for (const post of posts) {
    pushToBucket(byChannel, post.channel, post);
    pushToBucket(byMonthChannel, `${post.publishedAt.slice(0, 7)}:${post.channel}`, post);
    pushToBucket(byPillarChannel, `${post.channel}:${post.pillar ?? 'Browser upload'}`, post);
  }

  const sortedPosts = [...posts].sort((left, right) => right.totalEngagement - left.totalEngagement);
  const sortedDates = posts.map((post) => post.publishedAt).sort();

  return {
    brandId,
    displayName,
    generatedAt,
    dateRange: {
      from: sortedDates[0] ?? null,
      to: sortedDates.at(-1) ?? null,
    },
    posts: {
      total: posts.length,
      byChannel: [...byChannel.entries()]
        .map(([channel, bucket]) => ({
          channel,
          posts: bucket.length,
          impressions: sum(bucket, 'impressions'),
          reach: sum(bucket, 'reach'),
          totalEngagement: sum(bucket, 'totalEngagement'),
          avgEngagementPerPost: safeDivide(sum(bucket, 'totalEngagement'), bucket.length),
        }))
        .sort((left, right) => left.channel.localeCompare(right.channel)),
    },
    topPosts: sortedPosts.slice(0, 10).map((post) => ({
      channel: post.channel,
      pillar: post.pillar ?? 'Browser upload',
      publishedAt: post.publishedAt,
      format: post.format,
      totalEngagement: post.totalEngagement,
      impressions: post.impressions,
      engagementRate: post.engagementRate,
      snippet: post.description.slice(0, 180),
      postLink: post.postLink,
    })),
    monthlyByChannel: [...byMonthChannel.entries()]
      .map(([key, bucket]) => {
        const [month, channel] = key.split(':');

        return {
          month: `${month}-01`,
          channel,
          posts: bucket.length,
          impressions: sum(bucket, 'impressions'),
          reach: sum(bucket, 'reach'),
          totalEngagement: sum(bucket, 'totalEngagement'),
          avgEngagementPerPost: safeDivide(sum(bucket, 'totalEngagement'), bucket.length),
        };
      })
      .sort((left, right) => left.month.localeCompare(right.month) || left.channel.localeCompare(right.channel)),
    pillarMix: [...byPillarChannel.entries()]
      .map(([key, bucket]) => {
        const [channel, pillar] = key.split(':');
        const channelPostCount = byChannel.get(channel)?.length ?? 0;

        return {
          channel,
          pillar,
          posts: bucket.length,
          impressions: sum(bucket, 'impressions'),
          totalEngagement: sum(bucket, 'totalEngagement'),
          pct: safeDivide(bucket.length, channelPostCount),
          avgEngagementPerPost: safeDivide(sum(bucket, 'totalEngagement'), bucket.length),
        };
      })
      .sort((left, right) => left.channel.localeCompare(right.channel) || right.posts - left.posts),
    linkedInDaily: [],
    taxonomyCoverage: {
      classified: posts.length,
      unclassified: 0,
    },
  };
}

function buildBrowserWorkspaceConfig({
  brandId,
  displayName,
  files,
}: {
  brandId: string;
  displayName: string;
  files: NormaliseFileInput[];
}): LocalWorkspaceConfig {
  return {
    brandId,
    displayName,
    outputDir: `${BROWSER_WORKSPACE_PREFIX}/${brandId}`,
    sources: files.map((file) => ({
      channel: 'browser-upload',
      kind: 'csv-upload',
      path: file.name,
    })),
    taxonomy: [
      {
        name: 'Browser upload',
        matchAny: ['browser upload'],
      },
    ],
  };
}

function createBrowserWorkspaceId(displayName: string) {
  const slug = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  return `browser-${slug || 'workspace'}-${Date.now().toString(36)}`;
}

function isPersistedWorkspace(value: unknown): value is LocalWorkspaceRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as LocalWorkspaceRecord).id === 'string' &&
    typeof (value as LocalWorkspaceRecord).workspacePath === 'string' &&
    isBrowserWorkspace(value as LocalWorkspaceRecord)
  );
}

function pushToBucket(map: Map<string, WorkspacePost[]>, key: string, post: WorkspacePost) {
  map.set(key, [...(map.get(key) ?? []), post]);
}

function sum(posts: WorkspacePost[], field: 'impressions' | 'reach' | 'totalEngagement') {
  return posts.reduce((total, post) => total + post[field], 0);
}

function safeDivide(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : 0;
}

function labelForPlatform(platform: CanonicalRow['platform']) {
  switch (platform) {
    case 'linkedin':
      return 'LinkedIn';
    case 'meta':
      return 'Meta';
    case 'youtube':
      return 'YouTube';
    case 'tiktok':
      return 'TikTok';
    case 'ga4':
      return 'GA4';
  }
}

function humaniseIdentifier(identifier: string) {
  return identifier
    .replace(/^[a-z]{2,4}_/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
