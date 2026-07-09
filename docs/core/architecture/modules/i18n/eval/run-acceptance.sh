#!/usr/bin/env bash
# i18n acceptance orchestrator — runs the six gates (../prd.md §7), captures evidence, prints a verdict.
# Gate ⑤ (hydration) needs a running server; if unreachable it is recorded BLOCKED (not FAIL) so the
# verdict makes clear the acceptance is incomplete until it runs. No gate is silently skipped.
#
# Usage:
#   run-acceptance.sh                 # final acceptance (CJK --acceptance, ratchet full expected)
#   run-acceptance.sh --progress      # mid-migration (CJK --progress non-blocking, ratchet PARTIAL ok)
# Env: PERSONA_WEB_BASE_URL (default http://127.0.0.1:3000)
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$HERE" rev-parse --show-toplevel)"
cd "$REPO_ROOT"

MODE="${1:-}"
TS="$(date +%Y%m%d-%H%M)"
EVIDENCE_DIR="$HERE/evidence/$TS"
mkdir -p "$EVIDENCE_DIR"
export EVIDENCE_DIR

declare -A RESULT
run() { # name, logfile, command...
  local name="$1" log="$2"; shift 2
  echo ">> gate: $name"
  if "$@" >"$EVIDENCE_DIR/$log" 2>&1; then RESULT[$name]=PASS; echo "   PASS";
  else local ec=$?; if [[ $ec -eq 3 ]]; then RESULT[$name]=BLOCKED; echo "   BLOCKED"; else RESULT[$name]=FAIL; echo "   FAIL (see evidence/$TS/$log)"; fi; fi
}

echo "=== i18n acceptance @ $TS (evidence: eval/evidence/$TS) ==="

# ① static
run "1-typecheck" "gate-1-typecheck.log" pnpm typecheck
run "1-lint"      "gate-1-lint.log"      pnpm lint
run "1-diffcheck" "gate-1-diffcheck.log" git diff --check
# ④+⑥ parity + behavior (all vitest, incl src/i18n/__tests__/parity + language-switch + per-module)
run "4-6-vitest"  "gate-4-6-vitest.log"  pnpm test
# ② CJK
if [[ "$MODE" == "--progress" ]]; then
  run "2-cjk" "gate-2-cjk.log" "$HERE/gates/gate-cjk-scan.sh" --progress
else
  run "2-cjk" "gate-2-cjk.log" "$HERE/gates/gate-cjk-scan.sh" --acceptance
fi
# ③ ratchet
run "3-ratchet" "gate-3-ratchet.log" "$HERE/gates/gate-ratchet.sh"
# ⑤ hydration matrix (needs server)
run "5-hydration" "gate-5-hydration.log" "$HERE/gates/gate-hydration-matrix.sh"

# no-mock scan on i18n impl surface (root CLAUDE.md discipline)
echo ">> aux: TODO/mock scan on src/i18n"
rg -n 'TODO|FIXME|stub|placeholder|mock|fake|dummy' apps/web/src/i18n >"$EVIDENCE_DIR/aux-nomock-scan.log" 2>/dev/null || true

# summary.json
{
  echo "{"
  echo "  \"timestamp\": \"$TS\", \"mode\": \"${MODE:-acceptance}\", \"gates\": {"
  first=1
  for k in "${!RESULT[@]}"; do
    [[ $first -eq 1 ]] || echo ","; first=0
    printf '    "%s": "%s"' "$k" "${RESULT[$k]}"
  done
  echo ""
  echo "  }"
  echo "}"
} >"$EVIDENCE_DIR/summary.json"

echo ""
echo "=== VERDICT ==="
overall=PASS
for k in "${!RESULT[@]}"; do
  printf "  %-14s %s\n" "$k" "${RESULT[$k]}"
  [[ "${RESULT[$k]}" == "FAIL" ]] && overall=FAIL
  [[ "${RESULT[$k]}" == "BLOCKED" && "$overall" != "FAIL" ]] && overall=INCOMPLETE
done
echo "  ----------------------------"
echo "  OVERALL: $overall"
echo "  evidence: eval/evidence/$TS/summary.json"
[[ "$overall" == "PASS" ]] && exit 0
[[ "$overall" == "INCOMPLETE" ]] && exit 3
exit 1
