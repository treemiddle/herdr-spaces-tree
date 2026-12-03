#!/usr/bin/env python3
"""Add or remove the spaces-tree hook in Claude Code, Codex and Antigravity (agy).

    python3 agent_hooks.py install <path/to/tree-hook.py>
    python3 agent_hooks.py uninstall <path/to/tree-hook.py>

Only entries that run tree-hook.py are touched; every other hook stays as it was.
Each config file is backed up next to itself (*.bak-spaces-tree-<time>) before a change;
a file whose content wouldn't change is left untouched.
A hooks file this script created is moved aside on uninstall once nothing is left in it.
An agent whose config folder doesn't exist is skipped.
"""
import json
import os
import shutil
import sys
import time

HOME = os.path.expanduser("~")
CLAUDE = os.path.join(HOME, ".claude", "settings.json")
CODEX = os.path.join(HOME, ".codex", "hooks.json")
AGY = os.path.join(HOME, ".gemini", "config", "hooks.json")
CREATED = os.path.join(HOME, ".local", "state", "spaces-tree", "created-hook-files.json")
STAMP = time.strftime("%Y%m%d-%H%M%S")


def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def save(path, data):
    if load(path) == data:
        return
    if not data and path in load(CREATED).get("files", []):
        os.replace(path, f"{path}.bak-spaces-tree-{STAMP}")
        return
    if os.path.exists(path):
        shutil.copy2(path, f"{path}.bak-spaces-tree-{STAMP}")
    else:
        record_created(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    os.replace(tmp, path)


def record_created(path):
    files = load(CREATED).get("files", [])
    if path not in files:
        os.makedirs(os.path.dirname(CREATED), exist_ok=True)
        with open(CREATED, "w", encoding="utf-8") as f:
            json.dump({"files": files + [path]}, f, indent=2)


def mine(entry, hook):
    return hook in json.dumps(entry)


def cmd(hook, agent, event=None):
    return {"type": "command", "command": f"python3 '{hook}' {agent}" + (f" {event}" if event else ""), "timeout": 5}


def set_entries(hooks, event, entries, hook):
    """Replace this hook's entries under `event` with `entries` (none: remove)."""
    kept = [e for e in hooks.get(event, []) if not mine(e, hook)]
    if kept or entries:
        hooks[event] = kept + entries
    else:
        hooks.pop(event, None)


def claude(hook, on):
    if not os.path.isdir(os.path.dirname(CLAUDE)):
        return "skipped (no ~/.claude)"
    d = load(CLAUDE)
    h = d.setdefault("hooks", {})
    plan = {
        "SessionStart": [{"hooks": [cmd(hook, "claude")]}],
        "PreToolUse": [{"matcher": "Agent|Task", "hooks": [cmd(hook, "claude")]}],
        "SubagentStart": [{"hooks": [cmd(hook, "claude")]}],
        "SubagentStop": [{"hooks": [cmd(hook, "claude")]}],
        "PostToolUse": [{"matcher": "Bash|EnterWorktree|ExitWorktree|Agent|Task|Edit|Write|MultiEdit|NotebookEdit", "hooks": [cmd(hook, "claude")]}],
        "PostToolUseFailure": [{"matcher": "Agent|Task", "hooks": [cmd(hook, "claude")]}],
    }
    for event, entries in plan.items():
        set_entries(h, event, entries if on else [], hook)
    if not h:
        d.pop("hooks")
    save(CLAUDE, d)
    return "ok"


def codex(hook, on):
    if not os.path.isdir(os.path.dirname(CODEX)):
        return "skipped (no ~/.codex)"
    d = load(CODEX)
    h = d.setdefault("hooks", {})
    for event in ("SessionStart", "SubagentStart", "SubagentStop", "PostToolUse", "Stop"):
        set_entries(h, event, [{"hooks": [cmd(hook, "codex")]}] if on else [], hook)
    if not h:
        d.pop("hooks")
    save(CODEX, d)
    note = ""
    try:
        with open(os.path.join(HOME, ".codex", "config.toml"), encoding="utf-8") as f:
            if on and "hooks = true" not in f.read():
                note = " (turn hooks on in ~/.codex/config.toml: [features] hooks = true)"
    except FileNotFoundError:
        pass
    return "ok" + note


def agy(hook, on):
    if not os.path.isdir(os.path.dirname(os.path.dirname(AGY))):
        return "skipped (no ~/.gemini)"
    d = load(AGY)
    d.pop("spaces-tree", None)
    if on:
        d["spaces-tree"] = {
            "PreInvocation": [cmd(hook, "agy", "PreInvocation")],
            "PostToolUse": [{"matcher": "*", "hooks": [cmd(hook, "agy", "PostToolUse")]}],
            "Stop": [cmd(hook, "agy", "Stop")],
        }
    save(AGY, d)
    return "ok"


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("install", "uninstall"):
        print(__doc__)
        sys.exit(2)
    on = sys.argv[1] == "install"
    hook = os.path.abspath(sys.argv[2])
    for name, fn in (("Claude Code", claude), ("Codex", codex), ("Antigravity", agy)):
        try:
            print(f"  {name:12} {fn(hook, on)}")
        except Exception as e:  # keep going for the other agents
            print(f"  {name:12} failed: {e}")


if __name__ == "__main__":
    main()
