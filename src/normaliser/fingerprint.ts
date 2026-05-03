import type { Platform } from '../types';

interface FingerprintDefinition {
  key: string;
  platform: Platform;
  exportType: string;
  required: string[];
  optional: string[];
  disqualifiers: string[];
}

export interface FingerprintMatch {
  key: string;
  platform: Platform;
  exportType: string;
}

const fingerprints: FingerprintDefinition[] = [
  {
    key: 'linkedin_page',
    platform: 'linkedin',
    exportType: 'page_analytics',
    required: ['Date', 'Impressions (organic)'],
    optional: [
      'Unique impressions (organic)',
      'Clicks (organic)',
      'Reactions (organic)',
      'Comments (organic)',
      'Shares (organic)',
    ],
    disqualifiers: ['Campaign name', 'Amount spent'],
  },
  {
    key: 'linkedin_campaign',
    platform: 'linkedin',
    exportType: 'campaign_manager',
    required: ['Campaign name', 'Impressions', 'Clicks'],
    optional: ['Spend (local currency)', 'Spend', 'Conversions', 'Leads'],
    disqualifiers: ['Impressions (organic)', 'Reactions (organic)'],
  },
  {
    key: 'meta_ads',
    platform: 'meta',
    exportType: 'ads_manager',
    required: ['Amount spent', 'Impressions', 'Reach'],
    optional: ['Link clicks', 'Results', 'Cost per result', 'Post engagement'],
    disqualifiers: ['Impressions (organic)', 'Views', 'Sessions'],
  },
  {
    key: 'youtube',
    platform: 'youtube',
    exportType: 'studio_analytics',
    required: ['Views', 'Impressions'],
    optional: ['Impressions click-through rate', 'Likes', 'Comments', 'Shares', 'Video ID'],
    disqualifiers: ['Amount spent', 'Campaign name', 'Reach', 'Sessions'],
  },
  {
    key: 'ga4',
    platform: 'ga4',
    exportType: 'reports_export',
    required: ['Sessions', 'Users'],
    optional: ['Engaged sessions', 'Conversions', 'Total revenue', 'Engagement rate'],
    disqualifiers: ['Impressions', 'Amount spent', 'Video views'],
  },
  {
    key: 'tiktok',
    platform: 'tiktok',
    exportType: 'business_ads',
    required: ['Video views', 'Likes'],
    optional: ['Reach', 'Comments', 'Shares', 'Cost', 'Impressions', 'Video ID'],
    disqualifiers: ['Sessions', 'Campaign name'],
  },
];

export function inferFingerprint(headers: string[]): FingerprintMatch {
  const normalisedHeaders = headers.map((header) => header.trim().toLowerCase());
  const candidates = fingerprints
    .map((definition) => {
      const hasAllRequired = definition.required.every((entry) =>
        normalisedHeaders.some((header) => header.includes(entry.toLowerCase())),
      );
      const hasDisqualifier = definition.disqualifiers.some((entry) =>
        normalisedHeaders.some((header) => header.includes(entry.toLowerCase())),
      );
      const score = definition.optional.filter((entry) =>
        normalisedHeaders.some((header) => header.includes(entry.toLowerCase())),
      ).length;

      return { definition, hasAllRequired, hasDisqualifier, score };
    })
    .filter((candidate) => candidate.hasAllRequired && !candidate.hasDisqualifier);

  if (candidates.length === 0) {
    throw createPipelineError(
      'UNRECOGNISED_PLATFORM',
      'No fingerprint definition matched the supplied headers.',
      'We could not recognise this export format.',
    );
  }

  const sorted = candidates.sort((first, second) => second.score - first.score);
  const best = sorted[0];
  const runnerUp = sorted[1];

  if (runnerUp && best.score - runnerUp.score < 2) {
    throw createPipelineError(
      'AMBIGUOUS_PLATFORM',
      'Multiple export types matched too closely to resolve confidently.',
      'We found more than one likely export type for this file.',
      { candidates: sorted.map((candidate) => candidate.definition.key) },
    );
  }

  return {
    key: best.definition.key,
    platform: best.definition.platform,
    exportType: best.definition.exportType,
  };
}

function createPipelineError(
  code: string,
  message: string,
  userMessage: string,
  context?: Record<string, unknown>,
) {
  const error = new Error(message) as Error & {
    code: string;
    userMessage: string;
    context?: Record<string, unknown>;
  };

  error.code = code;
  error.userMessage = userMessage;
  error.context = context;

  return error;
}
