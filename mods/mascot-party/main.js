// Mascot party: the shown space's agent terminals (Claude Code, Codex, …) as the five pixel mascots, laid out as in
// the frieren pixel layout. Two views of one mod:
//   { "mod": "mascot-party" }  the party list (a sidebar block), as in the frieren layout: a card per agent that works
//       or waits for you (its mascot acting out what it does on a portrait backdrop: reading, editing, a command, …,
//       calling for help), a slim row per other agent (face, name, mascot, status: done cheers, idle rests and falls
//       asleep after 10 minutes). Click one to go to its terminal. The block resizes itself to five; more scroll.
//   { "mod": "mascot-party", "props": { "stage": true } }  the battle stage (a block next to the terminals; with
//       "bare": true, or as a layout "floating" block, the strip alone on what's behind, props.width art pixels wide,
//       its log in the tooltip): the frieren
//       engine (battle/plan.js, unchanged) on a strip of one of the frieren scenes (a new one every hour): while any
//       works, a battle in three waves, each turn one of the kinds of work its agent did lately, specials when the SP
//       gauge fills, HELP! from one waiting for you; one done and none working, a victory; otherwise camp. Up to four
//       stand on it, the ones that need you first; the battle log beside it. Click a mascot to go to its terminal.
// The stage is drawn from picture sheets of the frieren fonts (glyphs/), redrawn on the stage's clock, since Herdr on
// macOS draws color fonts in one color. Agents' screens are read every 1.5 s while they work (by the stage, or by the
// list when there is no stage; shared "mascot.activity"). Within a space each agent keeps its own mascot (shared
// "mascot.party", which the tab strip, mascot-tabs, shows too); a tab named "ZENA" / "제나" picks one.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, spaces, hc, run, theme, shared, setShared, layout, checking, props, placement } from "herdr";
import { ROSTER, character, spritePath, facePath, motion, doing, assign, label, classify, ART, PAD, STRIP, sceneAt, scenePath,
  stripOffset, LIST, listPx, partyOrder, statusWord, STAGE_VIEW, stageWidth, party, remember, kindsOf, frameAt, runs } from "./lib.js";
import { plan, isNight, hash, STEP, SLOT_MS } from "./battle/plan.js";
import { character as fighter, animFor } from "./battle/lib.js";
import { GLYPHS } from "./glyphs/glyphs.js";
const FACE_CHIP = "#7d72b8"; // a mid-tone behind the faces, so the white and the black mascot both stand out

const READ_EVERY = 1500;
const REPLAN_MS = 60 * 1000; // new kinds of work alone wait this long before the battle is planned again
const GLYPH_H = 32; // art pixels
const BLANK = " ";
const Z = STAGE_VIEW.z;
const GOLD = "#ffd36a"; // the tour map's gold
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;
const backdropPath = (scene) => `mods/mascot-party/backdrops/${scene}.png`; // the frieren solo backdrops, 2x

function findWhere(node, pred) {
  if (!node) return null;
  if (pred(node)) return node;
  for (const child of [...(node.children ?? []), ...(node.floating ?? [])]) {
    const found = findWhere(child, pred);
    if (found) return found;
  }
  return null;
}
const isStage = () => Boolean(props()?.stage);
const blockOf = (stage) => findWhere(layout(), (n) => n.content?.mod === "mascot-party" && Boolean(n.content?.props?.stage) === stage);
const sidebarWidth = () => findWhere(layout(), (n) => n.id === "sidebar")?.size?.px ?? 268;
const focus = (address) => run("agent.focus", { terminal: address });
const toneOf = (t, a) => (a.status === "idle" ? (a.focused ? t.foreground : t.muted) : t[a.status] ?? t.muted);

// One animated mascot: an animated WebP of its motion (sprites/), shown at `scale` points per art pixel.
function sprite(ch, anim, scale, key) {
  return image(spritePath(ch, anim)).id(key).flex_none().w(ART.solo * scale).h(ART.height * scale);
}

