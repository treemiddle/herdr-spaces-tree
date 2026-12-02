// The changes behind a spaces-tree row: a worktree's work since it left the main branch,
// or the files a subagent changed. spaces-tree sets shared("spaces-tree.view") on a click
// and shows this panel; the diff view follows Herdr's shipped `changes` mod.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { exec, readTextFile, theme, settings, shared, window, run } from "herdr";

const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const REFRESH_MS = 4000;
const MAX_FILES = 500;
const countLines = (text) => text ? text.split("\n").length - Number(text.endsWith("\n")) : 0;
const wideGlyph = /[\p{Ideographic}\p{Emoji_Presentation}\p{Extended_Pictographic}ᄀ-ᅟ⺀-꓏가-힣︐-︙︰-﹯！-｠￠-￦]/gu;
const rowHeight = size => Math.ceil(size * 1.8), charWidth = size => size * 0.64;
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4));
const dirOf = (path) => path.replace(/\/[^/]*$/, "") || "/";

function displayColumns(text) {
  let columns = text.length;
  for (const glyph of text.match(wideGlyph) ?? []) if (glyph.length === 1) columns++;
  return columns;
}

function diffRows(lines) {
  let old = 0, next = 0;
  return lines.map((line) => {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (match) { old = +match[1]; next = +match[2]; return { kind: "@", text: line }; }
    const kind = line[0];
    if (kind === "-") return { kind, number: old++, text: untab(line.slice(1)) || " " };
    if (kind === "+") return { kind, number: next++, text: untab(line.slice(1)) || " " };
    if (kind === " ") { old++; return { kind, number: next++, text: untab(line.slice(1)) || " " }; }
    return { kind: "", text: line };
  });
}

// The list first, in one exec: the root, where the work forked (the nearest of origin's main
// branches, remembered per folder) and each file's status. Line counts, new files and the
// first diff follow in parallel. Args: folder, kind, known base rev and label (or ""), files.
const SEP = "\n@@tree-changes@@\n";
const LIST = `
cd "$1" 2>/dev/null || exit 2
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 3
cd "$root"; kind=$2; base=$3; label=$4; shift 4
R="--no-optional-locks -c core.fsmonitor=false -c diff.autoRefreshIndex=false"
if [ -z "$base" ]; then
  base=HEAD; label=uncommitted
  if [ "$kind" = worktree ]; then
    best=""
    for b in $(git symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null) origin/develop origin/main origin/master; do
      mb=$(git $R merge-base HEAD "$b" 2>/dev/null) || continue
      n=$(git $R rev-list --count "$mb..HEAD" 2>/dev/null) || continue
      if [ -z "$best" ] || [ "$n" -lt "$best" ]; then best=$n; base=$mb; label="since $b"; fi
      [ "$best" = 0 ] && break
    done
  fi
fi
printf '%s\n%s\n%s' "$root" "$base" "$label"; printf '${SEP}'
if [ "$#" -gt 0 ]; then set -- -- "$@"; fi
git $R diff "$base" --name-status -z --no-renames "$@"
`;
const BASE_MS = 5 * 60 * 1000;   // a fork point is looked up again after this
const FRESH_MS = 3000;           // a listing this new isn't read again on hover
// Shared by every copy and by spaces-tree, which asks for a row on hover (store.wanted)
// so the click finds it read.
const store = globalThis[Symbol.for("spaces-tree.tree-changes.v2")] ??= { results: new Map(), loads: new Map(), bases: new Map(), wanted: null };
const targetKey = (v) => v ? JSON.stringify([v.on ?? null, v.kind, v.folder ?? null, v.files ?? null]) : null;
const viewKey = (v) => v ? JSON.stringify([targetKey(v), v.at]) : null;
const folderOf = (v) => v.kind === "subagent" ? dirOf(v.files?.[0] ?? v.folder ?? "") : v.folder;
const git = (root, args, on) => exec("git", [...READ, ...args], { cwd: root, on });

function parseList(view, stdout) {
  const [head, names = ""] = stdout.split(SEP);
  const [root, rev, label] = head.split("\n");
  const files = [], ns = names.split("\0");
  for (let i = 0; i + 1 < ns.length; i += 2) {
    const st = ns[i][0], path = ns[i + 1];
    if (path) files.push({ path, status: st === "D" ? "D" : st === "A" ? "A" : "M", add: 0, del: 0 });
  }
  const only = view.kind === "subagent"
    ? (view.files ?? []).filter((f) => f.startsWith(root + "/")).map((f) => f.slice(root.length + 1)) : null;
  return { root, from: { rev, label }, files, only };
}

