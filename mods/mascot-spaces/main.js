// Mascot spaces: the spaces tree (mods/spaces-tree, cloned 2026-12-16) dressed as the stops of the mascots' world tour,
// SPACES · DESTINATIONS: each space is led by one of the mascots, crowned, a size up from its agents and framed in the mascot's
// own color (picked by the space's id, so spaces with one name differ and reordering changes nothing); an agent's row shows its mascot's
// face (shared "mascot.party", given by mods/mascot-party; faces in mods/mascot-party/faces/); the shown space has a
// gold frame and the header reads SPACES · DESTINATIONS. A space's sessions hang from it on tree lines (├ └), and
// what hangs under a session (sub-agents, worktrees) on its own. Everything else is the spaces tree as cloned, with its keys
// (spaces-tree.*), so it keeps its state and still drives tree-changes.
// Workspace spaces: stable colored avatars, worktrees under their checkout,
// grouped by machine when more than one is known. After a space's name, the repo
// its first terminal is in now, only where unusual: branch, ahead/behind. Agent state lives in the agents list, not here. Click to
// switch, right-click for its menu, drag to reorder.

// spaces-tree: each space folds open (▸/▾) to list its terminals and agents;
// clicking one goes straight to it (pane.focus).

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { spaces, machines, panes, agents, focused, terminals, readTextFile, home, run, openOverlay, exec, hc, theme, shared, setShared, watchFolder, window, layout, appHome } from "herdr";

const OPEN_KEY = "spaces-tree.open";
const AUTO_KEY = "spaces-tree.auto"; // "1": the shown space unfolds by itself, the one left folds
const WT_STALE_MS = 20000; // how old a worktree's git status may get before it's asked again
const ATTENTION_MAX = 6; // rows in "Needs you" before it says "+N more"
const HIDDEN_KEY = "spaces-tree.hidden"; // rows put away by hand: "<terminal>:<subagent id>", "<terminal>:wt:<folder>:<since>"
const HINT_KEY = "spaces-tree.hooks-hint-off"; // "1": the missing-hooks line was dismissed
const PR_STALE_MS = 3 * 60 * 1000; // how old a worktree's pull request may get before it's asked again
const GH_PATHS = ["gh", "/opt/homebrew/bin/gh", "/usr/local/bin/gh"]; // the Dock's PATH often lacks Homebrew
// The Jira button: a session whose name holds one of your Jira keys ("ABC-123") gets a button, left of Rename, that
// opens the ticket. Your site and the rule for the name live in your own file, never in this code:
//   ~/.config/herdr-app/jira.json   { "site": "https://your-team.atlassian.net", "keys": ["ABC", "XYZ"] }
// "keys" are project keys (ABC matches ABC-123, any case). For any other rule, give "pattern" instead: a regular
// expression (case-insensitive) whose first group is the key. No file, no site, or neither keys nor pattern: no button.
// The file is read again every few seconds, so an edit shows without a restart.
const JIRA_FILE = "jira.json";
const JIRA_EVERY = 10_000;
function parseJira(text) {
  let c;
  try { c = JSON.parse(text ?? ""); } catch { return null; }
  const site = typeof c?.site === "string" ? c.site.trim().replace(/\/+$/, "") : "";
  if (!/^https?:\/\/[^\s/]+/.test(site)) return null;
  let re = null;
  if (typeof c.pattern === "string" && c.pattern) { try { re = new RegExp(c.pattern, "i"); } catch {} }
  const keys = Array.isArray(c.keys) ? c.keys.filter((k) => typeof k === "string" && /^[A-Za-z][A-Za-z0-9_]*$/.test(k)) : [];
  if (!re && keys.length) re = new RegExp(`(?:^|[^A-Za-z0-9])((?:${keys.join("|")})-\\d+)`, "i");
  return re ? { site, re } : null;
}
const jiraKey = (jira, text) => {
  const m = jira?.re.exec(String(text ?? ""));
  return m ? (m[1] ?? m[0]).toUpperCase() : null;
};
// Where each agent's hooks live, relative to home, and how a live agent's program names it.
const HOOK_FILES = { claude: ".claude/settings.json", codex: ".codex/hooks.json", agy: ".gemini/config/hooks.json" };
const AGENT_NAMES = { claude: "Claude Code", codex: "Codex", agy: "Antigravity" };
let opener; // "open" on macOS, else "xdg-open"
async function openUrl(url) {
  opener ??= (await exec("uname", []).catch(() => null))?.stdout?.trim() === "Darwin" ? "open" : "xdg-open";
  exec(opener, [url]).catch(() => {});
}
function agentKind(program) {
  const k = `${program?.key ?? ""} ${program?.name ?? ""}`.toLowerCase();
  if (k.includes("claude")) return "claude";
  if (k.includes("codex")) return "codex";
  if (k.includes("antigravity") || /\bagy\b/.test(k)) return "agy";
  return null;
}

// "3m", "1h", "2d"
function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// `git status --porcelain=2 --branch` -> { dirty, ahead, behind }
function parseStatus(out) {
  let dirty = 0, ahead = 0, behind = 0, detached = false;
  for (const line of out.split("\n")) {
    const ab = /^# branch\.ab \+(\d+) -(\d+)/.exec(line);
    if (ab) { ahead = Number(ab[1]); behind = Number(ab[2]); }
    else if (line === "# branch.head (detached)") detached = true;
    else if (line && !line.startsWith("#")) dirty++;
  }
  return { dirty, ahead, behind, detached };
}
// Written by hooks/tree-hook.py (Claude Code, Codex, Antigravity hooks), one file per terminal.
const BRIDGE_DIR = () => `${home()}/.local/state/spaces-tree`;
const REMOTE_MS = 5000; // another machine's hook files are read at most this often
// Prints each named terminal's hook file on the machine it runs on, behind a marker line.
const REMOTE_READ = 'cd "$HOME/.local/state/spaces-tree" 2>/dev/null || exit 0; for id; do [ -f "$id.json" ] && { printf "\\n@@spaces-tree@@ %s\\n" "$id"; cat "$id.json"; }; done; exit 0';
const SHOW_DONE_MS = 10 * 60 * 1000; // finished subagents stay listed this long
const base2 = (path) => path.replace(/\/+$/, "").split("/").pop();
const real = (path) => (path ?? "").replace(/^\/private(?=\/)/, "").replace(/\/+$/, "");

