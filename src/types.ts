export type Platform = 'linkedin' | 'meta' | 'youtube' | 'tiktok' | 'ga4';
export type Sentiment = 'positive' | 'negative' | 'neutral' | 'mixed';
export type Direction = 'up' | 'down' | 'flat' | null;

export interface Metrics {
  impressions: number;
  reach: number;
  engagements: number;
  clicks: number;
  conversions: number;
  cost: number;
}

export interface Period {
  from: string;
  to: string;
  days: number;
}

export interface DerivedMetrics {
  engagement_rate: number;
  ctr: number;
  cpc: number;
  cpa: number;
  cpm: number;
}

export interface PlatformMetrics extends Metrics {
  derived: DerivedMetrics;
}

export interface ContentItem {
  platform: Platform;
  content_id: string;
  impressions: number;
  engagements: number;
  clicks: number;
  engagement_rate: number;
}

export interface ReportInput {
  meta: {
    period: Period;
    platforms: Platform[];
    currency: string;
    generated_at: string;
    warnings?: string[];
  };
  totals: Metrics;
  by_platform: Partial<Record<Platform, PlatformMetrics>>;
  top_content: ContentItem[];
}

export interface MetricValue {
  value: string;
  delta_pct: number | null;
  direction: Direction;
}

export interface Headline {
  title: string;
  summary: string;
  sentiment: Sentiment;
}

export interface KeyMetrics {
  total_spend: MetricValue & { currency: string };
  total_conversions: MetricValue;
  blended_cpa: MetricValue & { currency: string };
  overall_engagement_rate: MetricValue;
  highlight: string;
}

export interface ChannelSummary {
  platform: Platform;
  verdict: string;
  strength: string;
  weakness: string;
}

export interface ContentInsightsBlock {
  top_performer: {
    platform: string;
    content_id: string;
    why: string;
  };
  pattern: string;
  watch_out: string;
}

export interface Recommendation {
  action: string;
  rationale: string;
  effort: 'low' | 'medium' | 'high';
  priority: number;
}

export interface ReportOutput {
  headline: Headline;
  key_metrics: KeyMetrics;
  channel_comparison: ChannelSummary[];
  content_insights: ContentInsightsBlock;
  recommendations: Recommendation[];
}

export interface Warning {
  code: string;
  message: string;
}

export type ErrorCode =
  | 'NO_HEADER_ROW_FOUND'
  | 'UNRECOGNISED_PLATFORM'
  | 'AMBIGUOUS_PLATFORM'
  | 'NO_DATA_ROWS'
  | 'NEGATIVE_IMPRESSIONS'
  | 'CLICKS_EXCEED_IMPRESSIONS'
  | 'NEGATIVE_COST';

export interface NormaliseResult {
  success: true;
  platform: Platform;
  exportType: string;
  data: ReportInput;
  warnings: Warning[];
}

export interface NormaliseError {
  success: false;
  code: ErrorCode;
  message: string;
  userMessage: string;
  context?: Record<string, unknown>;
}

export type NormaliseOutcome = NormaliseResult | NormaliseError;

export interface CanonicalRow extends Metrics {
  platform: Platform;
  exportType: string;
  date: string;
  content_id: string;
}

export interface LocalWorkspaceDateRangeHint {
  from: string;
  to: string;
  preferDayFirst?: boolean;
}

export interface LocalWorkspaceSource {
  channel: string;
  kind: string;
  path: string;
  dateRangeHint?: LocalWorkspaceDateRangeHint;
}

export interface LocalWorkspaceTaxonomyRule {
  name: string;
  matchAny: string[];
}

export interface LocalWorkspaceContentDimensionRule {
  name: string;
  matchAny: string[];
  role?: string;
}

export interface LocalWorkspaceContentDimensions {
  version?: number;
  campaigns?: LocalWorkspaceContentDimensionRule[];
  labels?: LocalWorkspaceContentDimensionRule[];
}

export interface LocalWorkspaceConfig {
  brandId: string;
  displayName: string;
  outputDir: string;
  sources: LocalWorkspaceSource[];
  taxonomy: LocalWorkspaceTaxonomyRule[];
}

export interface WorkspaceDateRange {
  from: string | null;
  to: string | null;
}

export interface WorkspaceChannelSummary {
  channel: string;
  posts: number;
  impressions: number;
  totalEngagement: number;
  reach?: number;
  avgEngagementPerPost?: number;
}

export interface WorkspaceTopPost {
  channel: string;
  pillar: string;
  publishedAt: string;
  format: string;
  totalEngagement: number;
  impressions: number;
  engagementRate: number;
  snippet: string;
  postLink: string;
}

export interface WorkspacePillarMixEntry {
  channel: string;
  pillar: string;
  posts: number;
  impressions: number;
  totalEngagement: number;
  pct: number;
  avgEngagementPerPost: number;
}

