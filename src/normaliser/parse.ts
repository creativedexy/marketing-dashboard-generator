import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import type { CanonicalRow } from '../types';
import type { FingerprintMatch } from './fingerprint';

dayjs.extend(customParseFormat);

interface MapRowsArgs {
  rows: string[][];
  headerIndex: number;
  headers: string[];
  fingerprint: FingerprintMatch;
}

export function mapRowsToCanonical({
  rows,
  headerIndex,
  headers,
  fingerprint,
}: MapRowsArgs): CanonicalRow[] {
  const bodyRows = rows.slice(headerIndex + 1).filter((row) => row.some((cell) => cell.length > 0));

  if (bodyRows.length === 0) {
    throw createPipelineError('NO_DATA_ROWS', 'No data rows were found below the header.', 'This export does not contain any data rows.');
  }

  return bodyRows
    .filter((row) => !isTotalsRow(row))
    .map((row, rowIndex) => buildCanonicalRow(headers, row, rowIndex, fingerprint));
}

export function parseCell(value: string, transform: 'parseInt' | 'parseFloat' | 'parsePercent' | 'parseDate' | 'slugify' | 'as-is'): number | string {
  switch (transform) {
    case 'parseInt':
      return parseIntegerish(value);
    case 'parseFloat':
      return parseFloatish(value);
    case 'parsePercent':
      return parseFloatish(value.replace('%', '')) / 100;
    case 'parseDate':
      return parseDateValue(value);
    case 'slugify':
      return value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    case 'as-is':
      return value;
  }
}

function buildCanonicalRow(
  headers: string[],
  row: string[],
  rowIndex: number,
  fingerprint: FingerprintMatch,
): CanonicalRow {
  const lookup = new Map(headers.map((header, index) => [header.toLowerCase(), row[index] ?? '']));
  const dateSource = getFirstValue(lookup, ['date', 'start date', 'reporting starts']) ?? `2026-01-${String(rowIndex + 1).padStart(2, '0')}`;
  const impressionsSource = getFirstValue(lookup, ['impressions', 'impressions (organic)', 'video views']) ?? '0';
  const reachSource = getFirstValue(lookup, ['reach', 'unique impressions (organic)', 'views', 'users']) ?? '0';
  const clicksSource = getFirstValue(lookup, ['clicks', 'clicks (organic)', 'link clicks', 'sessions', 'profile visits']) ?? '0';
  const conversionsSource = getFirstValue(lookup, ['conversions', 'results', 'leads']) ?? '0';
  const costSource = getFirstValue(lookup, ['amount spent', 'amount spent (gbp)', 'spend (local currency)', 'spend', 'cost', 'total revenue']) ?? '0';
  const engagementParts = [
    getFirstValue(lookup, ['post engagement']) ?? '0',
    getFirstValue(lookup, ['reactions (organic)', 'likes']) ?? '0',
    getFirstValue(lookup, ['comments (organic)', 'comments']) ?? '0',
    getFirstValue(lookup, ['shares (organic)', 'shares']) ?? '0',
    getFirstValue(lookup, ['engaged sessions']) ?? '0',
  ];

  const contentSource =
    getFirstValue(lookup, ['ad name', 'ad set name', 'campaign name', 'video id', 'post id']) ??
    `${fingerprint.platform}_${rowIndex + 1}`;

  return {
    platform: fingerprint.platform,
    exportType: fingerprint.exportType,
    date: String(parseCell(dateSource, 'parseDate')),
    content_id: `${platformPrefix(fingerprint.platform)}${parseCell(contentSource, 'slugify')}`,
    impressions: Number(parseCell(impressionsSource, 'parseInt')),
    reach: Number(parseCell(reachSource, 'parseInt')),
    engagements: engagementParts.reduce((sum, current) => sum + Number(parseCell(current, 'parseInt')), 0),
    clicks: Number(parseCell(clicksSource, 'parseInt')),
    conversions: Number(parseCell(conversionsSource, 'parseInt')),
    cost: Number(parseCell(costSource, 'parseFloat')),
  };
}

function parseIntegerish(value: string) {
  const trimmed = value.trim();

  if (!trimmed || trimmed === '-' || trimmed === '—') {
    return 0;
  }

  const suffix = trimmed.match(/^([0-9.,]+)\s*([kKmM])$/);

  if (suffix) {
    const multiplier = suffix[2].toLowerCase() === 'k' ? 1_000 : 1_000_000;
    return Math.round(parseFloatish(suffix[1]) * multiplier);
  }

  if (/^[0-9]{1,3}(\.[0-9]{3})+$/.test(trimmed)) {
    return Number.parseInt(trimmed.replace(/\./g, ''), 10);
  }

  return Math.round(parseFloatish(trimmed.replace(/,/g, '')));
}

function parseFloatish(value: string) {
  const trimmed = value.trim();

  if (!trimmed || trimmed === '-' || trimmed === '—') {
    return 0;
  }

  const cleaned = trimmed.replace(/[£$€\s]/g, '');

  if (/^[0-9]{1,3}(\.[0-9]{3})+,[0-9]+$/.test(cleaned)) {
    return Number.parseFloat(cleaned.replace(/\./g, '').replace(',', '.'));
  }

  return Number.parseFloat(cleaned.replace(/,/g, ''));
}

function parseDateValue(value: string) {
  const formats = ['YYYY-MM-DD', 'YYYYMMDD', 'MM/DD/YYYY', 'DD/MM/YYYY', 'MMM D, YYYY', 'D MMM YYYY'];

  for (const format of formats) {
    const parsed = dayjs(value, format, true);

    if (parsed.isValid()) {
      return parsed.format('YYYY-MM-DD');
    }
  }

  return dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD') : value;
}

function getFirstValue(lookup: Map<string, string>, candidates: string[]) {
  for (const candidate of candidates) {
    const match = [...lookup.entries()].find(([key]) => key.includes(candidate.toLowerCase()));

    if (match) {
      return match[1];
    }
  }

  return undefined;
}

function isTotalsRow(row: string[]) {
  return row.some((cell) => ['total', 'totals', 'summary'].includes(cell.trim().toLowerCase()));
}

function platformPrefix(platform: FingerprintMatch['platform']) {
  switch (platform) {
    case 'linkedin':
      return 'li_';
    case 'meta':
      return 'fb_';
    case 'youtube':
      return 'yt_';
    case 'tiktok':
      return 'tt_';
    case 'ga4':
      return 'ga4_';
  }
}

function createPipelineError(code: string, message: string, userMessage: string) {
  const error = new Error(message) as Error & {
    code: string;
    userMessage: string;
  };

  error.code = code;
  error.userMessage = userMessage;

  return error;
}
