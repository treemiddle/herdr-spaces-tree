// node --test lib.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIST, listPx, partyOrder, statusWord, BACKDROPS, BACKDROP_EVERY, backdropAt, backdropPath, stripPath, stripOffset, facePath, assign, motion, label, namedMascot, spritePath, character, classify, doing, MOTIONS, REST_AFTER } from "./lib.js";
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

test("the list's height and the party order: the selected session first, then the busy ones", () => {
  assert.equal(listPx([]), 70);
  assert.equal(listPx(["card", "row", "row"]), 12 + 22 + 72 + 48 + 6);
  assert.equal(listPx(["card", "card", "row", "row", "row", "row", "row"]), 12 + 22 + 144 + 72 + 12);
  const L2 = [{ address: "a", status: "idle" }, { address: "b", status: "working" }, { address: "c", status: "done" }, { address: "d", status: "blocked" }];
  assert.deepEqual(partyOrder(L2).map((a) => a.address), ["b", "d", "a", "c"]);
  assert.deepEqual(partyOrder(L2.map((a) => ({ ...a, focused: a.address === "c" }))).map((a) => a.address), ["c", "b", "d", "a"]);
  assert.deepEqual(partyOrder([{ address: "x", status: "idle" }, { address: "y", status: "done" }]).map((a) => a.address), ["x", "y"]);
  assert.deepEqual(partyOrder([]), []);
  assert.equal(statusWord("working", { kind: "test" }, "cast"), "Running");
  assert.equal(statusWord("working", { kind: "summon" }, "summon"), "Calling crew");
  assert.equal(statusWord("working", null, "think"), "Thinking");
  assert.equal(statusWord("idle", null, "rest"), "Asleep");
  assert.equal(statusWord("idle", null, "stand"), "Resting");
  assert.equal(statusWord("blocked", null, "alert"), "Needs you");
});

test("the tour: a backdrop an hour, the strip's middle, every picture there", () => {
  assert.equal(backdropAt(0), "seoul");
  assert.equal(backdropAt(BACKDROP_EVERY * 2), "paris");
  assert.equal(backdropAt(BACKDROP_EVERY * BACKDROPS.length), "seoul");
  assert.equal(stripOffset(252), 130);
  assert.equal(stripOffset(600), 0);
  const here = (path) => existsSync(new URL(`./${path.replace("mods/mascot-party/", "")}`, import.meta.url));
  for (const b of BACKDROPS) assert.ok(here(backdropPath(b)), b);
  for (const k of [1, 2]) assert.ok(here(stripPath(k)), `strip ${k}`);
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
  assert.deepEqual(classify("● Update(src/setlist.ts)\n"), { kind: "write", detail: "src/setlist.ts" });
  assert.equal(classify("● Bash(git status)\n").kind, "git");
  assert.equal(classify("● Bash(cd app && rm -rf dist)\n").kind, "delete");
  assert.equal(classify("● Agent(Find the bug)\n").kind, "summon");
  assert.equal(classify("  Reading 2 files… (ctrl+o to expand)\n").kind, "read");
  assert.equal(classify("  Searching for 2 patterns, reading 1 file…\n").kind, "read");
  assert.equal(classify("  Read 1 file, ran 2 shell commands\n").kind, "think");
  assert.equal(classify("● Read(a.ts)\n  ⎿  Read 10 lines\n\n✶ Working… (3s · ↓ 1k tokens)\n❯ \n").kind, "read");
  assert.equal(classify("• Running npm test\n").kind, "test");
  assert.equal(classify("• Edited src/x.ts (+2 -1)\n").kind, "write");
  assert.equal(classify("").kind, "think");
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
