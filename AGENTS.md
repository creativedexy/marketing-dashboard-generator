# Marketing Dashboard Generator Agent Workflow

## Project Direction

- Keep the app local-first and desktop-first.
- Prefer real generated workspace files over mock or placeholder data.
- Preserve the dashboard-with-chat shell unless a phase explicitly calls for shell changes.
- Prefer direct, easy local operation over elegant abstraction when those trade off.
- Do not drift into packaging, Electron, or cloud product work unless explicitly requested.

## Phase Completion Standard

Each completed phase should leave the repo with:

- working code, not just notes
- focused verification where practical
- a short statement of what is now tangible to test

## Verification Standard

For app phases that touch shipped behavior, run:

- `npm.cmd run build`
- `npm.cmd run test`

If either cannot run, record the blocker clearly in the final update.
