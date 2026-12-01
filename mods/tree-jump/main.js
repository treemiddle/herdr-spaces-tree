// tree-jump: find any agent, terminal, sub-agent or space by name and go there.
// Opened with Cmd+J (keys.json "mod.open:tree-jump"). Type to filter, Up/Down, Enter, Esc.
// Nothing typed: what needs you first (blocked, done), then working, then the rest.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { agents, panes, spaces, terminals, run, props, closeOverlay, theme } from "herdr";

const MAX_ROWS = 60;
const RANK = { blocked: 0, done: 1, working: 2, idle: 3 };

// 3: starts with q, 2: a word starts with q, 1: contains q, 0.5: letters in order, 0: no.
function score(q, text) {
  const s = (text ?? "").toLowerCase();
  const i = s.indexOf(q);
  if (i === 0) return 3;
  if (i > 0) return /[\s\-_/.:·]/.test(s[i - 1]) ? 2 : 1;
  let k = 0;
  for (const c of s) if (c === q[k]) k++;
  return k === q.length ? 0.5 : 0;
}

function icon(p, t) {
  if (!p?.icon) return svg("icons/shell.svg").size(14).flex_none().text_color(t.muted);
  return p.tint ? svg(p.icon).size(14).flex_none().text_color(t.foreground) : image(p.icon).w(14).h(14).flex_none();
}

function everything() {
  const sp = spaces();
  const spaceOfTab = new Map(sp.flatMap((s) => (s.tabs ?? []).map((tb) => [tb.id, s])));
  const byPane = new Map(agents().map((a) => [a.pane, a]));
  const ps = panes();
  const inPane = new Set(ps.map((p) => p.terminal).filter(Boolean));
  const items = [];
  for (const p of ps) {
    if (!p.terminal) continue;
    const s = spaceOfTab.get(p.tab);
    const a = byPane.get(p.pane);
    items.push({
      kind: "terminal", id: `p:${p.pane}`,
      name: p.name || a?.title || p.title || p.program?.name || p.terminal,
      detail: [s?.name, p.branch].filter(Boolean).join(" · "),
      also: p.program?.name ?? "", status: a?.status ?? p.status ?? null, program: p.program,
      go: () => { if (s && !s.active) run("space.select", { id: s.id }); run("pane.focus", { pane: p.pane }); },
    });
  }
  for (const x of terminals()) {
    if (!x.parent || inPane.has(x.address)) continue;
    const title = typeof x.report?.title === "string" ? x.report.title : null;
    items.push({
      kind: "sub", id: `t:${x.address}`,
      name: x.name || title || x.program?.name || x.address,
      detail: `sub-agent of ${x.parent}`, also: x.program?.name ?? "",
      status: typeof x.status === "string" ? x.status : null, program: x.program,
      go: () => run("agent.focus", { terminal: x.address }),
    });
  }
  for (const s of sp) {
    items.push({
      kind: "space", id: `s:${s.id}`, name: s.name, detail: s.machine ?? s.branch ?? "", also: "space",
      status: s.status, go: () => run("space.select", { id: s.id }),
    });
  }
  return items;
}

export default class TreeJump extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.filter = "";
    this.at = 0;
    this.input = InputState.new({ placeholder: "Jump to an agent, terminal or space…" });
    this.input.on("change", (_e, cx) => { this.filter = this.input.value(); this.at = 0; cx.notify(); });
    this.input.on("submit", () => this.go(this.rows()[this.at]));
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
  }

  rows() {
    const q = this.filter.trim().toLowerCase();
    const all = everything();
    if (!q) {
      const kindRank = { terminal: 0, sub: 1, space: 2 };
      return all
        .map((x, i) => ({ x, i }))
        .sort((a, b) => kindRank[a.x.kind] - kindRank[b.x.kind] || (RANK[a.x.status] ?? 4) - (RANK[b.x.status] ?? 4) || a.i - b.i)
        .map((h) => h.x)
        .slice(0, MAX_ROWS);
    }
    return all
      .map((x, i) => ({ x, i, n: Math.max(2 * score(q, x.name), score(q, x.detail), score(q, x.also)) }))
      .filter((h) => h.n > 0)
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .map((h) => h.x)
      .slice(0, MAX_ROWS);
  }

  close() {
    closeOverlay(props()?.overlay);
  }

  go(r) {
    if (!r || this.done) return;
    this.done = true;
    this.close();
    r.go();
  }

  render() {
    const t = theme();
    const rows = this.rows();
    this.at = Math.max(0, Math.min(this.at, rows.length - 1));
    const dot = (s) => ({ working: t.working, blocked: t.blocked, done: t.done, idle: t.idle }[s] ?? t.unknown);
    const row = (r, i) => h_flex().id(`jump-${r.id}`).h(32).flex_none().px(10).gap(10).items_center().rounded(7).cursor_pointer()
      .when(i === this.at, (el) => el.bg(t.selected ?? t.hover))
      .hover((s) => s.bg(t.hover))
      .on_click(() => this.go(r))
      .child(r.kind === "space"
        ? h_flex().w(14).flex_none().justify_center().child(div().size(8).rounded(2).bg(t.muted))
        : icon(r.program, t))
      .when(r.kind === "sub", (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child("↳")))
      .child(div().flex_shrink(0).max_w(300).truncate().text_color(t.foreground).child(r.name))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(r.detail))
      .when(Boolean(r.status), (el) => el.child(r.status === "working"
        ? svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)
        : div().size(7).flex_none().rounded(4).bg(dot(r.status))));
    return v_flex().id("tree-jump").track_focus(this.handle).w_full().h_full().min_h(0).p(14).gap(10).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        const n = rows.length;
        if (e.key === "escape") this.close();
        else if (e.key === "down" && n) this.at = (this.at + 1) % n;
        else if (e.key === "up" && n) this.at = (this.at + n - 1) % n;
        else if (e.key === "enter") this.go(rows[this.at]);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().h(36).flex_none().px(10).gap(8).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
        .child(svg("mods/workspace-chrome/search.svg").size(15).flex_none().text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground))
        .child(div().flex_none().text_size(11).text_color(t.dim).child("Esc")))
      .child(rows.length
        ? v_flex().id("jump-list").flex_1().min_h(0).overflow_y_scroll().children(rows.map(row))
        : div().px(10).py(8).text_color(t.muted).child("Nothing by that name"));
  }
}
