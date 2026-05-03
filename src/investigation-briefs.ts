import type { OutputsPageState } from './types';

export type InvestigationBriefContext = {
  title: string;
  detail: string;
};

export type InvestigationBriefFileState = 'available' | 'remembered' | 'missing';

export type InvestigationBriefFileRecord = {
  state: InvestigationBriefFileState;
  source: 'filesystem' | 'app-index';
  locationLabel: string;
  lastVerifiedAt: string | null;
};

export type InvestigationBriefContentSource = 'filesystem' | 'app-index';

export type InvestigationBriefResolvedContent = {
  title: string;
  prompt: string;
  answer: string;
  contexts: InvestigationBriefContext[];
  source: InvestigationBriefContentSource;
};

export type InvestigationBrief = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  createdAt: string;
  title: string;
  fileName: string;
  prompt: string;
  answer: string;
  contexts: InvestigationBriefContext[];
  outputsSlice: {
    channel: string;
    pillar: string;
    month: string;
  };
  savedVia: 'file-picker' | 'download';
  fileRecord: InvestigationBriefFileRecord;
  resolvedContent?: InvestigationBriefResolvedContent;
};

type InvestigationBriefHandle = {
  name?: string;
  getFile?: () => Promise<File>;
};

type PersistedInvestigationBrief =
  | Omit<InvestigationBrief, 'fileRecord'>
  | InvestigationBrief;

const STORAGE_KEY = 'marketing-dashboard-generator.saved-briefs.v2';
const LEGACY_STORAGE_KEY = 'marketing-dashboard-generator.saved-briefs.v1';
const HANDLE_DATABASE_NAME = 'marketing-dashboard-generator.saved-brief-handles';
const HANDLE_STORE_NAME = 'brief-handles';
const HANDLE_MEMORY_STORE_KEY = '__marketingDashboardSavedBriefHandles';

export function buildInvestigationBrief(input: {
  workspaceId: string;
  workspaceName: string;
  prompt: string;
  answer: string;
  contexts: InvestigationBriefContext[];
  outputsState: OutputsPageState;
  savedVia: InvestigationBrief['savedVia'];
}) {
  const createdAt = new Date().toISOString();
  const id = `${input.workspaceId}-${createdAt}`;
  const title = buildBriefTitle(input.prompt, input.contexts);
  const fileName = buildBriefFilename(input.workspaceId, createdAt);

  return {
    id,
    workspaceId: input.workspaceId,
    workspaceName: input.workspaceName,
    createdAt,
    title,
    fileName,
    prompt: input.prompt,
    answer: input.answer,
    contexts: input.contexts,
    outputsSlice: {
      channel: input.outputsState.selectedChannel,
      pillar: input.outputsState.selectedPillar,
      month: input.outputsState.selectedMonth,
    },
    savedVia: input.savedVia,
    fileRecord: {
      state: input.savedVia === 'file-picker' ? 'available' : 'remembered',
      source: input.savedVia === 'file-picker' ? 'filesystem' : 'app-index',
      locationLabel: fileName,
      lastVerifiedAt: input.savedVia === 'file-picker' ? createdAt : null,
    },
  } satisfies InvestigationBrief;
}

export function buildInvestigationMarkdown(brief: InvestigationBrief) {
  const contextBlock =
    brief.contexts.length > 0
      ? brief.contexts
          .map((context) => `## ${context.title}\n\n${context.detail}`)
          .join('\n\n')
      : '## Attached Evidence\n\nNo attached evidence was included in this brief.';

  return `# ${brief.title}

- Workspace: ${brief.workspaceName} (${brief.workspaceId})
- Saved: ${formatSavedTimestamp(brief.createdAt)}
- Channel slice: ${brief.outputsSlice.channel}
- Pillar slice: ${brief.outputsSlice.pillar}
- Month slice: ${brief.outputsSlice.month}

## Question

${brief.prompt}

## Analyst Answer

${brief.answer}

${contextBlock}
`;
}

export function loadSavedBriefs() {
  if (typeof window === 'undefined') {
    return [] as InvestigationBrief[];
  }

  const raw = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
  if (!raw) {
    return [] as InvestigationBrief[];
  }

  try {
    const parsed = JSON.parse(raw) as PersistedInvestigationBrief[];
    if (!Array.isArray(parsed)) {
      return [] as InvestigationBrief[];
    }

    const normalized = parsed.map(normalizeBrief);
    persistSavedBriefs(normalized);
    return normalized;
  } catch {
    return [] as InvestigationBrief[];
  }
}

