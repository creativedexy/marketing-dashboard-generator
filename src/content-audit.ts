import type {
  ContentDimensionSource,
  LocalWorkspaceContentDimensionRule,
  LocalWorkspaceContentDimensions,
  WorkspacePost,
} from './types';

export const ALL_CAMPAIGNS = 'all';
export const ALL_LABELS = 'all';
export const UNASSIGNED_CAMPAIGN = 'Always-on / Unassigned';
export const UNLABELLED_CONTENT = 'Unlabelled';

export type ContentAuditSource = ContentDimensionSource;

export type ContentAuditFocus = {
  kind: 'campaign' | 'label';
  key: string;
};

type ContentAuditDefaultRule = {
  name: string;
  keywords: string[];
  role: string;
};

export type ContentAuditRule = ContentAuditDefaultRule & {
  source: Extract<ContentDimensionSource, 'workspace-rule' | 'app-default'>;
};

export type ContentAuditRulebook = {
  campaignRules: ContentAuditRule[];
  labelRules: ContentAuditRule[];
  hasWorkspaceRules: boolean;
  workspaceCampaignRules: number;
  workspaceLabelRules: number;
};

export type ContentAuditLabelSignal = {
  label: string;
  source: ContentAuditSource;
  role: string;
};

export type ContentAuditPostClassification = {
  campaign: string;
  campaignSource: ContentAuditSource;
  campaignRole: string;
  labels: ContentAuditLabelSignal[];
  hasExplicit: boolean;
  hasRule: boolean;
  hasWorkspaceRule: boolean;
  hasAppDefaultRule: boolean;
};

export type ContentAuditCampaignRow = {
  campaign: string;
  source: ContentAuditSource;
  posts: number;
  voiceShare: number;
  engagementShare: number;
  impressionShare: number;
  efficiency: number;
  avgEngagement: number;
  totalEngagement: number;
  impressions: number;
  leadingChannel: string | null;
  months: string[];
  role: string;
  topPost: WorkspacePost | null;
};

export type ContentAuditLabelRow = {
  label: string;
  source: ContentAuditSource;
  posts: number;
  engagementShare: number;
  avgEngagement: number;
  totalEngagement: number;
  topCampaign: string | null;
  role: string;
  topPost: WorkspacePost | null;
};

export type ContentAuditSeasonalityRow = {
  campaign: string;
  source: ContentAuditSource;
  totalPosts: number;
  months: Array<{
    month: string;
    label: string;
    posts: number;
    totalEngagement: number;
    share: number;
  }>;
};

export type ContentAuditLensState = {
  campaignRows: ContentAuditCampaignRow[];
  labelRows: ContentAuditLabelRow[];
  seasonalityRows: ContentAuditSeasonalityRow[];
  totals: {
    posts: number;
    totalEngagement: number;
    impressions: number;
  };
  sourceCounts: {
    explicit: number;
    workspaceRule: number;
    appDefault: number;
    unlabelled: number;
  };
  strategicNotes: string[];
};

const contentAuditCampaignRules: ContentAuditDefaultRule[] = [
  {
    name: 'Movement for Good',
    keywords: ['movement for good', 'mfg', 'nominate', 'nomination', 'special draw', '5,000', '12 days of giving'],
    role: 'Prize-led charity campaign pattern matched from post copy.',
  },
  {
    name: 'Pay it Forward',
    keywords: ['pay it forward', 'pif'],
    role: 'Seasonal giving campaign pattern matched from post copy.',
  },
  {
    name: 'Charity Heroes Awards',
    keywords: ['charity heroes', 'hero awards', 'awards ceremony', 'award entries', 'finalist', 'nominees'],
    role: 'Awards-cycle campaign pattern matched from post copy.',
  },
  {
    name: 'Business & Industry',
    keywords: ['insurance', 'risk', 'resilience', 'broker', 'financial', 'industry', 'market', 'business'],
    role: 'Business-building content pattern matched from post copy.',
  },
  {
    name: 'Leadership Visibility',
    keywords: ['ceo', 'chief executive', 'managing director', 'leader', 'leadership', 'founder', 'conference'],
    role: 'Visible leadership or executive narrative pattern matched from post copy.',
  },
  {
    name: 'Charity Support',
    keywords: ['charity support', 'webinar', 'podcast', 'trustee', 'fundraising', 'forum', 'tips', 'research'],
    role: 'Practical support or advice content pattern matched from post copy.',
  },
  {
    name: 'Life at Work',
    keywords: ['life at', 'colleague', 'employee', 'people', 'apprentice', 'graduate', 'intern', 'belonging', 'volunteer'],
    role: 'People and culture content pattern matched from post copy.',
  },
  {
    name: 'Campaign / Launch',
    keywords: ['campaign', 'launch', 'hero campaign', 'new series', 'initiative'],
    role: 'General campaign or launch pattern matched from post copy.',
  },
];

