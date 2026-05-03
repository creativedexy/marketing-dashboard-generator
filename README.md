# Marketing Dashboard Generator

Local-first marketing analytics dashboard for turning social export files into a browser dashboard, post evidence, and an analyst-style investigation shell.

The project is moving toward an open-source browser app while keeping the desktop-local workflow that made it useful in the first place.

## What is included

- Vite + React + TypeScript app shell
- Simple one-page landing screen for first-time/open-source visitors
- Browser CSV upload flow for creating local workspaces
- Deterministic normaliser under `src/normaliser/`
- Dashboard, analytics, sheets, outputs, analyst, workspaces, and settings views
- Local API key configuration surface in Settings
- Brand workspace generator scripts for desktop-local operation
- Vitest + Testing Library coverage

## Quick start

```powershell
npm.cmd install
npm.cmd run dev
```

Open the local URL printed by Vite, usually:

```text
http://127.0.0.1:5173/
```

The landing page has shortcuts to open the dashboard, import CSVs, or configure API keys.

## Local desktop startup

```powershell
npm.cmd install
.\dashboard.cmd
```

The launcher is meant to be the easiest daily entry point:

- installs dependencies on first run
- refreshes existing brand workspaces
- starts the local app

You can also run:

```powershell
.\Launch-MarketingDashboard.ps1
```

## Browser CSV workflow

1. Open the app.
2. Choose `Import CSVs` from the landing page or open `Workspaces`.
3. Name the workspace.
4. Upload one or more CSV exports.
5. Review the generated workspace in the existing dashboard-with-chat shell.

Browser-created workspaces are saved in local storage and stay on the same machine/browser profile.

## API keys

Open `Settings` and use `API key configuration`.

Keys are saved only in browser `localStorage`. They are not committed, written to `.env`, or sent anywhere by the current deterministic analyst panel.

For future server-side provider adapters, copy `.env.example` to `.env.local` and add real values there. Do not commit `.env.local`.

## New brand onboarding

Only onboard when a new brand or project arrives:

```powershell
.\New-BrandWorkspace.ps1 acme "Acme Insurance"
```

That creates a new workspace config for the brand. After that, update the raw file paths and taxonomy once, then reuse the same local flow.

## Open-source hygiene

The repo ignores local/generated data by default:

- `.env*` secret files
- `outputs/`
- `reference_artifacts/`
- real `brand-workspaces/*` folders except `_template`
- `tmp/`
- `smoke-screenshots/`

Keep public fixtures anonymized and small.

## Verification

Before committing or opening a PR:

```powershell
npm.cmd run build
npm.cmd run test
```

## License

MIT
