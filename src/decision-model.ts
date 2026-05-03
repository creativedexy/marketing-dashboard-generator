import {
  classifyContentAuditPost,
  type ContentAuditCampaignRow,
  type ContentAuditLensState,
  type ContentAuditSource,
} from './content-audit';
import type { LocalWorkspaceContentDimensions, WorkspacePost } from './types';

export type CampaignDecisionVerdict = 'Expand' | 'Promote' | 'Improve' | 'Kill';

export type UnavailableDecisionMetric = {
  status: 'unavailable';
  label: 'n/a';
  caveat: string;
};

export type CampaignDecisionRow = {
  campaign: string;
  source: ContentAuditSource;
  posts: number;
  reach: number;
  engagements: number;
  engagementRate: number;
  trendLabel: string;
  trendDelta: number | null;
  verdict: CampaignDecisionVerdict;
  reason: string;
  confidence: number;
  topPost: WorkspacePost | null;
  paidMetrics: {
    spend: UnavailableDecisionMetric;
    conversions: UnavailableDecisionMetric;
    cpa: UnavailableDecisionMetric;
    roas: UnavailableDecisionMetric;
  };
};

const verdictPriority: Record<CampaignDecisionVerdict, number> = {
  Expand: 0,
  Promote: 1,
  Improve: 2,
  Kill: 3,
};

const unavailablePaidMetrics: CampaignDecisionRow['paidMetrics'] = {
  spend: {
    status: 'unavailable',
    label: 'n/a',
    caveat: 'Paid spend is not present in latest-posts.json.',
  },
  conversions: {
    status: 'unavailable',
    label: 'n/a',
    caveat: 'Conversions are not present in latest-posts.json.',
  },
  cpa: {
    status: 'unavailable',
    label: 'n/a',
    caveat: 'CPA needs both spend and conversion fields before it can be calculated.',
  },
  roas: {
    status: 'unavailable',
    label: 'n/a',
    caveat: 'ROAS needs revenue and spend fields before it can be calculated.',
  },
};

export function buildCampaignDecisionRows(
  lens: ContentAuditLensState,
  posts: WorkspacePost[],
  contentDimensions?: LocalWorkspaceContentDimensions,
): CampaignDecisionRow[] {
  const campaignPostBuckets = new Map<string, WorkspacePost[]>();

  for (const post of posts) {
    const campaign = classifyContentAuditPost(post, contentDimensions).campaign;
    const bucket = campaignPostBuckets.get(campaign) ?? [];
    bucket.push(post);
    campaignPostBuckets.set(campaign, bucket);
  }

  const campaignReach = new Map(
    lens.campaignRows.map((row) => [
      row.campaign,
      (campaignPostBuckets.get(row.campaign) ?? []).reduce((sum, post) => sum + reachForPost(post), 0),
    ]),
  );
  const reachThreshold = median([...campaignReach.values()].filter((value) => value > 0));
  const engagementRateThreshold = median(
    lens.campaignRows
      .map((row) => {
        const reach = campaignReach.get(row.campaign) ?? 0;
        return reach > 0 ? row.totalEngagement / reach : 0;
      })
      .filter((value) => value > 0),
  );

  return lens.campaignRows
    .map((row) => {
      const bucket = campaignPostBuckets.get(row.campaign) ?? [];
      const reach = campaignReach.get(row.campaign) ?? 0;
      const engagementRate = reach > 0 ? row.totalEngagement / reach : 0;
      const highReach = reachThreshold === 0 ? reach > 0 : reach >= reachThreshold;
      const highEngagement =
        row.efficiency >= 1 ||
        (engagementRateThreshold === 0 ? engagementRate > 0 : engagementRate >= engagementRateThreshold);
      const verdict = verdictForCampaignDecision(highReach, highEngagement);
      const trend = trendForCampaignPosts(bucket);

      return {
        campaign: row.campaign,
        source: row.source,
        posts: row.posts,
        reach,
        engagements: row.totalEngagement,
        engagementRate,
        trendLabel: trend.label,
        trendDelta: trend.delta,
        verdict,
        reason: reasonForCampaignDecision(verdict, row, highReach, highEngagement),
        confidence: confidenceForCampaignDecision(row),
        topPost: row.topPost,
        paidMetrics: unavailablePaidMetrics,
      };
    })
    .sort(
      (left, right) =>
        verdictPriority[left.verdict] - verdictPriority[right.verdict] ||
        right.confidence - left.confidence ||
        right.engagements - left.engagements,
    );
}

