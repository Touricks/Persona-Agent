#!/usr/bin/env bash
# Gate ② — CJK scan (Chinese side of "full separation").
# Scans apps/web tsx/ts for CJK codepoints, EXCLUDING the locale JSON (zh/*.json legitimately holds CJK).
#
# Modes:
#   --progress            (default) print per-file CJK inventory + total; always exit 0. Migration progress view.
#   --acceptance          scan the whole apps/web surface; FAIL (exit 1) on ANY CJK hit. Final T3 predicate.
#   --strict <path...>    FAIL if any given path (file or dir) has CJK. Incremental per-module gate.
#
# Caveat: matches CJK anywhere in source (incl. comments). A migrated module with a Chinese comment will
# flag — treat per acceptance-manifest.json `exemptions` (comments/logic strings are not violations).
set -euo pipefail

REPO_ROOT="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
cd "$REPO_ROOT"

CJK='[\x{4e00}-\x{9fff}]'
EXCLUDE='!**/i18n/locales/**'
SCAN_ROOTS=(apps/web/src apps/web/app)

scan() { # args: paths...  -> prints "count:path" lines, rg exit 1 == no matches (fine)
  rg -c "$CJK" "$@" -g '*.tsx' -g '*.ts' -g "$EXCLUDE" 2>/dev/null | sort -t: -k2 -rn || true
}

mode="${1:---progress}"

case "$mode" in
  --progress)
    echo "== CJK scan (progress) — excluding locales/ =="
    out="$(scan "${SCAN_ROOTS[@]}")"
    if [[ -z "$out" ]]; then echo "  (none) — surface is fully separated"; else echo "$out" | sed 's/^/  /'; fi
    total="$(echo "$out" | grep -c ':' || true)"
    echo "-- files with CJK: ${total:-0} (progress view, non-blocking) --"
    exit 0
    ;;
  --acceptance)
    echo "== CJK scan (ACCEPTANCE) — must be zero =="
    out="$(scan "${SCAN_ROOTS[@]}")"
    if [[ -n "$out" ]]; then
      echo "$out" | sed 's/^/  /'
      echo "FAIL: hardcoded CJK remains in $(echo "$out" | grep -c ':') file(s). Full separation not reached."
      exit 1
    fi
    echo "PASS: zero hardcoded CJK across apps/web (excluding locales/)."
    exit 0
    ;;
  --strict)
    shift
    [[ $# -gt 0 ]] || { echo "usage: gate-cjk-scan.sh --strict <path...>" >&2; exit 2; }
    echo "== CJK scan (strict) — $* must be zero =="
    out="$(scan "$@")"
    if [[ -n "$out" ]]; then
      echo "$out" | sed 's/^/  /'
      echo "FAIL: CJK remains in requested scope."
      exit 1
    fi
    echo "PASS: no CJK in requested scope."
    exit 0
    ;;
  *)
    echo "unknown mode: $mode (use --progress | --acceptance | --strict <path...>)" >&2
    exit 2
    ;;
esac
