# Brand Workspaces

This project now supports the idea of a local brand workspace:

1. Raw platform exports live on your machine.
2. A workspace config points at those files.
3. The generator builds a unified post warehouse and summary outputs.
4. The dashboard and analyst layers can read those outputs instead of raw files.

## Template example

Start from the template files in `brand-workspaces/_template/`, then create a real local workspace with:

Run:

```powershell
.\New-BrandWorkspace.ps1 acme "Acme Insurance"
```

Once the new workspace points at local source files, generate outputs with:

```powershell
npm.cmd run workspace:generate -- ./brand-workspaces/acme/workspace.json
```

Outputs are written to:

`outputs/acme/latest-posts.json`

`outputs/acme/latest-posts.csv`

`outputs/acme/latest-summary.json`

## Why this matters

This separates reusable product logic from brand-specific setup:

- reusable: channel parsers, summaries, dashboard UI, analyst prompts
- brand-specific: source file locations, taxonomy/pillars, campaign and label sidecar rules, future goals and benchmarks

## Campaign and label dimensions

Each workspace can optionally include:

`brand-workspaces/<brand>/content-dimensions.json`

The app uses this sidecar as an editable local rulebook for campaign and label discovery. Explicit `campaign` and `labels` fields in `latest-posts.json` still win first. Workspace sidecar rules come next. App default rules are only a fallback bridge for older outputs or empty sidecars. Posts that match nothing stay visible as unassigned or unlabelled.

New workspaces start with an empty sidecar:

```json
{
  "version": 1,
  "campaigns": [],
  "labels": []
}
```

Add rules with a display name and simple keyword matches:

```json
{
  "name": "Spring Appeal",
  "matchAny": ["spring appeal", "#springappeal"],
  "role": "Workspace campaign rule for the seasonal appeal."
}
```

## Daily local usage

For normal desktop use, the easiest path is:

```powershell
.\Launch-MarketingDashboard.ps1
```

That keeps startup focused on using the app, not remembering a sequence of developer commands.

## How to onboard a new brand

1. Run `.\New-BrandWorkspace.ps1 <brand-id> "<Display Name>"`.
2. Update the new workspace's source file paths.
3. Replace taxonomy rules with that brand's content pillars.
4. Add optional campaign and label rules to `content-dimensions.json`.
5. Run `npm.cmd run workspace:generate -- ./brand-workspaces/<brand>/workspace.json`

The dashboard shell now reads these generated workspace outputs directly and switches between locally discovered brands at startup.
