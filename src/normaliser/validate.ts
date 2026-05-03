import type { DerivedMetrics, ErrorCode, Metrics, Warning } from '../types';

export interface ValidationIssue extends Warning {
  code: ErrorCode | 'ZERO_IMPRESSIONS' | 'SUSPICIOUSLY_HIGH_ENGAGEMENT' | 'SPEND_WITH_ZERO_CONVERSIONS';
  userMessage: string;
  context?: Record<string, unknown>;
}

export interface ValidationResult {
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

export function validatePlatformMetrics(metrics: Metrics & Partial<DerivedMetrics>): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  if (metrics.impressions < 0) {
    errors.push(issue('NEGATIVE_IMPRESSIONS', 'Impressions cannot be negative.', 'This file contains negative impression values.'));
  }

  if (metrics.clicks > metrics.impressions) {
    errors.push(issue('CLICKS_EXCEED_IMPRESSIONS', 'Clicks exceeded impressions.', 'This export has more clicks than impressions.'));
  }

  if (metrics.cost < 0) {
    errors.push(issue('NEGATIVE_COST', 'Cost cannot be negative.', 'This export contains negative spend values.'));
  }

  if (metrics.impressions === 0) {
    warnings.push(issue('ZERO_IMPRESSIONS', 'Impressions were zero.', 'Some rows have zero impressions and may be low-signal.'));
  }

  if (metrics.impressions > 0 && metrics.engagements / metrics.impressions >= 0.5) {
    warnings.push(issue('SUSPICIOUSLY_HIGH_ENGAGEMENT', 'Engagement rate exceeded the warning threshold.', 'Engagement looks unusually high and should be checked.'));
  }

  if (metrics.cost > 0 && metrics.conversions === 0) {
    warnings.push(issue('SPEND_WITH_ZERO_CONVERSIONS', 'Spend is present with zero conversions.', 'Spend was recorded without any conversions in the export.'));
  }

  return { errors, warnings };
}

function issue(
  code: ValidationIssue['code'],
  message: string,
  userMessage: string,
  context?: Record<string, unknown>,
): ValidationIssue {
  return { code, message, userMessage, context };
}
