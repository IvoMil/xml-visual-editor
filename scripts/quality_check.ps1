#!/usr/bin/env pwsh
# Quality check script for XML Visual Editor

# Note: keep Continue so native tools writing info to stderr (e.g. esbuild) do not
# trigger terminating NativeCommandError in Windows PowerShell 5.1; every step
# checks $LASTEXITCODE explicitly.
$ErrorActionPreference = "Continue"
$exitCode = 0

Write-Host "=== XML Visual Editor Quality Checks ===" -ForegroundColor Cyan

# C++ format check
if (Get-Command clang-format -ErrorAction SilentlyContinue) {
    Write-Host "`n--- C++ Format Check ---" -ForegroundColor Yellow
    $cppFiles = Get-ChildItem -Path "core" -Include "*.cpp", "*.h" -Recurse
    foreach ($file in $cppFiles) {
        $result = & clang-format --dry-run -Werror $file.FullName 2>&1
        if ($LASTEXITCODE -ne 0) {
            Write-Host "  FAIL: $($file.FullName)" -ForegroundColor Red
            $exitCode = 1
        }
    }
    if ($exitCode -eq 0) { Write-Host "  PASS" -ForegroundColor Green }
} else {
    Write-Host "`n--- C++ Format Check: SKIPPED (clang-format not found) ---" -ForegroundColor DarkYellow
}

# CMake build + test
if (Test-Path "build/debug") {
    Write-Host "`n--- C++ Build + Test ---" -ForegroundColor Yellow
    if (Get-Command cmake -ErrorAction SilentlyContinue) {
        cmake --build build/debug
        if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
    }
    if (Test-Path "build/debug/core/Debug/xve-tests.exe") {
        & ".\build\debug\core\Debug\xve-tests.exe" --reporter compact
        if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
    } elseif (Get-Command ctest -ErrorAction SilentlyContinue) {
        ctest --test-dir build/debug -V
        if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
    }
} else {
    Write-Host "`n--- C++ Build: SKIPPED (no build/debug directory) ---" -ForegroundColor DarkYellow
}

# TypeScript + Preact Webview + Playwright checks
if (Test-Path "vscode-extension/node_modules") {
    Write-Host "`n--- TypeScript Compile, Bundle, Lint & Unit Tests ---" -ForegroundColor Yellow
    Push-Location vscode-extension
    npm run compile
    if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
    npm run lint
    if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
    npm run test:unit
    if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
    Write-Host "`n--- Playwright Headless Chromium Webview Tests ---" -ForegroundColor Yellow
    npm run test:webview
    if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
    Pop-Location
} else {
    Write-Host "`n--- TypeScript Checks: SKIPPED (no node_modules) ---" -ForegroundColor DarkYellow
}

# Production file size gate (<= 500 lines)
Write-Host "`n--- Production File Size Gate ---" -ForegroundColor Yellow
$oversized = Get-ChildItem core/include, core/src, vscode-extension/src -Recurse -Include *.cpp,*.h,*.ts,*.tsx |
    Where-Object { $_.FullName -notmatch '[/\\]test[/\\]' } |
    ForEach-Object {
        $lines = (Get-Content $_.FullName | Measure-Object -Line).Lines
        if ($lines -gt 500) { "$($_.FullName): $lines lines" }
    }
if ($oversized) {
    Write-Host "File size gate: FAIL" -ForegroundColor Red
    $oversized | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
    $exitCode = 1
} else {
    Write-Host "File size gate: PASS (all production files <= 500 lines)" -ForegroundColor Green
}

# Annotation gate (process-historical tokens — see coding-standards SKILL §Annotation Style)
Write-Host "`n--- Annotation Gate ---" -ForegroundColor Yellow
& "$PSScriptRoot/check-annotations.ps1"
if ($LASTEXITCODE -ne 0) { $exitCode = 1 }

Write-Host "`n=== Quality Checks Complete ===" -ForegroundColor Cyan
if ($exitCode -eq 0) {
    Write-Host "All checks PASSED" -ForegroundColor Green
} else {
    Write-Host "Some checks FAILED" -ForegroundColor Red
}
exit $exitCode
