// node --test lib.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { plan } from "./battle/plan.js";
import { character as fighter } from "./battle/lib.js";
import { GLYPHS } from "./glyphs/glyphs.js";
import { LIST, listPx, partyOrder, statusWord, STAGE_VIEW, stageWidth, party, remember, kindsOf, KIND_MS, runs, frameAt, SCENES, SCENE_EVERY, sceneAt, scenePath, stripOffset, facePath, ranked, assign, motion, label, namedMascot, spritePath, character, classify, doing, MOTIONS, REST_AFTER } from "./lib.js";
import { existsSync } from "node:fs";

const ag = (address, tab_name = "work", space = "s1") => ({ address, tab_name, space });

test("new agents take free mascots in roster order", () => {
  assert.deepEqual(assign({}, [ag("a"), ag("b"), ag("c")]), { a: "yellow", b: "blue", c: "white" });
});

test("an agent keeps its mascot when others come and go", () => {
  const first = assign({}, [ag("a"), ag("b"), ag("c")]);
  assert.deepEqual(assign(first, [ag("c"), ag("d")]), { c: "white", d: "yellow" });
});

test("a tab named after a mascot gets it, in English or Korean", () => {
  assert.equal(namedMascot("제나"), "pink");
  assert.equal(namedMascot("ZENA"), "pink");
  assert.equal(namedMascot("woni"), "black");
  assert.equal(namedMascot(" Black "), "black");
  assert.equal(namedMascot("api"), null);
  const r = assign({ a: "pink" }, [ag("a"), ag("b", "제나")]);
  assert.equal(r.b, "pink");
  assert.notEqual(r.a, "pink");
});

test("past five agents the least used mascot repeats", () => {
  const six = assign({}, ["a", "b", "c", "d", "e", "f", "g"].map((x) => ag(x)));
  assert.equal(new Set(Object.values(six).slice(0, 5)).size, 5);
  assert.equal(six.f, "yellow");
  assert.equal(six.g, "blue");
});

test("gone agents drop out", () => {
  assert.deepEqual(assign({ x: "pink", a: "black" }, [ag("a")]), { a: "black" });
});

test("motion follows status", () => {
  const now = 10 * REST_AFTER;
  assert.equal(motion("blocked", null, now, now), "alert");
  assert.equal(motion("done", null, now, now), "victory");
  assert.equal(motion("working", { kind: "read" }, now, now), "read");
  assert.equal(motion("working", null, now, now), "think");
  assert.equal(motion("idle", null, now - 1000, now), "stand");
  assert.equal(motion("idle", null, now - REST_AFTER, now), "rest");
  assert.equal(motion("idle", null, null, now), "stand");
  assert.equal(doing("working", { kind: "write" }), "Editing");
});

test("the list's height, the stage's width, and the party: who needs you first, kept in screen order", () => {
  assert.equal(listPx([]), 70);
  assert.equal(listPx(["card", "row", "row"]), 12 + 22 + 72 + 48 + 6);
  assert.equal(listPx(["card", "card", "row", "row", "row", "row", "row"]), 12 + 22 + 144 + 72 + 12);
  const L2 = [{ address: "a", status: "idle" }, { address: "b", status: "working" }, { address: "c", status: "done" }, { address: "d", status: "blocked" }];
  assert.deepEqual(partyOrder(L2).map((a) => a.address), ["b", "d", "a", "c"]);
  // the selected session is the card (first), working or not
  assert.deepEqual(partyOrder(L2.map((a) => ({ ...a, focused: a.address === "c" }))).map((a) => a.address), ["c", "b", "d", "a"]);
  assert.deepEqual(partyOrder([{ address: "x", status: "idle" }, { address: "y", status: "done" }]).map((a) => a.address), ["x", "y"]);
  assert.deepEqual(partyOrder([]), []);
  assert.equal(statusWord("working", { kind: "test" }, "cast"), "Casting");
  assert.equal(statusWord("working", null, "think"), "Thinking");
  assert.equal(statusWord("idle", null, "rest"), "Asleep");
  assert.equal(statusWord("idle", null, "stand"), "Resting");
  assert.equal(statusWord("blocked", null, "alert"), "Needs you");
  assert.equal(stageWidth(0), 400);
  assert.equal(stageWidth(1400), 512);
  assert.equal(stageWidth(900), 286);
  assert.equal(stageWidth(300), 120);
  const L = [ag("a"), ag("b"), ag("c"), ag("d"), ag("e")].map((a, i) => ({ ...a, status: ["idle", "working", "idle", "blocked", "done"][i] }));
  assert.deepEqual(party(L).map((a) => a.address), ["a", "b", "d", "e"]);
  assert.deepEqual(party(L.slice(0, 2)).map((a) => a.address), ["a", "b"]);
});

