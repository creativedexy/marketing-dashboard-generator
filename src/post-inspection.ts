import type { OutputsPageState, WorkspacePost } from './types';

export type PostSelectionSource =
  | 'top-post'
  | 'recent-posts'
  | 'driver-current'
  | 'driver-previous'
  | 'overview-opportunity';
export type PostSelectionPeriod = 'current' | 'previous' | 'neutral';

export type PostSelectionRef = {
  postId: string;
  source: PostSelectionSource;
};

export type PostInspectionState = {
  inspected: PostSelectionRef | null;
  comparison: PostSelectionRef | null;
};

export type ResolvedPostSelection = PostSelectionRef & {
  period: PostSelectionPeriod;
  post: WorkspacePost;
  sourceLabel: string;
};

export type ResolvedPostInspection = {
  inspected: ResolvedPostSelection | null;
  comparison: ResolvedPostSelection | null;
  comparisonSummary: string | null;
};

export const EMPTY_POST_INSPECTION_STATE: PostInspectionState = {
  inspected: null,
  comparison: null,
};

export function periodForPostSelectionSource(source: PostSelectionSource): PostSelectionPeriod {
  if (source === 'driver-current') {
    return 'current';
  }

  if (source === 'driver-previous') {
    return 'previous';
  }

  return 'neutral';
}

export function resolvePostInspectionState(
  state: PostInspectionState,
  outputsState: OutputsPageState,
): ResolvedPostInspection {
  const inspected = resolveSelection(state.inspected, outputsState);
  const comparison = resolveSelection(state.comparison, outputsState);

  return {
    inspected,
    comparison,
    comparisonSummary: buildPostComparisonSummary(inspected, comparison),
  };
}

export function buildPostDetailSummary(selection: ResolvedPostSelection | null) {
  if (!selection) {
    return 'No post is currently being inspected.';
  }

  const { post } = selection;

  return `${selection.sourceLabel}: ${labelForChannel(post.channel)} / ${normaliseDisplayValue(post.pillar)} / ${normaliseDisplayValue(post.format)} published ${formatShortDate(post.publishedAt)}. ${formatCompactNumber(post.totalEngagement)} engagements from ${formatCompactNumber(post.impressions)} impressions at ${formatRate(post.engagementRate)}. Source file: ${normaliseMetadataValue(post.sourceFile, 'Missing from local output')}. Post link: ${normaliseMetadataValue(post.postLink, 'Missing from local output')}. Description: "${trimSnippet(post.description)}"`;
}

export function buildPostComparisonSummary(
  inspected: ResolvedPostSelection | null,
  comparison: ResolvedPostSelection | null,
) {
  if (!inspected) {
    return null;
  }

  if (!comparison) {
    return `${buildPostDetailSummary(inspected)} Comparison slot is empty, so there is no post pair to compare yet.`;
  }

  const orderedPair = orderPair(inspected, comparison);
  const primary = orderedPair.primary;
  const secondary = orderedPair.secondary;
  const engagementDelta = primary.post.totalEngagement - secondary.post.totalEngagement;
  const impressionsDelta = primary.post.impressions - secondary.post.impressions;
  const descriptionLengthDelta = primary.post.description.trim().length - secondary.post.description.trim().length;

  return `${primary.sourceLabel} "${trimSnippet(primary.post.description)}" versus ${secondary.sourceLabel} "${trimSnippet(secondary.post.description)}": engagement ${describeDeltaWithValues(
    engagementDelta,
    primary.post.totalEngagement,
    secondary.post.totalEngagement,
  )} and impressions ${describeDeltaWithValues(
    impressionsDelta,
    primary.post.impressions,
    secondary.post.impressions,
  )}. ${describeValueShift('Format', primary.post.format, secondary.post.format)} ${describeValueShift(
    'Channel',
    labelForChannel(primary.post.channel),
    labelForChannel(secondary.post.channel),
  )} ${describeValueShift('Pillar', primary.post.pillar, secondary.post.pillar)} Description length ${describeLengthShift(
    descriptionLengthDelta,
  )}. Primary source file: ${normaliseMetadataValue(primary.post.sourceFile, 'Missing from local output')}. Secondary source file: ${normaliseMetadataValue(
    secondary.post.sourceFile,
    'Missing from local output',
  )}. Primary post link: ${normaliseMetadataValue(primary.post.postLink, 'Missing from local output')}. Secondary post link: ${normaliseMetadataValue(
    secondary.post.postLink,
    'Missing from local output',
  )}.`;
}

