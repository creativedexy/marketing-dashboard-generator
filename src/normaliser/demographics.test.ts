import { describe, expect, it } from 'vitest';
import {
  buildDemographicsSummary,
  normaliseDemographicTable,
} from './demographics';
import type { DemographicMetricRow, WorkspacePost } from '../types';

const audienceGrain: DemographicMetricRow['grain'] = {
  level: 'channel_date_range',
  caveat: 'Audience export is channel/date-range grain, not post-level.',
  allowsCampaignJoin: false,
  allowsPostJoin: false,
};

describe('demographic normalisation', () => {
  it('maps common demographic fields while preserving source grain and caveat', () => {
    const result = normaliseDemographicTable({
      brandId: 'alpha',
      displayName: 'Alpha Co',
      sourceFile: 'C:/exports/meta-audience.csv',
      sourceKind: 'demographic-csv',
      defaultChannel: 'instagram',
      dateRange: { from: '2026-04-01', to: '2026-04-30' },
      grain: audienceGrain,
      rows: [
        {
          'Age range': '25-34',
          Gender: 'Women',
          Reach: '1,200',
          Impressions: '1,800',
          Engagements: '180',
          Clicks: '42',
        },
      ],
    });

    expect(result.warnings).toEqual([]);
    expect(result.rows[0]).toMatchObject({
      kind: 'demographic',
      channel: 'instagram',
      dimensionType: 'age_gender',
      segmentLabel: 'Women 25-34',
      metrics: {
        impressions: 1800,
        reach: 1200,
        engagements: 180,
        clicks: 42,
        conversions: null,
      },
      engagementRate: 0.1,
      grain: audienceGrain,
    });
  });

  it('keeps demographic totals out of post rows so audience pivots cannot double-count content totals', () => {
    const posts: WorkspacePost[] = [
      makePost('post-1', 1000, 100),
      makePost('post-2', 500, 50),
    ];
    const demographicRows: DemographicMetricRow[] = [
      makeDemographicRow('women-25-34', 900, 120),
      makeDemographicRow('men-35-44', 700, 80),
    ];

    const summary = buildDemographicsSummary({
      brandId: 'alpha',
      displayName: 'Alpha Co',
      rows: demographicRows,
      mappingWarnings: [],
      source: 'export',
      generatedAt: '2026-05-02T00:00:00.000Z',
    });

    const postEngagements = posts.reduce((sum, post) => sum + post.totalEngagement, 0);
    const audienceEngagements = summary.pivots.byChannel[0].engagements;

    expect(postEngagements).toBe(150);
    expect(audienceEngagements).toBe(200);
    expect(summary.rows.every((row) => row.kind === 'demographic')).toBe(true);
    expect(summary.rows.every((row) => row.grain.allowsPostJoin)).toBe(false);
    expect(summary.workbook.sheets[0].caveat).toMatch(/not merged into post rows/i);
  });

  it('emits mapping warnings for rows with no demographic dimension or no usable metrics', () => {
    const result = normaliseDemographicTable({
      brandId: 'alpha',
      displayName: 'Alpha Co',
      sourceFile: 'C:/exports/audience.csv',
      sourceKind: 'demographic-csv',
      defaultChannel: 'linkedin',
      dateRange: { from: '2026-04-01', to: '2026-04-30' },
      grain: audienceGrain,
      rows: [
        { Channel: 'linkedin', Reach: '100' },
        { Segment: 'Managers' },
      ],
    });

    expect(result.rows).toHaveLength(1);
    expect(result.warnings.map((warning) => warning.code)).toEqual([
      'MISSING_DIMENSION_FIELD',
      'MISSING_METRIC_FIELD',
    ]);
  });
});

function makeDemographicRow(segmentLabel: string, impressions: number, engagements: number): DemographicMetricRow {
  return {
    kind: 'demographic',
    brandId: 'alpha',
    sourceFile: 'C:/exports/meta-audience.csv',
    sourceKind: 'demographic-csv',
    sourceRowId: segmentLabel,
    channel: 'instagram',
    campaign: null,
    dateRange: { from: '2026-04-01', to: '2026-04-30' },
    dimensionType: 'age_gender',
    segmentLabel,
    metrics: {
      impressions,
      reach: null,
      engagements,
      clicks: null,
      conversions: null,
    },
    engagementRate: engagements / impressions,
    confidence: 'high',
    grain: audienceGrain,
  };
}

function makePost(sourceId: string, impressions: number, totalEngagement: number): WorkspacePost {
  return {
    kind: 'post',
    brandId: 'alpha',
    channel: 'instagram',
    sourceKind: 'fixture',
    sourceFile: 'C:/exports/posts.csv',
    sourceId,
    publishedAt: '2026-04-12T09:00:00.000Z',
    description: sourceId,
    format: 'Post',
    impressions,
    reach: impressions,
    clicks: 0,
    reactions: totalEngagement,
    comments: 0,
    shares: 0,
    saves: 0,
    totalEngagement,
    engagementRate: totalEngagement / impressions,
    postLink: 'https://example.com',
    pillar: 'Campaign',
  };
}