const FACE_CHIP = "#7d72b8"; // a mid-tone behind the faces, so the white and the black mascot both stand out
// An agent's mascot face (mods/mascot-party), else its program's icon.
function mascotIcon(terminal, p, size, color) {
  const id = p?.agent && terminal ? (shared("mascot.party") ?? {})[terminal] : null;
  if (typeof id === "string" && /^[a-z]+$/.test(id)) {
    return div().size(size + 7).flex_none().rounded(4).bg(FACE_CHIP).flex().items_center().justify_center()
      .child(image(`mods/mascot-party/faces/${id}.png`).w(size + 3).h(size + 3));
  }
  return programIcon(p, size, color);
}
// The mascots and their colors (as mods/mascot-party/lib.js ROSTER).
const LEADERS = { yellow: "#ffd36a", blue: "#a8dcff", white: "#f6efe0", pink: "#ffb0dc", black: "#8fe39b" };
// Each space keeps the mascot that leads it (shared "mascot-spaces.leaders", as space.colors), a new one the least used.
function leaderIcon(w) {
  const id = (shared("mascot-spaces.leaders") ?? {})[w.id] ?? "yellow";
  return div().relative().w(22).h(26).flex_none()
    .child(div().absolute().left(0).bottom(0).size(22).rounded(5).border(2).border_color(LEADERS[id] ?? GOLD).bg(FACE_CHIP)
      .flex().items_center().justify_center().child(image(`mods/mascot-party/faces/${id}.png`).size(16)))
    .child(image("mods/mascot-spaces/crown.png").absolute().left(4).top(-1).w(14).h(6.5));
}
const GOLD = "#ffd36a"; // the tour map's gold
// Tree lines (├ └ │) before a space's sessions and what hangs under them: an elbow box 16 wide, its line 4 in.
const LINE = (t) => `${String(t.dim ?? "#9c90cf").slice(0, 7)}a0`;
function elbow(t, last, h) {
  const c = LINE(t);
  return div().relative().flex_none().w(16).h(h).mr(-3)
    .child(div().absolute().left(4).top(0).w(1).h(last ? Math.ceil(h / 2) : h).bg(c))
    .child(div().absolute().left(4).top(Math.floor(h / 2)).w(12).h(1).bg(c));
}
// a parent's line passing by a row (at x from the row's left)
const rail = (t, x, h) => div().absolute().left(x).top(0).w(1).h(h).bg(LINE(t));
// The program's icon: a one-color glyph or a picture (same rule as the agents list).
function programIcon(p, size, color) {
  if (!p?.icon) return div().size(size).flex_none();
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
const rowHeight = ({ tree }) => (tree ? 28 : 30);
const RAIL_CELL = 32;
// A space's name and its git tail never shrink below this, so a short one ("api")
// stays readable instead of turning into an ellipsis next to a long branch.
const SIDE_MIN = 48;
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

// Keep the whole leading emoji in the avatar (same rule in spaces and picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;
function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}

// A space speaks up only when something in it needs you.
export function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

export function tone(t, status) {
  return t[status] ?? t.unknown;
}