async function diffLines(root, rev, file, on) {
  if (!file) return [];
  if (file.quiet) return ["No change left in this file (committed since, or put back)"];
  if (file.fresh) {
    const text = await readTextFile(`${root}/${file.path}`, { on }).catch(() => null);
    if (text === null) return ["Cannot preview this file (binary, too large, or unreadable)"];
    if (text.includes("\0")) return ["Binary file · no text diff"];
    file.add = countLines(text);
    return [`@@ -0,0 +1,${file.add} @@`, ...text.slice(0, 400000).replace(/\n$/, "").split("\n").slice(0, 1500).map((l) => `+${l}`)];
  }
  const r = await git(root, ["diff", rev, "--no-ext-diff", "--no-textconv", "--no-color", "--", file.path], on);
  if (r.code !== 0) throw new Error(r.stderr);
  const all = r.stdout.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
  return (first < 0 ? [file.binary ? "Binary file changed" : "No text diff available"] : all.slice(first))
    .slice(0, 1500).map((l) => l.length > 4000 ? l.slice(0, 4000) + "… (line truncated)" : l);
}

// Reads a row's changes; onList gets the file list as soon as it's known, before the counts.
async function readChanges(view, open, onList) {
  const folder = folderOf(view), on = view.on ?? null, baseKey = JSON.stringify([on, folder]), known = store.bases.get(baseKey);
  const base = known && Date.now() - known.at < BASE_MS ? known : null;
  const files = view.kind === "subagent" ? view.files ?? [] : [];
  const r = await exec("sh", ["-c", LIST, "sh", folder, view.kind, base?.rev ?? "", base?.label ?? "", ...files], { cwd: folder, on });
  if (r.code !== 0) return { error: r.code === 3 ? "Not a git repository" : (r.stderr.trim() || "Cannot read this folder") };
  const list = parseList(view, r.stdout);
  store.bases.set(baseKey, { ...list.from, at: base?.at ?? Date.now() });
  const scope = list.only ? ["--", ...list.only] : [];
  const pick = (fs) => (open && fs.find((f) => f.path === open)) || fs.find((f) => !f.quiet);
  onList?.(list);
  const guess = pick(list.files);
  const [numstat, others, early] = await Promise.all([
    git(list.root, ["diff", list.from.rev, "--numstat", "-z", "--no-renames", ...scope], on),
    git(list.root, ["ls-files", "--others", "--exclude-standard", "-z", ...scope], on),
    diffLines(list.root, list.from.rev, guess, on).catch((e) => [`Cannot preview this diff: ${e}`]),
  ]);
  const stats = {};
  for (const entry of numstat.stdout.split("\0")) {
    const [a, d, ...parts] = entry.split("\t");
    if (parts.length) stats[parts.join("\t")] = { add: Number(a) || 0, del: Number(d) || 0, binary: a === "-" };
  }
  const seen = new Set(list.files.map((f) => f.path));
  const all = list.files.map((f) => ({ ...f, ...(stats[f.path] ?? {}) }));
  for (const path of others.stdout.split("\0").filter(Boolean)) if (!seen.has(path)) { seen.add(path); all.push({ path, status: "A", fresh: true, add: 0, del: 0 }); }
  // A subagent's file with nothing left to show: committed since, or put back.
  for (const path of list.only ?? []) if (!seen.has(path)) all.push({ path, status: "·", quiet: true, add: 0, del: 0 });
  const shown = all.slice(0, MAX_FILES), first = pick(shown);
  const lines = first?.path === guess?.path ? early : await diffLines(list.root, list.from.rev, first, on).catch((e) => [`Cannot preview this diff: ${e}`]);
  return { root: list.root, on, from: list.from, files: shown, limited: all.length > MAX_FILES, open: first?.path ?? null, lines, at: Date.now() };
}

// One read per row at a time: a click while its hover read runs waits for that one.
function load(view, open, onList) {
  const key = targetKey(view);
  if (store.loads.has(key)) return store.loads.get(key);
  const p = readChanges(view, open, onList).then((res) => { if (!res.error) store.results.set(key, res); return res; })
    .finally(() => store.loads.delete(key));
  store.loads.set(key, p);
  return p;
}

