# 리센느 월드 투어 테마 — 저작권 사용 검토용 시안

리센느 캐릭터 MAY · MINAMI · LIV · ZENA · WONI를 도트로 담은 [Herdr](https://herdr.dev) 테마입니다. Herdr는 개발자가 여러 프로젝트와 AI 작업(에이전트)을 한 화면에서 관리하는 프로그램이고, 이 테마는 그 화면을 리센느의 월드 투어처럼 꾸몄습니다.

- 비영리 제작물입니다. 판매·광고·후원 등 수익 목적이 없습니다.
- 지금은 검토용 시안으로 `develop` 브랜치에만 있고, 정식 버전(`main`)에는 넣지 않았습니다.
- 아래 영상은 실제 업무 화면이 아닌 시연용 창과 예제 프로젝트로 촬영했습니다. 자세한 설명과 들어간 이미지 목록: [검토용 안내 페이지](docs/rescene-theme/README.md)

| | |
| --- | --- |
| **1. 전체 화면**: 투어 지도 배경, 일하는 멤버(PARTY), 작업 공간 목록, 멤버 얼굴 탭<br>![전체 화면](docs/media/mascot/01-overview.gif) | **2. 리더와 크루**: 작업 공간마다 왕관 쓴 리더, 에이전트는 나머지 네 멤버가 차례로<br>![리더와 크루](docs/media/mascot/02-leader-and-crew.gif) |
| **3. 일하는 멤버**: 읽으면 책, 명령을 실행하면 터미널, 끝나면 색종이<br>![일하는 멤버](docs/media/mascot/03-mascot-at-work.gif) | **4. 도움이 필요한 멤버**: 허락을 기다리면 "!" 말풍선과 Needs you<br>![도움이 필요한 멤버](docs/media/mascot/04-mascot-needs-you.gif) |
| **5. 탭**: 탭마다 맡은 멤버의 얼굴, 탭 이름으로 멤버 고르기<br>![탭](docs/media/mascot/05-mascot-tabs.gif) | |

원본 영상(mp4): [01](docs/media/video/mascot/01-overview.mp4) · [02](docs/media/video/mascot/02-leader-and-crew.mp4) · [03](docs/media/video/mascot/03-mascot-at-work.mp4) · [04](docs/media/video/mascot/04-mascot-needs-you.mp4) · [05](docs/media/video/mascot/05-mascot-tabs.mp4)

---

# Herdr Spaces Tree

A layout for [Herdr App](https://herdr.dev) whose sidebar unfolds each space into the terminals and agents inside it, and each agent into the subagents and git worktrees it started.

![Herdr Spaces Tree](preview.png)

## Why

Herdr's Spaces list tells you which project you're in, and its Agents list tells you what's running, but nothing ties the two together. With a few agents per space, some working in worktrees and some fanning out into subagents, I kept losing track of which agent was where and what it had spun off. So the spaces became a tree: open a space, see everything in it, click to go there, and let the agents that need you float to the top.

## Features

- **Spaces fold open**: each space has a ▸/▾ toggle that lists every terminal and agent in it, in tab order, with its icon, its own title and its status. Click one to go straight to it, across spaces and tabs. Herdr's worktree spaces fold into their repo's space.
- **Subagents and worktrees under their agent**: while an agent works, its subagents appear under it (`◐ running`, then `✓ done` for 10 minutes; hover a done one for ✕ to put it away now), and so does every git worktree it creates or moves into, with its branch, uncommitted changes (`●3`) and commits ahead/behind (`↑1 ↓2`); hover one for ✕ to take it off the list (the folder stays). Sub-agents started with `hc run` are listed too. Works with Claude Code, Codex and Antigravity through a small hook; when an agent here runs without it, a line at the top says so.
- **What a row changed**: click a subagent or worktree row and a panel opens at the right with the files it changed and their diffs (added lines green, removed red). A subagent shows the files it edited (`3 files` on its row); a worktree shows everything since it forked from origin's main branch, committed or not. Hovering a row reads it ahead, so the click shows it at once; ✕ in the panel's header closes it.
- **Pull requests on worktrees**: a worktree whose branch has a pull request, or one with no branch whose commit is a pull request's head, shows its number (`#123`: green open, purple merged, grey closed). Click it to open the pull request; a merged one's worktree is dimmed. Needs [`gh`](https://cli.github.com), signed in.
- **Needs you**: agents that are blocked or finished unseen, from every space, gathered above the spaces with how long they've waited. Each space gets a badge with its count, even folded. It replaces Herdr's separate Agents list and disappears when nothing needs you.
- **Edit from the list**: hover a terminal for ✎ rename and ✕ close; hover a space for ✎ rename and `+`, which opens Herdr's new-tab menu (Claude Code, Codex, a terminal, a worktree) for that space.
- **Working time**: a working agent shows a spinner and how long it has been at it; a blocked or done one shows how long it has waited.
- **Drag to move**: drag a terminal or agent row onto another space. It moves into a new tab there and keeps running.
- **Auto-unfold** (the layers button in the header): the space you're looking at opens; spaces you already opened stay open. Off by default.
- **Jump** (`cmd-j`): find any agent, terminal, sub-agent or space by name. With nothing typed, the ones that need you come first.

Everything from Herdr's own Spaces list stays: machine groups, colors, drag to reorder, the right-click menu, branch and ahead/behind.

To have one agent ask another by the name you gave its pane ("ask review1 to check this"), see [herdr-names-tree](https://github.com/treemiddle/herdr-names-tree).

### See it

| | |
| --- | --- |
| **Fold open and jump**<br>![Fold open and jump](docs/media/01-tree.gif) | **Rename and close**<br>![Rename and close](docs/media/02-rename-close.gif) |
| **Subagents and worktrees, live**<br>![Subagents and worktrees](docs/media/03-subagents-worktrees.gif) | **Needs you**<br>![Needs you](docs/media/04-needs-you.gif) |
| **New agent in a space**<br>![New agent in a space](docs/media/05-new-here.gif) | **Auto-unfold**<br>![Auto-unfold](docs/media/06-auto-unfold.gif) |
| **Drag to another space**<br>![Drag to move](docs/media/07-drag-move.gif) | **Jump**<br>![Jump](docs/media/08-jump.gif) |
| **What a row changed**: click a subagent, then a worktree<br>![Changes panel](docs/media/09-changes-panel.gif) | |

Full-size recordings: [`docs/media/video`](docs/media/video).

## The mascot party look

`main-tree` dresses the sidebar and tabs in a pixel party of five mascots, MAY, MINAMI, LIV, ZENA and WONI, over a night-sky world tour map.

A fan-made, non-commercial theme of RESCENE's characters, kept on `develop` for review; an overview in Korean is in [docs/rescene-theme](docs/rescene-theme/README.md).

- **Party** (`mascot-party`, top of the sidebar): the agents of the space you're in, each played by a mascot. The selected session is a card: its mascot acts out what the agent is doing (thinking, reading, writing, running a command…) on a stop of the tour map (a new one every hour), next to its name, status, program and current step. The others are one-line rows, working and blocked ones first; past five the list scrolls. A tab named after a mascot (`ZENA`, `제나`, or its color, `pink`) gets that mascot. Narrower than 160 px, it's a rail of faces.
- **Tabs** (`mascot-tabs`): Herdr's tab strip, each agent tab showing its mascot's face.
- **Spaces** (`mascot-spaces`): `spaces-tree` with a leader mascot for each space (crowned, framed in its color; its agents take the other four, each once before any repeats), mascot faces on agent rows, a SPACES · DESTINATIONS header, and tree lines (`├ └ │`) from each space to its sessions and from a session to its subagents and worktrees. It shares `spaces-tree`'s settings (folds, auto-unfold) and still opens `tree-changes`.
- **Colors** (theme `mascot-tour`): navy, lavender, pink and gold from the map. The whole map, Korea to the World crown, is fitted into the terminal area (`fit: contain` on the tab block), over a blurred night sky that fills the rest of the window, so no stop is cut off or hidden under the sidebar at any window size. Terminals are 45% opaque (`terminal_opacity`) and their text is semi-bold (`font_weight` 600), so the map shows through while text stays readable.
- **Jira** (`jira` panel, and a ticket button in the spaces tree): reads `~/.config/herdr-app/jira.json`, which stays on your machine:

  ```json
  { "site": "https://your-team.atlassian.net", "keys": ["ABC"] }
  ```

  `keys` are project keys: a session named `ABC-123 …` gets a ticket button left of ✎. For another rule, give `"pattern"`, a regular expression whose first group is the key. The panel takes your email and API token from the Keychain item `herdr-jira` and shows how to add it. Without the file there's no button, and the panel says what to write.
- **Files** (`files-tree`): Herdr's Files panel plus a right-click menu (copy a path, rename, new file or folder, move to Trash, show in Finder, open in an editor, hand the path to an agent), drag to move and a file filter.

### See the mascots

Recorded in a demo window with three sample projects.

| | |
| --- | --- |
| **The look**: the tour map behind the window, the party, crowned spaces, mascot tabs<br>![The look](docs/media/mascot/01-overview.gif) | **A leader and its crew**: a new space gets a crowned leader; agents added one by one take the other four, then repeat<br>![Leader and crew](docs/media/mascot/02-leader-and-crew.gif) |
| **At work**: the mascot acts out what its agent does, editing, running a command, done<br>![At work](docs/media/mascot/03-mascot-at-work.gif) | **Needs you**: an agent waiting for an answer shows under Needs you and calls for help on its card<br>![Needs you](docs/media/mascot/04-mascot-needs-you.gif) |
| **Tabs**: each agent tab wears its mascot; a tab named `ZENA` gets ZENA<br>![Tabs](docs/media/mascot/05-mascot-tabs.gif) | |

Full-size recordings: [`docs/media/video/mascot`](docs/media/video/mascot).

## Install

Requires Herdr App 0.1.18 or newer and `python3`. Tested on macOS. On Linux, clicking a pull request needs `xdg-open`. Windows isn't supported (the hook locks its files with `fcntl`).

```sh
git clone --depth 1 https://github.com/treemiddle/herdr-spaces-tree && herdr-spaces-tree/install.sh
```

It copies the mods (`spaces-tree`, `tree-jump`, `tree-changes`, `mascot-party`, `mascot-tabs`, `mascot-spaces`, `files-tree`, `files-tree-menu`, `jira`), the `mascot-tour` theme and its background, and `layouts/main-tree.json` into `~/.config/herdr-app/` (or `$HERDR_APP_HOME`) and checks each mod with `herdr-app check`, adds the subagent/worktree hook to the agents you have, binds `cmd-j` unless you already use it, and switches to the layout. Every config file it changes is backed up next to itself first (`*.bak-spaces-tree-<time>`), and mods already there are moved to `~/.config/herdr-app/backups/spaces-tree-<time>/`. `--no-hooks` and `--no-keys` skip those parts.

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
git -C herdr-spaces-tree pull && herdr-spaces-tree/install.sh
```

Your previous copies of the mods are moved to `~/.config/herdr-app/backups/spaces-tree-<time>/`.

## Uninstall

```sh
herdr-spaces-tree/uninstall.sh
```

Switches back to `main` and removes the mods, the layout, the hooks and the `cmd-j` binding. Only what the installer added is removed. A hooks file the installer created is moved aside once nothing is left in it. Backups stay: `*.bak-spaces-tree-<time>` next to each config file and old mods in `~/.config/herdr-app/backups/`.

## How subagents and worktrees are found

Herdr sees each terminal, not what happens inside an agent: subagents run in the agent's own process, and an agent that `cd`s into a worktree still reports the folder it started in. So each agent runs a small hook, [`tree-hook.py`](mods/spaces-tree/hooks/tree-hook.py), on a few events, and writes what it saw to `~/.local/state/spaces-tree/<terminal>.json`, keyed by the `HC_TERMINAL_ID` Herdr sets in every terminal. The sidebar watches that folder.

| Agent | Subagents | Files a subagent changed | Worktrees |
| --- | --- | --- | --- |
| Claude Code | `PreToolUse` (Agent/Task) starts the row, `SubagentStart`/`SubagentStop` follow it, and `PostToolUse` ends one that never reports them (web-fetch). Claude's internal helpers (recaps, summaries) are left out | `Edit`, `Write`, `MultiEdit`, `NotebookEdit` carrying the subagent's `agent_id` | `git worktree add` in a Bash call, `EnterWorktree`, or a working folder inside a linked worktree |
| Codex | `SubagentStart`, `SubagentStop`, named after `spawn_agent`'s task; a finished turn ends any left running | `apply_patch` carrying the subagent's `agent_id` (its `*** Update/Add/Delete File:` lines) | the same, from `PostToolUse` |
| Antigravity | `invoke_subagent` (`PostToolUse`); the subagent runs as a conversation of its own, which ends it with its `Stop`, or when the agent kills it (`manage_subagents`) | `edit_file`, `write_file` and the like in that conversation | the same, from `PostToolUse` |

Interactive Codex runs its hooks from a shared `codex app-server` daemon, whose `HC_TERMINAL_ID` is the terminal that started the daemon. So when a Codex session starts, the hook pairs it with the Codex terminal that started last (`hc ls`, `hc get`, `ps`) and keeps the pair in `codex-sessions.json`.

The hook takes about 0.1 s, never blocks the agent, and exits 0 on any error.

## What it runs

- `spaces-tree`: everything the shipped `spaces` mod runs (read-only `git rev-parse`, `git symbolic-ref`, `git rev-list` in your spaces' folders, `watchFolder` on those repos, `hc machine ls --json`; Connect on a rebuilt machine runs `hc machine rm` and `hc machine add`). It adds read-only `git status --porcelain=2 --branch` in the worktrees it shows, at most every 20 s each, `gh pr view --json number,url,state,title` there at most every 3 minutes each (when `gh` is installed; for a worktree with no branch, `git rev-parse HEAD` and `gh pr list --search <its commit>` instead when `gh pr view` finds none), `uname` once and then `open <url>` (`xdg-open <url>` off macOS) when you click a pull request, `mkdir -p ~/.local/state/spaces-tree`, and reads the files there; for terminals on another machine, one `sh` there at most every 5 s prints the same folder's files for those terminals. Every minute it reads your agents' hook settings (the files `install.sh` edits, and `~/.codex/config.toml`) to see whether the hook is in them. It reads `~/.config/herdr-app/jira.json` every 10 s, and runs `open <site>/browse/<key>` when you click a ticket button.
- `mascot-spaces`: everything `spaces-tree` runs, and it reads `spaces-tree`'s saved state once.
- `mascot-party`: `hc read` on each working agent of the shown space, every 1.5 s, to tell what it is doing.
- `mascot-tabs`: nothing; it only reads Herdr's live data, and the tab strip's saved panels once.
- `jira`: `security find-generic-password -s herdr-jira` for your email and token, then HTTPS requests to your Jira site (`/rest/api/3/myself`, `/rest/api/3/search/jql`) when it starts and every 5 minutes while the window is shown; `open <url>` when you click an issue.
- `files-tree`: one `sh` per folder it lists (on that folder's machine), read-only `git status` in the repo, `uname` once. The menu's actions run what they say (`mv`, `mkdir`, `cp -R`, moving to the Trash, `open`), and saving an open file writes it.
- `tree-hook.py` (run by your agents' hooks): reads the hook's input, runs read-only `git rev-parse`, `git worktree list`, `git branch --show-current` in folders the agent used, and writes `~/.local/state/spaces-tree/<terminal>.json`. When a Codex session starts it also runs `hc ls`, `hc get` and `ps`.
- `tree-changes`: for the row you click or hover, read-only `git rev-parse`, `git symbolic-ref`, `git merge-base`, `git rev-list --count`, `git diff --name-status`/`--numstat`, `git ls-files --others` and `git diff -- <file>` in that folder (on the machine whose agent the row belongs to), and every 4 s while it's shown and the window is in use.
- `tree-jump`: nothing; it only reads Herdr's live data.
- `install.sh` / `uninstall.sh`: edit `~/.claude/settings.json`, `~/.codex/hooks.json`, `~/.gemini/config/hooks.json` and Herdr's `keys.json`, touching only their own entries, after a backup.

Only `gh pr view` and, for a worktree with no branch, `gh pr list --search <its commit>` reach the network (GitHub, as your `gh` login), and the Jira panel (your Jira site, with your Keychain token); nothing else is sent anywhere.

## Limits

- Agents on other machines (`hc machine`) show their subagents and worktrees when the hook is installed there too (run `install.sh` on that machine). Their worktree rows leave out `●N`, ahead/behind and the pull request.
- Two interactive Codex sessions started within the same few seconds can be paired with each other's terminal.
- A moved terminal opens in a new tab; its tab name doesn't come along.
- How long an agent has been blocked or done counts from when the sidebar saw it change, so it starts over when Herdr restarts. Working time comes from Herdr.

## Credits and license

`spaces-tree` and the layout start from Herdr App's shipped `spaces` mod and `main` layout. Apache-2.0, as Herdr App. See [NOTICE](NOTICE).

`mascot-tabs` and `files-tree` start from Herdr App's shipped `tabs` and `files` mods (Apache-2.0). The ticket and refresh icons are [Lucide](https://lucide.dev) icons (ISC).

Images are not covered by the Apache License:

- The five mascots (`mods/mascot-party/poses` and `faces`) are pixel sprites drawn from a mascot illustration found online. Their motions (`sprites`) are made from those poses by `build/build_sprites.py`, with props (a book, a pencil, a terminal, a globe, sparkles, Zzz, "!", confetti) drawn there. The mascots and their names belong to their respective owners; they aren't the contributor's own characters.
- `backgrounds/mascot-tour-wide.png` is the mascots' world tour map that treemiddle made with AI image generation, widened with its own night sky.
- `backgrounds/mascot-tour-map.png` (the map without the widened edges, faded out at its border) and `backgrounds/mascot-tour-sky.png` (the whole picture blurred and darkened) are made from it with ffmpeg; they are what the layout shows.
- The card backdrops (`mods/mascot-party/backdrops`) and the strip behind an empty party (`mods/mascot-party/tour`) are cut from that map.

If you hold the rights to one of these pictures and want it removed, please open an issue.
