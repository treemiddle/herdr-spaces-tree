// Mascot party: pure functions only (no herdr / gpui-kit calls), so lib.test.mjs runs them in node.
// Each motion is an animated WebP (sprites/<id>-<motion>.webp, 44x32 art pixels at 4x, made by build/build_sprites.py
// from the mascot's pose in poses/): on macOS Herdr draws a color pixel font in one color, while image() keeps the
// colors and plays the animation.

export const ROSTER = [
  { id: "yellow", name: "MAY", ko: "메이", role: "Party Mage", color: "#ffd36a" },
  { id: "blue", name: "MINAMI", ko: "미나미", role: "Tide Priest", color: "#a8dcff" },
  { id: "white", name: "LIV", ko: "리브", role: "Bell Priest", color: "#f6efe0" },
  { id: "pink", name: "ZENA", ko: "제나", role: "Acorn Mage", color: "#ffb0dc" },
  { id: "black", name: "WONI", ko: "원이", role: "Clover Fighter", color: "#8fe39b" },
];
const BY_ID = new Map(ROSTER.map((c) => [c.id, c]));
export const character = (id) => BY_ID.get(id) ?? null;

// The ten drawn motions; the finer kinds of work borrow one.
export const MOTIONS = ["stand", "rest", "think", "cast", "read", "write", "fly", "summon", "alert", "victory"];
const LOOK = { test: "cast", build: "write", git: "cast", install: "read", delete: "cast", search: "read", plan: "read", wait: "stand", media: "summon" };
export const spriteOf = (anim) => (MOTIONS.includes(anim) ? anim : LOOK[anim] ?? "stand");
export const spritePath = (c, anim) => `mods/mascot-party/sprites/${c.id}-${spriteOf(anim)}.webp`;
export const ART = { height: 32, solo: 44 }; // a sprite's size in art pixels

export const REST_AFTER = 10 * 60 * 1000; // idle this long: asleep (Zzz)
// What a mascot does: blocked calls for help, done cheers, working acts out its screen, idle stands, then sleeps.
export function motion(status, activity, since, now) {
  if (status === "blocked") return "alert";
  if (status === "done") return "victory";
  if (status === "working") return activity?.kind ?? "think";
  if (status === "idle" && since && now - since >= REST_AFTER) return "rest";
  return "stand";
}

// What the tooltip says it's doing
export const ACTING = { think: "Thinking", cast: "Running a command", read: "Reading", write: "Editing", fly: "On the web",
  summon: "Starting subagents", test: "Testing", build: "Building", git: "Using git", install: "Installing", delete: "Deleting",
  search: "Searching", plan: "Planning", wait: "Waiting" , media: "Making media" };
export function doing(status, activity) {
  if (status === "blocked") return "Needs you";
  if (status === "done") return "Done";
  if (status === "working") return ACTING[activity?.kind] ?? "Working";
  return "Idle";
}

const norm = (s) => (typeof s === "string" ? s.trim().toLowerCase() : "");
// A tab named after a mascot ("ZENA", "zena", "제나", or its id "pink") picks it.
export function namedMascot(name) {
  const w = norm(name);
  if (!w) return null;
  return ROSTER.find((c) => c.id === w || norm(c.name) === w || c.ko === w)?.id ?? null;
}

// Agent address -> mascot id, space by space: within a space the five are told apart first. Tab names win, mascots
// already given stay, new agents take the free one first in roster order; with every mascot taken in that space, the
// least used there (then roster order) repeats. Gone agents drop out. A space's leader (mods/mascot-spaces, crowned on
// its row) never shows among its agents: they take the other four, a tab named after the leader included.
// agents: [{ address, space, tab_name }] in screen order; prev: the last result (shared "mascot.party");
// leaders: space id -> its leader's mascot id (shared "mascot-spaces.leaders").
export function assign(prev, agents, leaders = {}) {
  const next = {};
  const bySpace = new Map();
  for (const a of agents) {
    if (!bySpace.has(a.space)) bySpace.set(a.space, []);
    bySpace.get(a.space).push(a);
  }
  for (const [space, group] of bySpace) {
    const crew = ROSTER.filter((c) => c.id !== leaders?.[space]);
    const uses = new Map(crew.map((c) => [c.id, 0]));
    const give = (a, id) => { next[a.address] = id; uses.set(id, uses.get(id) + 1); };
    for (const a of group) {
      const id = namedMascot(a.tab_name);
      if (id && uses.get(id) === 0) give(a, id);
    }
    for (const a of group) {
      if (next[a.address]) continue;
      const id = prev?.[a.address];
      if (uses.get(id) === 0) give(a, id);
    }
    for (const a of group) {
      if (next[a.address]) continue;
      const least = Math.min(...uses.values());
      give(a, crew.find((c) => uses.get(c.id) === least).id);
    }
  }
  return next;
}