test("kinds of work: remembered for five minutes, thinking only when there's nothing else", () => {
  let l = remember([], "think", 0);
  assert.deepEqual(kindsOf("working", "think", l, 0), ["think"]);
  l = remember(l, "read", 1000);
  l = remember(l, "write", 2000);
  l = remember(l, "read", 3000);
  assert.deepEqual(kindsOf("working", "read", l, 3000), ["read", "write"]);
  assert.deepEqual(kindsOf("working", "think", l, 3000 + KIND_MS), ["think"]);
  assert.deepEqual(kindsOf("idle", "rest", l, 3000), ["rest"]);
});

test("glyph runs: spaces, Fx digits that overlap, clipped to the box", () => {
  const sheet = { at: { 65: [0, 0, 10], 66: [11, 0, 6], 48: [20, 33, 7] } };
  assert.deepEqual(runs("AB", "FrierenDot6 Props", 40, sheet), [{ x: 0, w: 10, cx: 0, cy: 0 }, { x: 10, w: 6, cx: 11, cy: 0 }]);
  assert.deepEqual(runs("A B", "FrierenDot6 Props", 40, sheet).map((r) => r.x), [0, 18]);
  assert.deepEqual(runs("000", "FrierenDot6 Fx", 40, sheet).map((r) => r.x), [0, 4, 8]);
  assert.deepEqual(runs("0", "FrierenDot6 Fx", 40, sheet).map((r) => r.x), [0]);
  assert.deepEqual(runs("AA", "FrierenDot6 Props", 14, sheet), [{ x: 0, w: 10, cx: 0, cy: 0 }, { x: 10, w: 4, cx: 0, cy: 0 }]);
  assert.equal(frameAt(["a", "b", "c"], 90, 185), "c");
  assert.equal(frameAt(["a", "b", "c"], 90, 270), "a");
});

test("every glyph the battle stage draws is in the sheets, at the sidebar's width", () => {
  const ch = (id, st, kinds, summons = 0) => ({ ch: fighter(id), st, anim: kinds[0], own: false, key: id, summons, kinds });
  const cases = [
    [[ch("white", "working", ["cast", "read", "test"]), ch("blue", "working", ["write", "delete"]), ch("yellow", "blocked", ["alert"]), ch("pink", "working", ["search", "git", "build"])], "mage-library", false],
    [[ch("black", "working", ["summon", "install", "fly"], 2), ch("yellow", "working", ["plan", "media", "wait"])], "night", true],
    [[ch("white", "done", ["victory"]), ch("blue", "idle", ["rest"])], "dawn-flowers", false],
    [[ch("pink", "idle", ["rest"]), ch("black", "idle", ["rest"])], "lakeside-town", true],
  ];
  for (const [members, scene, night] of cases) {
    for (const pick of [0, 1, 2]) {
      const sc = plan(members, scene, night, 252, pick);
      for (const it of sc.items) {
        if (it.text) continue;
        const sheet = GLYPHS[it.family];
        assert.ok(sheet, it.family);
        for (const f of new Set(it.frames)) for (const c of f) if (c !== " ") assert.ok(sheet.at[c.codePointAt(0)], `${it.family} ${c.codePointAt(0).toString(16)}`);
      }
    }
  }
});

