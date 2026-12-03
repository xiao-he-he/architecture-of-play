param(
    [ValidateSet('prepare', 'pages', 'status', 'notes')]
    [string]$Action = 'status',
    [string]$Repository = 'architecture-of-play',
    [string]$NotesApi = ''
)

$ErrorActionPreference = 'Stop'
$taskProxy = $env:HTTPS_PROXY
if (-not $taskProxy) { $taskProxy = git config --get http.proxy }
if ($taskProxy) {
    $PSDefaultParameterValues = $PSDefaultParameterValues.Clone()
    $PSDefaultParameterValues['Invoke-RestMethod:Proxy'] = $taskProxy
}
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'
$taskCredentialLines = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$taskCredential = @{}
foreach ($taskLine in $taskCredentialLines) {
    if ($taskLine -match '^([^=]+)=(.*)$') {
        $taskCredential[$matches[1]] = $matches[2]
    }
}
$taskToken = $env:GH_TOKEN
if (-not $taskToken) { $taskToken = $env:GITHUB_TOKEN }
if (-not $taskToken) { $taskToken = $taskCredential['password'] }
if (-not $taskToken) { throw 'No authenticated GitHub credential was found.' }
$taskHeaders = @{
    Authorization = "Bearer $taskToken"
    Accept = 'application/vnd.github+json'
    'User-Agent' = 'Architecture-of-Play'
    'X-GitHub-Api-Version' = '2022-11-28'
}
$taskAccount = Invoke-RestMethod -Uri 'https://api.github.com/user' -Headers $taskHeaders
$taskOwner = $taskAccount.login
$taskEndpoint = "https://api.github.com/repos/$taskOwner/$Repository"

if ($Action -eq 'prepare') {
    $taskRepo = $null
    try { $taskRepo = Invoke-RestMethod -Uri $taskEndpoint -Headers $taskHeaders }
    catch { if ([int]$_.Exception.Response.StatusCode -ne 404) { throw } }
    if ($taskRepo) {
        if ($taskRepo.size -gt 0) { throw 'The repository already has content. Refusing to overwrite an existing project.' }
    } else {
        $taskPayload = @{
            name = $Repository
            description = 'An editorial reading room for An Architectural Approach to Level Design, with full-text search, source illustrations, bookmarks and reading progress.'
            private = $false
            auto_init = $false
            has_issues = $true
            has_wiki = $false
            has_projects = $false
        } | ConvertTo-Json
        $taskRepo = Invoke-RestMethod -Method Post -Uri 'https://api.github.com/user/repos' -Headers $taskHeaders -Body $taskPayload -ContentType 'application/json'
    }
    $taskRepo | Select-Object full_name, html_url, clone_url
}

if ($Action -eq 'pages') {
    $taskPages = $null
    try { $taskPages = Invoke-RestMethod -Uri "$taskEndpoint/pages" -Headers $taskHeaders }
    catch { if ([int]$_.Exception.Response.StatusCode -ne 404) { throw } }
    if (-not $taskPages) {
        $taskPages = Invoke-RestMethod -Method Post -Uri "$taskEndpoint/pages" -Headers $taskHeaders -Body '{"build_type":"workflow"}' -ContentType 'application/json'
    } elseif ($taskPages.build_type -ne 'workflow') {
        Invoke-RestMethod -Method Put -Uri "$taskEndpoint/pages" -Headers $taskHeaders -Body '{"build_type":"workflow"}' -ContentType 'application/json' | Out-Null
    }
    $taskPages | Select-Object html_url, status, build_type
}

if ($Action -eq 'status') {
    $taskRuns = Invoke-RestMethod -Uri "$taskEndpoint/actions/runs?per_page=3" -Headers $taskHeaders
    $taskRuns.workflow_runs | Select-Object id, status, conclusion, html_url, created_at
    try {
        $taskPages = Invoke-RestMethod -Uri "$taskEndpoint/pages" -Headers $taskHeaders
        $taskPages | Select-Object html_url, status, build_type
    } catch { Write-Output 'Pages is not configured yet.' }
}

if ($Action -eq 'notes') {
    if ($NotesApi -notmatch '^https://[a-z0-9.-]+\.workers\.dev/?$') { throw 'A valid public Workers API address is required.' }
    $taskVariable = @{ name = 'NOTES_API_URL'; value = $NotesApi.TrimEnd('/') } | ConvertTo-Json
    $taskExists = $false
    try {
        Invoke-RestMethod -Uri "$taskEndpoint/actions/variables/NOTES_API_URL" -Headers $taskHeaders | Out-Null
        $taskExists = $true
    } catch { if ([int]$_.Exception.Response.StatusCode -ne 404) { throw } }
    if ($taskExists) {
        Invoke-RestMethod -Method Patch -Uri "$taskEndpoint/actions/variables/NOTES_API_URL" -Headers $taskHeaders -Body $taskVariable -ContentType 'application/json' | Out-Null
    } else {
        Invoke-RestMethod -Method Post -Uri "$taskEndpoint/actions/variables" -Headers $taskHeaders -Body $taskVariable -ContentType 'application/json' | Out-Null
    }
    Write-Output "Configured NOTES_API_URL for $taskOwner/$Repository."
}
