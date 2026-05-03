import { z } from 'zod';

const metricValueSchema = z.object({
  value: z.string(),
  delta_pct: z.number().nullable(),
  direction: z.enum(['up', 'down', 'flat']).nullable(),
});

export const reportOutputSchema = z.object({
  headline: z.object({
    title: z.string(),
    summary: z.string(),
    sentiment: z.enum(['positive', 'negative', 'neutral', 'mixed']),
  }),
  key_metrics: z.object({
    total_spend: metricValueSchema.extend({
      currency: z.string(),
    }),
    total_conversions: metricValueSchema,
    blended_cpa: metricValueSchema.extend({
      currency: z.string(),
    }),
    overall_engagement_rate: metricValueSchema,
    highlight: z.string(),
  }),
  channel_comparison: z.array(
    z.object({
      platform: z.enum(['linkedin', 'meta', 'youtube', 'tiktok', 'ga4']),
      verdict: z.string(),
      strength: z.string(),
      weakness: z.string(),
    }),
  ),
  content_insights: z.object({
    top_performer: z.object({
      platform: z.string(),
      content_id: z.string(),
      why: z.string(),
    }),
    pattern: z.string(),
    watch_out: z.string(),
  }),
  recommendations: z.array(
    z.object({
      action: z.string(),
      rationale: z.string(),
      effort: z.enum(['low', 'medium', 'high']),
      priority: z.number().int().min(1).max(3),
    }),
  ),
});

export type ReportOutputSchema = z.infer<typeof reportOutputSchema>;
