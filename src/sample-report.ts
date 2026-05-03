import type { ReportInput, ReportOutput } from './types';

export const sampleReport: { input: ReportInput; output: ReportOutput } = {
  input: {
    meta: {
      period: {
        from: '2026-04-01',
        to: '2026-04-21',
        days: 21,
      },
      platforms: ['linkedin', 'meta', 'youtube', 'ga4'],
      currency: 'GBP',
      generated_at: '2026-04-24T09:30:00.000Z',
      warnings: ['SPEND_WITH_ZERO_CONVERSIONS on youtube', 'ZERO_IMPRESSIONS on ga4 segment'],
    },
    totals: {
      impressions: 481240,
      reach: 226580,
      engagements: 27482,
      clicks: 18244,
      conversions: 342,
      cost: 4860.52,
    },
    by_platform: {
      linkedin: {
        impressions: 110450,
        reach: 45000,
        engagements: 7240,
        clicks: 4211,
        conversions: 52,
        cost: 1260.34,
        derived: {
          engagement_rate: 0.0655,
          ctr: 0.0381,
          cpc: 0.2993,
          cpa: 24.2373,
          cpm: 11.4119,
        },
      },
      meta: {
        impressions: 240810,
        reach: 132500,
        engagements: 12381,
        clicks: 9764,
        conversions: 221,
        cost: 2820.14,
        derived: {
          engagement_rate: 0.0514,
          ctr: 0.0405,
          cpc: 0.2888,
          cpa: 12.7608,
          cpm: 11.7109,
        },
      },
      youtube: {
        impressions: 84220,
        reach: 39080,
        engagements: 4511,
        clicks: 2399,
        conversions: 0,
        cost: 780.04,
        derived: {
          engagement_rate: 0.0536,
          ctr: 0.0285,
          cpc: 0.3251,
          cpa: 0,
          cpm: 9.2615,
        },
      },
      ga4: {
        impressions: 45760,
        reach: 10000,
        engagements: 3350,
        clicks: 1870,
        conversions: 69,
        cost: 0,
        derived: {
          engagement_rate: 0.0732,
          ctr: 0.0409,
          cpc: 0,
          cpa: 0,
          cpm: 0,
        },
      },
    },
    top_content: [
      {
        platform: 'linkedin',
        content_id: 'li_cmp_q2_launch',
        impressions: 22240,
        engagements: 2340,
        clicks: 1210,
        engagement_rate: 0.1052,
      },
      {
        platform: 'meta',
        content_id: 'fb_creator_cutdown_03',
        impressions: 28410,
        engagements: 2610,
        clicks: 1710,
        engagement_rate: 0.0919,
      },
      {
        platform: 'ga4',
        content_id: 'ga4_2026-04-14',
        impressions: 8910,
        engagements: 720,
        clicks: 330,
        engagement_rate: 0.0808,
      },
      {
        platform: 'youtube',
        content_id: 'yt_product_story',
        impressions: 16120,
        engagements: 1220,
        clicks: 510,
        engagement_rate: 0.0757,
      },
    ],
  },
  output: {
    headline: {
      title: 'Meta is driving volume while LinkedIn is leading on quality of attention.',
      summary:
        'The blended picture is healthy: paid social is supplying efficient conversions, while LinkedIn and organic video are creating a strong engagement layer that supports the funnel.',
      sentiment: 'positive',
    },
    key_metrics: {
      total_spend: {
        value: '4,860.52',
        currency: 'GBP',
        delta_pct: 6.2,
        direction: 'up',
      },
      total_conversions: {
        value: '342',
        delta_pct: 12.8,
        direction: 'up',
      },
      blended_cpa: {
        value: '14.21',
        currency: 'GBP',
        delta_pct: -5.4,
        direction: 'down',
      },
      overall_engagement_rate: {
        value: '5.71%',
        delta_pct: 1.9,
        direction: 'up',
      },
      highlight: 'Meta produced 64.6% of conversions, but LinkedIn generated the highest engagement rate among paid channels.',
    },
    channel_comparison: [
      {
        platform: 'meta',
        verdict: 'Best conversion engine this period.',
        strength: 'Strong conversion density with efficient spend control.',
        weakness: 'Creative fatigue risk is emerging as engagement trails LinkedIn.',
      },
      {
        platform: 'linkedin',
        verdict: 'Most compelling quality channel.',
        strength: 'Audience attention is unusually strong for a B2B social channel.',
        weakness: 'Conversion share is lower than its engagement quality suggests.',
      },
      {
        platform: 'youtube',
        verdict: 'Useful mid-funnel amplifier.',
        strength: 'Video engagement is supporting awareness efficiently.',
        weakness: 'No conversion signal is flowing through the current export.',
      },
      {
        platform: 'ga4',
        verdict: 'Helpful context layer, not a direct channel peer.',
        strength: 'On-site engagement is holding up against paid traffic growth.',
        weakness: 'The export should stay visually separated from paid performance tables.',
      },
    ],
    content_insights: {
      top_performer: {
        platform: 'linkedin',
        content_id: 'li_cmp_q2_launch',
        why: 'It paired a top-tier engagement rate with above-average click delivery, suggesting the message is both resonant and actionable.',
      },
      pattern:
        'Short-form, launch-oriented creative is outperforming broader campaign messaging across both Meta and LinkedIn.',
      watch_out:
        'YouTube is absorbing spend without downstream conversion data, so attribution clarity will matter before scaling further.',
    },
    recommendations: [
      {
        action: 'Increase budget modestly behind the Meta ad set family already converting efficiently.',
        rationale: 'The best immediate upside is to lean into a channel that is already returning reliable conversion volume.',
        effort: 'low',
        priority: 1,
      },
      {
        action: 'Repurpose the top LinkedIn message into Meta and YouTube variants for the next reporting cycle.',
        rationale: 'The strongest engagement theme appears portable and worth testing across adjacent channels.',
        effort: 'medium',
        priority: 2,
      },
      {
        action: 'Add clearer conversion instrumentation to YouTube-led journeys before expanding spend.',
        rationale: 'Without downstream visibility, the team risks over-valuing awareness activity that is not contributing to pipeline.',
        effort: 'medium',
        priority: 3,
      },
    ],
  },
};
