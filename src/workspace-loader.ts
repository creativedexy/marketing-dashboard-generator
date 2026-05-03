import type {
  DemographicsSummary,
  LocalWorkspaceContentDimensions,
  LocalWorkspaceConfig,
  LocalWorkspaceOutputFile,
  LocalWorkspaceRecord,
  LocalWorkspaceStatus,
  WorkspacePost,
  WorkspaceSummary,
} from './types';

const workspaceConfigModules = import.meta.glob('../brand-workspaces/*/workspace.json', {
  eager: true,
  import: 'default',
}) as Record<string, LocalWorkspaceConfig>;

const workspaceSummaryModules = import.meta.glob('../outputs/*/latest-summary.json', {
  eager: true,
  import: 'default',
}) as Record<string, WorkspaceSummary>;

const workspacePostsModules = import.meta.glob('../outputs/*/latest-posts.json', {
  eager: true,
  import: 'default',
}) as Record<string, WorkspacePost[]>;

const workspaceDemographicsModules = import.meta.glob('../outputs/*/demographics-summary.json', {
  eager: true,
  import: 'default',
}) as Record<string, DemographicsSummary>;

const workspaceContentDimensionModules = import.meta.glob('../brand-workspaces/*/content-dimensions.json', {
  eager: true,
  import: 'default',
}) as Record<string, LocalWorkspaceContentDimensions>;

export function loadWorkspaceRegistry(): LocalWorkspaceRecord[] {
  const summariesById = new Map(
    Object.entries(workspaceSummaryModules).map(([modulePath, summary]) => [
      extractWorkspaceId(modulePath),
      buildSummaryFile(modulePath, summary),
    ]),
  );
  const postsById = new Map(
    Object.entries(workspacePostsModules).map(([modulePath, posts]) => [
      extractWorkspaceId(modulePath),
      buildPostsFile(modulePath, posts),
    ]),
  );
  const demographicsById = new Map(
    Object.entries(workspaceDemographicsModules).map(([modulePath, demographics]) => [
      extractWorkspaceId(modulePath),
      buildDemographicsFile(modulePath, demographics),
    ]),
  );
  const contentDimensionsById = new Map(
    Object.entries(workspaceContentDimensionModules).map(([modulePath, contentDimensions]) => [
      extractWorkspaceId(modulePath),
      buildContentDimensionsFile(modulePath, contentDimensions),
    ]),
  );

  return Object.entries(workspaceConfigModules)
    .map(([modulePath, config]) => {
      const workspaceId = config.brandId || extractWorkspaceId(modulePath);
      const summaryFile =
        summariesById.get(workspaceId) ?? buildMissingFile<WorkspaceSummary>(`../outputs/${workspaceId}/latest-summary.json`);
      const postsFile =
        postsById.get(workspaceId) ?? buildMissingFile<WorkspacePost[]>(`../outputs/${workspaceId}/latest-posts.json`);
      const demographicsFile =
        demographicsById.get(workspaceId) ??
        buildMissingFile<DemographicsSummary>(`../outputs/${workspaceId}/demographics-summary.json`);
      const contentDimensionsFile =
        contentDimensionsById.get(workspaceId) ?? buildMissingContentDimensionsFile(workspaceId);
      const summary = summaryFile.payload;
      const posts = postsFile.payload;
      const demographics = demographicsFile.payload;
      const status = deriveWorkspaceStatus(summaryFile.state, postsFile.state);

      return {
        id: workspaceId,
        displayName: config.displayName,
        status,
        config,
        summaryFile,
        postsFile,
        demographicsFile,
        contentDimensionsFile,
        summary,
        posts,
        demographics,
        workspacePath: normaliseProjectPath(modulePath),
        outputPath: summaryFile.path,
        postsPath: postsFile.path,
        demographicsPath: demographicsFile.path,
        statusDetail: buildWorkspaceStatusDetail(status, summary, summaryFile, postsFile),
      } satisfies LocalWorkspaceRecord;
    })
    .sort((left, right) => {
      if (left.status !== right.status) {
        return sortWeightForStatus(left.status) - sortWeightForStatus(right.status);
      }

      return left.displayName.localeCompare(right.displayName);
    });
}

export function getInitialActiveWorkspaceId(workspaces: LocalWorkspaceRecord[]) {
  return (
    workspaces.find((workspace) => workspace.summaryFile.state !== 'missing')?.id ??
    workspaces[0]?.id ??
    null
  );
}

function buildSummaryFile(
  modulePath: string,
  summary: WorkspaceSummary,
): LocalWorkspaceOutputFile<WorkspaceSummary> {
  const hasPosts = summary.posts.total > 0;

  return {
    path: normaliseProjectPath(modulePath),
    state: hasPosts ? 'ready' : 'empty',
    detail: hasPosts
      ? `Summary ready - ${formatRelativeTimestamp(summary.generatedAt)}`
      : 'Summary file is present but contains no posts',
    payload: summary,
  };
}

