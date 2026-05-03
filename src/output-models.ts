import type {
  ActiveDriverSelection,
  ChannelFilterOption,
  ContentDimensionFilterOption,
  ContentDimensionSource,
  DemographicsSummary,
  DriverEvidencePeriod,
  DriverEvidenceState,
  LocalWorkspaceContentDimensions,
  LocalWorkspaceRecord,
  MonthDriverAnalysis,
  MonthDriverDelta,
  MonthFilterOption,
  MonthlyTrendGrouping,
  OutputsPageState,
  PillarFilterOption,
  WorkspacePost,
} from './types';
import {
  ALL_CAMPAIGNS,
  ALL_LABELS,
  classifyContentAuditPost,
  combineContentAuditSource,
  postMatchesCampaign,
  postMatchesLabel,
  sourceLabelForContentAuditSource,
} from './content-audit';

const ALL_CHANNELS = 'all';
const ALL_PILLARS = 'all';
const ALL_MONTHS = 'all';
const UNCLASSIFIED_PILLAR = 'Unclassified';

export function buildOutputsPageState(
  workspace: LocalWorkspaceRecord | undefined,
  selectedChannel: string,
  selectedPillar: string,
  selectedCampaign: string,
  selectedLabel: string,
  selectedMonth: string,
  activeDriverSelection: ActiveDriverSelection | null,
): OutputsPageState {
  if (!workspace) {
    return {
      status: 'missing-workspace',
      channelOptions: [buildAllChannelOption(0, 0)],
      pillarOptions: [buildAllPillarOption(0)],
      campaignOptions: [buildAllCampaignOption(0, 0)],
      labelOptions: [buildAllLabelOption(0, 0)],
      monthOptions: [buildAllMonthOption(0, 0)],
      selectedChannel: ALL_CHANNELS,
      selectedPillar: ALL_PILLARS,
      selectedCampaign: ALL_CAMPAIGNS,
      selectedLabel: ALL_LABELS,
      selectedMonth: ALL_MONTHS,
      activeDriverSelection: null,
      filteredPosts: [],
      recentPosts: [],
      topPost: null,
      monthlyTrends: [],
      activeMonthTrend: null,
      monthDriverAnalysis: null,
      driverEvidence: buildDriverEvidence(null, null, null),
      demographicEvidence: buildDemographicEvidence(undefined),
      classificationCoverage: buildClassificationCoverage([]),
      contentDimensionCoverage: buildContentDimensionCoverage([]),
      emptyMessage: 'No local workspace is available yet.',
    };
  }

  if (workspace.summaryFile.state === 'missing' && workspace.postsFile.state === 'missing') {
    return buildUnavailableState(
      'workspace-awaiting-generation',
      selectedChannel,
      selectedPillar,
      selectedCampaign,
      selectedLabel,
      selectedMonth,
      activeDriverSelection,
      'This workspace exists, but its generated output files have not been created yet.',
    );
  }

  if (workspace.postsFile.state === 'missing') {
    return buildUnavailableState(
      'missing-posts-file',
      selectedChannel,
      selectedPillar,
      selectedCampaign,
      selectedLabel,
      selectedMonth,
      activeDriverSelection,
      'The workspace summary is available, but latest-posts.json is missing for this brand.',
    );
  }

  const posts = workspace.posts ?? [];
  const contentDimensions = workspace.contentDimensionsFile.payload;
  if (posts.length === 0) {
    return {
      status: 'empty-posts',
      channelOptions: [buildAllChannelOption(0, 0)],
      pillarOptions: [buildAllPillarOption(0)],
      campaignOptions: [buildAllCampaignOption(0, 0)],
      labelOptions: [buildAllLabelOption(0, 0)],
      monthOptions: [buildAllMonthOption(0, 0)],
      selectedChannel: ALL_CHANNELS,
      selectedPillar: ALL_PILLARS,
      selectedCampaign: ALL_CAMPAIGNS,
      selectedLabel: ALL_LABELS,
      selectedMonth: ALL_MONTHS,
      activeDriverSelection: null,
      filteredPosts: [],
      recentPosts: [],
      topPost: null,
      monthlyTrends: [],
      activeMonthTrend: null,
      monthDriverAnalysis: null,
      driverEvidence: buildDriverEvidence(null, null, null),
      demographicEvidence: buildDemographicEvidence(workspace.demographics),
      classificationCoverage: buildClassificationCoverage(posts),
      contentDimensionCoverage: buildContentDimensionCoverage(posts, contentDimensions),
      emptyMessage: 'latest-posts.json is present, but it does not contain any post rows yet.',
    };
  }

  const channelOptions = buildChannelOptions(posts);
  const safeChannel = channelOptions.some((option) => option.value === selectedChannel) ? selectedChannel : ALL_CHANNELS;
  const channelFilteredPosts = safeChannel === ALL_CHANNELS ? posts : posts.filter((post) => post.channel === safeChannel);
  const pillarOptions = buildPillarOptions(channelFilteredPosts);
  const safePillar = pillarOptions.some((option) => option.value === selectedPillar) ? selectedPillar : ALL_PILLARS;
  const channelAndPillarFilteredPosts =
    safePillar === ALL_PILLARS
      ? channelFilteredPosts
      : channelFilteredPosts.filter((post) => normalisePillar(post.pillar) === safePillar);
  const campaignOptions = buildCampaignOptions(channelAndPillarFilteredPosts, contentDimensions);
  const safeCampaign = campaignOptions.some((option) => option.value === selectedCampaign) ? selectedCampaign : ALL_CAMPAIGNS;
  const campaignFilteredPosts =
    safeCampaign === ALL_CAMPAIGNS
      ? channelAndPillarFilteredPosts
      : channelAndPillarFilteredPosts.filter((post) => postMatchesCampaign(post, safeCampaign, contentDimensions));
  const labelOptions = buildLabelOptions(campaignFilteredPosts, contentDimensions);
  const safeLabel = labelOptions.some((option) => option.value === selectedLabel) ? selectedLabel : ALL_LABELS;
  const dimensionFilteredPosts =
    safeLabel === ALL_LABELS
      ? campaignFilteredPosts
      : campaignFilteredPosts.filter((post) => postMatchesLabel(post, safeLabel, contentDimensions));
  const monthlyTrends = buildMonthlyTrends(dimensionFilteredPosts);
  const monthOptions = buildMonthOptions(monthlyTrends);
  const safeMonth = monthOptions.some((option) => option.value === selectedMonth) ? selectedMonth : ALL_MONTHS;
  const filteredPosts =
    safeMonth === ALL_MONTHS
      ? dimensionFilteredPosts
      : dimensionFilteredPosts.filter((post) => post.publishedAt.slice(0, 7) === safeMonth);
  const recentPosts = [...filteredPosts].sort(comparePostsByPublishedAt).slice(0, 12);
  const topPost =
    [...filteredPosts].sort((left, right) => {
      return (
        right.totalEngagement - left.totalEngagement ||
        right.engagementRate - left.engagementRate ||
        comparePostsByPublishedAt(left, right)
      );
    })[0] ?? null;
  const activeMonthTrend =
    safeMonth === ALL_MONTHS ? monthlyTrends[0] ?? null : monthlyTrends.find((trend) => trend.month === safeMonth) ?? null;
  const monthDriverAnalysis = buildMonthDriverAnalysis(dimensionFilteredPosts, activeMonthTrend);
  const safeActiveDriverSelection = sanitiseActiveDriverSelection(activeDriverSelection, monthDriverAnalysis);
  const driverEvidence = buildDriverEvidence(
    dimensionFilteredPosts,
    monthDriverAnalysis,
    safeActiveDriverSelection,
  );

  return {
    status: 'ready',
    channelOptions,
    pillarOptions,
    campaignOptions,
    labelOptions,
    monthOptions,
    selectedChannel: safeChannel,
    selectedPillar: safePillar,
    selectedCampaign: safeCampaign,
    selectedLabel: safeLabel,
    selectedMonth: safeMonth,
    activeDriverSelection: safeActiveDriverSelection,
    filteredPosts,
    recentPosts,
    topPost,
    monthlyTrends,
    activeMonthTrend,
    monthDriverAnalysis,
    driverEvidence,
    demographicEvidence: buildDemographicEvidence(workspace.demographics),
    classificationCoverage: buildClassificationCoverage(posts),
    contentDimensionCoverage: buildContentDimensionCoverage(posts, contentDimensions),
    emptyMessage:
      filteredPosts.length === 0
        ? 'No posts match the current channel, pillar, campaign, label, and month filters for this workspace.'
        : undefined,
  };
}

