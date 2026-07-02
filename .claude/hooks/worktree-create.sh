#!/usr/bin/env bash
# PostToolUse(EnterWorktree) hook: seed a newly created Claude Code
# worktree with node_modules/ (root + every apps/*/ and packages/*/
# package) and .env.local, copied from the main worktree, so `pnpm test`
# etc. work immediately without a fresh `pnpm install` or manually
# recreating the env file.
#
# Contract: registered as a PostToolUse hook matched on the EnterWorktree
# tool (see .claude/settings.json), so it only fires strictly AFTER the
# worktree already exists on disk. This deliberately replaces an earlier
# WorktreeCreate-based design: that event fires BEFORE the worktree is
# created (it exists to let hooks choose/report the destination path,
# not to run post-creation setup), and a "command"-type WorktreeCreate
# hook that fails aborts the whole EnterWorktree call for every session
# in the project -- confirmed the hard way in production. PostToolUse is
# purely observational: a failure here logs a warning and never undoes
# the already-created worktree, which is the right failure mode for a
# best-effort convenience step.
#
# DEST resolution is deliberately defensive (payload `cwd`, then the
# hook process's own $PWD, then a `tool_response` text scrape) rather
# than trusting a single field, since the exact PostToolUse payload
# shape for EnterWorktree has not been independently documented -- this
# script logs the full payload on every run so behavior can be verified
# from real invocations rather than assumed.

set -uo pipefail   # deliberately NOT set -e -- every step is guarded individually
shopt -s nullglob  # unmatched apps/*/ or packages/*/ globs expand to nothing, not a literal pattern

log()  { printf '[worktree-create] %s\n' "$*" >&2; }
warn() { printf '[worktree-create] WARNING: %s\n' "$*" >&2; }

# ---------------------------------------------------------------------------
# 1. Read the stdin JSON payload once; log it verbatim for diagnosis.
# ---------------------------------------------------------------------------
PAYLOAD="$(cat 2>/dev/null || true)"
log "payload: $PAYLOAD"
log "process \$PWD: $PWD"

get_field() {
    local field="$1"
    if [ -n "$PAYLOAD" ] && command -v jq >/dev/null 2>&1; then
        printf '%s' "$PAYLOAD" | jq -r --arg f "$field" '.[$f] // empty' 2>/dev/null
    elif [ -n "$PAYLOAD" ]; then
        printf '%s' "$PAYLOAD" \
            | grep -o "\"$field\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" \
            | head -n 1 \
            | sed -E "s/.*\"$field\"[[:space:]]*:[[:space:]]*\"([^\"]*)\".*/\1/"
    fi
}

# ---------------------------------------------------------------------------
# 2. Resolve SOURCE (main worktree root) -- stable regardless of the
#    session's current worktree, per the harness's own hook contract.
# ---------------------------------------------------------------------------
SOURCE="${CLAUDE_PROJECT_DIR:-}"
if [ -z "$SOURCE" ] || [ ! -d "$SOURCE" ]; then
    warn "CLAUDE_PROJECT_DIR unset or invalid ('${SOURCE:-}'); falling back to 'git worktree list --porcelain'"
    SOURCE=$(git worktree list --porcelain 2>/dev/null | awk '/^worktree /{print $2; exit}')
fi
if [ -z "$SOURCE" ] || [ ! -d "$SOURCE" ]; then
    warn "Could not resolve SOURCE worktree root; nothing to do."
    exit 0
fi
SOURCE="${SOURCE%/}"

# ---------------------------------------------------------------------------
# 3. Resolve DEST (the just-created worktree), trying multiple sources
#    since EnterWorktree already switches the session's cwd into it by
#    the time PostToolUse fires:
#      a) payload `cwd`
#      b) this hook process's own $PWD
#      c) a "Created worktree at <path>" scrape from `tool_response`
# ---------------------------------------------------------------------------
DEST="$(get_field cwd)"
if [ -z "$DEST" ] || [ "$DEST" = "$SOURCE" ]; then
    DEST="$PWD"