const contentAuditLabelRules: ContentAuditDefaultRule[] = [
  {
    name: 'Draw mechanic',
    keywords: ['draw', 'nominate', 'nomination', 'winner', 'prize', '5,000', 'giveaway'],
    role: 'Mechanic-led response driver, useful for spotting repeatable but narrow engagement spikes.',
  },
  {
    name: 'Leadership visibility',
    keywords: ['ceo', 'chief executive', 'managing director', 'leader', 'leadership', 'founder'],
    role: 'Named people or executive presence.',
  },
  {
    name: 'Business proof',
    keywords: ['insurance', 'risk', 'resilience', 'broker', 'financial', 'business', 'industry', 'market'],
    role: 'Commercial authority, proof points, or industry-building content.',
  },
  {
    name: 'Webinar / event',
    keywords: ['webinar', 'event', 'forum', 'conference', 'session', 'register', 'attend'],
    role: 'Live or scheduled participation format.',
  },
  {
    name: 'Podcast / article',
    keywords: ['podcast', 'article', 'blog', 'read more', 'listen', 'guide', 'tips'],
    role: 'Editorial or expert content format.',
  },
  {
    name: 'Research / impact',
    keywords: ['research', 'report', 'insight', 'impact', 'data', 'survey'],
    role: 'Evidence-led content that can build authority over time.',
  },
  {
    name: 'People spotlight',
    keywords: ['colleague', 'employee', 'team', 'people', 'spotlight', 'volunteer'],
    role: 'Human, staff, or volunteer story.',
  },
  {
    name: 'D&I / belonging',
    keywords: ['belonging', 'diversity', 'inclusion', 'd&i', 'pride', 'wellbeing'],
    role: 'Culture and inclusion signal.',
  },
  {
    name: 'Early careers',
    keywords: ['apprentice', 'graduate', 'intern', 'placement', 'career'],
    role: 'Recruitment, learning, and early-career narrative.',
  },
  {
    name: 'Award / recognition',
    keywords: ['award', 'winner', 'finalist', 'shortlisted', 'recognition'],
    role: 'Third-party validation or celebratory proof.',
  },
  {
    name: 'Community story',
    keywords: ['community', 'charity', 'beneficiary', 'supporter', 'fundraising'],
    role: 'Community, charity, or beneficiary-led story.',
  },
  {
    name: 'Video',
    keywords: ['video', 'reel', 'watch'],
    role: 'Motion-led content format.',
  },
  {
    name: 'Static creative',
    keywords: ['image', 'static', 'carousel', 'photo', 'graphic'],
    role: 'Static or visual-led content format.',
  },
];

