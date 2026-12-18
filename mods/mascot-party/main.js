// Mascot party: the shown space's agent terminals (Claude Code, Codex, …) as the five pixel mascots, in a sidebar
// block: a card for the selected session (its mascot acting out what it does on a stop of the world tour: reading,
// editing, a command, …, calling for help), a slim row per other agent (face, name, mascot, status: done cheers, idle
// rests and falls asleep after 10 minutes). Click one to go to its terminal. The block resizes itself to five; more
// scroll. Working agents' screens are read every 1.5 s (shared "mascot.activity"). Within a space each agent keeps its
// own mascot (shared "mascot.party", which the tab strip, mascot-tabs, and the spaces tree show too); a tab named
// "ZENA" / "제나" picks one, and a space's crowned leader (mods/mascot-spaces) is left to the space.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, spaces, hc, run, theme, shared, setShared, layout, checking } from "herdr";
import { ROSTER, character, spritePath, facePath, motion, doing, assign, label, classify, ART, PAD, STRIP, backdropAt, backdropPath,
  stripPath, stripOffset, LIST, listPx, partyOrder, statusWord } from "./lib.js";
const FACE_CHIP = "#7d72b8"; // a mid-tone behind the faces, so the white and the black mascot both stand out

const READ_EVERY = 1500;
const GOLD = "#ffd36a"; // the tour map's gold
const alpha = (c, a) => `${String(c ?? "#000000").slice(0, 7)}${a}`;

function findWhere(node, pred) {
  if (!node) return null;
  if (pred(node)) return node;
  for (const child of [...(node.children ?? []), ...(node.floating ?? [])]) {
    const found = findWhere(child, pred);
    if (found) return found;
  }
  return null;
}
const blockOf = () => findWhere(layout(), (n) => n.content?.mod === "mascot-party");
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
    if (checking()) return;
    cx.timer.every(READ_EVERY, (cx) => this.watch(cx));
    cx.timer.every(60 * 1000, (cx) => cx.notify()); // asleep after 10 minutes, the hour's backdrop
  }

  // What working agents are doing, from their screens.
  watch(cx) {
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
    const node = blockOf();
    if (checking() || !node || node.size?.px === px) return;
    try { run("layout.resize", { id: node.id, px }); } catch {}
  }

  // The middle of the tour's night-sky strip, `z` points per art pixel, `w` art pixels wide, with `over` on it.
  strip(key, z, w, over) {
    const off = stripOffset(w);
    return div().id(key).relative().flex_none().w(w * z).h(STRIP.h * z).overflow_hidden()
      .child(image(stripPath(z)).absolute().left(-off * z).top(0).w(STRIP.w * z).h(STRIP.h * z))
      .children(over);
  }

  // ------------------------------------------------------------------ the party list
  // The selected session (partyOrder's first): a card, its mascot acting on the hour's tour backdrop at 2x; its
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
        .child(image(backdropPath(backdropAt(now))).absolute().left(0).top(0).w(ART.solo * 2).h(ART.height * 2))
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
    return this.list(t, list, chOf);
  }
}
