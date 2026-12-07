# spaces-tree

Herdr's sidebar, where each space folds open into the terminals and agents inside it, and each agent into the subagents and git worktrees it started. Above the spaces, a "Needs you" list gathers every agent that is blocked or finished unseen. Rows rename, close, start agents and move between spaces from the list; ⌘J finds any agent, terminal or space.

![spaces-tree](preview.png)

## What you see

Herdr's `main` layout, with the sidebar's two lists (Spaces, Agents) replaced by one `spaces-tree` block filling the space between the brand block and the footer (268px wide).

- **Header** (31px): "Spaces" in 11.5px dim text; at the right a layers icon (auto-unfold, accent color when on) and `+` (new space).
- **Missing hooks** (only when an agent on this computer runs without them): a 26px row with a hover background: `git-branch.svg`, "Install hooks to see subagents · <agent names>" in 11.5px muted text, and an ✕ that hides it for good (`spaces-tree.hooks-hint-off`).
- **Needs you** (only when something needs you): a 24px heading "Needs you" with the count, then up to 6 rows of 26px (then "+N more"): a 7px status dot (blocked red, done blue), the agent's icon, its name (pane name, else the tab's name when named, else its title), its space's name and how long it has waited, all dim except the name. A 1px border line under it.
- **Spaces**: the shipped `spaces` rows (30px; 18px colored avatar, name, repo · branch, ↑ahead ↓behind), each with a 16px chevron (▸/▾) on the left when it has anything to fold. On the right, a pill badge (16px high, white bold 10.5px, red when any agent in it is blocked, else blue) with the number of blocked + done agents.
- **Unfolded space**: its terminal panes in tab, then pane order, 26px rows indented 30px (52px under a worktree space): program icon (13px), label (pane name, else agent title, else terminal title, else program name), the tab's name when the space has several tabs and that tab was named, then the status: working = elapsed time + spinning `spinner.svg` in the working color; blocked/done = elapsed time + dot; idle = dot.
- **Under each agent** (24px rows, indented 14px more, starting with a dim `└`):
  - Herdr sub-agents (`terminals()` whose `parent` is this terminal and that have no pane): icon, name, status dot.
  - Hook-reported subagents: `◐` (running, working color) or `✓` (done, dim), the task description, the subagent type, and `running`/`done`.
  - Hook-reported worktrees: `git-branch.svg`, branch (the folder name when it has none: made with `--detach`), folder name when different, then `●N` (uncommitted, ansi3), `↑N` (ansi2), `↓N` (ansi1), then the pull request `#N` (11px; OPEN ansi2, MERGED ansi5, else dim). A merged one's row is drawn in the dim color.
- Worktree spaces (Herdr's `└─` rows under their repo's space) fold into that space and show after its terminals, with their own chevron, `●N` and `#N`; a merged one's name is dim.
- **⌘J** (`tree-jump`, a 560px popup at the top, 70% of the window high): a search field, then up to 60 rows of 32px: icon, name, space · branch, status (spinner or dot).

## How it behaves

