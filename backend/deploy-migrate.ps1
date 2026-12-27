param(
  [switch]$StatusOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if (-not (Test-Path ".env")) {
  throw "Missing backend/.env. Set DATABASE_URL and other backend environment variables first."
}

if ($StatusOnly) {
  npx prisma migrate status
  exit $LASTEXITCODE
}

npx prisma migrate deploy
if ($LASTEXITCODE -ne 0) {
  throw "Prisma migration deploy failed."
}

npx prisma generate
if ($LASTEXITCODE -ne 0) {
  throw "Prisma client generation failed."
}

Write-Host "Database migrations applied and Prisma client generated."