export default class MascotParty extends View {
  init(_props, cx) {
    this.activity = {}; // terminal address -> classify() of its screen, while it works
    this.reading = false;
    this.seen = new Map(); // terminal address -> [{ kind, at }]: the kinds of work its agent did lately
    this.cache = null; // { base, full, space, at, sc }: the stage's plan, its clock starting at `at`
    this.want = null; // a plan render asked for, made on the timer below
    this.tick = 0; // how often the stage shows something new (ms), 0 when it is still
    this.shown = -1;
    this.width = 0; // the stage block's width
    if (checking()) return;
    cx.timer.every(READ_EVERY, (cx) => this.watch(cx));
    cx.timer.every(60 * 1000, (cx) => cx.notify()); // asleep after 10 minutes, the hour's scene, the camp's pastime
    if (!isStage()) return;
    // Planning a battle takes a while in the app's script engine, and a render that runs too long is cut off: render
    // only asks for a plan and keeps drawing the last one; this makes it.
    cx.timer.every(150, (cx) => {
      const job = this.want;
      if (!job) return;
      this.want = null;
      this.cache = { ...job, at: Date.now(), sc: plan(...job.args) };
      this.shown = -1;
      cx.notify();
    });
    // the stage's clock: redraw when it shows the next frame
    cx.timer.every(STEP, (cx) => {
      if (!this.tick || !this.cache) return;
      const n = Math.floor((Date.now() - this.cache.at) / this.tick);
      if (n !== this.shown) { this.shown = n; cx.notify(); }
    });
  }