export function buildChannelSliceSummary(posts: WorkspacePost[], channel: string) {
  const channelPosts = posts.filter((post) => post.channel === channel);
  if (channelPosts.length === 0) {
    return null;
  }

  const impressions = channelPosts.reduce((sum, post) => sum + post.impressions, 0);
  const engagements = channelPosts.reduce((sum, post) => sum + post.totalEngagement, 0);
  const topPillar = buildPillarOptions(channelPosts).find((option) => option.value !== ALL_PILLARS);

  return {
    channel,
    posts: channelPosts.length,
    impressions,
    totalEngagement: engagements,
    averageEngagementPerPost: engagements / channelPosts.length,
    topPillar: topPillar?.label ?? null,
  };
}

export function buildPillarSliceSummary(posts: WorkspacePost[], pillar: string) {
  const pillarPosts = posts.filter((post) => normalisePillar(post.pillar) === pillar);
  if (pillarPosts.length === 0) {
    return null;
  }

  const impressions = pillarPosts.reduce((sum, post) => sum + post.impressions, 0);
  const engagements = pillarPosts.reduce((sum, post) => sum + post.totalEngagement, 0);
  const topChannel = buildChannelOptions(pillarPosts).find((option) => option.value !== ALL_CHANNELS);

  return {
    pillar,
    posts: pillarPosts.length,
    impressions,
    totalEngagement: engagements,
    averageEngagementPerPost: engagements / pillarPosts.length,
    topChannel: topChannel?.label ?? null,
  };
}

