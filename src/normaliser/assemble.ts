import dayjs from 'dayjs';
import type { CanonicalRow, ContentItem, Platform, PlatformMetrics, ReportInput, Warning } from '../types';

interface PlatformAssembly {
  platform: Platform;
  rows: CanonicalRow[];
  totals: ReportInput['totals'];
  contentItems: ContentItem[];
  derived: PlatformMetrics['derived'];
}

export function assembleReportInput(
  platformResults: PlatformAssembly[],
  currency: string,
  warnings: Warning[],
): ReportInput {
  const rows = platformResults.flatMap((result) => result.rows);
  const sortedDates = rows.map((row) => row.date).sort();
  const from = sortedDates[0] ?? dayjs().format('YYYY-MM-DD');
  const to = sortedDates.at(-1) ?? from;

  return {
    meta: {
      period: {
        from,
        to,
        days: dayjs(to).diff(dayjs(from), 'day') + 1,
      },
      platforms: platformResults.map((result) => result.platform),
      currency,
      generated_at: new Date().toISOString(),
      warnings: warnings.map((warning) => warning.code),
    },
    totals: platformResults.reduce(
      (accumulator, current) => ({
        impressions: accumulator.impressions + current.totals.impressions,
        reach: accumulator.reach + current.totals.reach,
        engagements: accumulator.engagements + current.totals.engagements,
        clicks: accumulator.clicks + current.totals.clicks,
        conversions: accumulator.conversions + current.totals.conversions,
        cost: accumulator.cost + current.totals.cost,
      }),
      {
        impressions: 0,
        reach: 0,
        engagements: 0,
        clicks: 0,
        conversions: 0,
        cost: 0,
      },
    ),
    by_platform: Object.fromEntries(
      platformResults.map((result) => [
        result.platform,
        {
          ...result.totals,
          derived: result.derived,
        },
      ]),
    ),
    top_content: platformResults
      .flatMap((result) => result.contentItems)
      .sort((first, second) => second.engagement_rate - first.engagement_rate)
      .slice(0, 5),
  };
}
