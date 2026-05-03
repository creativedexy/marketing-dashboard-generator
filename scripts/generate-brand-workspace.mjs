import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat.js";
import * as xlsx from "xlsx/xlsx.mjs";

dayjs.extend(customParseFormat);

const { utils } = xlsx;

const defaultConfigPath = process.argv[2];

if (!defaultConfigPath) {
  console.error("Usage: npm.cmd run workspace:generate -- ./brand-workspaces/<brand>/workspace.json");
  process.exit(1);
}

const cwd = process.cwd();
const resolvedConfigPath = path.resolve(cwd, defaultConfigPath);
const workspace = JSON.parse(await fs.readFile(resolvedConfigPath, "utf8"));
const outputDir = path.resolve(cwd, workspace.outputDir);

const parsedSources = workspace.sources.flatMap((source) => parseSource(source));
const posts = parsedSources
  .filter((record) => record.kind === "post")
  .map((record) => ({
    ...record,
    pillar: classifyPost(record, workspace.taxonomy),
  }))
  .sort((left, right) => right.publishedAt.localeCompare(left.publishedAt));

const linkedInDaily = parsedSources
  .filter((record) => record.kind === "daily")
  .sort((left, right) => left.date.localeCompare(right.date));

const parsedDemographics = workspace.sources.flatMap((source) => parseDemographicSource(source));
const demographicFallback = parsedDemographics.length > 0 ? null : buildDemographicFixture(posts, workspace);
const demographicRows = demographicFallback?.rows ?? parsedDemographics;
const demographicWarnings = [
  ...(demographicFallback?.warnings ?? []),
  ...demographicRows
    .filter((row) => !row.grain.allowsPostJoin)
    .map((row) => ({
      code: "POST_GRAIN_NOT_AVAILABLE",
      severity: "info",
      sourceFile: row.sourceFile,
      field: row.segmentLabel,
      message: `${row.segmentLabel} is available at ${row.grain.level} grain, so it must not be copied into post rows.`,
    })),
];
const summary = buildSummary(posts, linkedInDaily, workspace);
const demographicsSummary = buildDemographicsSummary({
  brandId: workspace.brandId,
  displayName: workspace.displayName,
  rows: demographicRows,
  mappingWarnings: demographicWarnings,
  source: parsedDemographics.length > 0 ? "export" : "deterministic-fixture",
});

await fs.mkdir(outputDir, { recursive: true });
await fs.writeFile(
  path.join(outputDir, "latest-posts.json"),
  JSON.stringify(posts, null, 2),
);
await fs.writeFile(
  path.join(outputDir, "latest-summary.json"),
  JSON.stringify(summary, null, 2),
);
await fs.writeFile(
  path.join(outputDir, "latest-posts.csv"),
  toCsv(posts),
);
await fs.writeFile(
  path.join(outputDir, "demographics-summary.json"),
  JSON.stringify(demographicsSummary, null, 2),
);
await fs.writeFile(
  path.join(outputDir, "demographics.csv"),
  toDemographicsCsv(demographicRows),
);

console.log(
  JSON.stringify(
    {
      workspace: workspace.brandId,
      posts: posts.length,
      linkedInDailyRows: linkedInDaily.length,
      demographicRows: demographicRows.length,
      outputDir,
    },
    null,
    2,
  ),
);

function parseSource(source) {
  switch (source.kind) {
    case "linkedin-organic-xlsx":
      return parseLinkedInWorkbook(source);
    case "facebook-content-xlsx":
      return parseFacebookWorkbook(source);
    case "instagram-content-xlsx":
      return parseInstagramWorkbook(source);
    case "demographic-csv":
    case "demographic-xlsx":
      return [];
    default:
      throw new Error(`Unsupported source kind: ${source.kind}`);
  }
}

function parseDemographicSource(source) {
  switch (source.kind) {
    case "demographic-csv":
    case "demographic-xlsx":
      return parseDemographicWorkbook(source);
    default:
      return [];
  }
}

