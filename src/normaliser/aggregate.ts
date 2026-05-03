import type { CanonicalRow, ContentItem, Metrics } from '../types';

export interface AggregatedRows {
  totals: Metrics;
  contentItems: ContentItem[];
}

export function aggregateCanonicalRows(rows: CanonicalRow[]): AggregatedRows {
  const grouped = new Map<string, CanonicalRow[]>();

  for (const row of rows) {
    const current = grouped.get(row.content_id) ?? [];
    current.push(row);
    grouped.set(row.content_id, current);
  }

  const contentItems = [...grouped.entries()].map(([contentId, bucket]) => {
    const totals = bucket.reduce(
      (accumulator, current) => ({
        impressions: accumulator.impressions + current.impressions,
        reach: accumulator.reach + current.reach,
        engagements: accumulator.engagements + current.engagements,
        clicks: accumulator.clicks + current.clicks,
        conversions: accumulator.conversions + current.conversions,
        cost: accumulator.cost + current.cost,
      }),
      emptyMetrics(),
    );

    return {
      platform: bucket[0].platform,
      content_id: contentId,
      impressions: totals.impressions,
      engagements: totals.engagements,
      clicks: totals.clicks,
      engagement_rate: totals.impressions > 0 ? totals.engagements / totals.impressions : 0,
    } satisfies ContentItem;
  });

  const totals = rows.reduce(
    (accumulator, current) => ({
      impressions: accumulator.impressions + current.impressions,
      reach: accumulator.reach + current.reach,
      engagements: accumulator.engagements + current.engagements,
      clicks: accumulator.clicks + current.clicks,
      conversions: accumulator.conversions + current.conversions,
      cost: accumulator.cost + current.cost,
    }),
    emptyMetrics(),
  );

  return { totals, contentItems };
}

function emptyMetrics(): Metrics {
  return {
    impressions: 0,
    reach: 0,
    engagements: 0,
    clicks: 0,
    conversions: 0,
    cost: 0,
  };
}