export function buildCampaignSliceSummary(
  posts: WorkspacePost[],
  campaign: string,
  contentDimensions?: LocalWorkspaceContentDimensions,
) {
  const campaignPosts = posts.filter((post) => postMatchesCampaign(post, campaign, contentDimensions));
  if (campaignPosts.length === 0) {
    return null;
  }

  const impressions = campaignPosts.reduce((sum, post) => sum + post.impressions, 0);
  const engagements = campaignPosts.reduce((sum, post) => sum + post.totalEngagement, 0);
  const option = buildCampaignOptions(posts, contentDimensions).find((item) => item.value === campaign);
  const topChannel = buildChannelOptions(campaignPosts).find((item) => item.value !== ALL_CHANNELS);

  return {
    campaign,
    posts: campaignPosts.length,
    impressions,
    totalEngagement: engagements,
    averageEngagementPerPost: engagements / campaignPosts.length,
    source: option?.source ?? 'unlabelled',
    detail: option?.detail ?? 'Campaign source could not be resolved from the current local slice.',
    topChannel: topChannel?.label ?? null,
  };
}

export function buildLabelSliceSummary(
  posts: WorkspacePost[],
  label: string,
  contentDimensions?: LocalWorkspaceContentDimensions,
) {
  const labelPosts = posts.filter((post) => postMatchesLabel(post, label, contentDimensions));
  if (labelPosts.length === 0) {
    return null;
  }

  const impressions = labelPosts.reduce((sum, post) => sum + post.impressions, 0);
  const engagements = labelPosts.reduce((sum, post) => sum + post.totalEngagement, 0);
  const option = buildLabelOptions(posts, contentDimensions).find((item) => item.value === label);
  const topCampaign = buildCampaignOptions(labelPosts, contentDimensions).find((item) => item.value !== ALL_CAMPAIGNS);

  return {
    label,
    posts: labelPosts.length,
    impressions,
    totalEngagement: engagements,
    averageEngagementPerPost: engagements / labelPosts.length,
    source: option?.source ?? 'unlabelled',
    detail: option?.detail ?? 'Label source could not be resolved from the current local slice.',
    topCampaign: topCampaign?.label ?? null,
  };
}