function parseLinkedInWorkbook(source) {
  const workbook = loadWorkbook(source.path);
  const postsSheet = workbook.Sheets["All posts"];
  const metricsSheet = workbook.Sheets["Metrics"];

  const rawPosts = utils.sheet_to_json(postsSheet, { range: 1, defval: null, raw: true });
  const rawDaily = utils.sheet_to_json(metricsSheet, { range: 1, defval: null, raw: true });

  const posts = rawPosts.map((row) => {
    const reactions = numberish(row["Likes"]);
    const comments = numberish(row["Comments"]);
    const shares = numberish(row["Reposts"]);

    return {
      kind: "post",
      brandId: workspace.brandId,
      channel: source.channel,
      sourceKind: source.kind,
      sourceFile: source.path,
      sourceId: String(row["Post link"] ?? row["Post title"] ?? ""),
      publishedAt: toIsoDateTime(row["Created date"], source.dateRangeHint),
      description: stringish(row["Post title"]),
      format: stringish(row["Content Type"] ?? row["Post type"] ?? "Post"),
      impressions: numberish(row["Impressions"]),
      reach: 0,
      clicks: numberish(row["Clicks"]),
      reactions,
      comments,
      shares,
      saves: 0,
      totalEngagement: reactions + comments + shares,
      engagementRate: numberish(row["Engagement rate"]),
      postLink: stringish(row["Post link"]),
    };
  });

  const daily = rawDaily.map((row) => ({
      kind: "daily",
    brandId: workspace.brandId,
    channel: source.channel,
    sourceKind: source.kind,
    sourceFile: source.path,
    date: toIsoDateTime(row["Date"], source.dateRangeHint).slice(0, 10),
    impressions: numberish(row["Impressions (total)"] ?? row["Impressions (organic)"]),
    reach: numberish(row["Unique impressions (organic)"]),
    clicks: numberish(row["Clicks (total)"] ?? row["Clicks (organic)"]),
    reactions: numberish(row["Reactions (total)"] ?? row["Reactions (organic)"]),
    comments: numberish(row["Comments (total)"] ?? row["Comments (organic)"]),
    shares: numberish(row["Reposts"] ?? row["Shares (total)"] ?? row["Shares (organic)"]),
    engagementRate: safeDivide(
      numberish(row["Clicks (total)"] ?? row["Clicks (organic)"]) +
        numberish(row["Reactions (total)"] ?? row["Reactions (organic)"]) +
        numberish(row["Comments (total)"] ?? row["Comments (organic)"]) +
        numberish(row["Shares (total)"] ?? row["Shares (organic)"]),
      numberish(row["Impressions (total)"] ?? row["Impressions (organic)"]),
    ),
  }));

  return [...posts, ...daily];
}

function parseFacebookWorkbook(source) {
  const workbook = loadWorkbook(source.path);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = utils.sheet_to_json(sheet, { defval: null, raw: true });

  return rows.map((row) => {
    const reactions = numberish(row["Reactions"]);
    const comments = numberish(row["Comments"]);
    const shares = numberish(row["Shares"]);

    return {
      kind: "post",
      brandId: workspace.brandId,
      channel: source.channel,
      sourceKind: source.kind,
      sourceFile: source.path,
      sourceId: stringish(row["Post ID"]),
      publishedAt: toIsoDateTime(row["Publish time"], source.dateRangeHint),
      description: stringish(row["Title"] ?? row["Description"]),
      format: stringish(row["Post type"] ?? "Post"),
      impressions: numberish(row["Views"]),
      reach: numberish(row["Reach"]),
      clicks: numberish(row["Total clicks"]),
      reactions,
      comments,
      shares,
      saves: 0,
      totalEngagement: numberish(row["Reactions, comments and shares"]) || reactions + comments + shares,
      engagementRate: safeDivide(
        numberish(row["Reactions, comments and shares"]) || reactions + comments + shares,
        numberish(row["Views"]),
      ),
      postLink: stringish(row["Permalink"]),
    };
  });
}