  // What working agents are doing, from their screens: the stage reads them, and the list when there is no stage.
  watch(cx) {
    const stage = blockOf(true);
    if (!isStage() && stage && !stage.hidden) {
      const s = shared("mascot.activity") ?? {};
      if (JSON.stringify(s) !== JSON.stringify(this.activity)) { this.activity = s; cx.notify(); }
      return;
    }
    if (this.reading) return;
    const busy = agents().filter((a) => a.status === "working");
    if (!busy.length && !Object.keys(this.activity).length) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      const next = {};
      await Promise.all(busy.map(async (a) => {
        try {
          const r = await hc(["read", a.address]);
          if (r.code === 0) next[a.address] = classify(r.stdout);
        } catch {}
        next[a.address] ??= this.activity[a.address] ?? { kind: "think", detail: null };
      }));
      this.reading = false;
      if (JSON.stringify(next) !== JSON.stringify(this.activity)) {
        this.activity = next;
        setShared("mascot.activity", next);
        cx.notify();
      }
    });
  }

  fit(px) {
    const node = blockOf(isStage());
    if (checking() || !node || node.size?.px === px) return;
    try { run("layout.resize", { id: node.id, px }); } catch {}
  }

  // A strip of the hour's scene, `z` points per art pixel, `w` art pixels wide, with `over` on it.
  strip(key, z, w, over) {
    const scene = sceneAt(Date.now());
    const off = stripOffset(scene, w, 0);
    return div().id(key).relative().flex_none().w(w * z).h(STRIP.h * z).overflow_hidden()
      .child(image(scenePath(scene, z)).absolute().left(-off * z).top(0).w(STRIP.w * z).h(STRIP.h * z))
      .children(over);
  }

  // ------------------------------------------------------------------ the party list
  // The selected session (partyOrder's first): a card, its mascot acting on the scene's portrait backdrop at 2x; its
  // name and what it is up to, its mascot's name and its program, what it is doing.
  card(t, a, ch, now) {
    const act = this.activity[a.address];
    const anim = motion(a.status, act, a.since, now);
    const what = a.status === "working" ? `${doing(a.status, act)}${act?.detail ? `: ${act.detail}` : ""}` : doing(a.status, act);
    const prog = a.program?.name ?? a.app ?? "agent";
    return h_flex().id(`mascot-card-${a.address}`).flex_none().h(LIST.card).p(3).gap(8).items_center().rounded(4).cursor_pointer()
      .border(1).border_color(a.focused ? GOLD : alpha(t.border, "c0")).bg(alpha(t.surface ?? t.chrome, "f0"))
      .hover((s) => s.bg(t.hover))
      .tooltip(`${ch.name} (${ch.ko}) · ${prog}\n${a.space_name} / ${a.tab_name}\n${what}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => focus(a.address))
      .child(div().relative().flex_none().w(ART.solo * 2).h(ART.height * 2).overflow_hidden().border(1).border_color(alpha(t.foreground, "40"))
        .child(image(backdropPath(sceneAt(now))).absolute().left(0).top(0).w(ART.solo * 2).h(ART.height * 2))
        .child(div().absolute().left(0).top(0).child(sprite(ch, anim, 2, `mascot-card-sprite-${a.address}`))))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(h_flex().w_full().min_w(0).gap(6).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).when(Boolean(a.focused), (el) => el.font_semibold())
            .child(label(a, this.named.get(a.tab))))
          .child(div().flex_none().text_size(10).text_color(toneOf(t, a)).child(statusWord(a.status, act, anim))))
        .child(h_flex().w_full().min_w(0).gap(5).items_center().text_size(10)
          .child(div().flex_none().text_color(ch.color).child(ch.name))
          .child(div().flex_1().min_w(0).truncate().text_color(t.dim ?? t.muted).child(prog))
          .child(div().flex_none().px(4).border(1).border_color(GOLD).text_color(GOLD).child(prog.split(" ")[0])))
        .child(div().w_full().truncate().text_size(10).text_color(t.dim ?? t.muted).child(what)));
  }

  // Any other agent: one slim row: its mascot's face, its name, its mascot's name, its status.
  row(t, a, ch, now) {
    const act = this.activity[a.address];
    const anim = motion(a.status, act, a.since, now);
    return h_flex().id(`mascot-row-${a.address}`).flex_none().h(LIST.row).px(6).gap(6).items_center().rounded(4).cursor_pointer()
      .border(1).border_color(a.focused ? GOLD : "#00000000")
      .hover((s) => s.bg(t.hover))
      .tooltip(`${ch.name} (${ch.ko}) · ${a.program?.name ?? a.app ?? "agent"}\n${a.space_name} / ${a.tab_name}\n${doing(a.status, act)}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => focus(a.address))
      .child(div().size(20).flex_none().rounded(4).bg(FACE_CHIP).flex().items_center().justify_center().child(image(facePath(ch)).size(16)))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(a.focused ? t.foreground : t.muted).child(label(a, this.named.get(a.tab))))
      .child(div().flex_none().text_size(10).text_color(ch.color).child(ch.name))
      .child(div().flex_none().text_size(10).text_color(toneOf(t, a)).child(statusWord(a.status, act, anim)));
  }

  list(t, list, chOf) {
    const now = Date.now();
    const box = v_flex().size_full().bg(t.chrome).py(PAD).px(6).overflow_hidden();
    // the folded rail: the mascots only
    if (sidebarWidth() < 160) {
      this.fit(2 * PAD + Math.max(1, Math.min(list.length, LIST.max)) * (ART.height + 4));
      return box.items_center().gap(4).children(list.slice(0, LIST.max).map((a) => div().id(`mascot-rail-${a.address}`).cursor_pointer()
        .tooltip(`${chOf(a).name} · ${label(a, this.named.get(a.tab))} · ${doing(a.status, this.activity[a.address])}`)
        .on_click(() => focus(a.address))
        .child(sprite(chOf(a), motion(a.status, this.activity[a.address], a.since, now), 1, `mascot-rail-sprite-${a.address}`))));
    }
    const order = partyOrder(list);
    this.fit(listPx(order.map((_a, i) => (i === 0 ? "card" : "row"))));
    const acting = list.filter((a) => a.status === "working").length;
    const header = h_flex().flex_none().h(LIST.header).px(4).gap(6).items_center().text_size(10)
      .child(div().text_color("#ff8fc8").child("♥"))
      .child(div().text_size(11).text_color(t.foreground).child("PARTY"))
      .child(div().flex_1().text_color(t.muted).child(list.length ? `${list.length} member${list.length > 1 ? "s" : ""}` : "no agents in this space"))
      .when(acting > 0, (el) => el.child(div().text_color(t.working).child(`${acting} acting`)));
    if (!list.length) {
      const w = Math.max(40, sidebarWidth() - 2 * 6 - 4);
      return box.child(header).child(div().id("mascot-idle").tooltip("No agents in this space")
        .child(this.strip("mascot-idle-stage", 1, w, [h_flex().absolute().left(0).top(0).size_full().justify_center().gap(6)
          .children(ROSTER.map((c) => div().h(STRIP.h).flex().items_end().child(sprite(c, "stand", 1, `mascot-idle-${c.id}`))))])));
    }
    return box.child(header)
      .child(v_flex().id("mascot-list").flex_1().min_h(0).gap(LIST.gap).overflow_y_scrollbar()
        .children(order.map((a, i) => (i === 0 ? this.card(t, a, chOf(a), now) : this.row(t, a, chOf(a), now)))));
  }

  // ------------------------------------------------------------------ the battle stage
  // One box of the plan at t0 ms into its clock: its frame's glyphs, each a window onto its font's sheet.
  glyphBox(t, it, t0, member) {
    const g = frameAt(it.frames, it.ms, t0);
    if (g == null || g === BLANK) return null;
    if (it.text) {
      return div().absolute().left(it.x * Z).top(it.y * Z).w(it.w * Z).h(GLYPH_H * Z).overflow_hidden().whitespace_nowrap()
        .font_family("Galmuri9").text_size(it.size * Z).line_height(1).font_semibold().text_color(it.color ?? t.foreground).child(g);
    }
    const sheet = GLYPHS[it.family];
    const parts = sheet ? runs(g, it.family, it.w, sheet) : [];
    if (!parts.length) return null;
    let el = div().absolute().left(it.x * Z).top(it.y * Z).w(it.w * Z).h(GLYPH_H * Z).overflow_hidden()
      .children(parts.map((p) => div().absolute().left(p.x * Z).top(0).w(p.w * Z).h(GLYPH_H * Z).overflow_hidden()
        .child(image(sheet.src).absolute().left(-p.cx * Z).top(-p.cy * Z).w(sheet.w * Z).h(sheet.h * Z))));
    if (member) el = el.id(`st-${it.key}`).cursor_pointer().on_click(() => focus(member.address));
    return el;
  }

  stage(t, list, chOf, space) {
    const now = Date.now();
    // bare (props.bare, or a layout "floating" block): the strip alone, props.width art pixels wide, on whatever is
    // behind the block (under the terminal it shows the layout's background), its log in the tooltip
    const floating = Boolean(placement?.());
    const bare = floating || Boolean(props()?.bare);
    const W = bare ? Math.max(120, Math.min(STRIP.w, Number(props()?.width) || STAGE_VIEW.floatW)) : stageWidth(this.width);
    const crew = party(list);
    for (const a of crew) {
      if (a.status === "working") this.seen.set(a.address, remember(this.seen.get(a.address), this.activity[a.address]?.kind ?? "think", now));
    }
    for (const k of [...this.seen.keys()]) if (!list.some((a) => a.address === k)) this.seen.delete(k);
    const members = crew.map((a) => {
      const act = this.activity[a.address] ?? null;
      const anim = animFor(a.status, act);
      return { ch: fighter(chOf(a).id) ?? fighter(ROSTER[0].id), st: a.status, anim, own: Boolean(a.focused), key: a.address,
        summons: act?.count, kinds: kindsOf(a.status, anim, this.seen.get(a.address), now) };
    });
    const scene = sceneAt(now), night = isNight();
    const pick = hash(space ?? "") + Math.floor(now / SLOT_MS);
    // a new party, status, scene or width plans at once; new kinds of work alone wait REPLAN_MS (a battle isn't cut
    // off every time an agent starts another tool)
    const base = JSON.stringify([members.map((m) => [m.key, m.ch.id, m.st]), scene, night, W, pick]);
    const full = JSON.stringify([base, members.map((m) => [m.kinds, m.summons ?? 0])]);
    const c = this.cache;
    if (members.length && (!c || c.base !== base || (c.full !== full && now - c.at >= REPLAN_MS))) {
      if (this.want?.full !== full) this.want = { base, full, space, args: [members, scene, night, W, pick] };
    }
    const sc = members.length && c && c.space === space ? c.sc : null; // until the timer makes the new plan, the last one here
    const t0 = c ? now - c.at : 0;
    // the stage's clock: the battle steps every STEP ms; camp and victory only as fast as their quickest frames
    const anims = (sc?.items ?? []).filter((it) => it.frames.length > 1).map((it) => it.ms);
    if ((sc?.log?.[0]?.length ?? 0) > 1) anims.push(STEP);
    this.tick = anims.length ? Math.min(...anims) : 0;
    const byFamily = new Map(members.map((m, i) => [`FrierenDot6 ${m.ch.name}`, crew[i]]));
    const els = (sc?.items ?? []).map((it) => this.glyphBox(t, it, t0, byFamily.get(it.family))).filter(Boolean);

    // the log: what's happening, the line before, and who does what
    const step = Math.floor(t0 / STEP);
    const at = (l) => (l?.length ? l[step % l.length] : "");
    const [newest, before] = sc?.log ?? [[list.length ? "" : "No agents in this space. Open one to start a party."], [""]];
    const title = !members.length ? "NO PARTY" : !sc ? "" : sc.title?.length ? at(sc.title)
      : sc.mode === "battle" ? `BATTLE · vs ${sc.foe}` : sc.mode === "victory" ? "VICTORY" : `CAMP · ${night ? "night" : "day"}`;
    const color = !sc ? t.dim ?? t.muted : sc.mode === "battle" ? t.working : sc.mode === "victory" ? t.done : t.muted;
    const doingLine = crew.filter((a) => a.status === "working" || a.status === "blocked").map((a) => {
      const act = this.activity[a.address];
      return `${chOf(a).name}: ${a.status === "blocked" ? "needs you" : doing(a.status, act)}${a.status === "working" && act?.detail ? ` ${act.detail}` : ""}`;
    });
    const tip = crew.map((a) => `${chOf(a).name} · ${label(a, this.named.get(a.tab))} · ${doing(a.status, this.activity[a.address])}`).join("\n");
    const more = list.length - crew.length;
    if (bare) {
      const log = [title, at(newest), at(before), doingLine.join("  ·  "), "", tip, more ? `+${more} more` : ""].filter((x, i) => x || i === 4).join("\n").trim();
      const strip = div().id("mascot-stage-strip").flex_none().tooltip(log || "No agents in this space").child(this.strip("mascot-strip", Z, W, els));
      return floating ? div().id("mascot-stage").flex_none().child(strip)
        : h_flex().id("mascot-stage").size_full().justify_end().items_center().pr(8).child(strip);
    }
    return h_flex().id("mascot-stage").size_full().px(8).gap(12).items_center().bg(t.chrome).overflow_hidden()
      .on_size_change((size, cx) => { if (Math.abs(size.width - this.width) >= 1) { this.width = size.width; cx.notify(); } })
      .child(div().id("mascot-stage-strip").flex_none().tooltip(tip).child(this.strip("mascot-strip", Z, W, els)))
      .child(v_flex().flex_1().min_w(0).gap(1).font_family("Galmuri9")
        .child(h_flex().w_full().min_w(0).h(17).gap(8).items_center()
          .child(div().flex_none().text_size(11).text_color(color).child(title))
          .child(div().flex_1().min_w(0).truncate().text_size(10).text_color(t.dim ?? t.muted)
            .child([crew.map((a) => chOf(a).name).join(" · "), more ? `+${more} more` : ""].filter(Boolean).join("  "))))
        .child(div().w_full().h(17).truncate().text_size(12).text_color(t.foreground).child(at(newest)))
        .child(div().w_full().h(15).truncate().text_size(10).text_color(t.muted).child(at(before)))
        .child(div().w_full().h(15).truncate().text_size(10).text_color(t.dim ?? t.muted).child(doingLine.join("  ·  "))));
  }

  render() {
    const t = theme();
    const all = agents();
    const sp = spaces();
    this.named = new Map(sp.flatMap((s) => s.tabs ?? []).map((tb) => [tb.id, tb.named]));
    // mascots for every space (the tab strip shows them too); the views show the shown space
    const prev = shared("mascot.party") ?? {};
    const picks = assign(prev, all, shared("mascot-spaces.leaders") ?? {});
    const here = sp.find((s) => s.active)?.id;
    const list = all.filter((a) => a.space === here);
    if (!checking() && JSON.stringify(picks) !== JSON.stringify(prev)) setShared("mascot.party", picks);
    const chOf = (a) => character(picks[a.address]) ?? ROSTER[0];
    return isStage() ? this.stage(t, list, chOf, here) : this.list(t, list, chOf);
  }
}