function buildPostsFile(modulePath: string, posts: WorkspacePost[]): LocalWorkspaceOutputFile<WorkspacePost[]> {
  return {
    path: normaliseProjectPath(modulePath),
    state: posts.length > 0 ? 'ready' : 'empty',
    detail: posts.length > 0 ? `${posts.length} posts loaded` : 'Posts file is present but empty',
    payload: posts,
  };
}

function buildDemographicsFile(
  modulePath: string,
  demographics: DemographicsSummary,
): LocalWorkspaceOutputFile<DemographicsSummary> {
  return {
    path: normaliseProjectPath(modulePath),
    state: demographics.rows.length > 0 ? 'ready' : 'empty',
    detail:
      demographics.rows.length > 0
        ? `${demographics.rows.length} demographic rows loaded`
        : 'Demographics file is present but empty',
    payload: demographics,
  };
}

function buildContentDimensionsFile(
  modulePath: string,
  contentDimensions: LocalWorkspaceContentDimensions,
): LocalWorkspaceOutputFile<LocalWorkspaceContentDimensions> {
  const campaignRules = countContentDimensionRules(contentDimensions.campaigns);
  const labelRules = countContentDimensionRules(contentDimensions.labels);
  const totalRules = campaignRules + labelRules;

  return {
    path: normaliseProjectPath(modulePath),
    state: totalRules > 0 ? 'ready' : 'empty',
    detail:
      totalRules > 0
        ? `${campaignRules} campaign rules and ${labelRules} label rules loaded`
        : 'Optional sidecar is present but has no campaign or label rules',
    payload: contentDimensions,
  };
}

function buildMissingFile<TPayload>(modulePath: string): LocalWorkspaceOutputFile<TPayload> {
  return {
    path: normaliseProjectPath(modulePath),
    state: 'missing',
    detail: 'File missing - run the launcher to generate it',
  };
}

function buildMissingContentDimensionsFile(
  workspaceId: string,
): LocalWorkspaceOutputFile<LocalWorkspaceContentDimensions> {
  return {
    path: normaliseProjectPath(`../brand-workspaces/${workspaceId}/content-dimensions.json`),
    state: 'missing',
    detail: 'Optional sidecar not found - app default campaign and label rules are in use',
  };
}

function countContentDimensionRules(rules: unknown) {
  return Array.isArray(rules)
    ? rules.filter((rule) => typeof rule?.name === 'string' && Array.isArray(rule?.matchAny)).length
    : 0;
}

function deriveWorkspaceStatus(
  summaryState: LocalWorkspaceOutputFile<unknown>['state'],
  postsState: LocalWorkspaceOutputFile<unknown>['state'],
): LocalWorkspaceStatus {
  if (summaryState === 'ready' && postsState === 'ready') {
    return 'ready';
  }

  if (summaryState === 'missing' && postsState === 'missing') {
    return 'missing-output';
  }

  if (summaryState === 'empty' || postsState === 'empty') {
    return 'empty-output';
  }

  return 'partial-output';
}

function buildWorkspaceStatusDetail(
  status: LocalWorkspaceStatus,
  summary: WorkspaceSummary | undefined,
  summaryFile: LocalWorkspaceOutputFile<WorkspaceSummary>,
  postsFile: LocalWorkspaceOutputFile<WorkspacePost[]>,
) {
  if (status === 'ready' && summary) {
    return `Ready - ${formatRelativeTimestamp(summary.generatedAt)}`;
  }

  if (status === 'missing-output') {
    return 'No generated outputs yet';
  }

  if (status === 'empty-output') {
    return summaryFile.state === 'empty' ? 'Summary is empty' : 'Posts file is empty';
  }

  if (summaryFile.state === 'missing') {
    return 'Summary missing - outputs are incomplete';
  }

  if (postsFile.state === 'missing') {
    return 'Posts missing - outputs view is unavailable';
  }

  return 'Output files need attention';
}

function sortWeightForStatus(status: LocalWorkspaceStatus) {
  switch (status) {
    case 'ready':
      return 0;
    case 'partial-output':
      return 1;
    case 'empty-output':
      return 2;
    case 'missing-output':
      return 3;
    default:
      return 4;
  }
}

function extractWorkspaceId(modulePath: string) {
  return modulePath.split('/').at(-2) ?? modulePath;
}

function normaliseProjectPath(modulePath: string) {
  return modulePath.replace(/^\.\.\//, './');
}

function formatRelativeTimestamp(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return 'generated locally';
  }

  return timestamp.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