function parseInstagramWorkbook(source) {
  const workbook = loadWorkbook(source.path);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = utils.sheet_to_json(sheet, { defval: null, raw: true });

  return rows.map((row) => {
    const reactions = numberish(row["Likes"]);
    const comments = numberish(row["Comments"]);
    const shares = numberish(row["Shares"]);
    const saves = numberish(row["Saves"]);

    return {
      kind: "post",
      brandId: workspace.brandId,
      channel: source.channel,
      sourceKind: source.kind,
      sourceFile: source.path,
      sourceId: stringish(row["Post ID"]),
      publishedAt: toIsoDateTime(row["Publish time"], source.dateRangeHint),
      description: stringish(row["Description"]),
      format: stringish(row["Post type"] ?? "Post"),
      impressions: numberish(row["Views"]),
      reach: numberish(row["Reach"]),
      clicks: 0,
      reactions,
      comments,
      shares,
      saves,
      totalEngagement: reactions + comments + shares + saves,
      engagementRate: safeDivide(reactions + comments + shares + saves, numberish(row["Views"])),
      postLink: stringish(row["Permalink"]),
    };
  });
}

function parseDemographicWorkbook(source) {
  const workbook = loadWorkbook(source.path);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = utils.sheet_to_json(sheet, { defval: null, raw: true });
  const dateRange = source.dateRangeHint
    ? { from: source.dateRangeHint.from, to: source.dateRangeHint.to }
    : { from: null, to: null };

  return rows
    .map((row, index) => buildDemographicRow(row, index, source, dateRange))
    .filter(Boolean);
}

function buildDemographicRow(row, index, source, dateRange) {
  const lookup = buildLookup(row);
  const dimension = resolveDemographicDimension(lookup);

  if (!dimension) {
    return null;
  }

  const impressions = optionalNumberish(firstValue(lookup, ["impressions", "views"]));
  const reach = optionalNumberish(firstValue(lookup, ["reach", "audience reach", "unique users"]));
  const engagements = optionalNumberish(firstValue(lookup, ["engagements", "engaged users", "interactions"]));
  const clicks = optionalNumberish(firstValue(lookup, ["clicks", "link clicks"]));
  const conversions = optionalNumberish(firstValue(lookup, ["conversions", "results", "leads"]));

  return {
    kind: "demographic",
    brandId: workspace.brandId,
    sourceFile: source.path,
    sourceKind: source.kind,
    sourceRowId: `${source.kind}-${index + 1}`,
    channel: stringish(firstValue(lookup, ["channel", "platform"]) ?? source.channel ?? "unknown"),
    campaign: stringish(firstValue(lookup, ["campaign", "campaign name"]) ?? "") || null,
    dateRange,
    dimensionType: dimension.dimensionType,
    segmentLabel: dimension.segmentLabel,
    metrics: {
      impressions,
      reach,
      engagements,
      clicks,
      conversions,
    },
    engagementRate: safeNullableDivide(engagements, impressions ?? reach),
    confidence: dimension.confidence,
    grain: {
      level: source.grain?.level ?? "channel_date_range",
      caveat:
        source.grain?.caveat ??
        "Source demographic export is preserved at its original audience grain and is not post-level evidence.",
      allowsCampaignJoin: Boolean(source.grain?.allowsCampaignJoin),
      allowsPostJoin: Boolean(source.grain?.allowsPostJoin),
    },
  };
}

function classifyPost(post, taxonomy) {
  const haystack = normalise(`${post.description} ${post.format}`);

  for (const rule of taxonomy) {
    if (rule.matchAny.some((pattern) => haystack.includes(normalise(pattern)))) {
      return rule.name;
    }
  }

  return "Unclassified";
}

