#!/bin/sh
# Remove spaces-tree: switch back to Herdr's main layout, remove the mods, layout, theme,
# background, agent hooks and the Cmd+J binding. Other hooks and keys are left alone, and so
# is your jira.json.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
APP=${HERDR_APP_HOME:-$HOME/.config/herdr-app}

herdr-app do layout.switch '{"name":"main"}' >/dev/null 2>&1 || true
python3 "$HERE/scripts/agent_hooks.py" uninstall "$APP/mods/spaces-tree/hooks/tree-hook.py"
python3 - "$APP/keys.json" <<'PY'
import json, os, sys
p = sys.argv[1]
if os.path.exists(p):
    d = json.load(open(p))
    if d.get("global", {}).get("cmd-j") == "mod.open:tree-jump":
        del d["global"]["cmd-j"]
        json.dump(d, open(p, "w"), indent=2, ensure_ascii=False)
        print("  removed cmd-j")
PY
rm -rf "$APP/mods/spaces-tree" "$APP/mods/tree-jump" "$APP/mods/tree-changes" \
  "$APP/mods/mascot-party" "$APP/mods/mascot-tabs" "$APP/mods/mascot-spaces" \
  "$APP/mods/files-tree" "$APP/mods/files-tree-menu" "$APP/mods/jira" \
  "$APP/themes/mascot-tour.json" "$APP/backgrounds/mascot-tour-wide.png" \
  "$APP/backgrounds/mascot-tour-sky.png" "$APP/backgrounds/mascot-tour-map.png" \
  "$APP/layouts/main-tree.json" "$HOME/.local/state/spaces-tree"
echo "Removed. Backups were kept: *.bak-spaces-tree-<time> next to each config file, and old mods in $APP/backups/."