export default class Spaces extends View {
  init(_props, cx) {
    // your Jira site and keys (see JIRA_FILE), read now and again every few seconds
    this.jira = null;
    this.jiraText = undefined;
    const loadJira = (cx) => cx.spawn(async (cx) => {
      const text = await readTextFile(`${appHome()}/${JIRA_FILE}`).catch(() => null);
      if (text === this.jiraText) return;
      this.jiraText = text;
      this.jira = parseJira(text);
      cx.notify();
    });
    loadJira(cx);
    cx.timer.every(JIRA_EVERY, loadJira);
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.scroll = ScrollHandle.new(); // the list's position: the active space is brought into view through it
    this.activeAt = -1; // the active space's place among the list's children (headers and rows), -1 when not drawn
    this.machines = [];
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    try { this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]")); } catch { this.folded = new Set(); }
    try { this.open = new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? "[]")); } catch { this.open = new Set(); }
    this.bridge = {}; // terminal -> { subagents, worktrees } from the agent hooks
    this.remoteBridge = {}; // machine -> { files: {terminal: hook file}, at, busy }
    this.terms = [];
    try { this.auto = localStorage.getItem(AUTO_KEY) === "1"; } catch { this.auto = false; }
    this.since = {}; // terminal -> { s, at }: its status and since when
    this.wtGit = {}; // worktree folder -> { dirty, ahead, behind, at }
    this.wtBusy = new Set();
    this.wtPr = {}; // worktree folder -> { number, url, state, title, at }, { at } when it has none
    this.prBusy = new Set();
    this.gh = undefined; // the gh that runs, null when none does
    try { this.hidden = new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]")); } catch { this.hidden = new Set(); }
    try { this.hintOff = localStorage.getItem(HINT_KEY) === "1"; } catch { this.hintOff = false; }
    // Once: the spaces tree's own saved state (open spaces, hidden rows, folded machines, …), so the clone starts
    // where the original left off.
    if (localStorage.getItem("mascot-spaces.imported") !== "1") {
      cx.spawn(async (cx) => {
        try {
          const text = await readTextFile(`${appHome()}/data/spaces-tree/store.json`);
          const old = text ? JSON.parse(text) : null;
          if (old && typeof old === "object" && !Array.isArray(old)) {
            for (const [k, v] of Object.entries(old)) if (typeof v === "string") localStorage.setItem(k, v);
            const list = (k) => { try { const v = JSON.parse(old[k] ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
            if (OPEN_KEY in old) this.open = new Set(list(OPEN_KEY));
            if (HIDDEN_KEY in old) this.hidden = new Set(list(HIDDEN_KEY));
            if ("machines.folded" in old) this.folded = new Set(list("machines.folded"));
            if (AUTO_KEY in old) this.auto = old[AUTO_KEY] === "1";
            if (HINT_KEY in old) this.hintOff = old[HINT_KEY] === "1";
          }
        } catch {}
        localStorage.setItem("mascot-spaces.imported", "1");
        cx.notify();
      });
    }
    this.hookOk = {}; // claude | codex | agy -> its hooks call tree-hook.py
    this.checkHooks(cx);
    cx.timer.every(60000, (cx) => this.checkHooks(cx));
    this.dragKid = null; // { terminal, space, machine, label } while a terminal row is dragged
    this.dropOver = null;
    this.watchBridge(cx);
    cx.timer.every(5000, (cx) => cx.spawn(async (cx) => {
      await this.loadBridge();
      await this.refreshWorktreeGit();
      cx.notify();
      await this.refreshPrs();
      cx.notify();
    }));
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => this.refreshMachines(cx));
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => this.checkNew(cx));
  }

  // The hook files of the terminals shown here. Another machine's are read in one exec there,
  // at most every REMOTE_MS; while it is away its rows keep what it last showed.
  async loadBridge() {
    const all = [...new Set(panes().map((p) => p.terminal).filter(Boolean))];
    const ids = all.filter((id) => !id.includes("/"));
    const next = {};
    await Promise.all(ids.map(async (id) => {
      try {
        const text = await readTextFile(`${BRIDGE_DIR()}/${id}.json`);
        if (text) next[id] = JSON.parse(text);
      } catch {}
    }));
    const byMachine = {};
    for (const a of all.filter((id) => id.includes("/"))) {
      const cut = a.lastIndexOf("/");
      (byMachine[a.slice(0, cut)] ??= []).push(a.slice(cut + 1));
    }
    await Promise.all(Object.entries(byMachine).map(([m, mids]) => this.loadRemoteBridge(m, mids)));
    for (const [m, got] of Object.entries(this.remoteBridge)) {
      for (const id of byMachine[m] ?? []) if (got.files[id]) next[`${m}/${id}`] = got.files[id];
    }
    this.bridge = next;
    // Hidden subagents and worktrees the hooks have since forgotten need not be remembered either.
    const known = new Set(Object.entries(next).flatMap(([id, br]) => [
      ...Object.keys(br?.subagents ?? {}).map((sid) => `${id}:${sid}`),
      ...Object.entries(br?.worktrees ?? {}).map(([top, wt]) => `${id}:wt:${top}:${wt.since}`),
    ]));
    const kept = [...this.hidden].filter((k) => known.has(k) || !next[k.split(":")[0]]);
    if (kept.length !== this.hidden.size) {
      this.hidden = new Set(kept);
      try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(kept)); } catch {}
    }
  }

  async loadRemoteBridge(machine, ids) {
    const was = this.remoteBridge[machine];
    if (was && (was.busy || Date.now() - was.at < REMOTE_MS)) return;
    const got = this.remoteBridge[machine] = { files: was?.files ?? {}, at: was?.at ?? 0, busy: true };
    try {
      const r = await exec("sh", ["-c", REMOTE_READ, "sh", ...ids], { on: machine, timeout: 4000 });
      if (r.code === 0) {
        const files = {};
        for (const part of r.stdout.split("\n@@spaces-tree@@ ").slice(1)) {
          const cut = part.indexOf("\n");
          try { files[part.slice(0, cut)] = JSON.parse(part.slice(cut + 1)); } catch {}
        }
        got.files = files;
      }
    } catch {}
    got.at = Date.now();
    got.busy = false;
  }

  // Worktree folders on this computer: those agents' hooks reported and worktree spaces.
  worktreeFolders() {
    const out = new Set();
    for (const [id, br] of Object.entries(this.bridge)) {
      if (!id.includes("/")) for (const top of Object.keys(br?.worktrees ?? {})) out.add(top);
    }
    for (const [k, g] of Object.entries(this.git)) {
      const [on, folder] = JSON.parse(k);
      if (g?.linked && !on && folder) out.add(folder);
    }
    return [...out];
  }

  // Uncommitted changes and ahead/behind for each worktree, at most every WT_STALE_MS.
  async refreshWorktreeGit() {
    const now = Date.now();
    const due = this.worktreeFolders().filter((f) => !this.wtBusy.has(f) && now - (this.wtGit[f]?.at ?? 0) > WT_STALE_MS);
    for (const f of due) {
      this.wtBusy.add(f);
      try {
        const r = await exec("git", ["status", "--porcelain=2", "--branch"], { cwd: f, timeout: 4000 });
        this.wtGit[f] = r.code === 0 ? { ...parseStatus(r.stdout), at: Date.now() } : { at: Date.now() };
      } catch {
        this.wtGit[f] = { at: Date.now() };
      }
      this.wtBusy.delete(f);
    }
  }

  // "●3 ↑1 ↓2": changes, then commits ahead/behind its upstream.
  // dirtyOnly: a worktree space's row already shows ahead/behind (gitTail).
  wtBadges(folder, t, dirtyOnly = false) {
    const s = this.wtGit[real(folder)] ?? this.wtGit[folder];
    if (!s) return [];
    const out = [];
    if (s.dirty > 0) out.push(div().flex_none().text_size(11).text_color(t.ansi3).child(`●${s.dirty}`));
    if (dirtyOnly) return out;
    if (s.ahead > 0) out.push(div().flex_none().text_size(11).text_color(t.ansi2).child(`↑${s.ahead}`));
    if (s.behind > 0) out.push(div().flex_none().text_size(11).text_color(t.ansi1).child(`↓${s.behind}`));
    return out;
  }

  async ghPath() {
    if (this.gh !== undefined) return this.gh;
    for (const p of GH_PATHS) {
      try {
        const r = await exec(p, ["--version"], { timeout: 4000 });
        if (r.code === 0) return (this.gh = p);
      } catch {}
    }
    return (this.gh = null);
  }

  // Each worktree's pull request (its branch's), at most every PR_STALE_MS. Needs gh, signed in.
  async refreshPrs() {
    const gh = await this.ghPath();
    if (!gh) return;
    const now = Date.now();
    const due = this.worktreeFolders().filter((f) => !this.prBusy.has(f) && now - (this.wtPr[f]?.at ?? 0) > PR_STALE_MS);
    for (const f of due) {
      this.prBusy.add(f);
      try {
        const r = await exec(gh, ["pr", "view", "--json", "number,url,state,title"], { cwd: f, timeout: 10000 });
        // Only a worktree with no branch (git status ran just before) is looked up by its commit.
        const pr = r.code === 0 ? JSON.parse(r.stdout) : this.wtGit[f]?.detached ? await this.prOfHead(gh, f) : {};
        this.wtPr[f] = { ...pr, at: Date.now() };
      } catch {
        this.wtPr[f] = { at: Date.now() };
      }
      this.prBusy.delete(f);
    }
  }

  // A worktree with no branch (made with --detach, pushed as HEAD:refs/heads/...): the pull
  // request whose head is its commit.
  async prOfHead(gh, folder) {
    const head = await exec("git", ["rev-parse", "HEAD"], { cwd: folder, timeout: 4000 });
    const sha = head.code === 0 ? head.stdout.trim() : "";
    if (!sha) return {};
    const r = await exec(gh, ["pr", "list", "--search", sha, "--state", "all", "--json", "number,url,state,title,headRefOid"], { cwd: folder, timeout: 10000 });
    if (r.code !== 0) return {};
    const { headRefOid, ...pr } = JSON.parse(r.stdout).find((p) => p.headRefOid === sha) ?? {};
    return pr;
  }

  prOf(folder) {
    const pr = this.wtPr[real(folder)] ?? this.wtPr[folder];
    return pr?.number ? pr : null;
  }

  // "#6883": open green, merged purple, closed dim. Click: the pull request in the browser.
  prBadge(folder, t, id) {
    const pr = this.prOf(folder);
    if (!pr) return [];
    const color = { OPEN: t.ansi2, MERGED: t.ansi5 }[pr.state] ?? t.dim;
    return [div()
      .id(id)
      .flex_none()
      .px(3)
      .rounded(4)
      .text_size(11)
      .text_color(color)
      .hover((s) => s.bg(t.hover))
      .cursor_pointer()
      .tooltip(`#${pr.number} ${pr.title ?? ""} · ${String(pr.state ?? "").toLowerCase()} · click: open in browser`)
      .on_click((_e, cx) => { cx.stop_propagation(); openUrl(pr.url); })
      .child(`#${pr.number}`)];
  }

  isMerged(folder) {
    return this.prOf(folder)?.state === "MERGED";
  }

  // Which agents' hooks call tree-hook.py (Codex also needs hooks switched on in config.toml).
  checkHooks(cx) {
    cx.spawn(async (cx) => {
      const has = async (rel) => (await readTextFile(`${home()}/${rel}`).catch(() => null)) ?? "";
      const next = {};
      for (const [kind, rel] of Object.entries(HOOK_FILES)) next[kind] = (await has(rel)).includes("tree-hook.py");
      if (next.codex) next.codex = /\[features\][^[]*\bhooks\s*=\s*true/.test(await has(".codex/config.toml"));
      if (JSON.stringify(next) !== JSON.stringify(this.hookOk)) { this.hookOk = next; cx.notify(); }
    });
  }

  // One line when an agent on this computer runs without the hooks, so its subagents can't show.
  hookHint(t) {
    if (this.hintOff) return null;
    const kinds = new Set((this.ag ?? []).filter((a) => !String(a.address ?? "").includes("/")).map((a) => agentKind(a.program)));
    const missing = [...kinds].filter((k) => k && this.hookOk[k] === false);
    if (!missing.length) return null;
    return h_flex().id("space-hooks-hint").h(26).flex_none().mx(8).mb(6).pl(8).pr(4).gap(6).items_center().rounded(7)
      .bg(t.hover).text_size(11.5).text_color(t.muted)
      .tooltip("Run install.sh from herdr-spaces-tree, then restart the agent")
      .child(svg("mods/workspace-chrome/git-branch.svg").size(12).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().child(`Install hooks to see subagents · ${missing.map((k) => AGENT_NAMES[k]).join(", ")}`))
      .child(this.kidButton(t, "space-hooks-hint-x", "x", "Hide", (cx) => {
        this.hintOff = true;
        try { localStorage.setItem(HINT_KEY, "1"); } catch {}
        cx.notify();
      }));
  }

  // Show a row's changes in the tree-changes panel at the right, at once. The tab bar restores
  // each space's panel when the click moves to another space, which can close it: open it again then.
  showChanges(view, cx) {
    setShared("spaces-tree.view", { ...view, at: Date.now() });
    const open = () => {
      run("layout.select", { stack: "panel-body", child: "tree-changes" });
      run("layout.show", { id: "panel" });
    };
    open();
    cx.timer.after(350, open);
  }

  hideSub(key, cx) {
    this.hidden.add(key);
    try { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...this.hidden])); } catch {}
    cx.notify();
  }

  // Since when each terminal has had its status. Seeded from the tab's working_since.
  track(ps, sp) {
    const now = Date.now();
    const tabs = new Map(sp.flatMap((s) => (s.tabs ?? []).map((tb) => [tb.id, tb])));
    const seen = new Set();
    for (const p of ps) {
      if (!p.terminal || !p.status) continue;
      seen.add(p.terminal);
      const prev = this.since[p.terminal];
      if (prev?.s === p.status) continue;
      const ws = tabs.get(p.tab)?.working_since;
      this.since[p.terminal] = { s: p.status, at: !prev && p.status === "working" && ws ? ws : now };
    }
    for (const k of Object.keys(this.since)) if (!seen.has(k)) delete this.since[k];
  }

  // Take a terminal out of its tab and give it a new tab in another space (same machine).
  moveTo(drag, w, cx) {
    // Each step waits for the one before (park finishes in the background); every timer
    // callback uses its own cx, since the click's cx is gone by then.
    run("terminal.park", { terminal: drag.terminal });
    cx.timer.after(400, (cx) => {
      run("space.select", { id: w.id });
      cx.timer.after(200, () => run("terminal.keep", { terminal: drag.terminal, place: "tab" }));
    });
  }

  newIn(w) {
    if (!w.active) run("space.select", { id: w.id });
    openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 });
  }

  setAuto(on, cx) {
    this.auto = on;
    this.autoFor = null;
    try { localStorage.setItem(AUTO_KEY, on ? "1" : "0"); } catch {}
    cx.notify();
  }

  watchBridge(cx) {
    cx.spawn(async (cx) => {
      try { await exec("mkdir", ["-p", BRIDGE_DIR()]); } catch {}
      for (;;) {
        await this.loadBridge();
        cx.notify();
        try { await watchFolder(BRIDGE_DIR()); } catch { return; } // the 5 s timer keeps it fresh
      }
    });
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes());
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now)) cx.notify();
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try { const r = await hc(["machine", "ls", "--json"]); if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary); } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  menu(w) {
    // A popup is as tall as its items; height is only the most.
    openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: w.id } } });
  }

  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => machines().some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered() {
    const sp = spaces(), ps = panes();
    const ready = (w) => this.shown.has(w.id) || where(w, ps) in this.git || Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[where(w, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, machines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (this.ordering?.key !== key || this.orderingDue(Date.now())) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  // The rows, under a header per machine once one isn't this computer.
  grouped(t, collapsed) {
    // Worktree spaces fold into their repo space's row (shown when it is unfolded).
    const flat = this.ordered();
    const rows = collapsed ? flat : flat.reduce((acc, r) => {
      if (r.tree && acc.length) acc[acc.length - 1].wts.push(r);
      else acc.push({ ...r, wts: [] });
      return acc;
    }, []);
    const isActive = (r) => r.w.active || (r.wts ?? []).some((k) => k.w.active);
    this.terms = terminals();
    // Auto: when the shown space changes, unfold it (and its repo's row); spaces already open stay open.
    const shownId = flat.find((r) => r.w.active)?.w.id ?? null;
    if (this.auto && !collapsed && shownId !== this.autoFor) {
      this.autoFor = shownId;
      const group = rows.find(isActive);
      [group?.w.id, shownId].filter(Boolean).forEach((id) => this.open.add(id));
      localStorage.setItem(OPEN_KEY, JSON.stringify([...this.open]));
    }
    // One child per space (row + its unfolded terminals), so activeAt still counts list children.
    const ps = panes(), ag = agents(), foc = focused();
    this.track(ps, spaces());
    this.ag = ag;
    const draw = (r) => (collapsed ? this.compact(r, t) : this.withKids(r, t, ps, ag, foc));
    // Where the active space's row lands among the children this returns: the list scrolls by its direct
    // children, and machine headers, login notes and loading rows count too.
    this.activeAt = -1;
    let before = 0;
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    const loading = m => {
      const layout = machines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || spaces().some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…");
    if (!remote.length) {
      if (loading(null) && !rows.length) return [loadingRow(null)];
      this.activeAt = rows.findIndex(isActive);
      return rows.map(draw);
    }
    const machineNames = [null, ...remote];
    return machineNames.flatMap((m) => {
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      const repair = this.reconnecting[m];
      const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const folded = this.folded.has(m);
      const icon = svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(13).flex_none();
      const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.chrome).bg(connected ? t.ansi2 : t.dim);
      const head = h_flex().id(`machine-${m ?? "local"}`).h(26).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().text_size(11).text_color(t.dim)
        .when(collapsed, el => el.mt(4).w(RAIL_CELL).justify_center().rounded(6).tooltip(login ? `${m} needs a login: run ${login}. Click for Copy.` : m ? `${m} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}` : "This computer"))
        .cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => {
          if (collapsed && login) { run("app.settings", { section: "machines" }); return; }
          folded ? this.folded.delete(m) : this.folded.add(m);
          localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
          cx.notify();
        })
        .when(machine?.keeps_running_after_logout === false, el => el.child(div().id(`machine-logout-${m}`)
          .flex_none().text_color(t.blocked).tooltip("Agents stop when you disconnect. Click for the fix.")
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠")))
        .when(!collapsed, el => el.child(icon))
        .when(collapsed, el => el.child(div().relative().flex_none().child(icon).when(Boolean(m), el => el.child(badge))))
        .when(!collapsed, el => el.child(div().flex_1().truncate().child(m ?? "This computer"))
          .when(!connected && !rebuilt && !login, el => el.child(div().flex_none().child((machine?.state ?? "asleep").replace(/_/g, " "))))
          .when(rebuilt, el => el.child(h_flex().flex_none().gap(3).items_center()
            .child(div().max_w(140).truncate().child(repair?.error || "rebuilt ·"))
            .child(div().id(`machine-connect-${m}`).text_color(repair?.error ? t.blocked : t.muted)
              .hover(s => s.text_color(t.foreground))
              .tooltip(repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
              .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
              .child(repair?.busy ? "Connecting…" : "Connect"))))
          .when(connected, el => el.child(div().id(`machine-add-${m ?? "local"}`).flex_none().px(4).rounded(4).hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: m ?? "" }); }).child("+")))
          .child(div().size(6).rounded(3).flex_none().bg(connected ? t.ansi2 : t.dim))
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none()));
      const empty = h_flex().id(`machine-new-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().rounded(7)
        .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => run("space.new", { machine: m ?? "" }))
        .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${m ?? "this computer"}`)
          .child(h_flex().size(18).rounded(5).border_1().border_color(t.dim).items_center().justify_center()
            .child(svg("mods/workspace-chrome/plus.svg").size(10))))
        .when(!collapsed, el => el.child(svg("mods/workspace-chrome/plus.svg").size(12)).child("New space there"));
      if (!collapsed && rebuilt) { before += 1; return [head]; }
      const cell = collapsed ? railCell : (el) => el;
      const guidance = !collapsed && login ? [v_flex().px(8).pb(6).gap(3).flex_none()
        .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11).text_color(t.muted).child(login))
          .child(div().id(`machine-login-copy-${m}`).flex_none().px(5).py(2).rounded(4)
            .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
            .child(this.copiedLogin === login ? "Copied" : "Copy")))] : [];
      const items = [cell(head), ...guidance, ...(folded ? [] : mine.length ? mine.map(draw) : [loading(m) ? loadingRow(m) : cell(empty)])];
      const first = folded ? -1 : mine.findIndex(isActive);
      if (first >= 0) this.activeAt = before + 1 + guidance.length + first;
      before += items.length;
      return items;
    });
  }

  // Only what's unusual, after the name: "herdr \u00b7 spike \u21912 \u21931". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one. When the row is full, it
  // and the name both start from their text's width and give way in proportion.
  gitTail(g, tree, name, t) {
    const raw = g.branch ?? "detached";
    const fullName = name.toLowerCase();
    const emoji = EMOJI.exec(name)?.[0];
    const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
    const same = (a) => {
      const text = a.toLowerCase();
      return text === fullName || text === label;
    };
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" \u00b7 ");
    return h_flex()
      .flex_auto()
      .min_w(where ? SIDE_MIN : 0)
      .gap(5)
      .justify_end()
      .items_center()
      .text_size(11.5)
      .text_color(t.dim)
      .when(Boolean(where), (el) => el.child(div().min_w(0).truncate().child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`\u2191${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`\u2193${g.behind}`)));
  }

  // The space's terminal panes, in tab then pane order. Mod panes are left out.
  kidsOf(w, ps, ag) {
    const tabs = (w.tabs ?? []).map((c) => c.id);
    const byPane = new Map(ag.map((a) => [a.pane, a]));
    return ps
      .filter((p) => p.terminal && tabs.includes(p.tab))
      .sort((a, b) => tabs.indexOf(a.tab) - tabs.indexOf(b.tab))
      .map((p) => ({ p, a: byPane.get(p.pane) ?? null, tab: (w.tabs ?? []).find((c) => c.id === p.tab) }));
  }

  // Right end of a terminal row: a spinner and how long while working, else the status dot
  // (with how long it has waited when it needs you).
  statusTail(t, status, terminal) {
    const at = this.since[terminal]?.at;
    const long = at ? duration(Date.now() - at) : null;
    const el = h_flex().flex_none().gap(4).items_center().text_size(11);
    if (status === "working") {
      return el.text_color(t.working ?? t.accent)
        .when(Boolean(long), (e) => e.child(div().child(long)))
        .child(svg("mods/workspace-chrome/spinner.svg").size(11).flex_none().spin(900));
    }
    const wants = status === "blocked" || status === "done";
    return el.text_color(tone(t, status))
      .when(wants && Boolean(long), (e) => e.child(div().text_color(t.dim).child(long)))
      .child(div().child(glyph(status)));
  }

  // A small icon button on a terminal row; its click doesn't also focus the row.
  kidButton(t, id, icon, tip, action) {
    return div()
      .id(id)
      .size(18)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
      // A bare name is one of workspace-chrome's icons; a path is used as given.
      .child(svg(icon.includes("/") ? icon : `mods/workspace-chrome/${icon}.svg`).size(12));
  }

  toggle(id, cx) {
    this.open.has(id) ? this.open.delete(id) : this.open.add(id);
    localStorage.setItem(OPEN_KEY, JSON.stringify([...this.open]));
    cx.notify();
  }

  // One nested line under an agent: a sub-agent terminal, a hook-reported subagent or a worktree.
  subRow(t, { id, ind, icon, label, detail, right, rightColor, tip, onClick, buttons = [], extra = [], dim = false, changes = null, last = true, rails = [] }) {
    const hovered = this.hoverKid === id;
    return h_flex()
      .id(id)
      .relative()
      .h(24)
      .flex_none()
      .pl(ind)
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(7)
      .text_size(12)
      .text_color(dim ? t.dim : t.muted)
      .hover((s) => s.bg(t.hover))
      .cursor_pointer()
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .on_hover((h, cx) => {
        // tree-changes reads a hovered row's changes ahead, so its click shows them at once.
        if (h && changes) { const s = globalThis[Symbol.for("spaces-tree.tree-changes.v2")]; if (s) s.wanted = changes; }
        const next = h ? id : this.hoverKid === id ? null : this.hoverKid;
        if (next !== this.hoverKid) { this.hoverKid = next; cx.notify(); }
      })
      .on_click((_e, cx) => onClick?.(cx))
      .children(rails.map((x) => rail(t, x, 24)))
      .child(elbow(t, last, 24))
      .child(icon)
      .child(div().flex_1().min_w(0).truncate().child(label))
      .when(Boolean(detail), (el) => el.child(div().flex_none().max_w(80).truncate().text_size(11).text_color(t.dim).child(detail)))
      .children(extra)
      .when(hovered && buttons.length > 0, (el) => el.children(buttons))
      .when(!(hovered && buttons.length > 0) && Boolean(right), (el) => el.child(div().flex_none().text_size(11).text_color(rightColor ?? t.dim).child(right)));
  }

  // What hangs under one agent's row: Herdr sub-agents (`hc run`), then what its hooks reported.
  // rails: the lines of rows above passing by (a session that isn't its space's last one)
  subsOf(p, t, ind, paneTerms, rails = []) {
    if (!p.terminal) return [];
    const out = [];
    for (const x of this.terms) {
      if (x.parent !== p.terminal || paneTerms.has(x.address)) continue;
      const status = typeof x.status === "string" ? x.status : null;
      const title = typeof x.report?.title === "string" ? x.report.title : null;
      out.push(({
        id: `space-sub-${x.address}`,
        ind,
        icon: mascotIcon(x.address, x.program, 12, t.muted),
        label: x.name || title || x.program?.name || x.address,
        right: status ? glyph(status) : null,
        rightColor: status ? tone(t, status) : null,
        tip: "Sub-agent (hc run)",
        onClick: () => run("agent.focus", { terminal: x.address }),
        buttons: [this.kidButton(t, `space-sub-x-${x.address}`, "x", "Kill", () => run("terminal.kill", { terminal: x.address }))],
      }));
    }
    const br = this.bridge[p.terminal];
    const on = p.terminal?.includes("/") ? p.terminal.slice(0, p.terminal.lastIndexOf("/")) : null;
    const now = Date.now();
    const subs = Object.entries(br?.subagents ?? {})
      .filter(([sid, s]) => s.status === "running" || (now - (s.end ?? 0) * 1000 < SHOW_DONE_MS && !this.hidden.has(`${p.terminal}:${sid}`)))
      .sort(([, a], [, b]) => (a.start ?? 0) - (b.start ?? 0));
    for (const [sid, s] of subs) {
      const running = s.status === "running";
      out.push(({
        id: `space-hsub-${p.terminal}-${sid}`,
        ind,
        icon: div().flex_none().w(12).text_size(10).text_color(running ? t.working ?? t.accent : t.dim).child(running ? "◐" : "✓"),
        label: s.name || "subagent",
        detail: s.type && s.type !== s.name ? s.type : null,
        right: running ? "running" : "done",
        rightColor: running ? (t.working ?? t.accent) : t.dim,
        extra: s.files?.length ? [div().flex_none().text_size(11).text_color(t.dim).child(`${s.files.length} ${s.files.length === 1 ? "file" : "files"}`)] : [],
        tip: `${br.agent ?? "agent"} subagent · ${running ? "running" : "done"}${s.files?.length ? " · click: the files it changed" : ""}`,
        onClick: (cx) => {
          run("pane.focus", { pane: p.pane });
          if (s.files?.length) this.showChanges({ kind: "subagent", title: s.name || "subagent", files: s.files, on }, cx);
        },
        changes: s.files?.length ? { kind: "subagent", title: s.name || "subagent", files: s.files, on } : null,
        buttons: running ? [] : [this.kidButton(t, `space-hsub-x-${p.terminal}-${sid}`, "x", "Hide", (cx) => this.hideSub(`${p.terminal}:${sid}`, cx))],
      }));
    }
    for (const [top, wt] of Object.entries(br?.worktrees ?? {})) {
      const hideKey = `${p.terminal}:wt:${top}:${wt.since}`;
      if (this.hidden.has(hideKey)) continue;
      const space = spaces().find((s) => (s.machine ?? null) === on && real(s.folder) === real(top));
      const merged = this.isMerged(top);
      const detached = !wt.branch || wt.branch === "(detached)";
      out.push(({
        id: `space-wt-${p.terminal}-${top}`,
        ind,
        icon: svg("mods/workspace-chrome/git-branch.svg").size(12).flex_none().text_color(t.dim),
        // No branch (made with --detach): its folder names it.
        label: detached ? base2(top) : wt.branch,
        detail: detached || base2(top) === wt.branch ? null : base2(top),
        extra: [...this.wtBadges(top, t), ...this.prBadge(top, t, `space-wt-pr-${p.terminal}-${top}`)],
        dim: merged,
        tip: `Worktree · ${top}${merged ? " · its pull request is merged" : ""}${space ? " · click: its space and its changes" : " · click: its changes"}`,
        onClick: (cx) => {
          space ? run("space.select", { id: space.id }) : run("pane.focus", { pane: p.pane });
          this.showChanges({ kind: "worktree", title: base2(top), folder: top, on }, cx);
        },
        changes: { kind: "worktree", title: base2(top), folder: top, on },
        buttons: [
          ...(space ? [] : [this.kidButton(t, `space-wt-open-${p.terminal}-${top}`, "folder-plus", "Open as a space", () => run("space.new", on ? { folder: top, machine: on } : { folder: top }))]),
          this.kidButton(t, `space-wt-x-${p.terminal}-${top}`, "x", "Hide (the folder stays)", (cx) => this.hideSub(hideKey, cx)),
        ],
      }));
    }
    return out.map((x, i) => this.subRow(t, { ...x, last: i === out.length - 1, rails }));
  }

  withKids(r, t, ps, ag, foc) {
    const w = r.w;
    const kids = this.kidsOf(w, ps, ag);
    const wts = r.wts ?? [];
    const isOpen = this.open.has(w.id) && kids.length + wts.length > 0;
    const paneTerms = new Set(ps.map((p) => p.terminal).filter(Boolean));
    const manyTabs = (w.tabs ?? []).length > 1;
    const indent = r.tree ? 52 : 30;
    const kidRow = ({ p, a, tab }, last) => {
      const on = foc?.pane === p.pane;
      const status = a?.status ?? p.status;
      const label = p.name || a?.title || p.title || p.program?.name || p.pane;
      const ticket = jiraKey(this.jira, label);
      return h_flex()
        .id(`space-kid-${p.pane}`)
        .relative()
        .h(26)
        .flex_none()
        .pl(indent - 10)
        .pr(8)
        .gap(7)
        .items_center()
        .rounded(7)
        .text_size(12.5)
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
        .cursor_pointer()
        .on_hover((h, cx) => {
          const next = h ? p.pane : this.hoverKid === p.pane ? null : this.hoverKid;
          if (next !== this.hoverKid) { this.hoverKid = next; cx.notify(); }
        })
        // Drag onto another space's row to move it there (see row()).
        .on_mouse_down("left", () => {
          if (p.terminal) this.dragKid = { terminal: p.terminal, space: w.id, machine: w.machine ?? null, label };
        })
        .when(this.dragKid?.terminal === p.terminal && Boolean(this.dropOver), (el) => el.opacity(0.5))
        .on_click(() => run("pane.focus", { pane: p.pane }))
        .child(elbow(t, last, 26))
        .child(mascotIcon(p.terminal, p.program, 13, on ? t.foreground : t.muted))
        .child(div().flex_1().min_w(0).truncate().text_color(on ? t.foreground : t.muted).child(label))
        .when(manyTabs && Boolean(tab?.named) && Boolean(tab?.name), (el) => el.child(div().flex_none().max_w(70).truncate().text_size(11).text_color(t.dim).child(tab.name)))
        .when(this.hoverKid === p.pane, (el) => el
          .when(Boolean(ticket), (e) => e.child(this.kidButton(t, `space-kid-jira-${p.pane}`, "mods/mascot-spaces/ticket.svg", `Open ${ticket} in Jira`, () => openUrl(`${this.jira.site}/browse/${ticket}`))))
          .child(this.kidButton(t, `space-kid-rn-${p.pane}`, "square-pen", "Rename", () => run("pane.rename", { pane: p.pane })))
          .child(this.kidButton(t, `space-kid-x-${p.pane}`, "x", "Close", () => run("pane.close", { pane: p.pane }))))
        .when(this.hoverKid !== p.pane && Boolean(status), (el) => el.child(this.statusTail(t, status, p.terminal)));
    };
    return v_flex()
      .id(`space-wrap-${w.id}`)
      .flex_none()
      .child(this.row(r, t, kids.length + wts.length, isOpen))
      .when(isOpen, (el) => el
        // the space's line runs down its sessions; what hangs under a session branches from under its face
        .children(kids.flatMap((k, i) => {
          const last = i === kids.length - 1;
          return [kidRow(k, last), ...this.subsOf(k.p, t, indent + 14, paneTerms, last ? [] : [indent - 6])];
        }))
        .children(wts.map((k) => this.withKids({ ...k, wts: [] }, t, ps, ag, foc))));
  }

  row({ w, i, g, tree }, t, count = 0, isOpen = false) {
    const on = w.active;
    const chevron = count > 0
      ? div()
          .id(`space-fold-${w.id}`)
          .size(16)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .rounded(4)
          .text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip(isOpen ? "Fold" : `Unfold (${count})`)
          .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.toggle(w.id, cx); })
          .child(svg(`mods/workspace-chrome/chevron-${isOpen ? "down" : "right"}.svg`).size(10))
      : div().size(16).flex_none();
    const fromIndex = this.pressed === null ? -1 : spaces().findIndex(s => s.id === this.pressed);
    const colors = shared("space.colors") ?? {};
    const color = colors[w.id] ?? "ansi6";
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color]);
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .h(rowHeight({ tree }))
      .flex_none()
      .justify_center()
      .rounded(8)
      .border(1).border_color(on ? GOLD : "#00000000")
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.pressed === w.id && this.over !== w.id, (el) => el.opacity(0.5))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(fromIndex < i, line => line.bottom(0))
          .when(fromIndex > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .when(this.dropOver === w.id, (el) => el.border_1().border_color(t.accent))
      .on_mouse_move((_e, cx) => {
        if (this.dragKid) {
          const held = _e.pressed_button === "left";
          const ok = held && this.dragKid.space !== w.id && this.dragKid.machine === (w.machine ?? null);
          if (!held) this.dragKid = null;
          if (this.dropOver !== (ok ? w.id : null)) { this.dropOver = ok ? w.id : null; cx.notify(); }
          return;
        }
        const source = spaces().find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.pressed !== null && this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const drag = this.dragKid;
        if (drag) {
          this.dragKid = null;
          this.dropOver = null;
          if (drag.space !== w.id && drag.machine === (w.machine ?? null)) this.moveTo(drag, w, cx);
          this.pressed = null;
          cx.notify();
          return;
        }
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .on_hover((h, cx) => {
        const next = h ? w.id : this.hoverSpace === w.id ? null : this.hoverSpace;
        if (next !== this.hoverSpace) { this.hoverSpace = next; cx.notify(); }
      })
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(chevron)
          .when(Boolean(tree), el => el.pl(22).child(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim)))
          .when(!tree, el => el.child(leaderIcon(w)))
          .child(div().flex_initial().min_w(SIDE_MIN).truncate().text_color(tree && this.isMerged(place(w, panes())) ? t.dim : t.foreground).child(w.name))
          .child(g ? this.gitTail(g, tree, w.name, t) : div().flex_1())
          .when(Boolean(tree), (el) => el.children([...this.wtBadges(place(w, panes()), t, true), ...this.prBadge(place(w, panes()), t, `space-pr-${w.id}`)]))
          .when(this.hoverSpace !== w.id, (el) => el.child(this.attentionBadge(w, t)))
          // On hover: new agent/terminal, rename. Mouse-down is taken so the row doesn't also select or start a drag.
          .when(this.hoverSpace === w.id, (el) => el
            .child(this.rowButton(t, `space-add-${w.id}`, "plus", "New agent or terminal here", () => this.newIn(w)))
            .child(this.rowButton(t, `space-rename-${w.id}`, "square-pen", "Rename", () => run("space.rename", { id: w.id })))),
      );
  }

  rowButton(t, id, icon, tip, action) {
    return div()
      .id(id)
      .size(18)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(tip)
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); action(); })
      .child(svg(`mods/workspace-chrome/${icon}.svg`).size(12));
  }

  // Agents in this space that need you (blocked) or finished unseen (done): "● 2".
  attentionBadge(w, t) {
    const mine = (this.ag ?? []).filter((a) => a.space === w.id);
    const blocked = mine.filter((a) => a.status === "blocked").length;
    const done = mine.filter((a) => a.status === "done").length;
    const n = blocked + done;
    if (!n) return div().flex_none();
    return h_flex().flex_none().gap(3).items_center().px(5).h(16).rounded(8)
      .bg(blocked ? t.blocked : t.done).text_size(10.5).font_bold().text_color("#ffffff")
      .tooltip([blocked && `${blocked} need${blocked === 1 ? "s" : ""} you`, done && `${done} done`].filter(Boolean).join(" · "))
      .child(String(n));
  }

  // "Needs you": every agent waiting on you or done unseen, across spaces. Click to go.
  attention(t) {
    const sp = spaces();
    const rank = { blocked: 0, done: 1 };
    const list = (this.ag ?? []).filter((a) => a.status in rank)
      .sort((a, b) => rank[a.status] - rank[b.status] || (this.since[a.address]?.at ?? 0) - (this.since[b.address]?.at ?? 0));
    if (!list.length) return null;
    const more = list.length - ATTENTION_MAX;
    return v_flex().flex_none().px(8).pb(6)
      .child(h_flex().h(24).px(8).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .child("Needs you").child(div().child(String(list.length))))
      .children(list.slice(0, ATTENTION_MAX).map((a) => {
        const space = sp.find((s) => s.id === a.space);
        const p = panes().find((x) => x.pane === a.pane);
        const tab = (space?.tabs ?? []).find((tb) => tb.id === a.tab);
        const label = a.pane_name || p?.name || (tab?.named ? tab.name : null) || a.title || a.program?.name || "agent";
        return h_flex().id(`attn-${a.address}`).h(26).flex_none().px(8).gap(7).items_center().rounded(7)
          .text_size(12.5).cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click(() => {
            if (space && !space.active) run("space.select", { id: space.id });
            run("pane.focus", { pane: a.pane });
          })
          .child(div().size(7).flex_none().rounded(4).bg(tone(t, a.status)))
          .child(mascotIcon(a.address, a.program, 13, t.muted))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(label))
          .child(div().flex_none().max_w(90).truncate().text_size(11).text_color(t.dim).child(space?.name ?? a.space_name ?? ""))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(this.since[a.address] ? duration(Date.now() - this.since[a.address].at) : ""));
      }))
      .when(more > 0, (el) => el.child(div().h(20).px(8).text_size(11).text_color(t.dim).child(`+${more} more`)))
      .child(div().h(1).mx(8).mt(4).bg(t.border));
  }

  compact({ w, i }, t) {
    return railCell(h_flex()
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(26)
      .rounded(6)
      .justify_center()
      .items_center()
      .when(w.active, (el) => el.bg(t.selected))
      .when(!w.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => run("space.select", { id: w.id }))
      .child(div().text_color(w.active ? t.foreground : t.muted).child(String(i + 1)))
      .child(div().absolute().right(5).text_color(tone(t, w.status)).child(glyph(w.status))));
  }

  render() {
    const t = theme();
    const collapsed = narrow();
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const sp = spaces();
    const ids = new Set(sp.map(p => p.id));
    const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = c => Object.values(kept).filter(v => v === c).length;
      kept[p.id] = palette.reduce((best, c) => uses(c) < uses(best) ? c : best);
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
    const leaders = Object.fromEntries(Object.entries(shared("mascot-spaces.leaders") ?? {}).filter(([id, v]) => ids.has(id) && v in LEADERS));
    let moved = Object.keys(leaders).length !== Object.keys(shared("mascot-spaces.leaders") ?? {}).length;
    for (const p of sp) {
      if (leaders[p.id]) continue;
      const uses = (c) => Object.values(leaders).filter((v) => v === c).length;
      leaders[p.id] = Object.keys(LEADERS).reduce((best, c) => (uses(c) < uses(best) ? c : best));
      moved = true;
    }
    if (moved) setShared("mascot-spaces.leaders", leaders);
    const list = this.grouped(t, collapsed);
    // Bring the active space into view when it, or its place in the list, changes; a row already in view stays put.
    const active = sp.find(p => p.active)?.id;
    if (active !== this.revealed || this.activeAt !== this.revealedAt) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      if (this.activeAt >= 0) this.scroll.scroll_to_item(this.activeAt);
    }
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().h(31).pl(16).pr(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .when(collapsed, el => el.pl(0).pr(0).justify_center())
        .when(!collapsed, el => el.child(h_flex().gap(6).items_baseline()
          .child(div().text_size(11).text_color(t.foreground).child("SPACES"))
          .child(div().text_size(9).text_color(t.dim).child("DESTINATIONS"))))
        .child(h_flex().gap(2).items_center()
          .when(!collapsed, el => el.child(div().id("space-auto").size(26).flex_none().flex().items_center().justify_center().rounded(6)
            .text_color(this.auto ? t.accent : t.dim).hover(s => s.bg(t.hover))
            .tooltip(this.auto ? "Auto-unfold: on (the shown space opens, open ones stay open)" : "Auto-unfold: off")
            .on_click((_e, cx) => this.setAuto(!this.auto, cx))
            .child(svg("mods/workspace-chrome/layers.svg").size(14))))
          .child(div().id("space-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click(() => run("space.new")).child(svg("mods/workspace-chrome/plus.svg").size(14)))))
      .when(!collapsed, (el) => { const a = this.attention(t); return a ? el.child(a) : el; })
      .when(!collapsed, (el) => { const h = this.hookHint(t); return h ? el.child(h) : el; })
      .child(v_flex().flex_1().min_h(0).px(collapsed ? 0 : 8).pb(14).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        // A block above (another mod's) growing, or the window resizing, shrinks this list and can push the active space out.
        // It also fires on re-renders at the same size; following only real changes leaves a scrolled list where it is.
        .on_size_change((size, cx) => {
          if (size.width === this.listSize?.width && size.height === this.listSize?.height) { return; }
          this.listSize = size;
          if (this.activeAt >= 0) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); }
        })
        .on_mouse_up("left", (_e, cx) => { this.pressed = null; this.dragKid = null; this.dropOver = null; cx.notify(); })
        .children(list));
  }
}