const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const SPIN_AFTER_MS = 250;

export default class TreeChanges extends View {
  init(_props, cx) {
    this.files = []; this.rows = []; this.longest = 0; this.gutterChars = 4;
    // Refresh while shown and the window is in use; a hidden panel isn't drawn, so it doesn't refresh.
    cx.timer.every(REFRESH_MS, (cx) => { if (this.view && !this.loading && window()?.active !== false && this.drawnAt > Date.now() - REFRESH_MS * 2) this.refresh(cx); });
    // A row spaces-tree is hovering: read it now, so its click shows at once.
    cx.timer.every(150, (cx) => {
      const want = store.wanted;
      if (!want) return;
      store.wanted = null;
      const key = targetKey(want), have = store.results.get(key);
      if (store.loads.has(key) || (have && Date.now() - have.at < FRESH_MS)) return;
      cx.spawn(async () => { try { await load(want); } catch {} });
    });
  }

  show(res) {
    this.root = res.root; this.on = res.on ?? null; this.from = res.from; this.files = res.files ?? []; this.limited = res.limited ?? false;
    this.open = res.open ?? null; this.setLines(res.lines ?? []); this.error = res.error ?? null;
  }

  refresh(cx) {
    const view = this.view, key = this.key;
    this.loading = true; this.loadingAt = Date.now();
    cx.timer.after(SPIN_AFTER_MS + 10, (cx) => cx.notify());
    cx.spawn(async (cx) => {
      try {
        const res = await load(view, this.open, (list) => {
          // The list before its counts, when nothing is shown yet.
          if (key === this.key && !this.files.length) { this.root = list.root; this.on = view.on ?? null; this.from = list.from; this.files = list.files; cx.notify(); }
        });
        if (key === this.key) this.show(res);
      } catch (e) { if (key === this.key) this.error = String(e); }
      finally { if (key === this.key) this.loading = false; cx.notify(); }
    });
  }

  setLines(lines) {
    this.lines = lines;
    this.rows = diffRows(lines);
    this.longest = Math.max(0, ...this.rows.map((row) => displayColumns(row.text)));
    this.gutterChars = Math.max(4, String(Math.max(0, ...this.rows.map((row) => row.number ?? 0))).length);
  }

  pick(path, cx) {
    this.open = this.open === path ? null : path;
    const key = this.key, file = this.files.find((f) => f.path === path);
    if (this.open) cx.spawn(async (cx) => {
      let lines;
      try { lines = await diffLines(this.root, this.from.rev, file, this.on); } catch (e) { lines = [`Cannot preview this diff: ${e}`]; }
      if (key === this.key && this.open === path) { this.setLines(lines); cx.notify(); }
    });
    else this.setLines([]);
    cx.notify();
  }

  gutter(size) { return Math.ceil(this.gutterChars * charWidth(size)) + 2; }

  // Added lines green, removed lines red: a tinted row, a bar at the left, the sign and the
  // line number in the same color, so the two read apart at a glance.
  diffRow({ kind, number, text }, t, size) {
    const height = rowHeight(size);
    if (kind === "@") return div().w_full().px(12).h(height).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    const color = kind === "+" ? t.ansi2 : kind === "-" ? t.ansi1 : null;
    return h_flex().w_full().h(height).flex_none().gap(8).when(Boolean(color), (e) => e.bg(color + "30"))
      .child(div().w(3).h_full().flex_none().when(Boolean(color), (e) => e.bg(color)))
      .child(div().w(this.gutter(size)).flex_none().text_right().text_color(color ?? t.dim).child(number === undefined ? "" : String(number)))
      .child(div().w(10).flex_none().text_color(color ?? t.dim).font_semibold().child(kind === "+" ? "+" : kind === "-" ? "−" : ""))
      .child(div().flex_1().min_w(0).truncate().child(text));
  }