- **Chevron**: folds/unfolds the space (mouse-down, so it doesn't select the space). Folded state is kept in the mod's localStorage (`spaces-tree.open`).
- **Click a terminal row**: `pane.focus {pane}` (switches space and tab). Sub-agent row: `agent.focus {terminal}`. Subagent row: focuses its agent. Worktree row: selects the space whose folder is that worktree, else focuses its agent.
- **Hover a terminal row**: the status gives way to ✎ (`pane.rename {pane}`: Herdr asks for the name) and ✕ (`pane.close {pane}`). Sub-agent rows: ✕ = `terminal.kill`. Done subagent rows: ✕ hides the row (`spaces-tree.hidden`, `<terminal>:<id>`, forgotten once the hook forgets it). Worktree rows without a space: a folder-plus button = `space.new {folder}`. Worktree rows: ✕ hides the row, not the folder (`<terminal>:wt:<folder>:<since>`, so a worktree the hook records again later shows again).
- **Hover a space row**: the badge gives way to `+` (selects the space, then opens the shipped `new-menu` popup, 250×512) and ✎ (`space.rename {id}`).
- **Drag a terminal row onto another space's row** (same machine): the target gets a 1px accent border; on release `terminal.park`, then after 400ms `space.select`, then after 200ms `terminal.keep {place: "tab"}`. Space rows still drag to reorder as in the shipped mod.
- **Auto-unfold** (layers button, `spaces-tree.auto`): when the shown space changes, it (and its repo's space) unfolds; spaces already open stay open.
- **Pull request** `#N`: click runs `open <url>` (`xdg-open` when `uname` isn't `Darwin`) (the row's own click doesn't fire). Tooltip: number, title, state.
- **Needs you** rows: click selects the space and focuses the pane. Order: blocked first, then done, oldest first.
- **Statuses**: working (spinner + time since it started working, seeded from the tab's `working_since`), blocked (red), done (blue, until seen), idle (dot only). Times for other statuses count from when the mod saw the change.
- **⌘J**: type to filter (name ×2, space/branch, program), ↑/↓, Enter, Esc, or click. Empty: terminals (blocked, done, working, idle), then sub-agents, then spaces.
- Subagents done more than 10 minutes ago drop off; worktree git status refreshes every 20s at most and pull requests every 3 minutes (every 5s tick checks); hook settings are read every minute.

## Built from

- Layout `layouts/main-tree.json`: `layout.clone` of `main`; the `sidebar-lists` column holds one block `spaces` with `{ "mod": "spaces-tree" }`; the `agents` block is removed.
- `mods/spaces-tree/main.js`: `mod.clone` of the shipped `spaces` (0.1.18), extended. Uses `spaces()`, `panes()`, `agents()`, `terminals()`, `focused()`, `readTextFile`, `watchFolder`, `exec` (`git status --porcelain=2 --branch` and `gh pr view --json number,url,state,title` in worktrees (for one with no branch: `git rev-parse HEAD`, then `gh pr list --search <sha> --state all` and the pull request whose `headRefOid` is that commit), trying `gh`, `/opt/homebrew/bin/gh`, `/usr/local/bin/gh`; `uname` once, then `open <url>` or `xdg-open <url>`; `mkdir -p` its state folder), `hc(["machine","ls","--json"])`, `openOverlay` (`new-menu`, `menu`), and the commands named above. Icons from the shipped `mods/workspace-chrome/*.svg` (`chevron-*`, `square-pen`, `x`, `plus`, `layers`, `git-branch`, `folder-plus`, `spinner`).
- `mods/spaces-tree/hooks/tree-hook.py`: run by the agents' hooks as `python3 tree-hook.py <claude|codex|agy> [event]`. Keys state by `HC_TERMINAL_ID` in `~/.local/state/spaces-tree/<terminal>.json` (`{agent, session, cwd, subagents: {id: {name, type, status, start, end}}, worktrees: {path: {branch, repo, since}}, pending}`), written atomically under a lock. Claude Code: `SessionStart`, `PreToolUse` (Agent|Task), `SubagentStart`, `SubagentStop`, `PostToolUse` (Bash|EnterWorktree|ExitWorktree|Agent|Task|Edit|Write|MultiEdit|NotebookEdit), `PostToolUseFailure` (Agent|Task). Codex: `SessionStart`, `SubagentStart`, `SubagentStop`, `PostToolUse` (`*spawn_agent`'s `task_name` names the next `SubagentStart`), `Stop`. Antigravity: `PreInvocation`, `PostToolUse` (*), `Stop`, printing `{}` (`{"decision":""}` on Stop); its input is camelCase (`hookEventName`, `toolCall: {name, args, id}`), and `invoke_subagent` starts a subagent on `PostToolUse`. A subagent's file edits go to its `files` list (Claude/Codex by `agent_id`, Antigravity by `conversationId`).
- `mods/tree-changes/main.js`: a block in the `panel-body` stack (`layouts/main-tree.json`), shown by spaces-tree on a row click (`setShared("spaces-tree.view", {kind, title, folder|files, at})`, then `layout.select {stack: "panel-body", child: "tree-changes"}` and `layout.show {id: "panel"}`, again 350 ms later because the tab bar restores each space's panel when the click moves to another space). One `sh -c` exec lists root, fork point (nearest of origin/HEAD, origin/develop, origin/main, origin/master by `rev-list --count`; remembered 5 minutes per folder) and `diff --name-status`; then `--numstat`, `ls-files --others` and the first file's diff run in parallel. Results are kept in `globalThis[Symbol.for("spaces-tree.tree-changes.v2")]`, shared with spaces-tree, which sets `.wanted` on hover so a hidden panel (still alive) reads the row ahead. A braille spinner shows after 250 ms; ✕ = `layout.hide {id: "panel"}`. Diff rows: tinted, a 3px bar, sign and line number in `ansi2` (added) / `ansi1` (removed).
- `mods/tree-jump/main.js`: overlay mod (`mod.json` overlay popup), opened by `keys.json` `cmd-j` → `mod.open:tree-jump`.

## Watch out

- Every timer callback must use the `cx` it is given; the click's `cx` is gone by the time a `cx.timer.after` fires (the drag move silently stopped after `terminal.park`).
- Claude Code runs internal helpers as subagents with no Agent tool call: only a `SubagentStart` matched to a pending Agent/Task call is listed, and a `SubagentStop` with no recorded start is ignored. The row starts at the Agent call (keyed by `tool_use_id`) and moves to the subagent's id at `SubagentStart`; some (web-fetch) send no `SubagentStart`/`SubagentStop`, so a `PostToolUse` that isn't `async_launched` ends the row, and a refused call (`PostToolUseFailure`) drops it.
- A worktree space's row already shows ahead/behind from the shipped git tail; add only `●N` there.
- Unnamed tabs are called by their number; don't show the tab name unless `named`.
- `pane.rename`/`space.rename` without a name make Herdr ask for it; don't build your own prompt.
- Antigravity runs each subagent as a conversation of its own, and the parent's turn ends (`Stop`) before it does: bind the first new `conversationId` seen within a minute of `invoke_subagent` (before or after it) to that row, end the row at that conversation's `Stop` or when `manage_subagents` kills that conversation (`Action` `kill`, `ConversationIds`; a killed conversation reports no `Stop`), and let the parent's `Stop` end only rows with no conversation.
- A listing in one exec beats several: each exec costs more than the git it runs. The repo's origin/HEAD may be master while work forks from develop: take the nearest fork point, or a worktree lists thousands of files and the panel stalls.
- Another machine's terminals (`<machine>/<id>`): their hook files are read there in one `exec(..., {on: machine})` per machine, at most every 5 s, and kept while the machine is away. Their rows' panel runs git there too (`on` in the shared view). Worktree `●N`/`#N` badges stay this computer's only.
- Antigravity's `manage_subagents` only checks on running subagents: only `invoke_subagent` starts a row.
- Interactive Codex runs hooks from a shared `codex app-server` daemon, so `HC_TERMINAL_ID` there is the terminal that started the daemon. On `SessionStart` the hook pairs the session with the local Codex terminal whose foreground process started last (`hc ls --json`, `hc get --json` → `foreground.pid`, `ps -o etime=`) and keeps the pair in `codex-sessions.json` (last 200).
- The Herdr app started from the Dock may lack Homebrew in `PATH`: look for `gh` in its usual places.
- An agent's working folder doesn't follow `cd`, so worktrees are found from `git worktree add` in tool input (a linked worktree whose `.git` file is < 3 minutes old) and from a hook's `cwd` inside a linked worktree.

## Done when

- `herdr-app check mods/spaces-tree`, `mods/tree-jump` and `mods/tree-changes` pass; `layout.switch {"name":"main-tree"}` shows one sidebar list.
- A space with two agents shows ▸; clicking it lists both; clicking the second focuses its pane in its tab.
- ✎ on a terminal row asks for a name and the row shows it; ✕ closes the pane and the row goes.
- A Claude Code agent asked to run two Explore subagents and `git worktree add` shows two `◐ … running` rows that turn `✓ … done`, and a `feature/...` row with `●1` after it writes an uncommitted file.
- A worktree whose branch has a merged pull request shows a purple `#N` and a dim row; clicking `#N` opens it.
- With an agent whose hooks are missing, the missing-hooks row names it; ✕ hides it.
- A done subagent row's ✕ removes it at once.
- An agent on another machine shows its subagents, and a subagent row's click lists the files it changed there.
- An agent waiting on a permission prompt appears under "Needs you" and gives its space a red badge; answering it removes both.
- Dragging a shell row onto another space moves it to a new tab there, still running.
- ⌘J lists agents, terminals and spaces; clicking one goes there.