export async function rediscoverSavedBriefs(briefs: InvestigationBrief[]) {
  if (typeof window === 'undefined' || briefs.length === 0) {
    return briefs;
  }

  return Promise.all(
    briefs.map(async (brief) => {
      const handle = await getSavedBriefHandle(brief.id);
      const locationLabel = handle?.name ?? brief.fileRecord.locationLabel ?? brief.fileName;

      if (!handle?.getFile) {
        return {
          ...brief,
          fileRecord: {
            state: brief.savedVia === 'download' ? 'remembered' : 'remembered',
            source: 'app-index',
            locationLabel,
            lastVerifiedAt: brief.fileRecord.lastVerifiedAt,
          },
        } satisfies InvestigationBrief;
      }

      const lastVerifiedAt = new Date().toISOString();

      try {
        await handle.getFile();
        return {
          ...brief,
          fileRecord: {
            state: 'available',
            source: 'filesystem',
            locationLabel,
            lastVerifiedAt,
          },
        } satisfies InvestigationBrief;
      } catch {
        return {
          ...brief,
          fileRecord: {
            state: 'missing',
            source: 'app-index',
            locationLabel,
            lastVerifiedAt,
          },
        } satisfies InvestigationBrief;
      }
    }),
  );
}

export async function hydrateSavedBriefContent(briefs: InvestigationBrief[]) {
  if (typeof window === 'undefined' || briefs.length === 0) {
    return briefs.map((brief) => ({
      ...brief,
      resolvedContent: brief.resolvedContent ?? buildFallbackResolvedContent(brief),
    }));
  }

  return Promise.all(
    briefs.map(async (brief) => {
      const fallbackContent = buildFallbackResolvedContent(brief);

      if (brief.fileRecord.state !== 'available') {
        return {
          ...brief,
          resolvedContent: fallbackContent,
        } satisfies InvestigationBrief;
      }

      try {
        const markdown = await readSavedBriefMarkdown(brief.id);
        if (!markdown) {
          return {
            ...brief,
            resolvedContent: fallbackContent,
          } satisfies InvestigationBrief;
        }

        return {
          ...brief,
          resolvedContent: parseInvestigationMarkdown(markdown, brief),
        } satisfies InvestigationBrief;
      } catch {
        return {
          ...brief,
          resolvedContent: fallbackContent,
        } satisfies InvestigationBrief;
      }
    }),
  );
}

export function persistSavedBriefs(briefs: InvestigationBrief[]) {
  if (typeof window === 'undefined') {
    return;
  }

  const sanitized = briefs.map((brief) => ({
    ...brief,
    resolvedContent: undefined,
    fileRecord: {
      ...brief.fileRecord,
      locationLabel: brief.fileRecord.locationLabel || brief.fileName,
    },
  }));

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
}

