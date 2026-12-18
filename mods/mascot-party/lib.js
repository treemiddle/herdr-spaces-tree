// Mascot party: pure functions only (no herdr / gpui-kit calls), so lib.test.mjs runs them in node.
// The motions and screen reading come from the frieren pixel layout (CHO-kr/frieren, mods/pixel-party/lib.js). Each
// motion is an animated WebP (sprites/<id>-<motion>.webp, 36x32 art pixels at 4x, made by build/build_sprites.py):
// on macOS Herdr draws a color pixel font in one color, while image() keeps the colors and plays the animation.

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
export const ART = { height: 32, solo: 36 }; // a sprite's size in art pixels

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

// Who gets a spot first: blocked, then done, then working, then idle; screen order within each.
export const URGENT = { blocked: 0, done: 1, working: 2, idle: 3 };
export const ranked = (list) => list.map((a, i) => [a, i]).sort((x, y) => (URGENT[x[0].status] ?? 9) - (URGENT[y[0].status] ?? 9) || x[1] - y[1]).map(([a]) => a);

// The stage: a strip of a background scene (scenes/<scene>-<k>x.png, 512x36 art pixels for k points each) from the frieren
// pixel layout, the mascots standing on it (their tops 4 art pixels down). The scene changes every hour, in the frieren
// layout's order; ANCHOR says which part of a strip shows when only part of it fits (0 left, 1 right).
export const SCENES = ["night", "dawn-flowers", "meteor-night", "snow-north", "autumn-road", "mage-library", "lakeside-town"];
export const ANCHOR = { night: 0.5, "dawn-flowers": 0.5, "meteor-night": 1, "snow-north": 0.5, "autumn-road": 0.5, "mage-library": 0.6, "lakeside-town": 0 };
export const STRIP = { w: 512, h: 36, top: 4 };
export const SCENE_EVERY = 60 * 60 * 1000;
// the scenes in the night-sky tone of the layout (its background is the mascots' tour map at night)
export const TOUR_SCENES = ["night", "meteor-night", "lakeside-town", "mage-library"];
export const sceneAt = (now) => TOUR_SCENES[Math.floor(now / SCENE_EVERY) % TOUR_SCENES.length];
export const scenePath = (scene, scale) => `mods/mascot-party/scenes/${scene}-${scale}x.png`;
// Where a strip `artW` art pixels wide starts in the scene; a second row shows the stretch beside the first.
export function stripOffset(scene, artW, row = 0) {
  const room = Math.max(0, STRIP.w - artW);
  const base = Math.round(room * (ANCHOR[scene] ?? 0.5));
  const dir = base > room / 2 ? -1 : 1;
  return Math.max(0, Math.min(room, base + dir * row * artW));
}

export const PAD = 6;

// The two views, as in the frieren pixel layout:
//   the party list (the sidebar block): a header, then a row per agent of the shown space; past maxRows it scrolls;
//   the battle stage (a block over the terminals, props { stage: true }): the stage strip at Z points per art pixel
//   (battle/plan.js), the battle log beside it. MAX party members stand on the stage: the ones that need you first,
//   in screen order (so they keep their places while statuses change).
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
// A status in a word, as the frieren party says it.
const WORD = { think: "Thinking", cast: "Casting", read: "Reading", write: "Writing", fly: "Flying", summon: "Summoning" };
export function statusWord(status, activity, anim) {
  if (status === "blocked") return "Needs you";
  if (status === "done") return "Done";
  if (status === "working") return WORD[spriteOf(activity?.kind ?? "think")] ?? "Working";
  return anim === "rest" ? "Asleep" : "Resting";
}
export const STAGE_VIEW = { z: 2, logW: 300, px: 80, max: 4, floatW: 240 }; // floatW: art pixels, floating
export function stageWidth(blockW, z = STAGE_VIEW.z) {
  if (!blockW) return 400;
  return Math.max(120, Math.min(STRIP.w, Math.floor((blockW - 16 - 12 - STAGE_VIEW.logW) / z)));
}
export function party(list, max = STAGE_VIEW.max) {
  const keep = new Set(ranked(list).slice(0, max).map((a) => a.address));
  return list.filter((a) => keep.has(a.address));
}

// The kinds of work a working agent did lately (the battle's turns go through them): remember one, newest last.
export const KIND_MS = 5 * 60 * 1000;
export function remember(list, kind, now, keep = KIND_MS) {
  const out = (list ?? []).filter((e) => now - e.at < keep).map((e) => ({ ...e }));
  const e = out.find((x) => x.kind === kind);
  if (e) e.at = now;
  else out.push({ kind, at: now });
  return out;
}
export function kindsOf(status, anim, list, now, keep = KIND_MS) {
  if (status !== "working") return [anim];
  const ks = (list ?? []).filter((e) => now - e.at < keep).map((e) => e.kind);
  const real = ks.filter((k) => k !== "think");
  const out = (real.length ? real : ks).slice(-4);
  return out.length ? out : [anim];
}