function buildUnavailableState(
  status: OutputsPageState['status'],
  selectedChannel: string,
  selectedPillar: string,
  selectedCampaign: string,
  selectedLabel: string,
  selectedMonth: string,
  activeDriverSelection: ActiveDriverSelection | null,
  emptyMessage: string,
): OutputsPageState {
  return {
    status,
    channelOptions: [buildAllChannelOption(0, 0)],
    pillarOptions: [buildAllPillarOption(0)],
    campaignOptions: [buildAllCampaignOption(0, 0)],
    labelOptions: [buildAllLabelOption(0, 0)],
    monthOptions: [buildAllMonthOption(0, 0)],
    selectedChannel: selectedChannel === ALL_CHANNELS ? selectedChannel : ALL_CHANNELS,
    selectedPillar: selectedPillar === ALL_PILLARS ? selectedPillar : ALL_PILLARS,
    selectedCampaign: selectedCampaign === ALL_CAMPAIGNS ? selectedCampaign : ALL_CAMPAIGNS,
    selectedLabel: selectedLabel === ALL_LABELS ? selectedLabel : ALL_LABELS,
    selectedMonth: selectedMonth === ALL_MONTHS ? selectedMonth : ALL_MONTHS,
    activeDriverSelection: activeDriverSelection,
    filteredPosts: [],
    recentPosts: [],
    topPost: null,
    monthlyTrends: [],
    activeMonthTrend: null,
    monthDriverAnalysis: null,
    driverEvidence: buildDriverEvidence(null, null, null),
    demographicEvidence: buildDemographicEvidence(undefined),
    classificationCoverage: buildClassificationCoverage([]),
    contentDimensionCoverage: buildContentDimensionCoverage([]),
    emptyMessage,
  };
}

function buildChannelOptions(posts: WorkspacePost[]): ChannelFilterOption[] {
  const grouped = new Map<string, { posts: number; totalEngagement: number }>();

  for (const post of posts) {
    const current = grouped.get(post.channel) ?? { posts: 0, totalEngagement: 0 };
    current.posts += 1;
    current.totalEngagement += post.totalEngagement;
    grouped.set(post.channel, current);
  }

  const channelOptions = [...grouped.entries()]
    .map(([channel, value]) => ({
      value: channel,
      label: labelForChannel(channel),
      posts: value.posts,
      totalEngagement: value.totalEngagement,
    }))
    .sort((left, right) => right.posts - left.posts || right.totalEngagement - left.totalEngagement);

  return [
    buildAllChannelOption(
      posts.length,
      posts.reduce((sum, post) => sum + post.totalEngagement, 0),
    ),
    ...channelOptions,
  ];
}

function buildPillarOptions(posts: WorkspacePost[]): PillarFilterOption[] {
  const grouped = new Map<string, { posts: number; classified: boolean }>();

  for (const post of posts) {
    const pillar = normalisePillar(post.pillar);
    const current = grouped.get(pillar) ?? { posts: 0, classified: pillar !== UNCLASSIFIED_PILLAR };
    current.posts += 1;
    current.classified = current.classified && pillar !== UNCLASSIFIED_PILLAR;
    grouped.set(pillar, current);
  }

  const pillarOptions = [...grouped.entries()]
    .map(([pillar, value]) => ({
      value: pillar,
      label: pillar,
      posts: value.posts,
      classified: value.classified,
    }))
    .sort((left, right) => right.posts - left.posts || left.label.localeCompare(right.label));

  return [buildAllPillarOption(posts.length), ...pillarOptions];
}

function buildCampaignOptions(
  posts: WorkspacePost[],
  contentDimensions?: LocalWorkspaceContentDimensions,
): ContentDimensionFilterOption[] {
  const grouped = new Map<
    string,
    {
      posts: number;
      totalEngagement: number;
      source: ContentDimensionSource;
      detail: string;
    }
  >();

  for (const post of posts) {
    const classification = classifyContentAuditPost(post, contentDimensions);
    const current = grouped.get(classification.campaign) ?? {
      posts: 0,
      totalEngagement: 0,
      source: classification.campaignSource,
      detail: classification.campaignRole,
    };
    current.posts += 1;
    current.totalEngagement += post.totalEngagement;
    current.source = combineContentAuditSource(current.source, classification.campaignSource);
    current.detail = detailForDimensionSource(current.source, classification.campaignRole);
    grouped.set(classification.campaign, current);
  }

  const campaignOptions = [...grouped.entries()]
    .map(([campaign, value]) => ({
      value: campaign,
      label: campaign,
      posts: value.posts,
      totalEngagement: value.totalEngagement,
      source: value.source,
      detail: value.detail,
    }))
    .sort((left, right) => {
      const leftUnassigned = left.source === 'unlabelled' ? 1 : 0;
      const rightUnassigned = right.source === 'unlabelled' ? 1 : 0;
      return leftUnassigned - rightUnassigned || right.posts - left.posts || right.totalEngagement - left.totalEngagement;
    });

  return [
    buildAllCampaignOption(
      posts.length,
      posts.reduce((sum, post) => sum + post.totalEngagement, 0),
    ),
    ...campaignOptions,
  ];
}