function buildSummary(posts, linkedInDaily, workspaceConfig) {
  const byMonthChannel = new Map();
  const byPillarChannel = new Map();
  const byChannel = new Map();

  for (const post of posts) {
    const month = `${post.publishedAt.slice(0, 7)}-01`;
    const monthChannelKey = `${month}::${post.channel}`;
    const pillarChannelKey = `${post.channel}::${post.pillar}`;

    upsert(
      byMonthChannel,
      monthChannelKey,
      {
        month,
        channel: post.channel,
        posts: 0,
        impressions: 0,
        reach: 0,
        totalEngagement: 0,
      },
      (entry) => {
        entry.posts += 1;
        entry.impressions += post.impressions;
        entry.reach += post.reach;
        entry.totalEngagement += post.totalEngagement;
      },
    );

    upsert(
      byPillarChannel,
      pillarChannelKey,
      {
        channel: post.channel,
        pillar: post.pillar,
        posts: 0,
        impressions: 0,
        totalEngagement: 0,
      },
      (entry) => {
        entry.posts += 1;
        entry.impressions += post.impressions;
        entry.totalEngagement += post.totalEngagement;
      },
    );

    upsert(
      byChannel,
      post.channel,
      {
        channel: post.channel,
        posts: 0,
        impressions: 0,
        totalEngagement: 0,
      },
      (entry) => {
        entry.posts += 1;
        entry.impressions += post.impressions;
        entry.totalEngagement += post.totalEngagement;
      },
    );
  }

  const sortedPosts = [...posts].sort((left, right) => right.totalEngagement - left.totalEngagement);
  const dateValues = posts.map((post) => post.publishedAt).sort();
  const dateRange = {
    from: dateValues[0] ?? null,
    to: dateValues.at(-1) ?? null,
  };

  const pillarMix = [...byPillarChannel.values()]
    .sort((left, right) => left.channel.localeCompare(right.channel) || right.posts - left.posts)
    .map((entry) => {
      const channelTotal = byChannel.get(entry.channel)?.posts ?? 0;

      return {
        ...entry,
        pct: safeDivide(entry.posts, channelTotal),
        avgEngagementPerPost: safeDivide(entry.totalEngagement, entry.posts),
      };
    });

  const monthChannelSummary = [...byMonthChannel.values()]
    .sort((left, right) => left.month.localeCompare(right.month) || left.channel.localeCompare(right.channel))
    .map((entry) => ({
      ...entry,
      avgEngagementPerPost: safeDivide(entry.totalEngagement, entry.posts),
    }));

  return {
    brandId: workspaceConfig.brandId,
    displayName: workspaceConfig.displayName,
    generatedAt: new Date().toISOString(),
    dateRange,
    posts: {
      total: posts.length,
      byChannel: [...byChannel.values()].sort((left, right) => left.channel.localeCompare(right.channel)),
    },
    topPosts: sortedPosts.slice(0, 10).map((post) => ({
      channel: post.channel,
      pillar: post.pillar,
      publishedAt: post.publishedAt,
      format: post.format,
      totalEngagement: post.totalEngagement,
      impressions: post.impressions,
      engagementRate: post.engagementRate,
      snippet: post.description.slice(0, 180),
      postLink: post.postLink,
    })),
    monthlyByChannel: monthChannelSummary,
    pillarMix,
    linkedInDaily,
    taxonomyCoverage: {
      classified: posts.filter((post) => post.pillar !== "Unclassified").length,
      unclassified: posts.filter((post) => post.pillar === "Unclassified").length,
    },
  };
}