// The tab strip's face of a mascot (faces/<id>.png, made by build/build_faces.py).
export const facePath = (c) => `mods/mascot-party/faces/${c.id}.png`;

// The tour: the card's backdrop is a stop on the mascots' world tour map (backdrops/, cut from backgrounds/
// mascot-tour-wide.png), a new one every hour; with no agents, the party stands on a strip of the map's night sky
// (tour/strip-<k>x.png, 512x36 art pixels for k points each), its middle when only part of it fits.
export const BACKDROPS = ["seoul", "planet", "paris", "clouds", "forest", "liberty", "night-sea"];
export const BACKDROP_EVERY = 60 * 60 * 1000;
export const backdropAt = (now) => BACKDROPS[Math.floor(now / BACKDROP_EVERY) % BACKDROPS.length];
export const backdropPath = (name) => `mods/mascot-party/backdrops/${name}.png`;
export const STRIP = { w: 512, h: 36 };
export const stripPath = (scale) => `mods/mascot-party/tour/strip-${scale}x.png`;
export const stripOffset = (artW) => Math.max(0, Math.round((STRIP.w - artW) / 2));

export const PAD = 6;

// The party list (the sidebar block): a header, then the card and a row per other agent of the shown space; past
// LIST.max it scrolls.
export const LIST = { header: 22, card: 72, row: 24, gap: 3, max: 5 };
// cards for the ones that work or wait for you, first; slim rows for the rest; each in screen order
const busy = (a) => a.status === "working" || a.status === "blocked";
// The card: the selected session; if none here is selected, the first busy one, else the first.
export const cardOf = (list) => list.find((a) => a.focused) ?? list.find(busy) ?? list[0] ?? null;
// The card first, then the busy ones, then the rest.
export function partyOrder(list) {
  const card = cardOf(list);
  const rest = list.filter((a) => a !== card);
  return card ? [card, ...rest.filter(busy), ...rest.filter((a) => !busy(a))] : [];
}
// the block's height for entries ["card" | "row", ...] in order: the first MAX, then it scrolls
export function listPx(kinds) {
  const shown = kinds.slice(0, LIST.max);
  if (!shown.length) return 2 * PAD + LIST.header + STRIP.h;
  return 2 * PAD + LIST.header + shown.reduce((h, k) => h + (k === "card" ? LIST.card : LIST.row), 0) + (shown.length - 1) * LIST.gap;
}
// A status in a word.
const WORD = { think: "Thinking", cast: "Running", read: "Reading", write: "Writing", fly: "Browsing", summon: "Calling crew" };
export function statusWord(status, activity, anim) {
  if (status === "blocked") return "Needs you";
  if (status === "done") return "Done";
  if (status === "working") return WORD[spriteOf(activity?.kind ?? "think")] ?? "Working";
  return anim === "rest" ? "Asleep" : "Resting";
}