export async function registerSavedBriefHandle(briefId: string, handle: FileSystemFileHandle) {
  if (typeof window === 'undefined') {
    return;
  }

  if (shouldUseMemoryHandleStore()) {
    getMemoryHandleStore().set(briefId, handle);
    return;
  }

  try {
    const database = await openHandleDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(HANDLE_STORE_NAME, 'readwrite');
      const store = transaction.objectStore(HANDLE_STORE_NAME);
      const request = store.put(handle, briefId);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch {
    getMemoryHandleStore().set(briefId, handle);
  }
}

export async function resetSavedBriefPersistenceForTests() {
  getMemoryHandleStore().clear();

  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  }

  if (typeof indexedDB === 'undefined') {
    return;
  }

  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(HANDLE_DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

export function sortSavedBriefs(briefs: InvestigationBrief[]) {
  return [...briefs].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function formatSavedTimestamp(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return value;
  }

  return timestamp.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeBrief(brief: PersistedInvestigationBrief): InvestigationBrief {
  const normalizedFileName = brief.fileName || buildBriefFilename(brief.workspaceId, brief.createdAt);
  const fileRecord =
    'fileRecord' in brief && brief.fileRecord
      ? brief.fileRecord
      : {
          state: brief.savedVia === 'download' ? 'remembered' : 'remembered',
          source: 'app-index' as const,
          locationLabel: normalizedFileName,
          lastVerifiedAt: null,
        };

  return {
    ...brief,
    fileName: normalizedFileName,
    fileRecord: {
      state: (fileRecord.state ?? 'remembered') as InvestigationBriefFileState,
      source: (fileRecord.source ?? 'app-index') as InvestigationBriefFileRecord['source'],
      locationLabel: fileRecord.locationLabel ?? normalizedFileName,
      lastVerifiedAt: fileRecord.lastVerifiedAt ?? null,
    },
    resolvedContent: buildFallbackResolvedContent({
      ...brief,
      fileName: normalizedFileName,
      fileRecord: {
        state: (fileRecord.state ?? 'remembered') as InvestigationBriefFileState,
        source: (fileRecord.source ?? 'app-index') as InvestigationBriefFileRecord['source'],
        locationLabel: fileRecord.locationLabel ?? normalizedFileName,
        lastVerifiedAt: fileRecord.lastVerifiedAt ?? null,
      },
    } satisfies InvestigationBrief),
  };
}

function buildBriefTitle(prompt: string, contexts: InvestigationBriefContext[]) {
  const trimmedPrompt = prompt.trim();
  if (trimmedPrompt.length > 0) {
    return trimmedPrompt.length <= 90 ? trimmedPrompt : `${trimmedPrompt.slice(0, 87)}...`;
  }

  return contexts[0]?.title ?? 'Saved investigation brief';
}

function buildBriefFilename(workspaceId: string, createdAt: string) {
  const safeTimestamp = createdAt.replace(/[:]/g, '-').replace(/\.\d+Z$/, 'Z');
  return `${workspaceId}-investigation-${safeTimestamp}.md`;
}

function buildFallbackResolvedContent(brief: InvestigationBrief): InvestigationBriefResolvedContent {
  return {
    title: brief.title,
    prompt: brief.prompt,
    answer: brief.answer,
    contexts: brief.contexts,
    source: 'app-index',
  };
}

function parseInvestigationMarkdown(markdown: string, brief: InvestigationBrief): InvestigationBriefResolvedContent {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const titleMatch = normalized.match(/^#\s+(.+)$/m);
  const sections = extractMarkdownSections(normalized);
  const question = sections.find((section) => section.title === 'Question')?.body ?? brief.prompt;
  const answer = sections.find((section) => section.title === 'Analyst Answer')?.body ?? brief.answer;
  const contexts = sections
    .filter((section) => section.title !== 'Question' && section.title !== 'Analyst Answer')
    .filter(
      (section) =>
        section.body.length > 0 &&
        !(
          section.title === 'Attached Evidence' &&
          section.body === 'No attached evidence was included in this brief.'
        ),
    )
    .map((section) => ({
      title: section.title,
      detail: section.body,
    }));

  return {
    title: titleMatch?.[1]?.trim() || brief.title,
    prompt: question.trim() || brief.prompt,
    answer: answer.trim() || brief.answer,
    contexts,
    source: 'filesystem',
  };
}

function extractMarkdownSections(markdown: string) {
  const matches = [...markdown.matchAll(/^##\s+(.+)$/gm)];

  return matches.map((match, index) => {
    const title = match[1]?.trim() ?? '';
    const start = (match.index ?? 0) + match[0].length;
    const nextStart = matches[index + 1]?.index ?? markdown.length;
    const body = markdown.slice(start, nextStart).trim();

    return {
      title,
      body,
    };
  });
}

async function readSavedBriefMarkdown(briefId: string) {
  const handle = await getSavedBriefHandle(briefId);
  if (!handle?.getFile) {
    return null;
  }

  try {
    const file = await handle.getFile();
    if (typeof file.text === 'function') {
      return await file.text();
    }

    return await new Response(file).text();
  } catch {
    return null;
  }
}

async function getSavedBriefHandle(briefId: string) {
  const memoryHandle = getMemoryHandleStore().get(briefId) ?? null;
  if (memoryHandle) {
    return memoryHandle;
  }

  if (shouldUseMemoryHandleStore() || typeof indexedDB === 'undefined') {
    return null;
  }

  try {
    const database = await openHandleDatabase();
    return await new Promise<InvestigationBriefHandle | null>((resolve, reject) => {
      const transaction = database.transaction(HANDLE_STORE_NAME, 'readonly');
      const store = transaction.objectStore(HANDLE_STORE_NAME);
      const request = store.get(briefId);

      request.onsuccess = () => resolve((request.result as InvestigationBriefHandle | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

function openHandleDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(HANDLE_DATABASE_NAME, 1);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(HANDLE_STORE_NAME)) {
        database.createObjectStore(HANDLE_STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getMemoryHandleStore() {
  const scopedGlobal = globalThis as typeof globalThis & {
    [HANDLE_MEMORY_STORE_KEY]?: Map<string, InvestigationBriefHandle>;
  };

  if (!scopedGlobal[HANDLE_MEMORY_STORE_KEY]) {
    scopedGlobal[HANDLE_MEMORY_STORE_KEY] = new Map<string, InvestigationBriefHandle>();
  }

  return scopedGlobal[HANDLE_MEMORY_STORE_KEY];
}

function shouldUseMemoryHandleStore() {
  return typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test';
}
