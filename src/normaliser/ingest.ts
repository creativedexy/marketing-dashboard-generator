import Papa from 'papaparse';

const knownColumns = [
  'date',
  'impressions',
  'reach',
  'clicks',
  'amount spent',
  'campaign name',
  'views',
  'sessions',
];

export interface FileIngest {
  raw: string;
  delimiter: ',' | '\t' | ';';
}

export interface HeaderScan {
  rows: string[][];
  headerIndex: number;
  headers: string[];
}

export type FileBytes = ArrayBuffer | ArrayBufferView;

export function detectFileIngest(fileBytes: FileBytes): FileIngest {
  const raw = decodeBuffer(toUint8Array(fileBytes)).replace(/^\uFEFF/, '');
  const sample = raw.slice(0, 2048);
  const delimiter = detectDelimiter(sample);

  return { raw, delimiter };
}

export function scanHeaderRow(raw: string, delimiter: FileIngest['delimiter']): HeaderScan {
  const parsed = Papa.parse<string[]>(raw, {
    delimiter,
    skipEmptyLines: false,
  });

  const rows = parsed.data.map((row) => row.map((cell) => cell.trim()));

  for (let index = 0; index < Math.min(rows.length, 10); index += 1) {
    const row = rows[index];
    const nonNumericCells = row.filter((cell) => cell.length > 0 && Number.isNaN(Number(cell))).length;
    const knownMatches = row.filter((cell) =>
      knownColumns.some((column) => cell.toLowerCase().includes(column)),
    ).length;

    if (nonNumericCells >= 3 && knownMatches >= 2) {
      return {
        rows,
        headerIndex: index,
        headers: row,
      };
    }
  }

  throw createPipelineError(
    'NO_HEADER_ROW_FOUND',
    'Unable to locate a header row within the first 10 rows.',
    'We could not find the main header row in this export.',
  );
}

function decodeBuffer(fileBytes: Uint8Array) {
  if (fileBytes[0] === 0xff && fileBytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(fileBytes);
  }

  if (fileBytes[0] === 0xfe && fileBytes[1] === 0xff) {
    const swapped = new Uint8Array(fileBytes);

    for (let index = 0; index < swapped.length; index += 2) {
      const current = swapped[index];
      swapped[index] = swapped[index + 1];
      swapped[index + 1] = current;
    }

    return new TextDecoder('utf-16le').decode(swapped);
  }

  return new TextDecoder('utf-8').decode(fileBytes);
}

function toUint8Array(fileBytes: FileBytes) {
  if (ArrayBuffer.isView(fileBytes)) {
    return new Uint8Array(fileBytes.buffer, fileBytes.byteOffset, fileBytes.byteLength);
  }

  return new Uint8Array(fileBytes);
}

function detectDelimiter(sample: string): FileIngest['delimiter'] {
  const counts: Record<FileIngest['delimiter'], number> = {
    ',': (sample.match(/,/g) ?? []).length,
    '\t': (sample.match(/\t/g) ?? []).length,
    ';': (sample.match(/;/g) ?? []).length,
  };

  return Object.entries(counts).sort((first, second) => second[1] - first[1])[0][0] as FileIngest['delimiter'];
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
