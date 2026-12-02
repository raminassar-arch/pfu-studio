<#
.PUBLISH
Publikuje PFU Studio na GitHubie: tworzy repo, wypycha gałąź main,
włącza GitHub Pages (main / docs) i opcjonalnie dodaje ZIP do release.

Użycie:
    powershell -ExecutionPolicy Bypass -File kod\tools\publish-to-github.ps1
    powershell -ExecutionPolicy Bypass -File kod\tools\publish-to-github.ps1 -WithRelease

Token: ustaw zmienną GH_TOKEN albo wklej go po monicie.
Wymagany zakres dla tokenu klasycznego: repo (public_repo prawdopodobnie też wystarczy).
#>
param(
    [string]$RepoName = "pfu-studio",
    [string]$Owner = "raminassar-arch",
    [switch]$WithRelease
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

$token = $env:GH_TOKEN
if (-not $token) {
    $secure = Read-Host "Wklej token GitHuba (klasyczny, zakres repo)" -AsSecureString
    $token = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
}
if (-not $token) { throw "Nie podano tokenu GitHuba." }

$headers = @{
    "Authorization" = "Bearer $token"
    "Accept"        = "application/vnd.github+json"
    "X-GitHub-Api-Version" = "2022-11-28"
    "User-Agent"    = "pfu-studio-publish"
}
$api = "https://api.github.com"

Write-Host "1. Sprawdzanie tokenu..." -ForegroundColor Cyan
$user = Invoke-RestMethod -Uri "$api/user" -Headers $headers
if ($user.login -ne $Owner) {
    throw "Token należy do '$($user.login)', ale repozytorium ma być w '$Owner'."
}
Write-Host "   OK: $($user.login)"

Write-Host "2. Repozytorium $Owner/$RepoName..." -ForegroundColor Cyan
$exists = $true
try {
    Invoke-RestMethod -Uri "$api/repos/$Owner/$RepoName" -Headers $headers | Out-Null
    Write-Host "   Repo już istnieje."
} catch {
    $exists = $false
}
if (-not $exists) {
    $body = @{
        name          = $RepoName
        description   = "PFU Studio - program funkcjonalno-uzytkowy (wersja desktop i przegladarkowa)"
        private       = $false
        has_issues    = $true
        has_wiki      = $false
        auto_init     = $false
    } | ConvertTo-Json
    Invoke-RestMethod -Method Post -Uri "$api/user/repos" -Headers $headers -Body $body | Out-Null
    Write-Host "   Utworzono publiczne repozytorium."
}

Write-Host "3. Wypychanie kodu (branch main)..." -ForegroundColor Cyan
$cleanRemote = "https://github.com/$Owner/$RepoName.git"
$authRemote  = "https://x-access-token:$token@github.com/$Owner/$RepoName.git"
Push-Location $root
try {
    $remotes = @(git remote)
    if ($remotes -contains "origin") {
        git remote set-url origin $authRemote
    } else {
        git remote add origin $authRemote
    }
    git push -u origin main
    if ($LASTEXITCODE -ne 0) { throw "git push nie powiodło się." }
} finally {
    git remote set-url origin $cleanRemote
    Pop-Location
}
Write-Host "   Wypchnięto."

Write-Host "4. GitHub Pages (main / docs)..." -ForegroundColor Cyan
$pagesBody = @{ source = @{ branch = "main"; path = "/docs" } } | ConvertTo-Json
try {
    Invoke-RestMethod -Method Put -Uri "$api/repos/$Owner/$RepoName/pages" -Headers $headers -Body $pagesBody | Out-Null
    Write-Host "   Pages włączone."
} catch {
    Write-Host "   Nie udało się automatycznie: $($_.Exception.Message)" -ForegroundColor Yellow
    Write-Host "   Włącz ręcznie: Settings -> Pages -> Deploy from a branch -> main / docs" -ForegroundColor Yellow
}

if ($WithRelease) {
    Write-Host "5. Release + ZIP..." -ForegroundColor Cyan
    $zip = Join-Path $root "kod\dist\PFU_Studio_program_i_kod.zip"
    if (Test-Path $zip) {
        try {
            $rel = Invoke-RestMethod -Uri "$api/repos/$Owner/$RepoName/releases/tags/v1.0.0" -Headers $headers
        } catch {
            $relBody = @{
                tag_name = "v1.0.0"
                name     = "PFU Studio v1.0.0"
                body     = "Wersja desktopowa (exe) oraz kod zrodlowy - PFU_Studio_program_i_kod.zip"
                draft    = $false
                prerelease = $false
            } | ConvertTo-Json
            $rel = Invoke-RestMethod -Method Post -Uri "$api/repos/$Owner/$RepoName/releases" -Headers $headers -Body $relBody
        }
        $uploadHeaders = @{
            "Authorization" = "Bearer $token"
            "Accept"        = "application/vnd.github+json"
            "Content-Type"  = "application/zip"
            "User-Agent"    = "pfu-studio-publish"
        }
        $name = [uri]::EscapeDataString("PFU_Studio_program_i_kod.zip")
        $assetUri = "https://uploads.github.com/repos/$Owner/$RepoName/releases/$($rel.id)/assets?name=$name"
        Invoke-RestMethod -Method Post -Uri $assetUri -Headers $uploadHeaders -InFile $zip | Out-Null
        Write-Host "   ZIP dodany do release v1.0.0."
    } else {
        Write-Host "   Plik $zip nie istnieje - pominięto." -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "Gotowe:" -ForegroundColor Green
Write-Host "  Repo:  https://github.com/$Owner/$RepoName"
Write-Host "  Strona: https://$Owner.github.io/$RepoName/  (po ~1-2 min od włączenia Pages)"
Write-Host "  Embed:  https://$Owner.github.io/$RepoName/embed.html"
