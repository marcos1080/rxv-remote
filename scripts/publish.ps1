#Requires -Version 7
<#
.SYNOPSIS
    Build the rxv-remote image and push it to the local registry.

.DESCRIPTION
    Runs both test suites, builds a single linux/amd64 image stamped with the
    version and git revision, smoke tests it, then pushes :<version> and :latest.

    Log in once before the first push:
        docker login docker-registry.beth.lan

.EXAMPLE
    pwsh -File scripts/publish.ps1
    pwsh -File scripts/publish.ps1 -Version 0.2.0
    pwsh -File scripts/publish.ps1 -WhatIfOnly     # build and verify, do not push
#>
[CmdletBinding()]
param(
    [string] $Registry = 'docker-registry.beth.lan',
    [string] $Image = 'rxv-remote',
    [string] $Version,
    [string] $SourceUrl = 'https://github.com/marcos1080/rxv-remote',
    [switch] $SkipTests,
    [switch] $NoLatest,
    [switch] $WhatIfOnly,
    # Arcane webhook that redeploys the project on beth. Defaults to the
    # RXV_DEPLOY_WEBHOOK environment variable so the token stays out of the
    # repo. Without one, beth picks the release up on its next poll instead.
    [string] $DeployWebhook = $env:RXV_DEPLOY_WEBHOOK,
    [switch] $NoDeploy
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot

function Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Warn($msg) { Write-Host "    warning: $msg" -ForegroundColor Yellow }
function Die($msg) { Write-Host "    error: $msg" -ForegroundColor Red; exit 1 }

if (-not $Version) {
    $Version = (Get-Content (Join-Path $repo 'VERSION') -Raw).Trim()
}
$repoTag = "$Registry/$Image"
$revision = (git -C $repo rev-parse --short HEAD 2>$null)
if (-not $revision) { $revision = 'unknown' }
$created = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')

Step "rxv-remote $Version (rev $revision) -> $repoTag"

# --- preflight -------------------------------------------------------------
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Die 'docker is not on PATH.' }
docker info --format '{{.ServerVersion}}' > $null 2>&1
if ($LASTEXITCODE -ne 0) { Die 'the Docker daemon is not reachable. Is Docker Desktop running?' }

if (git -C $repo status --porcelain) {
    Warn "the working tree has uncommitted changes, so revision $revision does not describe this image exactly."
}

git -C $repo rev-parse -q --verify "refs/tags/v$Version" > $null 2>&1
if ($LASTEXITCODE -eq 0) {
    $tagged = git -C $repo rev-parse --short "v$Version^{commit}"
    if ($tagged -ne $revision) {
        Warn "tag v$Version points at $tagged but HEAD is $revision."
    }
}
else {
    Warn "no git tag v$Version exists. Consider: git tag -a v$Version -m 'rxv-remote $Version'"
}

# Probe the registry. Ignoring the cert is fine for a reachability check, but
# the Docker daemon has to trust it separately or the push will fail.
Step "checking $Registry"
try {
    $probe = Invoke-WebRequest -Uri "https://$Registry/v2/" -SkipCertificateCheck -SkipHttpErrorCheck -TimeoutSec 10
    switch ($probe.StatusCode) {
        200 { Write-Host '    registry reachable (open, no auth required)' }
        401 { Write-Host '    registry reachable (auth required)' }
        default { Warn "registry answered HTTP $($probe.StatusCode) on /v2/." }
    }
}
catch {
    Die "cannot reach https://$Registry/v2/ -- $($_.Exception.Message)`n    Check DNS and that the registry is up."
}

# --- tests -----------------------------------------------------------------
if ($SkipTests) {
    Warn 'skipping tests at your request.'
}
else {
    Step 'backend tests'
    docker run --rm --platform linux/amd64 -v "${repo}/backend:/src:ro" -w /src python:3.12-slim `
        sh -c 'pip install -q --no-cache-dir --root-user-action=ignore -r requirements.txt pytest httpx && python -m pytest -q'
    if ($LASTEXITCODE -ne 0) { Die 'backend tests failed.' }

    Step 'frontend tests'
    docker run --rm --platform linux/amd64 -v "${repo}/frontend:/w:ro" node:22-alpine `
        sh -c 'cp -r /w /build && cd /build && rm -rf node_modules && npm ci --no-audit --no-fund >/dev/null && npm test'
    if ($LASTEXITCODE -ne 0) { Die 'frontend tests failed.' }
}

