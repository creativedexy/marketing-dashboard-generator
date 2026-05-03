export const appNavigation = [
  { key: 'overview', label: 'Overview', icon: '01' },
  { key: 'analytics', label: 'Analytics', icon: '02' },
  { key: 'sheets', label: 'Sheets', icon: '03' },
  { key: 'outputs', label: 'Outputs', icon: '04' },
  { key: 'analyst', label: 'Analyst', icon: '05' },
  { key: 'workspaces', label: 'Workspaces', icon: '06' },
  { key: 'settings', label: 'Settings', icon: '07' },
] as const;

export const localBrands = [
  {
    label: 'Example workspace',
    status: 'Ready for local data',
  },
  {
    label: 'Template workspace',
    status: 'Ready for onboarding',
  },
  {
    label: 'Desktop outputs',
    status: 'Stored locally',
  },
] as const;

export const startupChecklist = [
  {
    label: 'Daily launch',
    command: '.\\Launch-MarketingDashboard.ps1',
    note: 'Refreshes local workspaces and starts the desktop app in one step.',
  },
  {
    label: 'Terminal fallback',
    command: 'npm.cmd run desktop:start',
    note: 'Runs the same refresh-then-open flow when you prefer terminal startup.',
  },
  {
    label: 'New brand',
    command: '.\\New-BrandWorkspace.ps1 <brand-id> "<Display Name>"',
    note: 'Use onboarding only when a fresh brand or project arrives.',
  },
] as const;

export const onboardingSteps = [
  'Create a workspace only when a new brand or project starts.',
  'Point it at the local LinkedIn, Facebook, and Instagram exports on your desktop.',
  'Define the brand taxonomy once, then reuse the same dashboard and analyst flow.',
] as const;

export const workspacePrinciples = [
  {
    title: 'Desktop local',
    detail: 'Raw exports stay on your machine and the dashboard works from local workspace outputs.',
  },
  {
    title: 'Easy startup',
    detail: 'Normal use should feel like opening an app, not remembering a dev checklist.',
  },
  {
    title: 'Reusable onboarding',
    detail: 'Each new brand gets one lightweight workspace, not a whole new build process.',
  },
] as const;

export const analystPrompts = [
  'What should I do next?',
  'Summarise the key risk in this snapshot',
  'Why is LinkedIn outperforming on engagement?',
  'How should I use this setup for a new brand?',
] as const;
