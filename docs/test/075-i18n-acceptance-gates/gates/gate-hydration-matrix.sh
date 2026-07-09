#!/usr/bin/env bash
# Gate ⑤ — SSR hydration matrix. Runs check-hydration.ts across {workbench,landing} × {en,zh}.
# Each combo asserts no hydration mismatch / pageErrors / body-emotion styles; zh combos additionally
# assert <html lang>==="zh" (server read the cookie → Chinese first frame, not a client-side switch).
#
# Requires a running server at PERSONA_WEB_BASE_URL (default http://127.0.0.1:3000). If unreachable the
# gate reports BLOCKED (exit 3) instead of FAIL — start the dev server and re-run (never silently skip).
#
# Env: PERSONA_WEB_BASE_URL, EVIDENCE_DIR (optional; per-combo JSON captured there).
set -uo pipefail

REPO_ROOT="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
cd "$REPO_ROOT"

BASE_URL="${PERSONA_WEB_BASE_URL:-http://127.0.0.1:3000}"
EVIDENCE_DIR="${EVIDENCE_DIR:-}"

echo "== hydration matrix @ $BASE_URL =="

# Liveness probe — distinguish BLOCKED (no server) from FAIL (real hydration defect).
if ! curl -sSf -o /dev/null --max-time 5 "$BASE_URL/workbench" 2>/dev/null; then
  echo "BLOCKED: no server reachable at $BASE_URL. Start it then re-run:"
  echo "  pnpm --filter @persona-memory/web dev"
  exit 3
fi

routes=(workbench landing)
langs=(en zh)
fail=0

for route in "${routes[@]}"; do
  for lang in "${langs[@]}"; do
    label="${route}/${lang}"
    echo "-- $label --"
    log_target="/dev/stdout"
    [[ -n "$EVIDENCE_DIR" ]] && log_target="$EVIDENCE_DIR/hydration-${route}-${lang}.json"
    if PERSONA_WEB_BASE_URL="$BASE_URL" PERSONA_CHECK_LANG="$lang" PERSONA_CHECK_ROUTE="$route" \
        pnpm --filter @persona-memory/web hydration:check > "${log_target}" 2>&1; then
      # Confirm htmlLang for zh directly from captured JSON when available.
      if [[ "$lang" == "zh" && -n "$EVIDENCE_DIR" ]]; then
        if grep -q '"htmlLang": *"zh"' "$log_target"; then
          echo "   PASS ($label, htmlLang=zh)"
        else
          echo "   FAIL ($label): zh combo did not render <html lang=\"zh\">"; fail=1
        fi
      else
        echo "   PASS ($label)"
      fi
    else
      echo "   FAIL ($label): check-hydration.ts asserted a defect (see output above/evidence)."
      [[ -n "$EVIDENCE_DIR" ]] && tail -n 5 "$log_target" | sed 's/^/     /'
      fail=1
    fi
  done
done

if [[ "$fail" -ne 0 ]]; then echo "FAIL: hydration matrix has failing combo(s)."; exit 1; fi
echo "PASS: all 4 combos green; zh first frame confirmed."
exit 0
