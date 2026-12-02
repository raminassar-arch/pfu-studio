#requires -Version 5.1
<#
.SYNOPSIS
    Synchronizuje wersję przeglądarkową z kod\web-static do katalogu docs
    publikowanego przez GitHub Pages.

.DESCRIPTION
    Kopiuje wszystkie pliki aplikacji statycznej (HTML, CSS, JS, szablon,
    czcionki, vendor) do docs\. Nie usuwa plików niepowiązanych.
    Uruchamiaj z folderu kod lub podaj -Root.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\sync-docs.ps1
#>
[CmdletBinding()]
param(
    [string]$Root
)

$ErrorActionPreference = 'Stop'

if (-not $Root) {
    $Root = Split-Path -Parent $PSScriptRoot   # ...\kod
}
$source = Join-Path $Root 'web-static'
$target = Join-Path (Split-Path -Parent $Root) 'docs'   # ...\docs

if (-not (Test-Path $source)) { throw "Brak katalogu źródeł: $source" }

New-Item -ItemType Directory -Path $target -Force | Out-Null

# Pliki i podkatalogi wchodzące do publikacji
$items = @(
    'index.html', 'embed.html', 'style.css', 'app.js', 'export.js',
    'export-fonts.js', 'storage.js', 'template.json', 'favicon.svg',
    'fonts', 'vendor'
)

foreach ($item in $items) {
    $from = Join-Path $source $item
    if (-not (Test-Path $from)) { Write-Warning "Pominięto (brak): $item"; continue }
    Copy-Item $from -Destination $target -Recurse -Force
}

# README trafia do publikacji jako dokumentacja (nie jest ładowany przez aplikację)
Copy-Item (Join-Path $source 'README.md') -Destination $target -Force

Write-Host "Zsynchronizowano: $source  ->  $target"
Get-ChildItem $target -File | Select-Object Name, Length | Format-Table -AutoSize