function buildLabelOptions(
  posts: WorkspacePost[],
  contentDimensions?: LocalWorkspaceContentDimensions,
): ContentDimensionFilterOption[] {
  const grouped = new Map<
    string,
    {
      posts: number;
      totalEngagement: number;
      source: ContentDimensionSource;
      detail: string;
    }
  >();

  for (const post of posts) {
    const classification = classifyContentAuditPost(post, contentDimensions);
    for (const label of classification.labels) {
      const current = grouped.get(label.label) ?? {
        posts: 0,
        totalEngagement: 0,
        source: label.source,
        detail: label.role,
      };
      current.posts += 1;
      current.totalEngagement += post.totalEngagement;
      current.source = combineContentAuditSource(current.source, label.source);
      current.detail = detailForDimensionSource(current.source, label.role);
      grouped.set(label.label, current);
    }
  }

  const labelOptions = [...grouped.entries()]
    .map(([label, value]) => ({
      value: label,
      label,
      posts: value.posts,
      totalEngagement: value.totalEngagement,
      source: value.source,
      detail: value.detail,
    }))
    .sort((left, right) => {
      const leftUnlabelled = left.source === 'unlabelled' ? 1 : 0;
      const rightUnlabelled = right.source === 'unlabelled' ? 1 : 0;
      return leftUnlabelled - rightUnlabelled || right.posts - left.posts || right.totalEngagement - left.totalEngagement;
    });

  return [
    buildAllLabelOption(
      posts.length,
      posts.reduce((sum, post) => sum + post.totalEngagement, 0),
    ),
    ...labelOptions,
  ];
}

function buildMonthlyTrends(posts: WorkspacePost[]): MonthlyTrendGrouping[] {
  const grouped = new Map<
    string,
    {
      posts: WorkspacePost[];
      impressions: number;
      totalEngagement: number;
      byChannel: Map<string, number>;
      byPillar: Map<string, number>;
    }
  >();

  for (const post of posts) {
    const month = post.publishedAt.slice(0, 7);
    const current = grouped.get(month) ?? {
      posts: [],
      impressions: 0,
      totalEngagement: 0,
      byChannel: new Map<string, number>(),
      byPillar: new Map<string, number>(),
    };
    current.posts.push(post);
    current.impressions += post.impressions;
    current.totalEngagement += post.totalEngagement;
    current.byChannel.set(post.channel, (current.byChannel.get(post.channel) ?? 0) + post.totalEngagement);
    const pillar = normalisePillar(post.pillar);
    current.byPillar.set(pillar, (current.byPillar.get(pillar) ?? 0) + 1);
    grouped.set(month, current);
  }

  const trends = [...grouped.entries()]
    .map(([month, value]) => ({
      month,
      label: formatMonthLabel(month),
      posts: value.posts.length,
      impressions: value.impressions,
      totalEngagement: value.totalEngagement,
      averageEngagementPerPost: value.posts.length > 0 ? value.totalEngagement / value.posts.length : 0,
      topChannel: findTopKey(value.byChannel),
      topPillar: findTopKey(value.byPillar),
      comparison: null,
    }))
    .sort((left, right) => right.month.localeCompare(left.month));

  return trends.map((trend, index) => ({
    ...trend,
    comparison: buildTrendComparison(trend, trends[index + 1] ?? null),
  }));
}

function buildMonthOptions(trends: MonthlyTrendGrouping[]): MonthFilterOption[] {
  return [buildAllMonthOption(
    trends.reduce((sum, trend) => sum + trend.posts, 0),
    trends.reduce((sum, trend) => sum + trend.totalEngagement, 0),
  ), ...trends.map((trend) => ({
    value: trend.month,
    label: trend.label,
    posts: trend.posts,
    totalEngagement: trend.totalEngagement,
  }))];
}

function buildTrendComparison(current: MonthlyTrendGrouping, previous: MonthlyTrendGrouping | null) {
  if (!previous) {
    return null;
  }

  return {
    previousMonth: previous.month,
    previousLabel: previous.label,
    postsDelta: current.posts - previous.posts,
    impressionsDelta: current.impressions - previous.impressions,
    totalEngagementDelta: current.totalEngagement - previous.totalEngagement,
    averageEngagementPerPostDelta: current.averageEngagementPerPost - previous.averageEngagementPerPost,
  };
}

