[CmdletBinding()]
param(
    [ValidateSet('amd64', 'arm64')]
    [string]$Architecture = 'amd64'
)

$ErrorActionPreference = 'Stop'
$projectDirectory = $PSScriptRoot
$moduleFile = Join-Path $projectDirectory 'go.mod'
$moduleText = Get-Content -LiteralPath $moduleFile -Raw
if ($moduleText -notmatch '(?m)^module\s+(\S+)\s*$') {
    throw 'The main go.mod has no module declaration.'
}
$moduleName = $Matches[1]
if ($moduleText -notmatch '(?m)^go\s+(\d+)\.(\d+)(?:\.\d+)?\s*$') {
    throw 'The main go.mod has no supported Go version declaration.'
}
$minimumVersion = [Version]("{0}.{1}" -f $Matches[1], $Matches[2])
$goCommand = Get-Command 'go' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if ($null -eq $goCommand) {
    throw "Go $minimumVersion or newer must already be installed and available in PATH. This script does not download Go."
}
$goExecutable = $goCommand.Source

# Process-only settings: no compiler/module downloads and no persistent changes.
$environmentNames = @('CGO_ENABLED', 'GOOS', 'GOARCH', 'GOTOOLCHAIN', 'GOPROXY', 'GOSUMDB', 'GOWORK')
$previousEnvironment = @{}
foreach ($name in $environmentNames) {
    $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}

Push-Location -LiteralPath $projectDirectory
try {
    $env:CGO_ENABLED = '0'
    $env:GOOS = 'windows'
    $env:GOARCH = $Architecture
    $env:GOTOOLCHAIN = 'local'
    $env:GOPROXY = 'off'
    $env:GOSUMDB = 'off'
    $env:GOWORK = 'off'

    $versionText = (& $goExecutable version 2>&1 | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $versionText -notmatch '^go version go(\d+)\.(\d+)(?:\.\d+)?\b') {
        throw "Unable to identify the installed Go compiler: $versionText"
    }
    $installedVersion = [Version]("{0}.{1}" -f $Matches[1], $Matches[2])
    if ($installedVersion -lt $minimumVersion) {
        throw "Module $moduleName requires Go $minimumVersion or newer; found $versionText."
    }

    $outputDirectory = Join-Path $projectDirectory 'dist'
    $null = New-Item -ItemType Directory -Path $outputDirectory -Force
    $outputFile = Join-Path $outputDirectory 'PFUStudio.exe'
    & $goExecutable build '-buildvcs=false' '-trimpath' '-ldflags=-H=windowsgui -s -w' '-o' $outputFile '.'
    if ($LASTEXITCODE -ne 0) {
        throw "Build failed with exit code $LASTEXITCODE."
    }
    Write-Host "Built $moduleName for windows/$Architecture"
    Write-Host $outputFile
}
finally {
    foreach ($name in $environmentNames) {
        [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], 'Process')
    }
    Pop-Location
}
