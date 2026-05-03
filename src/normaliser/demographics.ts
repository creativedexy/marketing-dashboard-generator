import type {
  DemographicDecisionEvidence,
  DemographicMappingWarning,
  DemographicMetricRow,
  DemographicPivotRow,
  DemographicsSummary,
  WorkspaceDateRange,
} from '../types';

type DemographicRawValue = string | number | null | undefined;

export interface DemographicTableSource {
  brandId: string;
  displayName: string;
  sourceFile: string;
  sourceKind: string;
  rows: Array<Record<string, DemographicRawValue>>;
  defaultChannel?: string;
  defaultCampaign?: string | null;
  dateRange: WorkspaceDateRange;
  grain: DemographicMetricRow['grain'];
}

export function normaliseDemographicTable(source: DemographicTableSource) {
  const warnings: DemographicMappingWarning[] = [];
  const rows: DemographicMetricRow[] = [];

  source.rows.forEach((rawRow, index) => {
    const lookup = buildLookup(rawRow);
    const dimension = resolveDimension(lookup);
    const metrics = {
      impressions: getNumber(lookup, ['impressions', 'views']),
      reach: getNumber(lookup, ['reach', 'audience reach', 'unique users']),
      engagements: getNumber(lookup, ['engagements', 'engaged users', 'interactions']),
      clicks: getNumber(lookup, ['clicks', 'link clicks']),
      conversions: getNumber(lookup, ['conversions', 'results', 'leads']),
    };

    if (!dimension) {
      warnings.push({
        code: 'MISSING_DIMENSION_FIELD',
        severity: 'warning',
        sourceFile: source.sourceFile,
        message: 'No age, gender, location, or audience segment field could be mapped for a demographic row.',
      });
      return;
    }

    if (Object.values(metrics).every((value) => value === null)) {
      warnings.push({
        code: 'MISSING_METRIC_FIELD',
        severity: 'warning',
        sourceFile: source.sourceFile,
        field: dimension.segmentLabel,
        message: `No reach, impression, engagement, click, or conversion metric was mapped for ${dimension.segmentLabel}.`,
      });
    }

    rows.push({
      kind: 'demographic',
      brandId: source.brandId,
      sourceFile: source.sourceFile,
      sourceKind: source.sourceKind,
      sourceRowId: `${source.sourceKind}-${index + 1}`,
      channel: stringish(getValue(lookup, ['channel', 'platform']) ?? source.defaultChannel ?? 'unknown'),
      campaign: stringish(getValue(lookup, ['campaign', 'campaign name']) ?? source.defaultCampaign ?? '') || null,
      dateRange: source.dateRange,
      dimensionType: dimension.dimensionType,
      segmentLabel: dimension.segmentLabel,
      metrics,
      engagementRate: ratio(metrics.engagements, metrics.impressions ?? metrics.reach),
      confidence: dimension.confidence,
      grain: source.grain,
    });
  });

  return { rows, warnings };
}

export function buildDemographicPivots(rows: DemographicMetricRow[]) {
  return {
    bySegment: buildPivot(rows, (row) => ({
      key: `${row.dimensionType}:${row.segmentLabel}`,
      label: row.segmentLabel,
      channel: null,
      campaign: null,
      dimensionType: row.dimensionType,
    })),
    byChannel: buildPivot(rows, (row) => ({
      key: row.channel,
      label: row.channel,
      channel: row.channel,
      campaign: null,
      dimensionType: 'mixed',
    })),
    byCampaign: buildPivot(
      rows.filter((row) => row.campaign && row.grain.allowsCampaignJoin),
      (row) => ({
        key: `${row.channel}:${row.campaign}`,
        label: row.campaign ?? 'Unassigned campaign',
        channel: row.channel,
        campaign: row.campaign,
        dimensionType: 'mixed',
      }),
    ),
  };
}

export function buildDemographicsSummary(args: {
  brandId: string;
  displayName: string;
  rows: DemographicMetricRow[];
  mappingWarnings: DemographicMappingWarning[];
  source: DemographicsSummary['source'];
  generatedAt?: string;
}): DemographicsSummary {
  const pivots = buildDemographicPivots(args.rows);
  const caveats = [...new Set(args.rows.map((row) => row.grain.caveat))];

  return {
    brandId: args.brandId,
    displayName: args.displayName,
    generatedAt: args.generatedAt ?? new Date().toISOString(),
    source: args.source,
    rows: args.rows,
    pivots,
    workbook: {
      sheets: [
        {
          name: 'Demographics',
          rows: args.rows.length,
          grain: 'source audience grain',
          caveat: 'Audience rows are not merged into post rows unless the source explicitly provides post-level audience metrics.',
        },
        {
          name: 'Demographic pivots',
          rows: pivots.bySegment.length + pivots.byChannel.length + pivots.byCampaign.length,
          grain: 'aggregated audience pivots',
          caveat: 'Pivot sums are segment totals and can overlap across dimensions.',
        },
      ],
    },
    decisionEvidence: buildDecisionEvidence(args.rows),
    mappingWarnings: args.mappingWarnings,
    caveats,
  };
}

