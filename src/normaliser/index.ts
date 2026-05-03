import { aggregateCanonicalRows } from './aggregate';
import { assembleReportInput } from './assemble';
import { inferFingerprint } from './fingerprint';
import { detectFileIngest, scanHeaderRow } from './ingest';
import { derivePlatformMetrics } from './derive';
import { mapRowsToCanonical } from './parse';
import { validatePlatformMetrics } from './validate';
import type {
  CanonicalRow,
  ContentItem,
  ErrorCode,
  NormaliseOutcome,
  Platform,
  PlatformMetrics,
  ReportInput,
  Warning,
} from '../types';
import type { FileBytes } from './ingest';

export interface NormaliseFileInput {
  name: string;
  bytes: FileBytes;
}

export interface NormaliseDetailedResult {
  success: true;
  fileName?: string;
  platform: Platform;
  exportType: string;
  rows: CanonicalRow[];
  totals: ReportInput['totals'];
  contentItems: ContentItem[];
  derived: PlatformMetrics['derived'];
  data: ReportInput;
  warnings: Warning[];
}

export type NormaliseDetailedOutcome = NormaliseDetailedResult | Exclude<NormaliseOutcome, { success: true }>;

export interface MultiFileNormaliseResult {
  success: true;
  files: NormaliseDetailedResult[];
  data: ReportInput;
  warnings: Warning[];
}

export interface MultiFileNormaliseError {
  success: false;
  files: NormaliseDetailedOutcome[];
  code: ErrorCode;
  message: string;
  userMessage: string;
}

export type MultiFileNormaliseOutcome = MultiFileNormaliseResult | MultiFileNormaliseError;

export function normalise(fileBytes: FileBytes, currency = 'GBP'): NormaliseOutcome {
  const outcome = normaliseDetailed(fileBytes, currency);

  if (!outcome.success) {
    return outcome;
  }

  return {
    success: true,
    platform: outcome.platform,
    exportType: outcome.exportType,
    data: outcome.data,
    warnings: outcome.warnings,
  };
}

export function normaliseDetailed(
  fileBytes: FileBytes,
  currency = 'GBP',
  fileName?: string,
): NormaliseDetailedOutcome {
  try {
    const ingest = detectFileIngest(fileBytes);
    const headerScan = scanHeaderRow(ingest.raw, ingest.delimiter);
    const fingerprint = inferFingerprint(headerScan.headers);
    const canonicalRows = mapRowsToCanonical({
      rows: headerScan.rows,
      headerIndex: headerScan.headerIndex,
      headers: headerScan.headers,
      fingerprint,
    });
    const aggregated = aggregateCanonicalRows(canonicalRows);
    const platformMetrics = derivePlatformMetrics(aggregated.totals);
    const validation = validatePlatformMetrics({
      ...aggregated.totals,
      ...platformMetrics,
    });

    if (validation.errors.length > 0) {
      const issue = validation.errors[0];

      return {
        success: false,
        code: issue.code as ErrorCode,
        message: issue.message,
        userMessage: issue.userMessage,
        context: issue.context,
      };
    }

    const data = assembleReportInput([
      {
        platform: fingerprint.platform,
        rows: canonicalRows,
        totals: aggregated.totals,
        contentItems: aggregated.contentItems,
        derived: platformMetrics,
      },
    ], currency, validation.warnings);

    return {
      success: true,
      fileName,
      platform: fingerprint.platform,
      exportType: fingerprint.exportType,
      rows: canonicalRows,
      totals: aggregated.totals,
      contentItems: aggregated.contentItems,
      derived: platformMetrics,
      data,
      warnings: validation.warnings,
    };
  } catch (error) {
    if (error instanceof Error && 'code' in error) {
      const typedError = error as Error & {
        code: string;
        userMessage?: string;
        context?: Record<string, unknown>;
      };

      return {
        success: false,
        code: typedError.code as ErrorCode,
        message: typedError.message,
        userMessage: typedError.userMessage ?? 'The file could not be normalised.',
        context: typedError.context,
      };
    }

    return {
      success: false,
      code: 'UNRECOGNISED_PLATFORM',
      message: error instanceof Error ? error.message : 'Unknown normaliser error',
      userMessage: 'We could not recognise this export format yet.',
    };
  }
}

export function normaliseMany(files: NormaliseFileInput[], currency = 'GBP'): MultiFileNormaliseOutcome {
  const outcomes = files.map((file) => normaliseDetailed(file.bytes, currency, file.name));
  const failed = outcomes.find((outcome) => !outcome.success);

  if (failed && !failed.success) {
    return {
      success: false,
      files: outcomes,
      code: failed.code,
      message: failed.message,
      userMessage: failed.userMessage,
    };
  }

  const successful = outcomes.filter((outcome): outcome is NormaliseDetailedResult => outcome.success);
  const warnings = successful.flatMap((outcome) => outcome.warnings);

  return {
    success: true,
    files: successful,
    data: assembleReportInput(
      successful.map((outcome) => ({
        platform: outcome.platform,
        rows: outcome.rows,
        totals: outcome.totals,
        contentItems: outcome.contentItems,
        derived: outcome.derived,
      })),
      currency,
      warnings,
    ),
    warnings,
  };
}