export function verdictForCampaignDecision(
  highReach: boolean,
  highEngagement: boolean,
): CampaignDecisionVerdict {
  if (highReach && highEngagement) {
    return 'Expand';
  }

  if (!highReach && highEngagement) {
    return 'Promote';
  }

  if (highReach && !highEngagement) {
    return 'Improve';
  }

  return 'Kill';
}

export function reachForPost(post: WorkspacePost) {
  return post.reach > 0 ? post.reach : post.impressions;
}

function reasonForCampaignDecision(
  verdict: CampaignDecisionVerdict,
  row: ContentAuditCampaignRow,
  highReach: boolean,
  highEngagement: boolean,
) {
  const efficiency = formatEfficiency(row.efficiency);

  if (verdict === 'Expand') {
    return `High reach and high engagement efficiency (${efficiency}).`;
  }

  if (verdict === 'Promote') {
    return `High engagement efficiency (${efficiency}) but lower reach.`;
  }

  if (verdict === 'Improve') {
    return `Reach is present but engagement efficiency is lighter (${efficiency}).`;
  }

  if (!highReach && !highEngagement) {
    return `Lower reach and lighter engagement efficiency (${efficiency}).`;
  }

  return `Verdict based on reach and engagement efficiency (${efficiency}).`;
}

function confidenceForCampaignDecision(row: ContentAuditCampaignRow) {
  const sourceBase: Record<ContentAuditSource, number> = {
    explicit: 0.9,
    'workspace-rule': 0.82,
    'app-default': 0.68,
    mixed: 0.72,
    unlabelled: 0.42,
  };
  const volumeBoost = row.posts >= 5 ? 0.06 : row.posts >= 2 ? 0.03 : 0;
  const topPostBoost = row.topPost ? 0.02 : 0;

  return Math.min(0.96, sourceBase[row.source] + volumeBoost + topPostBoost);
}

function trendForCampaignPosts(posts: WorkspacePost[]) {
  const byMonth = new Map<string, number>();

  for (const post of posts) {
    const month = post.publishedAt.slice(0, 7);
    byMonth.set(month, (byMonth.get(month) ?? 0) + post.totalEngagement);
  }

  const months = [...byMonth.keys()].sort();
  const currentMonth = months.at(-1);
  const previousMonth = months.at(-2);

  if (!currentMonth || !previousMonth) {
    return {
      label: 'No prior',
      delta: null,
    };
  }

  const delta = (byMonth.get(currentMonth) ?? 0) - (byMonth.get(previousMonth) ?? 0);

  return {
    label: `${delta > 0 ? '+' : ''}${formatCompactNumber(delta)}`,
    delta,
  };
}

function median(values: number[]) {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function formatCompactNumber(value: number) {
  const absoluteValue = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  if (absoluteValue >= 1_000_000) {
    return `${sign}${(absoluteValue / 1_000_000).toFixed(1)}M`;
  }

  if (absoluteValue >= 1_000) {
    return `${sign}${(absoluteValue / 1_000).toFixed(1)}k`;
  }

  return `${Math.round(value)}`;
}

function formatEfficiency(value: number) {
  if (!Number.isFinite(value)) {
    return '0.00x';
  }

  return `${value.toFixed(2)}x`;
}
