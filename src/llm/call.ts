import { SYSTEM_PROMPT } from './prompt';
import { reportOutputSchema } from './schema';
import type { ReportInput, ReportOutput } from '../types';

export interface LlmRequestPreview {
  model: string;
  system: string;
  payload: ReportInput;
}

export function buildLlmRequestPreview(payload: ReportInput): LlmRequestPreview {
  return {
    model: 'claude-haiku-4-5-20251001',
    system: SYSTEM_PROMPT,
    payload,
  };
}

export function parseReportOutput(raw: unknown): ReportOutput {
  return reportOutputSchema.parse(raw);
}