export type DemographicDimensionType = 'age' | 'gender' | 'age_gender' | 'location' | 'audience_segment';

export type DemographicConfidence = 'high' | 'medium' | 'review' | 'fixture';

export interface DemographicMetricRow {
  kind: 'demographic';
  brandId: string;
  sourceFile: string;
  sourceKind: string;
  sourceRowId: string;
  channel: string;
  campaign: string | null;
  dateRange: WorkspaceDateRange;
  dimensionType: DemographicDimensionType;
  segmentLabel: string;
  metrics: {
    impressions: number | null;
    reach: number | null;
    engagements: number | null;
    clicks: number | null;
    conversions: number | null;
  };
  engagementRate: number | null;
  confidence: DemographicConfidence;
  grain: {
    level: string;
    caveat: string;
    allowsCampaignJoin: boolean;
    allowsPostJoin: boolean;
  };
}

export interface DemographicPivotRow {
  key: string;
  label: string;
  channel: string | null;
  campaign: string | null;
  dimensionType: DemographicDimensionType | 'mixed';
  rows: number;
  impressions: number;
  reach: number;
  engagements: number;
  clicks: number;
  conversions: number;
  engagementRate: number | null;
  grainCaveat: string;
}

export interface DemographicMappingWarning {
  code:
    | 'NO_DEMOGRAPHIC_EXPORT'
    | 'MISSING_DIMENSION_FIELD'
    | 'MISSING_METRIC_FIELD'
    | 'UNSUPPORTED_DEMOGRAPHIC_SOURCE'
    | 'POST_GRAIN_NOT_AVAILABLE';
  severity: 'info' | 'warning' | 'error';
  sourceFile: string;
  field?: string;
  message: string;
}

export interface DemographicDecisionEvidence {
  id: string;
  segmentLabel: string;
  channel: string;
  campaign: string | null;
  signal: 'over-index' | 'under-reach' | 'watch' | 'fixture';
  summary: string;
  supportingRows: string[];
  sourceFiles: string[];
  confidence: DemographicConfidence;
  grainCaveat: string;
}

export interface DemographicsSummary {
  brandId: string;
  displayName: string;
  generatedAt: string;
  source: 'export' | 'deterministic-fixture';
  rows: DemographicMetricRow[];
  pivots: {
    bySegment: DemographicPivotRow[];
    byChannel: DemographicPivotRow[];
    byCampaign: DemographicPivotRow[];
  };
  workbook: {
    sheets: Array<{
      name: string;
      rows: number;
      grain: string;
      caveat: string;
    }>;
  };
  decisionEvidence: DemographicDecisionEvidence[];
  mappingWarnings: DemographicMappingWarning[];
  caveats: string[];
}

export interface WorkspaceMonthlyChannelSummary extends WorkspaceChannelSummary {
  month: string;
}

export interface WorkspaceSummary {
  brandId: string;
  displayName: string;
  generatedAt: string;
  dateRange: WorkspaceDateRange;
  posts: {
    total: number;
    byChannel: WorkspaceChannelSummary[];
  };
  topPosts: WorkspaceTopPost[];
  monthlyByChannel: WorkspaceMonthlyChannelSummary[];
  pillarMix: WorkspacePillarMixEntry[];
  linkedInDaily: Array<Record<string, unknown>>;
  taxonomyCoverage: {
    classified: number;
    unclassified: number;
  };
}

export interface WorkspacePost {
  kind: 'post';
  brandId: string;
  channel: string;
  sourceKind: string;
  sourceFile: string;
  sourceId: string;
  publishedAt: string;
  description: string;
  format: string;
  impressions: number;
  reach: number;
  clicks: number;
  reactions: number;
  comments: number;
  shares: number;
  saves: number;
  totalEngagement: number;
  engagementRate: number;
  postLink: string;
  pillar?: string | null;
  campaign?: string | null;
  labels?: string[] | null;
}

export type LocalWorkspaceOutputState = 'ready' | 'missing' | 'empty';

export interface LocalWorkspaceOutputFile<TPayload> {
  path: string;
  state: LocalWorkspaceOutputState;
  detail: string;
  payload?: TPayload;
}

export type LocalWorkspaceStatus = 'ready' | 'partial-output' | 'missing-output' | 'empty-output';

export interface ChannelFilterOption {
  value: string;
  label: string;
  posts: number;
  totalEngagement: number;
}

export interface PillarFilterOption {
  value: string;
  label: string;
  posts: number;
  classified: boolean;
}

export type ContentDimensionSource = 'explicit' | 'workspace-rule' | 'app-default' | 'unlabelled' | 'mixed';

export interface ContentDimensionFilterOption {
  value: string;
  label: string;
  posts: number;
  totalEngagement: number;
  source: ContentDimensionSource;
  detail: string;
}