function buildDemographicFixture(posts, workspaceConfig) {
  const byChannel = new Map();

  for (const post of posts) {
    upsert(
      byChannel,
      post.channel,
      {
        channel: post.channel,
        impressions: 0,
        reach: 0,
        totalEngagement: 0,
      },
      (entry) => {
        entry.impressions += post.impressions;
        entry.reach += post.reach;
        entry.totalEngagement += post.totalEngagement;
      },
    );
  }

  const dateValues = posts.map((post) => post.publishedAt).sort();
  const dateRange = {
    from: dateValues[0] ?? null,
    to: dateValues.at(-1) ?? null,
  };
  const rows = [...byChannel.values()].flatMap((channel, channelIndex) => {
    const sourceFile = "__generated_demographics_fixture__";
    const grain = {
      level: "channel_date_range",
      caveat:
        "Deterministic sample audience output because no demographic export is configured. Use for workbook plumbing only, not source-backed audience claims.",
      allowsCampaignJoin: false,
      allowsPostJoin: false,
    };
    const baseImpressions = channel.impressions || channel.reach || 1;
    const baseReach = channel.reach || Math.round(baseImpressions * 0.7);
    const baseEngagement = channel.totalEngagement;

    return [
      {
        kind: "demographic",
        brandId: workspaceConfig.brandId,
        sourceFile,
        sourceKind: "deterministic-demographics-fixture",
        sourceRowId: `fixture-${channel.channel}-age-gender`,
        channel: channel.channel,
        campaign: null,
        dateRange,
        dimensionType: "age_gender",
        segmentLabel: channelIndex % 2 === 0 ? "Women 25-34" : "Men 35-44",
        metrics: {
          impressions: Math.round(baseImpressions * 0.28),
          reach: Math.round(baseReach * 0.22),
          engagements: Math.round(baseEngagement * 0.34),
          clicks: null,
          conversions: null,
        },
        engagementRate: safeNullableDivide(Math.round(baseEngagement * 0.34), Math.round(baseImpressions * 0.28)),
        confidence: "fixture",
        grain,
      },
      {
        kind: "demographic",
        brandId: workspaceConfig.brandId,
        sourceFile,
        sourceKind: "deterministic-demographics-fixture",
        sourceRowId: `fixture-${channel.channel}-location`,
        channel: channel.channel,
        campaign: null,
        dateRange,
        dimensionType: "location",
        segmentLabel: channelIndex % 2 === 0 ? "London" : "South West",
        metrics: {
          impressions: Math.round(baseImpressions * 0.18),
          reach: Math.round(baseReach * 0.16),
          engagements: Math.round(baseEngagement * 0.18),
          clicks: null,
          conversions: null,
        },
        engagementRate: safeNullableDivide(Math.round(baseEngagement * 0.18), Math.round(baseImpressions * 0.18)),
        confidence: "fixture",
        grain,
      },
    ];
  });

  return {
    rows,
    warnings: [
      {
        code: "NO_DEMOGRAPHIC_EXPORT",
        severity: "warning",
        sourceFile: workspaceConfig.outputDir,
        message:
          "No demographic export source is configured, so demographics-summary.json contains deterministic fixture rows for local workbook plumbing.",
      },
    ],
  };
}

function buildDemographicsSummary({ brandId, displayName, rows, mappingWarnings, source }) {
  const pivots = buildDemographicPivots(rows);
  const caveats = [...new Set(rows.map((row) => row.grain.caveat))];

  return {
    brandId,
    displayName,
    generatedAt: new Date().toISOString(),
    source,
    rows,
    pivots,
    workbook: {
      sheets: [
        {
          name: "Demographics",
          rows: rows.length,
          grain: "source audience grain",
          caveat:
            "Audience rows are not merged into post rows unless the source explicitly provides post-level audience metrics.",
        },
        {
          name: "Demographic pivots",
          rows: pivots.bySegment.length + pivots.byChannel.length + pivots.byCampaign.length,
          grain: "aggregated audience pivots",
          caveat: "Pivot sums are segment totals and can overlap across dimensions.",
        },
      ],
    },
    decisionEvidence: buildDemographicDecisionEvidence(rows),
    mappingWarnings,
    caveats,
  };
}

function buildDemographicPivots(rows) {
  return {
    bySegment: buildDemographicPivot(rows, (row) => ({
      key: `${row.dimensionType}:${row.segmentLabel}`,
      label: row.segmentLabel,
      channel: null,
      campaign: null,
      dimensionType: row.dimensionType,
    })),
    byChannel: buildDemographicPivot(rows, (row) => ({
      key: row.channel,
      label: row.channel,
      channel: row.channel,
      campaign: null,
      dimensionType: "mixed",
    })),
    byCampaign: buildDemographicPivot(
      rows.filter((row) => row.campaign && row.grain.allowsCampaignJoin),
      (row) => ({
        key: `${row.channel}:${row.campaign}`,
        label: row.campaign,
        channel: row.channel,
        campaign: row.campaign,
        dimensionType: "mixed",
      }),
    ),
  };
}

