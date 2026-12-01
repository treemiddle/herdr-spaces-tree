#!/usr/bin/env python3
"""spaces-tree bridge: agent hooks -> ~/.local/state/spaces-tree/<terminal>.json

Called by Claude Code, Codex and Antigravity (agy) hooks as
    python3 tree-hook.py <agent> [event]
with the hook's JSON on stdin. Records, per Herdr terminal (HC_TERMINAL_ID):
  - subagents the agent started (running / done)
  - git worktrees the agent created or moved into
The spaces-tree mod reads these files and nests them under the agent's row.
Never fails the agent: every error exits 0 quietly.
"""
import json
import os
import re
import subprocess
import sys
import time

STATE_DIR = os.path.expanduser("~/.local/state/spaces-tree")
SUBAGENT_TOOLS = {"Agent", "Task"}  # Claude Code
KEEP_DONE = 15 * 60  # forget finished subagents after this many seconds
KEEP_RUNNING = 6 * 3600  # and "running" ones that never reported an end


def reply(agent, event):
    # Antigravity expects JSON on stdout from every hook.
    if agent == "agy":
        sys.stdout.write('{"decision":""}\n' if event == "Stop" else "{}\n")
        sys.stdout.flush()


def git(path, *args):
    try:
        r = subprocess.run(["git", "-C", path, *args], capture_output=True, text=True, timeout=3)
        return r.stdout.strip() if r.returncode == 0 else None
    except Exception:
        return None


def linked_worktree(path):
    """(top, branch, repo) when path is inside a linked (non-main) worktree."""
    if not path or not os.path.isdir(path):
        return None
    out = git(path, "rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir")
    if not out:
        return None
    lines = out.splitlines()
    if len(lines) < 2:
        return None
    top, common = lines[0], lines[1]
    if os.path.realpath(common) == os.path.realpath(os.path.join(top, ".git")):
        return None  # the main checkout
    repo = os.path.basename(common[:-5]) if common.endswith("/.git") else os.path.basename(common)
    return top, git(top, "branch", "--show-current") or "(detached)", repo


def candidate_dirs(text, cwd):
    """Folders a command may have run git in: cwd, `cd X`, `git -C X`."""
    dirs = [cwd] if cwd else []
    for m in re.finditer(r"(?:\bcd|-C)\s+(\"[^\"]+\"|'[^']+'|[^\s;&|)]+)", text):
        d = os.path.expanduser(m.group(1).strip("\"'"))
        if cwd and not os.path.isabs(d):
            d = os.path.join(cwd, d)
        dirs.append(os.path.normpath(d))
    return dirs


def new_worktrees(text, cwd):
    """Linked worktrees of the repos the command touched, made in the last 3 minutes."""
    found, seen = [], set()
    for d in candidate_dirs(text, cwd):
        if not os.path.isdir(d):
            continue
        listing = git(d, "worktree", "list", "--porcelain")
        if not listing:
            continue
        for block in listing.split("\n\n"):
            path = next((l[9:] for l in block.splitlines() if l.startswith("worktree ")), None)
            if not path or path in seen:
                continue
            seen.add(path)
            marker = os.path.join(path, ".git")
            try:
                fresh = os.path.isfile(marker) and time.time() - os.stat(marker).st_mtime < 180
            except OSError:
                fresh = False
            if fresh:
                info = linked_worktree(path)
                if info:
                    found.append(info)
    return found


def text_of(value):
    try:
        return value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    except Exception:
        return str(value)