function buildMonthDriverAnalysis(
  posts: WorkspacePost[],
  activeTrend: MonthlyTrendGrouping | null,
): MonthDriverAnalysis | null {
  if (!activeTrend) {
    return null;
  }

  if (!activeTrend.comparison) {
    return {
      status: 'no-previous-month',
      currentMonth: activeTrend.month,
      currentLabel: activeTrend.label,
      previousMonth: null,
      previousLabel: null,
      channelDrivers: [],
      pillarDrivers: [],
      topPositiveChannelDriver: null,
      topNegativeChannelDriver: null,
      topPositivePillarDriver: null,
      topNegativePillarDriver: null,
      hasPillarDrivers: false,
    };
  }

  const currentMonthPosts = posts.filter((post) => post.publishedAt.slice(0, 7) === activeTrend.month);
  const previousMonthPosts = posts.filter((post) => post.publishedAt.slice(0, 7) === activeTrend.comparison?.previousMonth);
  const channelDrivers = buildDriverDeltas(currentMonthPosts, previousMonthPosts, {
    getKey: (post) => post.channel,
    getLabel: (key) => labelForChannel(key),
  });
  const pillarDrivers = buildDriverDeltas(
    currentMonthPosts.filter((post) => normalisePillar(post.pillar) !== UNCLASSIFIED_PILLAR),
    previousMonthPosts.filter((post) => normalisePillar(post.pillar) !== UNCLASSIFIED_PILLAR),
    {
      getKey: (post) => normalisePillar(post.pillar),
      getLabel: (key) => key,
    },
  );
  const status =
    channelDrivers.length < 2 && pillarDrivers.length < 2
      ? ('thin-slice' as const)
      : ('ready' as const);

  return {
    status,
    currentMonth: activeTrend.month,
    currentLabel: activeTrend.label,
    previousMonth: activeTrend.comparison.previousMonth,
    previousLabel: activeTrend.comparison.previousLabel,
    channelDrivers,
    pillarDrivers,
    topPositiveChannelDriver: findTopPositiveDriver(channelDrivers),
    topNegativeChannelDriver: findTopNegativeDriver(channelDrivers),
    topPositivePillarDriver: findTopPositiveDriver(pillarDrivers),
    topNegativePillarDriver: findTopNegativeDriver(pillarDrivers),
    hasPillarDrivers: pillarDrivers.length > 0,
  };
}

function sanitiseActiveDriverSelection(
  activeDriverSelection: ActiveDriverSelection | null,
  analysis: MonthDriverAnalysis | null,
) {
  if (!activeDriverSelection || !analysis || analysis.status === 'no-previous-month') {
    return null;
  }

  const drivers = activeDriverSelection.kind === 'pillar' ? analysis.pillarDrivers : analysis.channelDrivers;
  return drivers.some((driver) => driver.key === activeDriverSelection.key) ? activeDriverSelection : null;
}

function buildDriverEvidence(
  posts: WorkspacePost[] | null,
  analysis: MonthDriverAnalysis | null,
  selection: ActiveDriverSelection | null,
): DriverEvidenceState {
  const current = buildDriverEvidencePeriod(analysis?.currentMonth ?? null, analysis?.currentLabel ?? null, []);
  const previous = buildDriverEvidencePeriod(analysis?.previousMonth ?? null, analysis?.previousLabel ?? null, []);

  if (!analysis || analysis.status === 'no-previous-month' || !posts) {
    return {
      status: 'no-comparison',
      selection: null,
      selectedDriver: null,
      current,
      previous,
    };
  }

  if (!selection) {
    return {
      status: 'no-selection',
      selection: null,
      selectedDriver: null,
      current,
      previous,
    };
  }

  const selectedDriver =
    (selection.kind === 'pillar' ? analysis.pillarDrivers : analysis.channelDrivers).find(
      (driver) => driver.key === selection.key,
    ) ?? null;

  if (!selectedDriver) {
    return {
      status: 'no-selection',
      selection: null,
      selectedDriver: null,
      current,
      previous,
    };
  }

  const matchesSelection =
    selection.kind === 'channel'
      ? (post: WorkspacePost) => post.channel === selection.key
      : (post: WorkspacePost) => normalisePillar(post.pillar) === selection.key;
  const currentPosts = sortPostsByEvidence(
    posts.filter((post) => post.publishedAt.slice(0, 7) === analysis.currentMonth && matchesSelection(post)),
  );
  const previousPosts = sortPostsByEvidence(
    posts.filter((post) => post.publishedAt.slice(0, 7) === analysis.previousMonth && matchesSelection(post)),
  );

  return {
    status: 'ready',
    selection,
    selectedDriver,
    current: buildDriverEvidencePeriod(analysis.currentMonth, analysis.currentLabel, currentPosts),
    previous: buildDriverEvidencePeriod(analysis.previousMonth, analysis.previousLabel, previousPosts),
  };
}