# --- build -----------------------------------------------------------------
Step "building ${repoTag}:${Version}"
$tags = @('--tag', "${repoTag}:${Version}")
if (-not $NoLatest) { $tags += @('--tag', "${repoTag}:latest") }

docker build @tags `
    --platform linux/amd64 `
    --build-arg "VERSION=$Version" `
    --build-arg "REVISION=$revision" `
    --build-arg "CREATED=$created" `
    --build-arg "SOURCE_URL=$SourceUrl" `
    $repo
if ($LASTEXITCODE -ne 0) { Die 'build failed.' }

# --- smoke test ------------------------------------------------------------
Step 'smoke testing the image'
$cid = (docker run -d -P "${repoTag}:${Version}").Trim()
try {
    $port = (docker port $cid 8000/tcp) -replace '.*:', ''
    $health = $null
    foreach ($attempt in 1..20) {
        Start-Sleep -Milliseconds 500
        try {
            $r = Invoke-RestMethod "http://127.0.0.1:$port/api/health" -TimeoutSec 2
            if ($r.ok) { $health = $r; break }
        }
        catch { }
    }
    if (-not $health) { docker logs $cid; Die 'the container did not become healthy.' }
    Write-Host "    /api/health: ok, version $($health.version), dry_run $($health.dry_run)"
    if ($health.version -ne $Version) { Warn "image reports version '$($health.version)', expected '$Version'." }

    $ui = Invoke-WebRequest "http://127.0.0.1:$port/" -TimeoutSec 5
    if ($ui.StatusCode -ne 200) { Die "the UI returned HTTP $($ui.StatusCode)." }
    Write-Host '    UI served on the same port: ok'
}
finally {
    docker rm -f $cid > $null 2>&1
}

if ($WhatIfOnly) {
    Step 'built and verified; not pushing (-WhatIfOnly).'
    exit 0
}

# --- push ------------------------------------------------------------------
Step "pushing to $Registry"
$pushTags = @($Version)
if (-not $NoLatest) { $pushTags += 'latest' }

foreach ($t in $pushTags) {
    docker push "${repoTag}:${t}"
    if ($LASTEXITCODE -ne 0) {
        Die @"
push of ${repoTag}:${t} failed.
      'unauthorized' / 'no basic auth credentials' -> run: docker login $Registry
      'x509: certificate signed by unknown authority' -> the Docker daemon does not
      trust the registry's self-signed cert. See 'Publishing' in README.md.
"@
    }
}

$digest = (docker image inspect "${repoTag}:${Version}" --format '{{index .RepoDigests 0}}' 2>$null)
Step 'published'
Write-Host "    ${repoTag}:${Version}"
if (-not $NoLatest) { Write-Host "    ${repoTag}:latest" }
if ($digest) { Write-Host "    $digest" }

# --- deploy ----------------------------------------------------------------
if ($NoDeploy) {
    Step 'not triggering a deploy (-NoDeploy). beth will pick this up on its next poll.'
}
elseif (-not $DeployWebhook) {
    Step 'no deploy webhook configured; beth will pick this up on its next poll.'
    Write-Host '    To deploy immediately, set RXV_DEPLOY_WEBHOOK to the Arcane'
    Write-Host '    project-redeploy webhook URL. See deploy/README.md.'
}
else {
    Step 'triggering the Arcane redeploy'
    try {
        # Arcane answers 202 and runs the deploy in the background; the outcome
        # lands in its Event Log, not in this response.
        $resp = Invoke-WebRequest -Uri $DeployWebhook -Method Post -SkipCertificateCheck `
            -SkipHttpErrorCheck -TimeoutSec 20
        switch ($resp.StatusCode) {
            202 { Write-Host '    accepted (202); Arcane is redeploying in the background.' }
            200 { Write-Host '    accepted (200); Arcane is redeploying in the background.' }
            403 { Warn 'the webhook is disabled in Arcane (403). Re-enable it under System -> Webhooks.' }
            404 { Warn 'Arcane does not recognise that webhook token (404). Has it been rotated?' }
            default { Warn "Arcane answered HTTP $($resp.StatusCode): $($resp.Content)" }
        }
    }
    catch {
        Warn "could not reach the deploy webhook -- $($_.Exception.Message)"
        Warn 'the image is published; beth will pick it up on its next poll.'
    }
    Write-Host '    Check the result in Arcane under System -> Event Log.'
}

Write-Host ''
Write-Host 'To deploy or pin a host by hand:' -ForegroundColor Green
Write-Host "    TAG=$Version docker compose pull"
Write-Host "    TAG=$Version docker compose up -d"
