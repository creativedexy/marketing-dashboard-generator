$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

if (-not (Test-Path (Join-Path $projectRoot "node_modules"))) {
  Write-Host "Installing dependencies for first run..."
  npm.cmd install
}

Write-Host "Refreshing local brand workspaces..."
npm.cmd run workspace:all

Write-Host "Starting local dashboard..."
npm.cmd run dev