// The label under a mascot: its pane's name, else the tab's name, else (an unnamed tab, "2") the terminal's title.
export function label(a, tabNamed) {
  if (a.pane_name) return a.pane_name;
  if (tabNamed !== false && a.tab_name && !/^\d+$/.test(a.tab_name)) return a.tab_name;
  return String(a.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim() || a.tab_name || "agent";
}

// ----- what an agent is doing, read off its screen (`hc read <terminal>`) -----
// The lowest tool line above the prompt tells. Claude Code: a top-level "● Name(args)" (its ● blinks, so it may be
// gone), a running shell command as "⎿ $ cmd" under it, a running group as "Reading 2 files…", a finished group
// ("Read 2 files, ran 1 command") or prose meaning it's thinking. Codex: "• Running npm test", "• Edited x.ts".
const TOOLS = [
  ["summon", /^(?:Agent|Task|Explore)$/i],
  ["plan", /^(?:TodoWrite|Update Todos|Plan)$/i],
  ["fly", /^(?:Web ?Search|Web ?Fetch|Fetch)$/i],
  ["write", /^(?:Update|Edit|MultiEdit|Write|NotebookEdit|Create|apply_patch)$/i],
  ["search", /^(?:Grep|Glob|Search|List|LS)$/i],
  ["read", /^(?:Read|View|Skill)$/i],
  ["wait", /^(?:Monitor|BashOutput|Wait|Sleep)$/i],
  ["cast", /^(?:Bash|Shell|PowerShell)$/i],
];
// verbs that open a running group or a Codex line
const VERBS = [
  ["summon", /^(?:spawn|launch)\w*\s+(?:\d+\s+)?(?:\S+\s+)?agents?\b|^sub-?agents?\b/i],
  ["fly", /^(?:search(?:ed|ing)? the web|fetch(?:ed|ing)?|brows\w*)\b/i],
  ["write", /^(?:writ\w*|wrote|edit\w*|updat\w*|creat\w*|patch\w*|add(?:ed|ing))\b/i],
  ["search", /^(?:search\w*|list\w*|explor\w*|scann\w*|found)\b/i],
  ["read", /^(?:read\w*|view\w*|look\w* at)\b/i],
  ["plan", /^(?:plan\w*|updat\w* (?:the )?(?:plan|todos))\b/i],
  ["wait", /^(?:wait\w*|sleep\w*|poll\w*)\b/i],
  ["cast", /^(?:run\w*|ran|execut\w*)\b/i],
];
// what a shell command does, by its first word or a word in it
const COMMANDS = [
  ["git", /^(?:git|gh)\b/],
  ["test", /\b(?:test|tests|pytest|jest|vitest|mocha|lint|eslint|ruff|mypy|check)\b|tsc --noEmit/],
  ["delete", /^(?:rm|rmdir|unlink|del)\b|\b(?:clean|prune|uninstall)\b/],
  ["install", /^(?:pip|pipx|uv|npm|pnpm|yarn|brew|cargo)\b.*\b(?:install|add|i|upgrade)\b/],
  ["build", /\b(?:build|compile|make|cmake|bundle|webpack|vite|esbuild|tsc|gradle|ffmpeg)\b/],
  ["media", /\b(?:image|video|speech|tts)\w*/],
  ["wait", /^(?:sleep|wait|timeout|tail -f)\b/],
  ["fly", /^(?:curl|wget|http|ssh|scp|ping)\b/],
  ["search", /^(?:grep|rg|find|fd|ls|tree|which)\b/],
  ["read", /^(?:cat|head|tail|less|bat)\b/],
];
const NOISE = /esc to interrupt|⏵⏵|shift\+tab|^\s*[│╭╰─┌└]|^\s*[❯›>](?:\s|$)|^\s*$/;
const BUSY = /^\s*[^\w\s●⏺•⎿]\s+\S+…/; // a spinner: "✶ Working… (31m · ↓ 23k tokens)"
const tidy = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\(ctrl\+o to expand\)/g, "").replace(/\s+/g, " ").trim();
const kindIn = (table, text) => table.find(([, re]) => re.test(text))?.[0] ?? null;
function commandKind(cmd) {
  const c = tidy(String(cmd ?? "")).replace(/^\$\s*/, "").replace(/^cd [^;&]+(?:&&|;)\s*/, "");
  return kindIn(COMMANDS, c) ?? "cast";
}
export function classify(screen) {
  const lines = String(screen ?? "").split(/\r?\n/).slice(-80);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (NOISE.test(lines[i]) || BUSY.test(lines[i])) continue;
    const top = lines[i].match(/^\s{0,2}([●⏺•]\s+)?(\S.*)$/);
    if (!top) continue; // indented deeper: a diff or a tool's output
    const text = tidy(top[2]).replace(/\s·\s(?:\d+(?:\.\d+)?m?s|summary)$/, "");
    if (/^⎿/.test(text) || /^(?:Working|Thinking)\b.*\(/.test(text)) continue;
    const below = lines.slice(i + 1, i + 4).map(tidy).map((l) => l.match(/^⎿\s*\$\s*(.+)$/)).find(Boolean);
    const call = text.match(/^(\w[\w ]*?)\s*\((.*)\)$/);
    if (below) return { kind: commandKind(below[1]), detail: shorten(call ? below[1] : text) };
    if (call && kindIn(TOOLS, call[1])) {
      const k = kindIn(TOOLS, call[1]);
      return { kind: k === "cast" ? commandKind(call[2]) : k, detail: shorten(call[2]) };
    }
    if (text.endsWith("…")) {
      const k = kindIn(VERBS, text.slice(0, -1).split(/,\s*/).pop());
      if (k) return { kind: k, detail: shorten(text), count: Number(text.match(/(\d+)\s+(?:\S+\s+)?agents?/i)?.[1]) || undefined };
    }
    if (!top[1]) {
      if (/^(?:Read|Searched|Ran|Listed|Found|Fetched|Wrote|Edited|Made|Updated|Created)\b.*\d/.test(text)) return { kind: "think", detail: null };
      continue; // a wrapped line of prose, or a tool line whose ● blinked off
    }
    const k = kindIn(VERBS, text);
    if (!k) return { kind: "think", detail: null };
    const rest = text.replace(/^\S+\s*/, "");
    return { kind: k === "cast" ? commandKind(rest) : k, detail: shorten(rest || text) };
  }
  return { kind: "think", detail: null };
}

function shorten(s, max = 60) {
  const t = tidy(String(s ?? ""));
  return [...t].length > max ? [...t].slice(0, max - 1).join("") + "…" : t;
}