function buildDemographicPivot(rows, keyForRow) {
  const grouped = new Map();

  for (const row of rows) {
    const key = keyForRow(row);
    const current = grouped.get(key.key) ?? {
      ...key,
      rows: 0,
      impressions: 0,
      reach: 0,
      engagements: 0,
      clicks: 0,
      conversions: 0,
      engagementRate: null,
      grainCaveat: row.grain.caveat,
    };

    current.rows += 1;
    current.impressions += row.metrics.impressions ?? 0;
    current.reach += row.metrics.reach ?? 0;
    current.engagements += row.metrics.engagements ?? 0;
    current.clicks += row.metrics.clicks ?? 0;
    current.conversions += row.metrics.conversions ?? 0;
    current.engagementRate = safeNullableDivide(current.engagements, current.impressions || current.reach);
    grouped.set(key.key, current);
  }

  return [...grouped.values()].sort(
    (left, right) => right.engagements - left.engagements || right.reach - left.reach || left.label.localeCompare(right.label),
  );
}

function buildDemographicDecisionEvidence(rows) {
  return rows
    .filter((row) => (row.metrics.reach ?? row.metrics.impressions ?? 0) > 0)
    .sort((left, right) => (right.engagementRate ?? 0) - (left.engagementRate ?? 0))
    .slice(0, 5)
    .map((row) => {
      const rate = row.engagementRate ?? 0;
      const signal = row.confidence === "fixture" ? "fixture" : rate >= 0.08 ? "over-index" : "watch";

      return {
        id: `demographic-${row.sourceRowId}`,
        segmentLabel: row.segmentLabel,
        channel: row.channel,
        campaign: row.campaign,
        signal,
        summary: `${row.segmentLabel} on ${row.channel} has ${(rate * 100).toFixed(1)}% engagement at ${row.grain.level} grain.`,
        supportingRows: [row.sourceRowId],
        sourceFiles: [row.sourceFile],
        confidence: row.confidence,
        grainCaveat: row.grain.caveat,
      };
    });
}

function toIsoDateTime(value, hint) {
  if (!value) {
    return "";
  }

  if (value instanceof Date) {
    return applyDateHint(dayjs(value), hint).toISOString();
  }

  if (typeof value === "number") {
    const excelEpoch = Date.UTC(1899, 11, 30);
    return applyDateHint(dayjs(new Date(excelEpoch + value * 86400000)), hint).toISOString();
  }

  const text = String(value).trim();
  const orderedFormats = hint?.preferDayFirst
    ? [
        "DD/MM/YYYY HH:mm",
        "DD/MM/YYYY",
        "MM/DD/YYYY HH:mm",
        "MM/DD/YYYY",
        "YYYY-MM-DD HH:mm:ss",
        "YYYY-MM-DD",
        "MM/DD/YYYY HH:mm:ss",
      ]
    : [
        "MM/DD/YYYY HH:mm",
        "MM/DD/YYYY",
        "DD/MM/YYYY HH:mm",
        "DD/MM/YYYY",
        "YYYY-MM-DD HH:mm:ss",
        "YYYY-MM-DD",
        "MM/DD/YYYY HH:mm:ss",
      ];

  const candidates = orderedFormats
    .map((format) => dayjs(text, format, true))
    .filter((candidate) => candidate.isValid())
    .map((candidate) => applyDateHint(candidate, hint));

  const validCandidate = candidates.find((candidate) => isWithinHint(candidate, hint)) ?? candidates[0];
  if (validCandidate) {
    return validCandidate.toISOString();
  }

  const parsed = dayjs(text);
  return parsed.isValid() ? applyDateHint(parsed, hint).toISOString() : text;
}

