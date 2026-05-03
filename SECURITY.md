# Security Policy

## Secrets

Do not commit real API keys, workspace exports, generated client reports, or screenshots containing private client data.

The Settings page stores provider keys in browser `localStorage` for local experimentation. That is convenient for a local browser app, but it is not a production secret vault. Hosted forks should use server-side environment variables or the hosting provider's secret manager.

## Reporting a vulnerability

Open a GitHub issue with a clear description of the risk and reproduction steps. If the report includes private data or a live key, rotate the key first and remove the secret from the report.

## Data boundary

The current analyst panel is deterministic and file-backed. Saving provider keys does not send workspace data to an external model by itself.