export function buildContentAuditLensState(
  posts: WorkspacePost[],
  contentDimensions?: LocalWorkspaceContentDimensions,
): ContentAuditLensState {
  const totals = posts.reduce(
    (current, post) => ({
      posts: current.posts + 1,
      totalEngagement: current.totalEngagement + post.totalEngagement,
      impressions: current.impressions + post.impressions,
    }),
    {
      posts: 0,
      totalEngagement: 0,
      impressions: 0,
    },
  );
  const sourceCounts: ContentAuditLensState['sourceCounts'] = {
    explicit: 0,
    workspaceRule: 0,
    appDefault: 0,
    unlabelled: 0,
  };
  const campaignBuckets = new Map<
    string,
    {
      campaign: string;
      source: ContentAuditSource;
      role: string;
      posts: WorkspacePost[];
      totalEngagement: number;
      impressions: number;
      channelTotals: Map<string, number>;
      monthTotals: Map<string, { posts: number; totalEngagement: number }>;
      topPost: WorkspacePost | null;
    }
  >();
  const labelBuckets = new Map<
    string,
    {
      label: string;
      source: ContentAuditSource;
      role: string;
      posts: WorkspacePost[];
      totalEngagement: number;
      campaignTotals: Map<string, number>;
      topPost: WorkspacePost | null;
    }
  >();

  for (const post of posts) {
    const classification = classifyContentAuditPost(post, contentDimensions);
    const postSource = sourceCountKeyForContentAuditClassification(classification);
    sourceCounts[postSource] += 1;

    const campaignBucket = campaignBuckets.get(classification.campaign) ?? {
      campaign: classification.campaign,
      source: classification.campaignSource,
      role: classification.campaignRole,
      posts: [],
      totalEngagement: 0,
      impressions: 0,
      channelTotals: new Map<string, number>(),
      monthTotals: new Map<string, { posts: number; totalEngagement: number }>(),
      topPost: null,
    };
    const month = post.publishedAt.slice(0, 7);
    const monthTotal = campaignBucket.monthTotals.get(month) ?? { posts: 0, totalEngagement: 0 };

    campaignBucket.source = combineContentAuditSource(campaignBucket.source, classification.campaignSource);
    campaignBucket.posts.push(post);
    campaignBucket.totalEngagement += post.totalEngagement;
    campaignBucket.impressions += post.impressions;
    campaignBucket.channelTotals.set(
      post.channel,
      (campaignBucket.channelTotals.get(post.channel) ?? 0) + post.totalEngagement,
    );
    campaignBucket.monthTotals.set(month, {
      posts: monthTotal.posts + 1,
      totalEngagement: monthTotal.totalEngagement + post.totalEngagement,
    });
    campaignBucket.topPost =
      !campaignBucket.topPost || post.totalEngagement > campaignBucket.topPost.totalEngagement
        ? post
        : campaignBucket.topPost;
    campaignBuckets.set(classification.campaign, campaignBucket);

    for (const labelSignal of classification.labels) {
      const labelBucket = labelBuckets.get(labelSignal.label) ?? {
        label: labelSignal.label,
        source: labelSignal.source,
        role: labelSignal.role,
        posts: [],
        totalEngagement: 0,
        campaignTotals: new Map<string, number>(),
        topPost: null,
      };

      labelBucket.source = combineContentAuditSource(labelBucket.source, labelSignal.source);
      labelBucket.posts.push(post);
      labelBucket.totalEngagement += post.totalEngagement;
      labelBucket.campaignTotals.set(
        classification.campaign,
        (labelBucket.campaignTotals.get(classification.campaign) ?? 0) + post.totalEngagement,
      );
      labelBucket.topPost =
        !labelBucket.topPost || post.totalEngagement > labelBucket.topPost.totalEngagement
          ? post
          : labelBucket.topPost;
      labelBuckets.set(labelSignal.label, labelBucket);
    }
  }

  const campaignRows = [...campaignBuckets.values()]
    .map((bucket) => {
      const voiceShare = totals.posts > 0 ? bucket.posts.length / totals.posts : 0;
      const engagementShare = totals.totalEngagement > 0 ? bucket.totalEngagement / totals.totalEngagement : 0;
      const impressionShare = totals.impressions > 0 ? bucket.impressions / totals.impressions : 0;
      const leadingChannel = [...bucket.channelTotals.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? null;

      return {
        campaign: bucket.campaign,
        source: bucket.source,
        posts: bucket.posts.length,
        voiceShare,
        engagementShare,
        impressionShare,
        efficiency: voiceShare > 0 ? engagementShare / voiceShare : 0,
        avgEngagement: bucket.posts.length > 0 ? bucket.totalEngagement / bucket.posts.length : 0,
        totalEngagement: bucket.totalEngagement,
        impressions: bucket.impressions,
        leadingChannel,
        months: [...bucket.monthTotals.keys()].sort(),
        role: bucket.role,
        topPost: bucket.topPost,
      };
    })
    .sort((left, right) => {
      const leftUnassigned = left.campaign === UNASSIGNED_CAMPAIGN ? 1 : 0;
      const rightUnassigned = right.campaign === UNASSIGNED_CAMPAIGN ? 1 : 0;
      return leftUnassigned - rightUnassigned || right.totalEngagement - left.totalEngagement || right.posts - left.posts;
    });

  const labelRows = [...labelBuckets.values()]
    .map((bucket) => ({
      label: bucket.label,
      source: bucket.source,
      posts: bucket.posts.length,
      engagementShare: totals.totalEngagement > 0 ? bucket.totalEngagement / totals.totalEngagement : 0,
      avgEngagement: bucket.posts.length > 0 ? bucket.totalEngagement / bucket.posts.length : 0,
      totalEngagement: bucket.totalEngagement,
      topCampaign: [...bucket.campaignTotals.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? null,
      role: bucket.role,
      topPost: bucket.topPost,
    }))
    .sort((left, right) => {
      const leftUnlabelled = left.label === UNLABELLED_CONTENT ? 1 : 0;
      const rightUnlabelled = right.label === UNLABELLED_CONTENT ? 1 : 0;
      return leftUnlabelled - rightUnlabelled || right.totalEngagement - left.totalEngagement || right.posts - left.posts;
    });

  const seasonalityRows = campaignRows
    .filter((row) => row.campaign !== UNASSIGNED_CAMPAIGN || campaignRows.length === 1)
    .slice(0, 5)
    .map((row) => {
      const bucket = campaignBuckets.get(row.campaign);
      const months = bucket
        ? [...bucket.monthTotals.entries()]
            .sort(([leftMonth], [rightMonth]) => leftMonth.localeCompare(rightMonth))
            .map(([month, value]) => ({
              month,
              label: formatMonthLabel(month),
              posts: value.posts,
              totalEngagement: value.totalEngagement,
              share: row.posts > 0 ? value.posts / row.posts : 0,
            }))
        : [];

      return {
        campaign: row.campaign,
        source: row.source,
        totalPosts: row.posts,
        months,
      };
    });

  return {
    campaignRows,
    labelRows,
    seasonalityRows,
    totals,
    sourceCounts,
    strategicNotes: buildContentAuditStrategicNotes(campaignRows, sourceCounts, totals.posts),
  };
}

export function classifyContentAuditPost(
  post: WorkspacePost,
  contentDimensions?: LocalWorkspaceContentDimensions,
): ContentAuditPostClassification {
  const rulebook = buildContentAuditRulebook(contentDimensions);
  const text = contentAuditTextForPost(post);
  const explicitCampaign = cleanContentAuditValue(post.campaign);
  const campaignRule = explicitCampaign ? null : rulebook.campaignRules.find((rule) => contentAuditRuleMatches(rule, text));
  const campaign = explicitCampaign ?? campaignRule?.name ?? UNASSIGNED_CAMPAIGN;
  const campaignSource: ContentAuditSource = explicitCampaign ? 'explicit' : campaignRule?.source ?? 'unlabelled';
  const campaignRole = explicitCampaign
    ? 'Explicit campaign field from latest-posts.json.'
    : campaignRule?.role ?? 'No explicit campaign, workspace rule, or app default rule matched this post.';
  const labels = new Map<string, ContentAuditLabelSignal>();
  const explicitLabels = normaliseContentAuditLabels(post.labels);
  let matchedWorkspaceLabelRule = false;
  let matchedAppDefaultLabelRule = false;

  for (const label of explicitLabels) {
    labels.set(label, {
      label,
      source: 'explicit',
      role: 'Explicit label field from latest-posts.json.',
    });
  }

  for (const rule of rulebook.labelRules) {
    if (contentAuditRuleMatches(rule, text)) {
      matchedWorkspaceLabelRule = matchedWorkspaceLabelRule || rule.source === 'workspace-rule';
      matchedAppDefaultLabelRule = matchedAppDefaultLabelRule || rule.source === 'app-default';
      const existing = labels.get(rule.name);
      labels.set(rule.name, {
        label: rule.name,
        source: existing ? combineContentAuditSource(existing.source, rule.source) : rule.source,
        role: existing?.role ?? rule.role,
      });
    }
  }

  if (labels.size === 0) {
    labels.set(UNLABELLED_CONTENT, {
      label: UNLABELLED_CONTENT,
      source: 'unlabelled',
      role: 'No explicit label, workspace rule, or app default rule matched this post.',
    });
  }

  const hasWorkspaceRule = Boolean(campaignRule?.source === 'workspace-rule' || matchedWorkspaceLabelRule);
  const hasAppDefaultRule = Boolean(campaignRule?.source === 'app-default' || matchedAppDefaultLabelRule);

  return {
    campaign,
    campaignSource,
    campaignRole,
    labels: [...labels.values()],
    hasExplicit: Boolean(explicitCampaign || explicitLabels.length > 0),
    hasRule: hasWorkspaceRule || hasAppDefaultRule,
    hasWorkspaceRule,
    hasAppDefaultRule,
  };
}

export function buildContentAuditRulebook(
  contentDimensions?: LocalWorkspaceContentDimensions,
): ContentAuditRulebook {
  const workspaceCampaignRules = normaliseWorkspaceContentDimensionRules(contentDimensions?.campaigns, 'campaign');
  const workspaceLabelRules = normaliseWorkspaceContentDimensionRules(contentDimensions?.labels, 'label');
  const workspaceCampaignNames = new Set(workspaceCampaignRules.map((rule) => normaliseRuleName(rule.name)));
  const workspaceLabelNames = new Set(workspaceLabelRules.map((rule) => normaliseRuleName(rule.name)));

  return {
    campaignRules: [
      ...workspaceCampaignRules,
      ...contentAuditCampaignRules
        .filter((rule) => !workspaceCampaignNames.has(normaliseRuleName(rule.name)))
        .map((rule) => ({ ...rule, source: 'app-default' as const })),
    ],
    labelRules: [
      ...workspaceLabelRules,
      ...contentAuditLabelRules
        .filter((rule) => !workspaceLabelNames.has(normaliseRuleName(rule.name)))
        .map((rule) => ({ ...rule, source: 'app-default' as const })),
    ],
    hasWorkspaceRules: workspaceCampaignRules.length + workspaceLabelRules.length > 0,
    workspaceCampaignRules: workspaceCampaignRules.length,
    workspaceLabelRules: workspaceLabelRules.length,
  };
}

export function postMatchesCampaign(
  post: WorkspacePost,
  campaign: string,
  contentDimensions?: LocalWorkspaceContentDimensions,
) {
  return classifyContentAuditPost(post, contentDimensions).campaign === campaign;
}

export function postMatchesLabel(
  post: WorkspacePost,
  label: string,
  contentDimensions?: LocalWorkspaceContentDimensions,
) {
  return classifyContentAuditPost(post, contentDimensions).labels.some((signal) => signal.label === label);
}

export function combineContentAuditSource(
  current: ContentAuditSource,
  next: ContentAuditSource,
): ContentAuditSource {
  if (current === next) {
    return current;
  }

  if (current === 'mixed' || next === 'mixed') {
    return 'mixed';
  }

  return 'mixed';
}

export function sourceLabelForContentAuditSource(source: ContentAuditSource) {
  if (source === 'explicit') {
    return 'Explicit field';
  }

  if (source === 'workspace-rule') {
    return 'Workspace rule';
  }

  if (source === 'app-default') {
    return 'App default';
  }

  if (source === 'mixed') {
    return 'Mixed source';
  }

  return 'Unassigned';
}

export function sourceClassForContentAuditSource(source: ContentAuditSource) {
  return `is-${source}`;
}

function buildContentAuditStrategicNotes(
  campaignRows: ContentAuditCampaignRow[],
  sourceCounts: ContentAuditLensState['sourceCounts'],
  totalPosts: number,
) {
  if (totalPosts === 0) {
    return ['No post-level output has been loaded yet, so the content audit lens is waiting on latest-posts.json.'];
  }

  const notes: string[] = [];
  const assignedCampaigns = campaignRows.filter((row) => row.campaign !== UNASSIGNED_CAMPAIGN);
  const efficiencyLeader = [...assignedCampaigns].sort((left, right) => right.efficiency - left.efficiency)[0];
  const volumeLeader = campaignRows[0];
  const lowEfficiencyVolume = [...assignedCampaigns]
    .filter((row) => row.posts >= 2)
    .sort((left, right) => left.efficiency - right.efficiency)[0];

  if (efficiencyLeader) {
    notes.push(
      `${efficiencyLeader.campaign} is the clearest efficiency gap: ${formatPercent(
        efficiencyLeader.voiceShare,
      )} of voice versus ${formatPercent(efficiencyLeader.engagementShare)} of engagement.`,
    );
  }

  if (volumeLeader) {
    notes.push(
      `${volumeLeader.campaign} is the biggest calendar presence with ${formatCompactNumber(
        volumeLeader.posts,
      )} posts in latest-posts.json.`,
    );
  }

  if (lowEfficiencyVolume && lowEfficiencyVolume.efficiency < 0.9) {
    notes.push(
      `${lowEfficiencyVolume.campaign} carries volume but lighter response at ${formatEfficiency(
        lowEfficiencyVolume.efficiency,
      )}, so it is worth checking creative repetition or audience fit.`,
    );
  }

  if (sourceCounts.appDefault > 0 && sourceCounts.workspaceRule === 0) {
    notes.push(
      `${formatCompactNumber(
        sourceCounts.appDefault,
      )} posts are using app default rules. Add brand-specific rules in content-dimensions.json when campaign language needs a tighter local read.`,
    );
  }

  if (sourceCounts.unlabelled > 0) {
    notes.push(
      `${formatCompactNumber(
        sourceCounts.unlabelled,
      )} posts are kept as unassigned rather than silently over-classified. Add campaign or label fields to make future reads sharper.`,
    );
  }

  return notes.slice(0, 4);
}

function sourceCountKeyForContentAuditClassification(
  classification: ContentAuditPostClassification,
): keyof ContentAuditLensState['sourceCounts'] {
  if (classification.hasExplicit) {
    return 'explicit';
  }

  if (classification.hasWorkspaceRule) {
    return 'workspaceRule';
  }

  if (classification.hasAppDefaultRule) {
    return 'appDefault';
  }

  return 'unlabelled';
}

function contentAuditTextForPost(post: WorkspacePost) {
  return [post.description, post.pillar, post.format, post.channel, post.sourceKind]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function contentAuditRuleMatches(rule: ContentAuditRule, text: string) {
  return rule.keywords.some((keyword) => text.includes(keyword.toLowerCase()));
}

function normaliseWorkspaceContentDimensionRules(
  rules: LocalWorkspaceContentDimensionRule[] | undefined,
  dimension: 'campaign' | 'label',
): ContentAuditRule[] {
  if (!Array.isArray(rules)) {
    return [];
  }

  return rules.flatMap((rule) => {
    const name = cleanContentAuditValue(rule.name);
    const keywords = Array.isArray(rule.matchAny)
      ? [...new Set(rule.matchAny.map((keyword) => cleanContentAuditValue(keyword)).filter(Boolean) as string[])]
      : [];

    if (!name || keywords.length === 0) {
      return [];
    }

    return [
      {
        name,
        keywords,
        role:
          cleanContentAuditValue(rule.role) ??
          `Workspace ${dimension} rule from brand-workspaces/<workspace>/content-dimensions.json.`,
        source: 'workspace-rule' as const,
      },
    ];
  });
}

function cleanContentAuditValue(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function normaliseRuleName(value: string) {
  return value.trim().toLowerCase();
}

function normaliseContentAuditLabels(labels: WorkspacePost['labels']) {
  if (!Array.isArray(labels)) {
    return [];
  }

  return [...new Set(labels.map((label) => cleanContentAuditValue(label)).filter(Boolean) as string[])];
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

function formatCompactNumber(value: number) {
  if (!Number.isFinite(value)) {
    return '0';
  }

  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(1)}m`;
  }

  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}k`;
  }

  return `${Math.round(value)}`;
}

function formatPercent(value: number) {
  return `${(value * 100).toFixed(0)}%`;
}

function formatEfficiency(value: number) {
  if (!Number.isFinite(value)) {
    return '0.0x';
  }

  return `${value.toFixed(1)}x`;
}
