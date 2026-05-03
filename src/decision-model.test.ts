import { describe, expect, it } from 'vitest';
import { buildContentAuditLensState } from './content-audit';
import {
  buildCampaignDecisionRows,
  verdictForCampaignDecision,
  type CampaignDecisionVerdict,
} from './decision-model';
import type { WorkspacePost } from './types';

function makePost({
  campaign,
  sourceId,
  publishedAt,
  reach,
  totalEngagement,
}: {
  campaign: string;
  sourceId: string;
  publishedAt: string;
  reach: number;
  totalEngagement: number;
}): WorkspacePost {
  return {
    kind: 'post',
    brandId: 'fixture',
    channel: 'linkedin',
    sourceKind: 'fixture',
    sourceFile: 'C:/fixtures/fixture.csv',
    sourceId,
    publishedAt,
    description: `${campaign} fixture post`,
    format: 'Fixture',
    impressions: reach,
    reach,
    clicks: 0,
    reactions: totalEngagement,
    comments: 0,
    shares: 0,
    saves: 0,
    totalEngagement,
    engagementRate: reach > 0 ? totalEngagement / reach : 0,
    postLink: `https://example.com/${sourceId}`,
    pillar: 'Fixture',
    campaign,
    labels: [],
  };
}

describe('decision model', () => {
  it.each([
    [true, true, 'Expand'],
    [false, true, 'Promote'],
    [true, false, 'Improve'],
    [false, false, 'Kill'],
  ] satisfies Array<[boolean, boolean, CampaignDecisionVerdict]>)(
    'maps reach=%s engagement=%s to %s',
    (highReach, highEngagement, expected) => {
      expect(verdictForCampaignDecision(highReach, highEngagement)).toBe(expected);
    },
  );

  it('builds real workspace-backed decision rows and keeps paid metrics unavailable', () => {
    const posts = [
      makePost({
        campaign: 'Scale',
        sourceId: 'scale-mar',
        publishedAt: '2026-03-10T09:00:00.000Z',
        reach: 1000,
        totalEngagement: 100,
      }),
      makePost({
        campaign: 'Scale',
        sourceId: 'scale-apr',
        publishedAt: '2026-04-10T09:00:00.000Z',
        reach: 1000,
        totalEngagement: 400,
      }),
      makePost({
        campaign: 'Promote',
        sourceId: 'promote-apr',
        publishedAt: '2026-04-11T09:00:00.000Z',
        reach: 100,
        totalEngagement: 80,
      }),
      makePost({
        campaign: 'Improve',
        sourceId: 'improve-mar',
        publishedAt: '2026-03-12T09:00:00.000Z',
        reach: 1000,
        totalEngagement: 10,
      }),
      makePost({
        campaign: 'Improve',
        sourceId: 'improve-apr',
        publishedAt: '2026-04-12T09:00:00.000Z',
        reach: 1000,
        totalEngagement: 10,
      }),
      makePost({
        campaign: 'Stop',
        sourceId: 'stop-apr',
        publishedAt: '2026-04-13T09:00:00.000Z',
        reach: 100,
        totalEngagement: 5,
      }),
    ];
    const lens = buildContentAuditLensState(posts);
    const rows = buildCampaignDecisionRows(lens, posts);

    expect(rows.map((row) => [row.campaign, row.verdict])).toEqual([
      ['Scale', 'Expand'],
      ['Promote', 'Promote'],
      ['Improve', 'Improve'],
      ['Stop', 'Kill'],
    ]);

    const scale = rows.find((row) => row.campaign === 'Scale');
    expect(scale?.trendLabel).toBe('+300');
    expect(scale?.trendDelta).toBe(300);
    expect(scale?.paidMetrics.spend).toEqual({
      status: 'unavailable',
      label: 'n/a',
      caveat: 'Paid spend is not present in latest-posts.json.',
    });
    expect(scale?.paidMetrics.cpa.caveat).toMatch(/spend and conversion fields/i);
  });

  it('returns no decisions when no campaign evidence exists', () => {
    const lens = buildContentAuditLensState([]);

    expect(buildCampaignDecisionRows(lens, [])).toEqual([]);
  });
});
