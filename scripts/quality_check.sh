#!/usr/bin/env bash
# Quality check script for XML Visual Editor (Linux / macOS parity with quality_check.ps1)
set -u

EXIT_CODE=0

echo "=== XML Visual Editor Quality Checks ==="

# C++ format check
if command -v clang-format &> /dev/null; then
    echo -e "\n--- C++ Format Check ---"
    find core/ -type f \( -name '*.cpp' -o -name '*.h' \) -print0 | xargs -0 clang-format --dry-run -Werror || EXIT_CODE=1
else
    echo -e "\n--- C++ Format Check: SKIPPED (clang-format not found) ---"
fi

# CMake build + Catch2 tests
if [ -d "build/debug" ]; then
    echo -e "\n--- C++ Build + Test ---"
    cmake --build build/debug || EXIT_CODE=1
    ctest --test-dir build/debug -V || EXIT_CODE=1
else
    echo -e "\n--- C++ Build: SKIPPED (no build/debug directory) ---"
fi

# TypeScript + Preact Webview + Playwright checks
if [ -d "vscode-extension/node_modules" ]; then
    echo -e "\n--- TypeScript Compile, Bundle, Lint & Unit Tests ---"
    (
        cd vscode-extension
        npm run compile || exit 1
        npm run lint || exit 1
        npm run test:unit || exit 1
        echo -e "\n--- Playwright Headless Chromium Webview Tests ---"
        npm run test:webview || exit 1
    ) || EXIT_CODE=1
else
    echo -e "\n--- TypeScript Checks: SKIPPED (no node_modules) ---"
fi

# Production file size gate (<= 500 actual lines)
echo -e "\n--- Production File Size Gate ---"
OVERSIZED=$(find core/include core/src vscode-extension/src -type f \
    \( -name '*.cpp' -o -name '*.h' -o -name '*.ts' -o -name '*.tsx' \) \
    ! -path '*/test/*' -exec awk 'END { if (NR > 500) print FILENAME ": " NR " lines" }' {} +)
if [ -n "$OVERSIZED" ]; then
    echo "File size gate: FAIL"
    echo "$OVERSIZED"
    EXIT_CODE=1
else
    echo "File size gate: PASS (all production files <= 500 lines)"
fi

# Annotation gate (no process-historical tokens)
echo -e "\n--- Annotation Gate ---"
ANNO_HITS=$(grep -rnE '(Round [0-9]|Phase [0-9]|\bZ[0-9]{1,2}\b|\bQ[0-9]{1,2}\b|Iteration [0-9]|§[0-9]|\bB\.[0-9]|\bC[0-9]\.)' \
    --include='*.ts' --include='*.tsx' --include='*.css' --include='*.cpp' --include='*.h' --include='*.hpp' \
    core vscode-extension/src | grep -vE '\[[a-zA-Z0-9_\\\-.:]+\]' || true)
if [ -n "$ANNO_HITS" ]; then
    echo "Annotation gate: FAIL"
    echo "$ANNO_HITS"
    EXIT_CODE=1
else
    echo "Annotation gate: PASS (0 process-historical tokens in core, vscode-extension/src)"
fi

echo -e "\n=== Quality Checks Complete ==="
if [ "$EXIT_CODE" -eq 0 ]; then
    echo "All checks PASSED"
else
    echo "Some checks FAILED"
fi
exit $EXIT_CODE