export interface MonthlyTrendGrouping {
  month: string;
  label: string;
  posts: number;
  impressions: number;
  totalEngagement: number;
  averageEngagementPerPost: number;
  topChannel: string | null;
  topPillar: string | null;
  comparison: MonthlyTrendComparison | null;
}

export interface MonthlyTrendComparison {
  previousMonth: string;
  previousLabel: string;
  postsDelta: number;
  impressionsDelta: number;
  totalEngagementDelta: number;
  averageEngagementPerPostDelta: number;
}

export interface MonthDriverDelta {
  key: string;
  label: string;
  currentPosts: number;
  previousPosts: number;
  postsDelta: number;
  currentImpressions: number;
  previousImpressions: number;
  impressionsDelta: number;
  currentTotalEngagement: number;
  previousTotalEngagement: number;
  totalEngagementDelta: number;
  currentAverageEngagementPerPost: number;
  previousAverageEngagementPerPost: number;
  averageEngagementPerPostDelta: number;
}

export type DriverSelectionKind = 'channel' | 'pillar';

export interface ActiveDriverSelection {
  kind: DriverSelectionKind;
  key: string;
}

export type MonthDriverAnalysisStatus = 'ready' | 'no-previous-month' | 'thin-slice';

export interface MonthDriverAnalysis {
  status: MonthDriverAnalysisStatus;
  currentMonth: string;
  currentLabel: string;
  previousMonth: string | null;
  previousLabel: string | null;
  channelDrivers: MonthDriverDelta[];
  pillarDrivers: MonthDriverDelta[];
  topPositiveChannelDriver: MonthDriverDelta | null;
  topNegativeChannelDriver: MonthDriverDelta | null;
  topPositivePillarDriver: MonthDriverDelta | null;
  topNegativePillarDriver: MonthDriverDelta | null;
  hasPillarDrivers: boolean;
}

export interface DriverEvidencePeriod {
  month: string | null;
  label: string | null;
  posts: WorkspacePost[];
  totalEngagement: number;
  impressions: number;
  topPost: WorkspacePost | null;
}

export type DriverEvidenceStatus = 'no-comparison' | 'no-selection' | 'ready';

export interface DriverEvidenceState {
  status: DriverEvidenceStatus;
  selection: ActiveDriverSelection | null;
  selectedDriver: MonthDriverDelta | null;
  current: DriverEvidencePeriod;
  previous: DriverEvidencePeriod;
}

export interface MonthFilterOption {
  value: string;
  label: string;
  posts: number;
  totalEngagement: number;
}

export type OutputsPageStatus =
  | 'ready'
  | 'missing-workspace'
  | 'workspace-awaiting-generation'
  | 'missing-posts-file'
  | 'empty-posts';

export interface OutputsPageState {
  status: OutputsPageStatus;
  channelOptions: ChannelFilterOption[];
  pillarOptions: PillarFilterOption[];
  campaignOptions: ContentDimensionFilterOption[];
  labelOptions: ContentDimensionFilterOption[];
  monthOptions: MonthFilterOption[];
  selectedChannel: string;
  selectedPillar: string;
  selectedCampaign: string;
  selectedLabel: string;
  selectedMonth: string;
  activeDriverSelection: ActiveDriverSelection | null;
  filteredPosts: WorkspacePost[];
  recentPosts: WorkspacePost[];
  topPost: WorkspacePost | null;
  monthlyTrends: MonthlyTrendGrouping[];
  activeMonthTrend: MonthlyTrendGrouping | null;
  monthDriverAnalysis: MonthDriverAnalysis | null;
  driverEvidence: DriverEvidenceState;
  demographicEvidence: {
    status: 'ready' | 'missing' | 'empty';
    rows: DemographicMetricRow[];
    decisionEvidence: DemographicDecisionEvidence[];
    mappingWarnings: DemographicMappingWarning[];
    grainCaveats: string[];
  };
  classificationCoverage: {
    classified: number;
    unclassified: number;
    coverageRate: number;
    hasTaggedPillars: boolean;
  };
  contentDimensionCoverage: {
    explicit: number;
    workspaceRule: number;
    appDefault: number;
    unlabelled: number;
    hasFlexibleDimensions: boolean;
  };
  emptyMessage?: string;
}

export interface LocalWorkspaceRecord {
  id: string;
  displayName: string;
  status: LocalWorkspaceStatus;
  config: LocalWorkspaceConfig;
  summaryFile: LocalWorkspaceOutputFile<WorkspaceSummary>;
  postsFile: LocalWorkspaceOutputFile<WorkspacePost[]>;
  demographicsFile?: LocalWorkspaceOutputFile<DemographicsSummary>;
  contentDimensionsFile: LocalWorkspaceOutputFile<LocalWorkspaceContentDimensions>;
  summary?: WorkspaceSummary;
  posts?: WorkspacePost[];
  demographics?: DemographicsSummary;
  workspacePath: string;
  outputPath: string;
  postsPath: string;
  demographicsPath?: string;
  statusDetail: string;
}