// A frame (one or more glyphs) at t ms of a box whose frames are `ms` apart.
export const frameAt = (list, ms, t) => list[Math.floor(Math.max(0, t) / ms) % list.length];
// Where a frame's glyphs go in a box `w` wide (as the font would set them): a space advances 8, digits in the Fx font
// 4 when there are several (their outline spills over), any other glyph its width; clipped to the box. sheet: a
// glyphs.js entry. -> [{ x, w, cx, cy }] (cx, cy: the glyph's cell in the sheet)
export function runs(frame, family, w, sheet) {
  const cps = [...String(frame)].map((c) => c.codePointAt(0));
  const out = [];
  let bx = 0;
  for (const cp of cps) {
    if (bx >= w) break;
    if (cp === 0x20) { bx += 8; continue; }
    const cell = sheet?.at?.[cp];
    if (!cell) continue;
    const [cx, cy, gw] = cell;
    out.push({ x: bx, w: Math.min(gw, w - bx), cx, cy });
    bx += cps.length > 1 && family.endsWith(" Fx") ? 4 : gw;
  }
  return out;
}

// The label under a mascot: its pane's name, else the tab's name, else (an unnamed tab, "2") the terminal's title.
export function label(a, tabNamed) {
  if (a.pane_name) return a.pane_name;
  if (tabNamed !== false && a.tab_name && !/^\d+$/.test(a.tab_name)) return a.tab_name;
  return String(a.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim() || a.tab_name || "agent";
}

// ----- reading what an agent is doing from its screen (`hc read <terminal>`) -----
// Claude Code shows each tool as a top-level line (indent ≤ 2) whose ● blinks while it runs, so it may be missing:
//   "● Update(src/x.ts)", "● Web Search(...)", "● Fetch(...)", "● Explore(...)"/"● Agent(...)"   a tool call
//   "  <description>" + "  ⎿  $ npm test"                                                     a shell command running
//   "  Reading 1 file… (ctrl+o to expand)", "  Searching for 2 patterns, reading 1 file…"      a read/search group running
//   "  Read 1 file, ran 2 shell commands"                                                      a finished group: thinking again
//   "● <prose>"                                                                                the model talking: thinking
// Codex: "• Running npm test", "• Ran ...", "• Explored", "• Edited x.ts", "• Searched the web".
// The lowest such line above the prompt is the current activity.
const SKIP = /esc to interrupt|⏵⏵|shift\+tab|^\s*[│╭╰─┌└]|^\s*[❯›>](?:\s|$)|^\s*$/;
const SPINNER = /^\s*[^\w\s●⏺•⎿]\s+\S+…/; // "✶ Working… (31m · ↓ 23k tokens)"
const TOP = /^(\s{0,2})([●⏺•]\s+)?(\S.*)$/;
const RULES = [
  ["summon", /^(?:Agent|Task|Explore|Spawn(?:ed|ing)?|Launch(?:ed|ing)? \S+ agents?)\b|sub-?agent/i],
  ["plan", /^(?:Plan|Update(?:d)? Todos|TodoWrite|Todos?|Updat(?:e|ed|ing) (?:the )?plan|Planning)\b/i],
  ["fly", /^(?:Web ?Search(?:ed|ing)?|Web ?Fetch|Fetch(?:ed|ing)?|Search(?:ed|ing)? the web|Brows(?:e|ed|ing)|web\.run)\b/i],
  ["write", /^(?:Update[d]?|Updating|Edit(?:ed|ing)?|MultiEdit|Write|Wrote|Writing|Creat(?:e|ed|ing)|NotebookEdit|Added|Deleted|Patch(?:ed|ing)?|Made \d+ \S*\s*edits?)\b|apply_patch/i],
  ["search", /^(?:Search(?:ed|ing)?|Grep|Glob|List(?:ed|ing)?|Explor(?:e|ed|ing)|Found|Scann(?:ed|ing))\b/i],
  ["read", /^(?:Read(?:ing)?|Skill|Look(?:ed|ing) at|View(?:ed|ing)?)\b/i],
  ["wait", /^(?:Monitor|Wait(?:ed|ing)?|Sleep(?:ing)?|BashOutput|Polling)\b/i],
  ["cast", /^(?:Bash|PowerShell|Shell|Run(?:ning)?|Ran|Exec(?:ut(?:ed|ing))?)\b/i],
];
// A shell command, by what it does
const COMMANDS = [
  ["test", /\b(?:test|tests|pytest|jest|vitest|mocha|spec|lint|eslint|ruff|mypy|tsc --noEmit|check)\b/i],
  ["git", /^(?:git|gh)\b/i],
  ["install", /\b(?:install|i|add|upgrade|update)\b.*|^(?:pip|pipx|uv|npm|pnpm|yarn|winget|choco|scoop|cargo add)\b.*\b(?:install|add|i|upgrade)\b/i],
  ["delete", /^(?:rm|del|rmdir|rd|Remove-Item|unlink|shred)\b|\b(?:clean|prune|purge|uninstall)\b/i],
  ["media", /\b(?:gen_image|image|img|tts|speech|voice|video|grok|dall-?e|imagine|katana|fish)\w*/i],
  ["build", /\b(?:build|compile|make|cmake|bundle|webpack|vite|rollup|esbuild|tsc|cargo|gradle|msbuild|dotnet|render|ffmpeg|encode|export|pack)\w*/i],
  ["wait", /^(?:sleep|Start-Sleep|timeout|wait|Wait-Job|Get-Content .* -Wait|tail -f)\b/i],
  ["fly", /^(?:curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm|http|ssh|scp|ping)\b/i],
  ["search", /^(?:grep|rg|find|fd|Select-String|Get-ChildItem|ls|dir|gci|where|which|tree)\b/i],
  ["read", /^(?:cat|type|Get-Content|gc|head|tail|less|more|bat)\b/i],
];
const commandKind = (cmd) => {
  const c = String(cmd ?? "").trim().replace(/^(?:\$\s*|cd [^;&]+(?:&&|;)\s*)/, "");
  if (/^git\b/i.test(c) || /^gh\b/i.test(c)) return "git";
  return COMMANDS.find(([, re]) => re.test(c))?.[0] ?? "cast";
};
const clean = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\(ctrl\+o to expand\)/g, "").replace(/\s+/g, " ").trim();
const kindOf = (text) => RULES.find(([, re]) => re.test(text))?.[0] ?? null;
const refine = (kind, cmd) => (kind === "cast" ? commandKind(cmd) : kind);
export function classify(screen) {
  const lines = String(screen ?? "").split(/\r?\n/).slice(-80);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (SKIP.test(line) || SPINNER.test(line)) continue;
    const m = line.match(TOP);
    if (!m) continue; // deeper lines: a diff, a tool's output
    const bullet = Boolean(m[2]);
    const head = clean(m[3]).replace(/\s·\s\d+(?:\.\d+)?m?s$/, "").replace(/\s·\ssummary$/, "");
    if (/^⎿/.test(head)) continue; // a tool's result line
    if (/^(?:Working|Thinking)\b.*\(/.test(head)) continue; // a Codex spinner
    // a shell command running under this line
    const cmd = lines.slice(i + 1, i + 4).map(clean).map((l) => l.match(/^⎿\s*\$\s*(.+)$/)).find(Boolean);
    if (cmd) return { kind: commandKind(cmd[1]), detail: cut(/^\w[\w ]*\(.*\)$/.test(head) ? cmd[1] : head) };
    // a tool call: Name(args)
    const call = head.match(/^(\w[\w ]*?)\s*\((.*)\)$/);
    if (call && kindOf(call[1])) return { kind: refine(kindOf(call[1]), call[2]), detail: cut(call[2]) };
    // a group of tools: the last part is what runs now; finished groups (no "…") mean it's thinking again
    if (/…$/.test(head)) {
      const part = head.replace(/…$/, "").split(/,\s*/).pop();
      const k = kindOf(part);
      if (k) return { kind: k, detail: cut(head), count: Number(head.match(/(\d+)\s+(?:\S+\s+)?agents?/i)?.[1]) || undefined };
    }
    if (!bullet) {
      if (/^(?:Read|Searched|Ran|Listed|Found|Fetched|Wrote|Edited|Made|Updated|Created)\b.*\d/.test(head)) return { kind: "think", detail: null };
      continue; // a wrapped line of prose, or a blinking ● — keep looking up
    }
    const k = kindOf(head); // Codex: "• Running npm test", "• Explored"
    if (!k) return { kind: "think", detail: null };
    const rest = head.replace(RULES.find(([n]) => n === k)[1], "").replace(/^[\s:·-]+/, "");
    return { kind: refine(k, rest), detail: cut(rest || head) };
  }
  return { kind: "think", detail: null };
}

function cut(s, max = 60) {
  const t = clean(String(s ?? ""));
  return [...t].length > max ? [...t].slice(0, max - 1).join("") + "…" : t;
}

