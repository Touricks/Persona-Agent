#!/usr/bin/env bash
# Gate ③ — English-side ratchet (react/jsx-no-literals).
# Runs the real lint gate (respects the current i18nRatchetFiles glob in eslint.config.mjs), then reports
# whether the glob has widened to the whole apps/web/**/*.tsx surface — that widening IS the acceptance signal.
#
# --audit : additionally list apps/web tsx components NOT yet covered by the ratchet glob (progress view).
set -uo pipefail

REPO_ROOT="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
cd "$REPO_ROOT"

CONFIG="eslint.config.mjs"
ACCEPTANCE_TARGET='apps/web/**/*.tsx'

echo "== ratchet lint (jsx-no-literals over current glob) =="
if pnpm lint; then
  echo "   PASS: lint green over current ratchet glob."
  lint_ok=1
else
  echo "   FAIL: jsx-no-literals (or another lint rule) reported errors."
  lint_ok=0
fi

echo "== ratchet coverage =="
if grep -q "\"$ACCEPTANCE_TARGET\"" "$CONFIG"; then
  echo "   FULL: glob covers $ACCEPTANCE_TARGET — English-side acceptance signal reached."
  full=1
else
  echo "   PARTIAL: glob does NOT yet cover $ACCEPTANCE_TARGET (still ratcheting). Current entries:"
  # Print the i18nRatchetFiles array body for visibility.
  awk '/i18nRatchetFiles = \[/{f=1} f{print "     "$0} /\];/{if(f){f=0}}' "$CONFIG"
  full=0
fi

if [[ "${1:-}" == "--audit" ]]; then
  echo "== uncovered components (progress) =="
  # Heuristic: tsx components under apps/web not matched by an obviously-covered path. This is advisory;
  # authoritative coverage is the eslint glob itself (above).
  comm -23 \
    <(find apps/web/src apps/web/app -name '*.tsx' ! -name '*.test.tsx' | sort) \
    <(find apps/web/src/i18n apps/web/app -name '*.tsx' ! -name '*.test.tsx' 2>/dev/null; echo apps/web/src/shell/AppShell.tsx | tr ' ' '\n') \
    | sed 's/^/     /' || true
fi

if [[ "$lint_ok" -eq 1 && "$full" -eq 1 ]]; then
  echo "PASS: ratchet gate satisfied (lint green + full coverage)."
  exit 0
fi
[[ "$lint_ok" -eq 1 ]] && { echo "PARTIAL: lint green but glob not yet full (expected mid-migration)."; exit 0; }
echo "FAIL: lint errors under current ratchet glob."
exit 1