test("the stage: a scene an hour, the part its anchor picks, the next stretch for a second row", () => {
  assert.equal(sceneAt(0), "night");
  assert.equal(sceneAt(SCENE_EVERY * 5), "meteor-night");
  assert.equal(sceneAt(SCENE_EVERY * 7), "mage-library");
  assert.equal(stripOffset("lakeside-town", 134), 0);
  assert.equal(stripOffset("lakeside-town", 134, 1), 134);
  assert.equal(stripOffset("meteor-night", 134), 378);
  assert.equal(stripOffset("meteor-night", 134, 1), 244);
  assert.equal(stripOffset("night", 134), 189);
  assert.equal(stripOffset("night", 600), 0);
  for (const sc of SCENES) for (const k of [1, 2]) assert.ok(existsSync(new URL(`./${scenePath(sc, k).replace("mods/mascot-party/", "")}`, import.meta.url)), `${sc} ${k}`);
});

test("labels: pane name, tab name, else the terminal title", () => {
  assert.equal(label({ pane_name: "review", tab_name: "api", title: "x" }, true), "review");
  assert.equal(label({ pane_name: null, tab_name: "api", title: "x" }, true), "api");
  assert.equal(label({ pane_name: null, tab_name: "2", title: "✳ Fix login" }, false), "Fix login");
});

test("sprites: every motion of every mascot exists; finer kinds borrow one", () => {
  const pink = character("pink");
  assert.equal(spritePath(pink, "cast"), "mods/mascot-party/sprites/pink-cast.webp");
  assert.equal(spritePath(pink, "search"), "mods/mascot-party/sprites/pink-read.webp");
  assert.equal(spritePath(pink, "nope"), "mods/mascot-party/sprites/pink-stand.webp");
  for (const id of ["yellow", "blue", "white", "pink", "black"])
    for (const m of MOTIONS) assert.ok(existsSync(new URL(`./sprites/${id}-${m}.webp`, import.meta.url)), `${id}-${m}`);
});

test("reading the screen: Claude tool lines and shell commands", () => {
  assert.equal(classify("● Update(src/x.ts)\n").kind, "write");
  assert.equal(classify("● Bash(npm test)\n  ⎿  $ npm test\n").kind, "test");
  assert.equal(classify("● Web Search(\"herdr\")\n").kind, "fly");
  assert.equal(classify("● Some prose here\n").kind, "think");
});

test("spots go to who needs you first, screen order within a status", () => {
  const list = [["a", "idle"], ["b", "working"], ["c", "blocked"], ["d", "idle"], ["e", "done"], ["f", "working"]].map(([address, status]) => ({ address, status }));
  assert.deepEqual(ranked(list).map((a) => a.address), ["c", "e", "b", "f", "a", "d"]);
});

test("each space tells its own agents apart", () => {
  const r = assign({}, [ag("a", "x", "s1"), ag("b", "x", "s2"), ag("c", "x", "s1"), ag("d", "x", "s2")]);
  assert.deepEqual(r, { a: "yellow", c: "blue", b: "yellow", d: "blue" });
  // a mascot kept in one space doesn't block it in another
  assert.equal(assign({ b: "pink" }, [ag("a", "x", "s1"), ag("b", "x", "s2"), ag("c", "x", "s2")]).b, "pink");
  assert.ok(existsSync(new URL(`./${facePath(character("pink")).replace("mods/mascot-party/", "")}`, import.meta.url)));
});

test("a space's leader never shows among its agents; the other four go round first", () => {
  const r = assign({}, ["a", "b", "c", "d", "e", "f"].map((x) => ag(x)), { s1: "black" });
  assert.deepEqual(Object.values(r), ["yellow", "blue", "white", "pink", "yellow", "blue"]);
  const lead = assign({}, ["a", "b", "c", "d"].map((x) => ag(x)), { s1: "yellow" });
  assert.deepEqual(Object.values(lead), ["blue", "white", "pink", "black"]);
});

test("an agent wearing its space's leader is given another; a tab named after the leader too", () => {
  assert.deepEqual(assign({ a: "pink", b: "blue" }, [ag("a"), ag("b")], { s1: "pink" }), { b: "blue", a: "yellow" });
  assert.deepEqual(assign({}, [ag("a", "WONI")], { s1: "black" }), { a: "yellow" });
});

test("leaders count space by space", () => {
  const r = assign({}, [ag("a", "work", "s1"), ag("b", "work", "s2")], { s1: "yellow", s2: "blue" });
  assert.deepEqual(r, { a: "blue", b: "yellow" });
});