function resolveSelection(
  selection: PostSelectionRef | null,
  outputsState: OutputsPageState,
): ResolvedPostSelection | null {
  if (!selection) {
    return null;
  }

  const post = postsForSource(selection.source, outputsState).find((candidate) => candidate.sourceId === selection.postId);
  if (!post) {
    return null;
  }

  return {
    ...selection,
    post,
    period: periodForPostSelectionSource(selection.source),
    sourceLabel: labelForSource(selection.source, outputsState),
  };
}

function postsForSource(source: PostSelectionSource, outputsState: OutputsPageState) {
  switch (source) {
    case 'top-post':
      return outputsState.topPost ? [outputsState.topPost] : [];
    case 'recent-posts':
      return outputsState.recentPosts;
    case 'driver-current':
      return outputsState.driverEvidence.status === 'ready' ? outputsState.driverEvidence.current.posts : [];
    case 'driver-previous':
      return outputsState.driverEvidence.status === 'ready' ? outputsState.driverEvidence.previous.posts : [];
    case 'overview-opportunity':
      return outputsState.filteredPosts;
    default:
      return [];
  }
}

function labelForSource(source: PostSelectionSource, outputsState: OutputsPageState) {
  if (source === 'top-post') {
    return 'Top post highlight';
  }

  if (source === 'recent-posts') {
    return 'Recent posts';
  }

  if (source === 'overview-opportunity') {
    return 'Overview opportunity map';
  }

  if (source === 'driver-current') {
    return `Current evidence${outputsState.driverEvidence.current.label ? ` (${outputsState.driverEvidence.current.label})` : ''}`;
  }

  return `Previous evidence${outputsState.driverEvidence.previous.label ? ` (${outputsState.driverEvidence.previous.label})` : ''}`;
}

function orderPair(inspected: ResolvedPostSelection, comparison: ResolvedPostSelection) {
  if (inspected.period === 'current' && comparison.period === 'previous') {
    return { primary: inspected, secondary: comparison };
  }

  if (inspected.period === 'previous' && comparison.period === 'current') {
    return { primary: comparison, secondary: inspected };
  }

  return { primary: inspected, secondary: comparison };
}

function describeDeltaWithValues(delta: number, primaryValue: number, secondaryValue: number) {
  if (delta === 0) {
    return `was flat (${formatCompactNumber(primaryValue)} vs ${formatCompactNumber(secondaryValue)})`;
  }

  return `${delta > 0 ? 'rose' : 'fell'} by ${formatCompactNumber(Math.abs(delta))} (${formatCompactNumber(primaryValue)} vs ${formatCompactNumber(secondaryValue)})`;
}

function describeValueShift(label: string, primaryValue: string | null | undefined, secondaryValue: string | null | undefined) {
  const primaryDisplay = normaliseDisplayValue(primaryValue);
  const secondaryDisplay = normaliseDisplayValue(secondaryValue);

  if (primaryDisplay === secondaryDisplay) {
    return `${label} stayed ${primaryDisplay}.`;
  }

  return `${label} changed from ${secondaryDisplay} to ${primaryDisplay}.`;
}

function describeLengthShift(delta: number) {
  if (delta === 0) {
    return 'was flat.';
  }

  return `${delta > 0 ? 'rose' : 'fell'} by ${formatCompactNumber(Math.abs(delta))} characters.`;
}

function normaliseMetadataValue(value: string | null | undefined, fallback: string) {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

function normaliseDisplayValue(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'Missing in local output';
}

function labelForChannel(channel?: string) {
  if (!channel) {
    return 'Missing in local output';
  }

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

function formatCompactNumber(value: number) {
  if (!Number.isFinite(value)) {
    return '0';
  }

  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(1)}m`;
  }

  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  }

  return String(Math.round(value * 10) / 10);
}

function formatRate(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function formatShortDate(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return value.slice(0, 10);
  }

  return timestamp.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function trimSnippet(value: string) {
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned.length <= 160 ? cleaned : `${cleaned.slice(0, 157)}...`;
}