function buildPivot(
  rows: DemographicMetricRow[],
  getKey: (row: DemographicMetricRow) => Pick<
    DemographicPivotRow,
    'key' | 'label' | 'channel' | 'campaign' | 'dimensionType'
  >,
) {
  const grouped = new Map<string, DemographicPivotRow>();

  for (const row of rows) {
    const key = getKey(row);
    const current =
      grouped.get(key.key) ??
      ({
        ...key,
        rows: 0,
        impressions: 0,
        reach: 0,
        engagements: 0,
        clicks: 0,
        conversions: 0,
        engagementRate: null,
        grainCaveat: row.grain.caveat,
      } satisfies DemographicPivotRow);

    current.rows += 1;
    current.impressions += row.metrics.impressions ?? 0;
    current.reach += row.metrics.reach ?? 0;
    current.engagements += row.metrics.engagements ?? 0;
    current.clicks += row.metrics.clicks ?? 0;
    current.conversions += row.metrics.conversions ?? 0;
    current.engagementRate = ratio(current.engagements, current.impressions || current.reach);
    grouped.set(key.key, current);
  }

  return [...grouped.values()].sort(
    (left, right) => right.engagements - left.engagements || right.reach - left.reach || left.label.localeCompare(right.label),
  );
}

function buildDecisionEvidence(rows: DemographicMetricRow[]) {
  const eligibleRows = rows
    .filter((row) => (row.metrics.reach ?? row.metrics.impressions ?? 0) > 0)
    .sort((left, right) => (right.engagementRate ?? 0) - (left.engagementRate ?? 0))
    .slice(0, 5);

  return eligibleRows.map((row) => {
    const rate = row.engagementRate ?? 0;
    const signal: DemographicDecisionEvidence['signal'] =
      row.confidence === 'fixture' ? 'fixture' : rate >= 0.08 ? 'over-index' : 'watch';

    return {
      id: `demographic-${row.sourceRowId}`,
      segmentLabel: row.segmentLabel,
      channel: row.channel,
      campaign: row.campaign,
      signal,
      summary: `${row.segmentLabel} on ${row.channel} has ${formatRate(rate)} engagement at ${row.grain.level} grain.`,
      supportingRows: [row.sourceRowId],
      sourceFiles: [row.sourceFile],
      confidence: row.confidence,
      grainCaveat: row.grain.caveat,
    };
  });
}

function resolveDimension(lookup: Map<string, DemographicRawValue>) {
  const age = stringish(getValue(lookup, ['age', 'age band', 'age range']));
  const gender = stringish(getValue(lookup, ['gender', 'sex']));
  const location = stringish(getValue(lookup, ['location', 'city', 'region', 'country']));
  const audienceSegment = stringish(getValue(lookup, ['audience segment', 'segment', 'seniority', 'interest']));

  if (age && gender) {
    return {
      dimensionType: 'age_gender' as const,
      segmentLabel: `${gender} ${age}`,
      confidence: 'high' as const,
    };
  }

  if (age) {
    return { dimensionType: 'age' as const, segmentLabel: age, confidence: 'high' as const };
  }

  if (gender) {
    return { dimensionType: 'gender' as const, segmentLabel: gender, confidence: 'high' as const };
  }

  if (location) {
    return { dimensionType: 'location' as const, segmentLabel: location, confidence: 'medium' as const };
  }

  if (audienceSegment) {
    return { dimensionType: 'audience_segment' as const, segmentLabel: audienceSegment, confidence: 'medium' as const };
  }

  return null;
}

function buildLookup(row: Record<string, DemographicRawValue>) {
  return new Map(Object.entries(row).map(([key, value]) => [key.toLowerCase().trim(), value]));
}

function getValue(lookup: Map<string, DemographicRawValue>, candidates: string[]) {
  for (const candidate of candidates) {
    const match = [...lookup.entries()].find(([key]) => key.includes(candidate.toLowerCase()));
    if (match && match[1] !== null && match[1] !== undefined && String(match[1]).trim() !== '') {
      return match[1];
    }
  }

  return null;
}

function getNumber(lookup: Map<string, DemographicRawValue>, candidates: string[]) {
  const value = getValue(lookup, candidates);
  if (value === null) {
    return null;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  const parsed = Number(String(value).replace(/[%,$£€\s]/g, '').replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function stringish(value: DemographicRawValue) {
  return value === null || value === undefined ? '' : String(value).trim();
}

function ratio(numerator: number | null, denominator: number | null | undefined) {
  return numerator !== null && denominator && denominator > 0 ? numerator / denominator : null;
}

function formatRate(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}