  render(cx) {
    this.drawnAt = Date.now();
    const view = shared("spaces-tree.view") ?? null, key = viewKey(view);
    if (key !== this.key) {
      this.key = key; this.view = view; this.loading = false;
      this.show(store.results.get(targetKey(view)) ?? {});
      if (view) this.refresh(cx);
    }
    const t = theme(), size = settings().font_size;
    const add = this.files.reduce((n, f) => n + f.add, 0), del = this.files.reduce((n, f) => n + f.del, 0);
    const what = view ? (view.kind === "subagent" ? "Subagent" : "Worktree") : "Changes";
    const spinning = this.loading && Date.now() - this.loadingAt > SPIN_AFTER_MS;
    const empty = !view ? "Click a subagent or worktree in the sidebar to see what it changed"
      : this.error || (this.loading ? "" : view.kind === "subagent" ? "No files changed" : "No changes");
    return v_flex().id("tree-changes").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .child(v_flex().flex_none().px(14).py(8).gap(2).border_b(1).border_color(t.border)
        .child(h_flex().gap(8).items_center()
          .child(div().font_semibold().flex_none().child(what))
          .child(spinning ? div().flex_none().w(10).text_color(t.dim).frames(SPINNER, 90).child(SPINNER[0]) : div().flex_none().w(10))
          .child(div().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).flex_none().child(`${this.files.length} files`))
          .child(div().flex_1())
          .child(div().text_size(11).text_color(t.ansi2).child(`+${add}`)).child(div().text_size(11).text_color(t.ansi1).child(`−${del}`))
          .child(div().id("tree-changes-close").size(22).flex_none().flex().items_center().justify_center().rounded(6)
            .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("Close")
            .on_click(() => run("layout.hide", { id: "panel" }))
            .child(svg("mods/workspace-chrome/x.svg").size(12))))
        .when(Boolean(view), (el) => el.child(div().text_size(11).text_color(t.dim).truncate()
          .child([view?.title, this.from?.label].filter(Boolean).join(" · ")))))
      .child(div().flex_1().min_h(44).max_h(this.files.length * 28 + 12).relative().border_b(1).border_color(t.border)
        .child(v_flex().id("tree-changes-list").absolute().inset_0().overflow_y_scroll().p(6).children(this.files.map((f) => {
          const parts = f.path.split("/"), name = parts.pop();
          return h_flex().id(`tree-change-${f.path}`).h(28).flex_none().px(8).gap(8).items_center().rounded(7).cursor_pointer()
            .when(this.open === f.path, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.pick(f.path, cx))
            .when(f.quiet, (e) => e.text_color(t.dim))
            .child(div().w(14).text_size(11).text_color(f.status === "A" ? t.ansi2 : f.status === "D" ? t.ansi1 : f.quiet ? t.dim : (t.ansi3 ?? t.blocked)).child(f.status))
            .child(h_flex().flex_1().min_w(0).child(div().text_color(t.dim).truncate().child(parts.length ? parts.join("/") + "/" : "")).child(div().max_w(260).min_w(0).truncate().child(name)))
            .when(f.add > 0, (e) => e.child(div().text_size(11).text_color(t.ansi2).child(`+${f.add}`)))
            .when(f.del > 0, (e) => e.child(div().text_size(11).text_color(t.ansi1).child(`−${f.del}`)));
        })).when(!this.files.length && Boolean(empty), (e) => e.child(div().p(8).text_color(t.dim).child(empty))))
        .child(Scrollbar.vertical("tree-changes-list").absolute().inset_0()))
      .when(Boolean(this.limited), (el) => el.child(div().px(12).py(4).text_size(11).text_color(t.dim).child(`Showing the first ${MAX_FILES} changed files`)))
      .child(div().flex_1().min_h(0).relative().font_family(settings().font_family ?? "JetBrains Mono").text_size(size)
        .child(div().id("tree-changes-diff-x").size_full().overflow_x_scrollbar()
          .child(div().w_full().min_w(Math.max(300, this.longest * charWidth(size) + this.gutter(size) + 40)).h_full()
            .child(v_virtual_list("tree-changes-diff", this.rows.length, rowHeight(size), (i) => String(i),
              (range) => this.rows.slice(range.start, range.end).map((row) => this.diffRow(row, t, size))).size_full())))
        .child(Scrollbar.vertical("tree-changes-diff").viewport_from_layout().absolute().inset_0())
        .when(!this.open && this.files.length > 0, (e) => e.child(div().absolute().top(6).px(12).text_size(11).text_color(t.dim).child("Select a file to view its changes"))));
  }
}
