# Contributing

Thanks for helping improve Marketing Dashboard Generator.

## Local setup

```powershell
npm.cmd install
npm.cmd run dev
```

For the desktop-local workflow:

```powershell
.\dashboard.cmd
```

## Before opening a PR

Run the standard checks:

```powershell
npm.cmd run build
npm.cmd run test
```

## Data and secrets

- Do not commit API keys, `.env.local`, raw client exports, generated `outputs/`, or files from `reference_artifacts/`.
- Keep sample data anonymized and small enough for review.
- Browser API key settings are local-only and saved in `localStorage`.
- If you add a real provider integration, keep it optional and document which data leaves the local machine.

## Product direction

- Keep the app local-first and browser/desktop-friendly.
- Preserve the dashboard-with-chat shell.
- Prefer simple, direct local operation over heavy platform abstractions.