function buildDriverDeltas(
  currentPosts: WorkspacePost[],
  previousPosts: WorkspacePost[],
  options: {
    getKey: (post: WorkspacePost) => string;
    getLabel: (key: string) => string;
  },
): MonthDriverDelta[] {
  const currentByKey = groupPostsByDriver(currentPosts, options.getKey);
  const previousByKey = groupPostsByDriver(previousPosts, options.getKey);
  const keys = new Set<string>([...currentByKey.keys(), ...previousByKey.keys()]);

  return [...keys]
    .map((key) => {
      const current = currentByKey.get(key) ?? buildEmptyDriverGroup();
      const previous = previousByKey.get(key) ?? buildEmptyDriverGroup();

      return {
        key,
        label: options.getLabel(key),
        currentPosts: current.posts,
        previousPosts: previous.posts,
        postsDelta: current.posts - previous.posts,
        currentImpressions: current.impressions,
        previousImpressions: previous.impressions,
        impressionsDelta: current.impressions - previous.impressions,
        currentTotalEngagement: current.totalEngagement,
        previousTotalEngagement: previous.totalEngagement,
        totalEngagementDelta: current.totalEngagement - previous.totalEngagement,
        currentAverageEngagementPerPost: current.averageEngagementPerPost,
        previousAverageEngagementPerPost: previous.averageEngagementPerPost,
        averageEngagementPerPostDelta: current.averageEngagementPerPost - previous.averageEngagementPerPost,
      };
    })
    .sort(
      (left, right) =>
        Math.abs(right.totalEngagementDelta) - Math.abs(left.totalEngagementDelta) ||
        Math.abs(right.impressionsDelta) - Math.abs(left.impressionsDelta) ||
        left.label.localeCompare(right.label),
    );
}

function groupPostsByDriver(posts: WorkspacePost[], getKey: (post: WorkspacePost) => string) {
  const grouped = new Map<
    string,
    {
      posts: number;
      impressions: number;
      totalEngagement: number;
      averageEngagementPerPost: number;
    }
  >();

  for (const post of posts) {
    const key = getKey(post);
    const current = grouped.get(key) ?? buildEmptyDriverGroup();
    current.posts += 1;
    current.impressions += post.impressions;
    current.totalEngagement += post.totalEngagement;
    current.averageEngagementPerPost = current.posts > 0 ? current.totalEngagement / current.posts : 0;
    grouped.set(key, current);
  }

  return grouped;
}

function buildEmptyDriverGroup() {
  return {
    posts: 0,
    impressions: 0,
    totalEngagement: 0,
    averageEngagementPerPost: 0,
  };
}

function findTopPositiveDriver(drivers: MonthDriverDelta[]) {
  return [...drivers]
    .filter((driver) => driver.totalEngagementDelta > 0)
    .sort(
      (left, right) =>
        right.totalEngagementDelta - left.totalEngagementDelta ||
        right.impressionsDelta - left.impressionsDelta ||
        left.label.localeCompare(right.label),
    )[0] ?? null;
}

function findTopNegativeDriver(drivers: MonthDriverDelta[]) {
  return [...drivers]
    .filter((driver) => driver.totalEngagementDelta < 0)
    .sort(
      (left, right) =>
        left.totalEngagementDelta - right.totalEngagementDelta ||
        left.impressionsDelta - right.impressionsDelta ||
        left.label.localeCompare(right.label),
    )[0] ?? null;
}

function buildClassificationCoverage(posts: WorkspacePost[]) {
  const classified = posts.filter((post) => normalisePillar(post.pillar) !== UNCLASSIFIED_PILLAR).length;
  const unclassified = posts.length - classified;

  return {
    classified,
    unclassified,
    coverageRate: posts.length > 0 ? classified / posts.length : 0,
    hasTaggedPillars: classified > 0,
  };
}

