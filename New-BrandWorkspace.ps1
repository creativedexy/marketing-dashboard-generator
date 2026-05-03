param(
  [Parameter(Mandatory = $true)]
  [string]$BrandId,

  [Parameter(Mandatory = $true)]
  [string]$DisplayName
)

$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

if (-not (Test-Path (Join-Path $projectRoot "node_modules"))) {
  Write-Host "Installing dependencies for first run..."
  npm.cmd install
}

npm.cmd run brand:new -- $BrandId "$DisplayName"
