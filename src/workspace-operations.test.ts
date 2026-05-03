import { describe, expect, it } from 'vitest';
import { buildOutputsPageState } from './output-models';
import type { LocalWorkspaceRecord, WorkspacePost, WorkspaceSummary } from './types';
import {
  buildWorkspaceFileDiagnostics,
  buildWorkspaceRecoveryBrief,
  buildWorkspaceRecoverySnapshot,
} from './workspace-operations';

const ALL_CHANNELS = 'all';
const ALL_PILLARS = 'all';
const ALL_CAMPAIGNS = 'all';
const ALL_LABELS = 'all';
const ALL_MONTHS = 'all';

function makePost(): WorkspacePost {
  return {
    kind: 'post',
    brandId: 'gamma',
    channel: 'linkedin',
    sourceKind: 'linkedin-fixture',
    sourceFile: 'C:/fixtures/gamma-linkedin.json',
    sourceId: 'gamma-linkedin-1',
    publishedAt: '2026-04-22T09:00:00.000Z',
    description: 'Gamma launch update',
    format: 'Fixture',
    impressions: 1200,
    reach: 900,
    clicks: 40,
    reactions: 70,
    comments: 10,
    shares: 5,
    saves: 3,
    totalEngagement: 88,
    engagementRate: 88 / 1200,
    postLink: 'https://example.com/gamma',
    pillar: 'Thought Leadership',
  };
}

function makeSummary(posts: WorkspacePost[]): WorkspaceSummary {
  return {
    brandId: 'gamma',
    displayName: 'Gamma Team',
    generatedAt: '2026-04-24T14:35:04.272Z',
    dateRange: {
      from: posts[0]?.publishedAt ?? null,
      to: posts[0]?.publishedAt ?? null,
    },
    posts: {
      total: posts.length,
      byChannel: [
        {
          channel: 'linkedin',
          posts: posts.length,
          impressions: posts.reduce((sum, post) => sum + post.impressions, 0),
          totalEngagement: posts.reduce((sum, post) => sum + post.totalEngagement, 0),
        },
      ],
    },
    topPosts: posts.map((post) => ({
      channel: post.channel,
      pillar: post.pillar ?? 'Unclassified',
      publishedAt: post.publishedAt,
      format: post.format,
      totalEngagement: post.totalEngagement,
      impressions: post.impressions,
      engagementRate: post.engagementRate,
      snippet: post.description,
      postLink: post.postLink,
    })),
    monthlyByChannel: [
      {
        month: '2026-04-01',
        channel: 'linkedin',
        posts: posts.length,
        impressions: posts.reduce((sum, post) => sum + post.impressions, 0),
        reach: posts.reduce((sum, post) => sum + post.reach, 0),
        totalEngagement: posts.reduce((sum, post) => sum + post.totalEngagement, 0),
        avgEngagementPerPost: posts.reduce((sum, post) => sum + post.totalEngagement, 0) / posts.length,
      },
    ],
    pillarMix: [
      {
        channel: 'linkedin',
        pillar: 'Thought Leadership',
        posts: posts.length,
        impressions: posts.reduce((sum, post) => sum + post.impressions, 0),
        totalEngagement: posts.reduce((sum, post) => sum + post.totalEngagement, 0),
        pct: 1,
        avgEngagementPerPost: posts.reduce((sum, post) => sum + post.totalEngagement, 0) / posts.length,
      },
    ],
    linkedInDaily: [],
    taxonomyCoverage: {
      classified: posts.length,
      unclassified: 0,
    },
  };
}

function makeMissingPostsWorkspace(): LocalWorkspaceRecord {
  const posts = [makePost()];
  const summary = makeSummary(posts);

  return {
    id: 'gamma',
    displayName: 'Gamma Team',
    status: 'partial-output',
    config: {
      brandId: 'gamma',
      displayName: 'Gamma Team',
      outputDir: './outputs/gamma',
      sources: [],
      taxonomy: [],
    },
    summaryFile: {
      path: './outputs/gamma/latest-summary.json',
      state: 'ready',
      detail: 'Summary ready',
      payload: summary,
    },
    postsFile: {
      path: './outputs/gamma/latest-posts.json',
      state: 'missing',
      detail: 'File missing - run the launcher to generate it',
    },
    contentDimensionsFile: {
      path: './brand-workspaces/gamma/content-dimensions.json',
      state: 'missing',
      detail: 'Optional sidecar not found - app default campaign and label rules are in use',
    },
    summary,
    workspacePath: './brand-workspaces/gamma/workspace.json',
    outputPath: './outputs/gamma/latest-summary.json',
    postsPath: './outputs/gamma/latest-posts.json',
    statusDetail: 'Posts missing - outputs view is unavailable',
  };
}

describe('workspace operations helpers', () => {
  it('builds required and optional diagnostics for summary, posts, and sidecar files', () => {
    const workspace = makeMissingPostsWorkspace();
    const diagnostics = buildWorkspaceFileDiagnostics(workspace);

    expect(diagnostics.map((diagnostic) => diagnostic.label)).toEqual([
      'Workspace config',
      'Summary output',
      'Posts output',
      'Content dimensions sidecar',
    ]);
    expect(diagnostics.find((diagnostic) => diagnostic.key === 'posts')?.impact).toMatch(
      /Outputs, analyst slices, and post inspection stay blocked/i,
    );
    expect(diagnostics.find((diagnostic) => diagnostic.key === 'content-dimensions')?.impact).toMatch(
      /Campaign and label reading falls back to app default rules/i,
    );
  });

  it('builds a recovery snapshot and brief that separate generation from reload', () => {
    const workspace = makeMissingPostsWorkspace();
    const outputsState = buildOutputsPageState(
      workspace,
      ALL_CHANNELS,
      ALL_PILLARS,
      ALL_CAMPAIGNS,
      ALL_LABELS,
      ALL_MONTHS,
      null,
    );
    const freshness = {
      status: 'incomplete',
      label: 'Incomplete output',
      detail: 'The workspace is only partially available because the posts file is missing.',
      action: 'Regenerate outputs so latest-summary.json and latest-posts.json are both present.',
    };

    const snapshot = buildWorkspaceRecoverySnapshot(workspace, freshness, outputsState, 'workspaces');
    const brief = buildWorkspaceRecoveryBrief(workspace, freshness, outputsState);

    expect(snapshot.exportType).toBe('workspace-recovery-check');
    expect(snapshot.nextActions.map((action) => action.command)).toEqual([
      '.\\Launch-MarketingDashboard.ps1',
      'npm.cmd run workspace:all',
      'Topbar > Reload app data',
    ]);
    expect(snapshot.issues.some((issue) => issue.label === 'Posts output')).toBe(true);
    expect(brief).toMatch(/Reload app data to reread the local files without generating again/i);
    expect(brief).toMatch(/Content dimensions sidecar is missing/i);
  });
});