function buildContentDimensionCoverage(
  posts: WorkspacePost[],
  contentDimensions?: LocalWorkspaceContentDimensions,
) {
  const counts = {
    explicit: 0,
    workspaceRule: 0,
    appDefault: 0,
    unlabelled: 0,
  };

  for (const post of posts) {
    const classification = classifyContentAuditPost(post, contentDimensions);
    if (classification.hasExplicit) {
      counts.explicit += 1;
    } else if (classification.hasWorkspaceRule) {
      counts.workspaceRule += 1;
    } else if (classification.hasAppDefaultRule) {
      counts.appDefault += 1;
    } else {
      counts.unlabelled += 1;
    }
  }

  return {
    ...counts,
    hasFlexibleDimensions: counts.explicit + counts.workspaceRule + counts.appDefault > 0,
  };
}

function buildDemographicEvidence(summary: DemographicsSummary | undefined): OutputsPageState['demographicEvidence'] {
  if (!summary) {
    return {
      status: 'missing',
      rows: [],
      decisionEvidence: [],
      mappingWarnings: [],
      grainCaveats: ['No demographics-summary.json file is available for this workspace yet.'],
    };
  }

  return {
    status: summary.rows.length > 0 ? 'ready' : 'empty',
    rows: summary.rows,
    decisionEvidence: summary.decisionEvidence,
    mappingWarnings: summary.mappingWarnings,
    grainCaveats: summary.caveats,
  };
}

function buildAllChannelOption(posts: number, totalEngagement: number): ChannelFilterOption {
  return {
    value: ALL_CHANNELS,
    label: 'All channels',
    posts,
    totalEngagement,
  };
}

function buildAllPillarOption(posts: number): PillarFilterOption {
  return {
    value: ALL_PILLARS,
    label: 'All pillars',
    posts,
    classified: true,
  };
}

function buildAllCampaignOption(posts: number, totalEngagement: number): ContentDimensionFilterOption {
  return {
    value: ALL_CAMPAIGNS,
    label: 'All campaigns',
    posts,
    totalEngagement,
    source: 'mixed',
    detail: 'All campaign dimensions, including explicit fields, workspace rules, app default rules, and unassigned posts.',
  };
}

function buildAllLabelOption(posts: number, totalEngagement: number): ContentDimensionFilterOption {
  return {
    value: ALL_LABELS,
    label: 'All labels',
    posts,
    totalEngagement,
    source: 'mixed',
    detail: 'All label dimensions, including explicit fields, workspace rules, app default rules, and unlabelled posts.',
  };
}

function buildAllMonthOption(posts: number, totalEngagement: number): MonthFilterOption {
  return {
    value: ALL_MONTHS,
    label: 'All months',
    posts,
    totalEngagement,
  };
}

function detailForDimensionSource(source: ContentDimensionSource, fallback: string) {
  if (source === 'mixed') {
    return 'This dimension combines explicit local fields, workspace rules, app default rules, or unassigned records.';
  }

  return `${sourceLabelForContentAuditSource(source)}: ${fallback}`;
}

function comparePostsByPublishedAt(left: WorkspacePost, right: WorkspacePost) {
  return new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime();
}

function sortPostsByEvidence(posts: WorkspacePost[]) {
  return [...posts].sort(
    (left, right) =>
      right.totalEngagement - left.totalEngagement ||
      right.engagementRate - left.engagementRate ||
      comparePostsByPublishedAt(left, right),
  );
}

function buildDriverEvidencePeriod(
  month: string | null,
  label: string | null,
  posts: WorkspacePost[],
): DriverEvidencePeriod {
  return {
    month,
    label,
    posts,
    totalEngagement: posts.reduce((sum, post) => sum + post.totalEngagement, 0),
    impressions: posts.reduce((sum, post) => sum + post.impressions, 0),
    topPost: posts[0] ?? null,
  };
}

function findTopKey(entries: Map<string, number>) {
  return [...entries.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]?.[0] ?? null;
}

function formatMonthLabel(month: string) {
  const timestamp = new Date(`${month}-01T00:00:00.000Z`);
  if (Number.isNaN(timestamp.getTime())) {
    return month;
  }

  return timestamp.toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
  });
}

function labelForChannel(channel: string) {
  if (channel === 'linkedin') {
    return 'LinkedIn';
  }

  if (channel === 'facebook') {
    return 'Facebook';
  }

  if (channel === 'instagram') {
    return 'Instagram';
  }

  return channel.charAt(0).toUpperCase() + channel.slice(1);
}

function normalisePillar(pillar?: string | null) {
  const trimmed = pillar?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : UNCLASSIFIED_PILLAR;
}