fi
if [ -z "$DEST" ] || [ "$DEST" = "$SOURCE" ]; then
    DEST="$(printf '%s' "$PAYLOAD" | grep -o 'Created worktree at [^ ]*' | head -n 1 | sed -E 's/Created worktree at //')"
fi
DEST="${DEST%/}"

if [ -z "$DEST" ] || [ ! -d "$DEST" ]; then
    warn "Could not resolve DEST worktree path from payload/\$PWD/tool_response; nothing to do."
    exit 0
fi
if [ "$DEST" = "$SOURCE" ]; then
    log "DEST equals SOURCE main worktree; no-op."
    exit 0
fi
if [ ! -e "$DEST/.git" ]; then
    warn "DEST ('$DEST') does not look like a git worktree (no .git); refusing to write node_modules/env there."
    exit 0
fi

log "Seeding worktree: SOURCE='$SOURCE' -> DEST='$DEST'"

# ---------------------------------------------------------------------------
# 4. Copy .env.local (independent copy, NOT a symlink/hardlink -- editing
#    one worktree's env file, e.g. to dodge a fixed docker-compose port
#    collision, must never mutate another worktree's env file)
# ---------------------------------------------------------------------------
if [ -f "$SOURCE/.env.local" ]; then
    if cp "$SOURCE/.env.local" "$DEST/.env.local" 2>/dev/null; then
        log "Copied .env.local"
    else
        warn "Failed to copy .env.local"
    fi
else
    log "No .env.local at SOURCE; skipping (nothing to seed)."
fi

# ---------------------------------------------------------------------------
# 5. Sync node_modules: root + every apps/*/ and packages/*/ package.
#    rsync -a --link-dest hardlinks unchanged files instead of duplicating
#    data (src and link-dest are the same dir, so everything "unchanged" is
#    hardlinked) -- fast, disk-cheap, correct here because every symlink
#    inside node_modules (including inside .pnpm/) is RELATIVE, so it stays
#    self-contained when the whole tree is copied at the same relative path.
#    .vite/.turbo/.cache are excluded: they're regenerable build-tool
#    caches, safe to skip, and skipping avoids two edge risks: (a) sharing
#    an inode between worktrees for a file some tool might rewrite in place
#    rather than replace, and (b) reusing cache data keyed off a different
#    branch's source files.
# ---------------------------------------------------------------------------
sync_dir() {
    local src="$1" dst="$2"
    [ -d "$src" ] || return 0   # nothing to copy (e.g. a package with no deps yet)
    mkdir -p "$dst" 2>/dev/null
    if command -v rsync >/dev/null 2>&1; then
        if rsync -a --link-dest="$src" \
            --exclude='.vite/' --exclude='.turbo/' --exclude='.cache/' \
            "$src/" "$dst/" 2>/dev/null; then
            log "Synced $dst (rsync --link-dest)"
        else
            warn "rsync failed for $dst; trying cp -a fallback"
            cp -a "$src/." "$dst/" 2>/dev/null && log "Synced $dst (cp -a fallback)" \
                || warn "cp -a fallback also failed for $dst"
        fi
    else
        warn "rsync not found; using cp -a for $dst"
        cp -a "$src/." "$dst/" 2>/dev/null && log "Synced $dst (cp -a)" \
            || warn "cp -a failed for $dst"
    fi
}

sync_dir "$SOURCE/node_modules" "$DEST/node_modules"

for pkg_dir in "$SOURCE"/apps/*/ "$SOURCE"/packages/*/; do
    [ -d "$pkg_dir" ] || continue
    pkg_rel="${pkg_dir#"$SOURCE"/}"   # e.g. "apps/web/"
    pkg_rel="${pkg_rel%/}"            # "apps/web"
    sync_dir "$SOURCE/$pkg_rel/node_modules" "$DEST/$pkg_rel/node_modules"
done

log "Worktree seed complete."
exit 0