function numberish(value) {
  if (value === null || value === undefined || value === "") {
    return 0;
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  const text = String(value).replace(/,/g, "").trim();
  const asNumber = Number(text);
  return Number.isFinite(asNumber) ? asNumber : 0;
}

function optionalNumberish(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = numberish(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stringish(value) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function normalise(value) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function safeDivide(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : 0;
}

function safeNullableDivide(numerator, denominator) {
  return numerator !== null && numerator !== undefined && denominator ? numerator / denominator : null;
}

function upsert(map, key, fallback, mutate) {
  const entry = map.get(key) ?? fallback;
  mutate(entry);
  map.set(key, entry);
}

function buildLookup(row) {
  return new Map(Object.entries(row).map(([key, value]) => [key.toLowerCase().trim(), value]));
}

function firstValue(lookup, candidates) {
  for (const candidate of candidates) {
    const match = [...lookup.entries()].find(([key]) => key.includes(candidate.toLowerCase()));
    if (match && match[1] !== null && match[1] !== undefined && String(match[1]).trim() !== "") {
      return match[1];
    }
  }

  return null;
}

function resolveDemographicDimension(lookup) {
  const age = stringish(firstValue(lookup, ["age", "age band", "age range"]));
  const gender = stringish(firstValue(lookup, ["gender", "sex"]));
  const location = stringish(firstValue(lookup, ["location", "city", "region", "country"]));
  const segment = stringish(firstValue(lookup, ["audience segment", "segment", "seniority", "interest"]));

  if (age && gender) {
    return { dimensionType: "age_gender", segmentLabel: `${gender} ${age}`, confidence: "high" };
  }

  if (age) {
    return { dimensionType: "age", segmentLabel: age, confidence: "high" };
  }

  if (gender) {
    return { dimensionType: "gender", segmentLabel: gender, confidence: "high" };
  }

  if (location) {
    return { dimensionType: "location", segmentLabel: location, confidence: "medium" };
  }

  if (segment) {
    return { dimensionType: "audience_segment", segmentLabel: segment, confidence: "medium" };
  }

  return null;
}

function toCsv(rows) {
  const headers = [
    "brandId",
    "channel",
    "publishedAt",
    "pillar",
    "format",
    "impressions",
    "reach",
    "clicks",
    "reactions",
    "comments",
    "shares",
    "saves",
    "totalEngagement",
    "engagementRate",
    "postLink",
    "description",
  ];

  const lines = [
    headers.join(","),
    ...rows.map((row) =>
      headers
        .map((header) => escapeCsv(row[header] ?? ""))
        .join(","),
    ),
  ];

  return `${lines.join("\n")}\n`;
}

function toDemographicsCsv(rows) {
  const headers = [
    "brandId",
    "channel",
    "campaign",
    "dimensionType",
    "segmentLabel",
    "dateRangeFrom",
    "dateRangeTo",
    "impressions",
    "reach",
    "engagements",
    "clicks",
    "conversions",
    "engagementRate",
    "confidence",
    "grainLevel",
    "grainCaveat",
    "sourceFile",
  ];

  const lines = [
    headers.join(","),
    ...rows.map((row) =>
      [
        row.brandId,
        row.channel,
        row.campaign ?? "",
        row.dimensionType,
        row.segmentLabel,
        row.dateRange.from ?? "",
        row.dateRange.to ?? "",
        row.metrics.impressions ?? "",
        row.metrics.reach ?? "",
        row.metrics.engagements ?? "",
        row.metrics.clicks ?? "",
        row.metrics.conversions ?? "",
        row.engagementRate ?? "",
        row.confidence,
        row.grain.level,
        row.grain.caveat,
        row.sourceFile,
      ]
        .map((value) => escapeCsv(value))
        .join(","),
    ),
  ];

  return `${lines.join("\n")}\n`;
}

function escapeCsv(value) {
  const text = String(value ?? "");
  if (/[",\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }

  return text;
}

function loadWorkbook(filePath) {
  const buffer = readFileSync(filePath);
  return xlsx.read(buffer, { type: "buffer", dense: false, raw: true, cellDates: true });
}

function applyDateHint(candidate, hint) {
  if (!candidate.isValid() || !hint) {
    return candidate;
  }

  if (isWithinHint(candidate, hint)) {
    return candidate;
  }

  const month = candidate.month() + 1;
  const day = candidate.date();

  if (!hint.preferDayFirst || month > 12 || day > 12) {
    return candidate;
  }

  const swapped = dayjs(new Date(candidate.year(), day - 1, month, candidate.hour(), candidate.minute(), candidate.second(), candidate.millisecond()));
  return isWithinHint(swapped, hint) ? swapped : candidate;
}

function isWithinHint(candidate, hint) {
  if (!hint || !candidate.isValid()) {
    return true;
  }

  const from = dayjs(hint.from).startOf("day");
  const to = dayjs(hint.to).endOf("day");
  return !candidate.isBefore(from) && !candidate.isAfter(to);
}
