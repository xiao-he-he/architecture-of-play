param()

$ErrorActionPreference = 'Stop'
$taskProxy = $env:HTTPS_PROXY
if (-not $taskProxy) { $taskProxy = git config --get http.proxy }
if ($taskProxy) {
    $env:HTTPS_PROXY = $taskProxy
    $env:HTTP_PROXY = $taskProxy
    $PSDefaultParameterValues = $PSDefaultParameterValues.Clone()
    $PSDefaultParameterValues['Invoke-RestMethod:Proxy'] = $taskProxy
}
$taskRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $taskRoot
try {
    & npx.cmd wrangler whoami
    if ($LASTEXITCODE -ne 0) { throw 'Cloudflare login is required. Run: npx wrangler login --scopes account:read user:read workers:write workers_scripts:write d1:write' }
    & npm.cmd run notes:anchors
    if ($LASTEXITCODE -ne 0) { throw 'Could not build book anchors.' }
    $taskName = 'architecture-of-play-notes'
    $taskDatabases = (& npx.cmd wrangler d1 list --json | Out-String) | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0) { throw 'Could not list D1 databases.' }
    $taskDatabase = $taskDatabases | Where-Object { $_.name -eq $taskName } | Select-Object -First 1
    if (-not $taskDatabase) {
        & npx.cmd wrangler d1 create $taskName
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the reading notes database.' }
        $taskDatabases = (& npx.cmd wrangler d1 list --json | Out-String) | ConvertFrom-Json
        $taskDatabase = $taskDatabases | Where-Object { $_.name -eq $taskName } | Select-Object -First 1
    }
    if (-not $taskDatabase.uuid) { throw 'Could not resolve the reading notes database ID.' }
    $taskConfigPath = Join-Path $taskRoot 'worker/wrangler.jsonc'
    $taskConfig = Get-Content -Raw -LiteralPath $taskConfigPath | ConvertFrom-Json
    $taskConfig.d1_databases[0].database_id = $taskDatabase.uuid
    $taskConfigJson = ($taskConfig | ConvertTo-Json -Depth 10).Replace("`r`n", "`n") + "`n"
    [IO.File]::WriteAllText($taskConfigPath, $taskConfigJson, [Text.UTF8Encoding]::new($false))
    & npx.cmd wrangler d1 migrations apply $taskName --config worker/wrangler.jsonc --remote
    if ($LASTEXITCODE -ne 0) { throw 'Database migration failed.' }
    & npm.cmd run notes:check
    if ($LASTEXITCODE -ne 0) { throw 'Worker type checks failed.' }
    $taskDeployOutput = (& npx.cmd wrangler deploy --config worker/wrangler.jsonc | Out-String)
    Write-Output $taskDeployOutput
    if ($LASTEXITCODE -ne 0) { throw 'Worker deployment failed.' }
    $taskApiMatch = [regex]::Match($taskDeployOutput, 'https://[a-z0-9.-]+\.workers\.dev')
    if (-not $taskApiMatch.Success) { throw 'Could not resolve the deployed API address.' }
    $taskApi = $taskApiMatch.Value
    $taskHealth = Invoke-RestMethod "$taskApi/v1/health"
    if (-not $taskHealth.ok) { throw 'The deployed API health check failed.' }
    & (Join-Path $PSScriptRoot 'github.ps1') -Action notes -NotesApi $taskApi
    if (-not $?) { throw 'Could not configure GitHub Pages API address.' }
    [IO.File]::WriteAllText((Join-Path $taskRoot '.env.production.local'), "VITE_NOTES_API_URL=$taskApi`n", [Text.UTF8Encoding]::new($false))
    Write-Output "Notes API is deployed and GitHub Pages is configured: $taskApi"
    Write-Output 'Push the verified changes to main to publish the connected frontend.'
} finally { Pop-Location }