def main():
    agent = sys.argv[1] if len(sys.argv) > 1 else "agent"
    arg_event = sys.argv[2] if len(sys.argv) > 2 else ""
    raw = sys.stdin.read() if not sys.stdin.isatty() else ""
    try:
        data = json.loads(raw) if raw.strip() else {}
    except Exception:
        data = {}
    if not isinstance(data, dict):
        data = {}
    event = str(data.get("hook_event_name") or data.get("event") or arg_event)
    reply(agent, event)

    term = os.environ.get("HC_TERMINAL_ID")
    if not term:
        return  # not inside a Herdr terminal
    os.makedirs(STATE_DIR, exist_ok=True)
    path = os.path.join(STATE_DIR, re.sub(r"[^A-Za-z0-9_.-]", "_", term) + ".json")

    import fcntl
    with open(path + ".lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            with open(path, encoding="utf-8") as f:
                state = json.load(f)
        except Exception:
            state = {}
        before = json.dumps(state, sort_keys=True)
        update(state, agent, event, data)
        if json.dumps(state, sort_keys=True) != before:
            state["updated"] = time.time()
            tmp = path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(state, f, ensure_ascii=False)
            os.replace(tmp, path)


def update(state, agent, event, data):
    now = time.time()
    state["agent"] = agent
    subs = state.setdefault("subagents", {})
    wts = state.setdefault("worktrees", {})
    pending = state.setdefault("pending", [])
    tool = str(data.get("tool_name") or data.get("tool") or "")
    tin = data.get("tool_input") if "tool_input" in data else data.get("input", {})
    cwd = data.get("cwd") or data.get("workspace") or None
    if isinstance(cwd, list):
        cwd = cwd[0] if cwd else None

    session = data.get("session_id") or data.get("conversation_id") or data.get("thread_id")
    if event in ("SessionStart", "PreInvocation") and session and session != state.get("session"):
        source = data.get("source")
        if event == "SessionStart" and source in (None, "startup", "clear"):
            subs.clear()
            pending.clear()
        state["session"] = session

    # --- subagents ---------------------------------------------------------
    if event == "PreToolUse" and tool in SUBAGENT_TOOLS and isinstance(tin, dict):
        pending.append({
            "desc": tin.get("description") or tin.get("subagent_type") or "subagent",
            "type": tin.get("subagent_type") or "",
            "t": now,
        })
    elif event == "SubagentStart":
        sid = str(data.get("agent_id") or data.get("subagent_id") or data.get("id") or f"s{now}")
        kind = str(data.get("agent_type") or data.get("subagent_type") or "")
        pick = next((p for p in pending if kind and p.get("type") == kind), None) or (pending[0] if pending else None)
        if pick:
            pending.remove(pick)
        # Claude Code also runs internal helpers (recaps, summaries) as subagents with no
        # Agent tool call behind them: only list the ones the agent actually launched.
        if agent != "claude" or pick:
            subs[sid] = {"name": (pick or {}).get("desc") or kind or "subagent", "type": kind,
                         "status": "running", "start": now, "end": None}
    elif event == "SubagentStop":
        sid = str(data.get("agent_id") or data.get("subagent_id") or data.get("id") or "")
        kind = str(data.get("agent_type") or data.get("subagent_type") or "")
        if sid in subs:
            subs[sid].update(status="done", end=now)
        # An end with no recorded start is an internal helper (see SubagentStart): skip it.
    elif agent != "claude" and re.search(r"sub_?agent", tool, re.I):
        # Codex / Antigravity tool-shaped subagents: start on Pre, end on Post.
        key = str(data.get("tool_use_id") or data.get("call_id") or tool)
        desc = tin.get("description") or tin.get("task") or tin.get("prompt") if isinstance(tin, dict) else None
        if event == "PreToolUse":
            subs[key] = {"name": str(desc or tool)[:80], "type": tool, "status": "running", "start": now, "end": None}
        elif event == "PostToolUse":
            entry = subs.setdefault(key, {"name": str(desc or tool)[:80], "type": tool, "start": now})
            entry.update(status="done", end=now)
    if event == "Stop" and agent != "claude":
        # No reliable SubagentStop there: a finished turn ends its subagents.
        for s in subs.values():
            if s.get("status") == "running":
                s.update(status="done", end=now)

    pending[:] = [p for p in pending if now - p.get("t", 0) < 120]
    for sid in [k for k, s in subs.items()
                if (s.get("status") == "done" and now - (s.get("end") or now) > KEEP_DONE)
                or (s.get("status") == "running" and now - (s.get("start") or now) > KEEP_RUNNING)]:
        del subs[sid]

    # --- worktrees ---------------------------------------------------------
    text = text_of(tin) + " " + tool
    if event == "PostToolUse" and re.search(r"worktree", text, re.I):
        for top, branch, repo in new_worktrees(text, cwd):
            wts.setdefault(top, {"since": now}).update(branch=branch, repo=repo)
    if cwd and cwd != state.get("cwd"):
        state["cwd"] = cwd
        info = linked_worktree(cwd)
        if info:
            top, branch, repo = info
            wts.setdefault(top, {"since": now}).update(branch=branch, repo=repo)
    if event == "PostToolUse" and re.search(r"\bgit\b.*\b(checkout|switch|branch)\b", text):
        for top, w in wts.items():
            b = git(top, "branch", "--show-current")
            if b:
                w["branch"] = b
    for top in [t for t in wts if not os.path.isdir(t)]:
        del wts[top]


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
    sys.exit(0)
