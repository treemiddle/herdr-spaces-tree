#!/bin/sh
# Install spaces-tree for the Herdr app.
#   ./install.sh              mods + layout + theme + agent hooks + Cmd+J, then switch to the layout
#   ./install.sh --no-hooks   skip the Claude Code / Codex / Antigravity hooks
#   ./install.sh --no-keys    don't bind Cmd+J
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
APP=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
HOOKS=1 KEYS=1
for a in "$@"; do
  case "$a" in
    --no-hooks) HOOKS=0 ;;
    --no-keys) KEYS=0 ;;
    -h|--help) sed -n '2,6p' "$0"; exit 0 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done

command -v herdr-app >/dev/null 2>&1 || { echo "herdr-app not found on PATH. Install Herdr first: https://herdr.dev" >&2; exit 1; }
command -v python3 >/dev/null 2>&1 || { echo "python3 is required (the agent hooks and this installer use it)." >&2; exit 1; }
[ -d "$APP" ] || { echo "No Herdr app folder at $APP. Start Herdr once first." >&2; exit 1; }

STAMP=$(date +%Y%m%d-%H%M%S)
echo "Herdr app folder: $APP"

echo "- mods"
mkdir -p "$APP/mods" "$APP/layouts"
BACKUP="$APP/backups/spaces-tree-$STAMP" # outside mods/, so Herdr doesn't load old copies
for m in spaces-tree tree-jump tree-changes mascot-party mascot-tabs mascot-spaces files-tree files-tree-menu jira; do
  if [ -d "$APP/mods/$m" ] && diff -rq "$HERE/mods/$m" "$APP/mods/$m" >/dev/null 2>&1; then
    echo "  $m unchanged"
  else
    if [ -d "$APP/mods/$m" ]; then mkdir -p "$BACKUP"; mv "$APP/mods/$m" "$BACKUP/$m"; echo "  kept your old $m in $BACKUP"; fi
    cp -R "$HERE/mods/$m" "$APP/mods/$m"
  fi
  herdr-app check "$APP/mods/$m" 2>/dev/null | grep -q "check passed" && echo "  $m ok" || echo "  $m: herdr-app check failed, see: herdr-app check $APP/mods/$m"
done

echo "- theme mascot-tour and its background"
mkdir -p "$APP/themes" "$APP/backgrounds"
cp "$HERE/themes/mascot-tour.json" "$APP/themes/mascot-tour.json"
cp "$HERE/backgrounds/mascot-tour-sky.png" "$APP/backgrounds/mascot-tour-sky.png"
cp "$HERE/backgrounds/mascot-tour-map.png" "$APP/backgrounds/mascot-tour-map.png"

echo "- layout main-tree"
if ! cmp -s "$HERE/layouts/main-tree.json" "$APP/layouts/main-tree.json"; then
  [ -f "$APP/layouts/main-tree.json" ] && cp "$APP/layouts/main-tree.json" "$APP/layouts/main-tree.json.bak-spaces-tree-$STAMP"
  cp "$HERE/layouts/main-tree.json" "$APP/layouts/main-tree.json"
fi

if [ "$HOOKS" = 1 ]; then
  echo "- agent hooks (subagents and worktrees under each agent)"
  chmod +x "$APP/mods/spaces-tree/hooks/tree-hook.py"
  python3 "$HERE/scripts/agent_hooks.py" install "$APP/mods/spaces-tree/hooks/tree-hook.py"
  mkdir -p "$HOME/.local/state/spaces-tree"
fi

if [ "$KEYS" = 1 ]; then
  echo "- Cmd+J"
  python3 - "$APP/keys.json" <<'PY'
import json, os, shutil, sys, time
p = sys.argv[1]
d = json.load(open(p)) if os.path.exists(p) else {}
g = d.setdefault("global", {})
if g.get("cmd-j") == "mod.open:tree-jump":
    print("  cmd-j already bound")
elif g.get("cmd-j") is not None:
    print(f"  cmd-j is already bound to {g['cmd-j']}; left it. Bind mod.open:tree-jump yourself in keys.json.")
else:
    if os.path.exists(p):
        shutil.copy2(p, f"{p}.bak-spaces-tree-{time.strftime('%Y%m%d-%H%M%S')}")
    g["cmd-j"] = "mod.open:tree-jump"
    json.dump(d, open(p, "w"), indent=2, ensure_ascii=False)
    print("  bound cmd-j -> mod.open:tree-jump")
PY
fi

echo "- switching to the main-tree layout"
herdr-app do layout.switch '{"name":"main-tree"}' >/dev/null 2>&1 || echo "  Herdr isn't running: pick 'main-tree' with Cmd+Shift+L next time."
echo "Done. Agents started from now on report subagents and worktrees; restart running ones to pick up the hooks."
if [ ! -f "$APP/jira.json" ]; then
  echo "Jira (optional): write your site and project keys to $APP/jira.json,"
  echo '  { "site": "https://your-team.atlassian.net", "keys": ["ABC"] }'
  echo "  and the Jira panel shows how to put your API token in the Keychain."
fi
