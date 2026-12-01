# Herdr Spaces Tree

A layout for [Herdr App](https://herdr.dev) whose sidebar unfolds each space into the terminals and agents inside it, and each agent into the subagents and git worktrees it started.

![Herdr Spaces Tree](preview.png)

## Why

Herdr's Spaces list tells you which project you're in, and its Agents list tells you what's running, but nothing ties the two together. With a few agents per space, some working in worktrees and some fanning out into subagents, I kept losing track of which agent was where and what it had spun off. So the spaces became a tree: open a space, see everything in it, click to go there, and let the agents that need you float to the top.

## Features

- **Spaces fold open**: each space has a ▸/▾ toggle that lists every terminal and agent in it, in tab order, with its icon, its own title and its status. Click one to go straight to it, across spaces and tabs. Herdr's worktree spaces fold into their repo's space.
- **Subagents and worktrees under their agent**: while an agent works, its subagents appear under it (`◐ running`, then `✓ done` for 10 minutes), and so does every git worktree it creates or moves into, with its branch, uncommitted changes (`●3`) and commits ahead/behind (`↑1 ↓2`). Sub-agents started with `hc run` are listed too. Works with Claude Code, Codex and Antigravity through a small hook.
- **Needs you**: agents that are blocked or finished unseen, from every space, gathered above the spaces with how long they've waited. Each space gets a badge with its count, even folded. It replaces Herdr's separate Agents list and disappears when nothing needs you.
- **Edit from the list**: hover a terminal for ✎ rename and ✕ close; hover a space for ✎ rename and `+`, which opens Herdr's new-tab menu (Claude Code, Codex, a terminal, a worktree) for that space.
- **Working time**: a working agent shows a spinner and how long it has been at it; a blocked or done one shows how long it has waited.
- **Drag to move**: drag a terminal or agent row onto another space. It moves into a new tab there and keeps running.
- **Auto-unfold** (the layers button in the header): the space you're looking at opens and the one you left folds. Off by default.
- **Jump** (`cmd-j`): find any agent, terminal, sub-agent or space by name. With nothing typed, the ones that need you come first.

Everything from Herdr's own Spaces list stays: machine groups, colors, drag to reorder, the right-click menu, branch and ahead/behind.

### See it

| | |
| --- | --- |
| **Fold open and jump**<br>![Fold open and jump](docs/media/01-tree.gif) | **Rename and close**<br>![Rename and close](docs/media/02-rename-close.gif) |
| **Subagents and worktrees, live**<br>![Subagents and worktrees](docs/media/03-subagents-worktrees.gif) | **Needs you**<br>![Needs you](docs/media/04-needs-you.gif) |
| **New agent in a space**<br>![New agent in a space](docs/media/05-new-here.gif) | **Auto-unfold**<br>![Auto-unfold](docs/media/06-auto-unfold.gif) |
| **Drag to another space**<br>![Drag to move](docs/media/07-drag-move.gif) | **Jump**<br>![Jump](docs/media/08-jump.gif) |

Full-size recordings: [`docs/media/video`](docs/media/video).

## Install

Requires Herdr App 0.1.18 or newer and `python3`.

```sh
git clone --depth 1 https://github.com/treemiddle/herdr-spaces-tree && herdr-spaces-tree/install.sh
```

It copies `mods/spaces-tree`, `mods/tree-jump` and `layouts/main-tree.json` into `~/.config/herdr-app/` (or `$HERDR_APP_HOME`) and checks each mod with `herdr-app check`, adds the subagent/worktree hook to the agents you have, binds `cmd-j` unless you already use it, and switches to the layout. Every file it changes is backed up first (`*.bak-spaces-tree-<time>`). `--no-hooks` and `--no-keys` skip those parts.

Or ask your Herdr agent to add `herdr.dev/layouts/treemiddle/herdr-spaces-tree`. That gives you the tree, Needs you and Jump; subagents and worktrees need the hooks, so run `install.sh` for those.

Agents already running pick up the hooks when restarted. Codex runs hooks only with this in `~/.codex/config.toml`:

```toml
[features]
hooks = true
```

## Quick start

1. Click ▸ next to a space to see what's in it; click an agent to go there.
2. Hover a row: ✎ renames, ✕ closes, `+` starts an agent in that space.
3. Ask an agent to run subagents or `git worktree add`; they appear under it as it works.
4. When something shows under **Needs you**, click it.
5. `cmd-j` to jump anywhere.

## Keys

| Key | Does |
| --- | --- |
| `cmd-j` | Jump to any agent, terminal, sub-agent or space |
| `cmd-shift-l` | Switch layouts (Herdr's own; `main` is the default one) |

## Update

```sh
git clone --depth 1 https://github.com/treemiddle/herdr-spaces-tree && herdr-spaces-tree/install.sh
```

The same command. Your previous copies of the mods are moved to `~/.config/herdr-app/backups/`.

## Uninstall

```sh
herdr-spaces-tree/uninstall.sh
```

Switches back to `main` and removes the mods, the layout, the hooks and the `cmd-j` binding. Only what the installer added is removed.

## How subagents and worktrees are found

Herdr sees each terminal, not what happens inside an agent: subagents run in the agent's own process, and an agent that `cd`s into a worktree still reports the folder it started in. So each agent runs a small hook, [`tree-hook.py`](mods/spaces-tree/hooks/tree-hook.py), on a few events, and writes what it saw to `~/.local/state/spaces-tree/<terminal>.json`, keyed by the `HC_TERMINAL_ID` Herdr sets in every terminal. The sidebar watches that folder.

| Agent | Subagents | Worktrees |
| --- | --- | --- |
| Claude Code | `PreToolUse` (Agent/Task), `SubagentStart`, `SubagentStop`. Claude's internal helpers (recaps, summaries) are left out | `git worktree add` in a Bash call, `EnterWorktree`, or a working folder inside a linked worktree |
| Codex | `SubagentStart`, `SubagentStop`; a finished turn ends any left running | the same, from `PostToolUse` |
| Antigravity | best effort: tool calls with "subagent" in their name | the same, from `PostToolUse` |

The hook takes about 0.1 s, never blocks the agent, and exits 0 on any error.

## What it runs

- `spaces-tree`: everything the shipped `spaces` mod runs (read-only `git rev-parse`, `git symbolic-ref`, `git rev-list` in your spaces' folders, `watchFolder` on those repos, `hc machine ls --json`; Connect on a rebuilt machine runs `hc machine rm` and `hc machine add`). It adds read-only `git status --porcelain=2 --branch` in the worktrees it shows, at most every 20 s each, `mkdir -p ~/.local/state/spaces-tree`, and reads the files there.
- `tree-hook.py` (run by your agents' hooks): reads the hook's input, runs read-only `git rev-parse`, `git worktree list`, `git branch --show-current` in folders the agent used, and writes `~/.local/state/spaces-tree/<terminal>.json`.
- `tree-jump`: nothing; it only reads Herdr's live data.
- `install.sh` / `uninstall.sh`: edit `~/.claude/settings.json`, `~/.codex/hooks.json`, `~/.gemini/config/hooks.json` and Herdr's `keys.json`, touching only their own entries, after a backup.

Nothing is sent over the network.

## Limits

- Subagents and worktrees are tracked for terminals on this computer. Terminals on other machines (`hc machine`) show in the tree without them.
- A moved terminal opens in a new tab; its tab name doesn't come along.
- How long an agent has been blocked or done counts from when the sidebar saw it change, so it starts over when Herdr restarts. Working time comes from Herdr.

## Credits and license

`spaces-tree` and the layout start from Herdr App's shipped `spaces` mod and `main` layout. Apache-2.0, as Herdr App. See [NOTICE](NOTICE).
