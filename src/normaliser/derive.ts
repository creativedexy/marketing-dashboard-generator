import type { DerivedMetrics, Metrics } from '../types';

export function derivePlatformMetrics(metrics: Metrics): DerivedMetrics {
  return {
    engagement_rate: safeDivide(metrics.engagements, metrics.impressions),
    ctr: safeDivide(metrics.clicks, metrics.impressions),
    cpc: safeDivide(metrics.cost, metrics.clicks),
    cpa: safeDivide(metrics.cost, metrics.conversions),
    cpm: safeDivide(metrics.cost * 1000, metrics.impressions),
  };
}

function safeDivide(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : 0;
}
