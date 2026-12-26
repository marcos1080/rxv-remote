// Run with: npm test
import assert from "node:assert/strict";
import { CLOSED, MapRow, MenuKey, MenuState, apply, backKeys, closeKeys, mapRows, routeTo } from "./menuModel";

const run = (st: MenuState, keys: MenuKey[]) => keys.reduce(apply, st);
const all = mapRows(CLOSED, true);
const pathOf = (label: string, parent?: string): number[] => {
  const rows = all.filter((r: MapRow) => r.node.label === label);
  if (!parent) return rows[0].path;
  const pp = pathOf(parent);
  return rows.find((r) => r.path.length === pp.length + 1 && pp.every((v, i) => v === r.path[i]))!.path;
};
const where = (st: MenuState) => (st.open ? [...st.stack, st.cursor] : null);

// Top level: opens on AUTO SETUP; ▲ there or ▼ past MANUAL SETUP closes
assert.deepEqual(apply(CLOSED, "Set menu"), { open: true, stack: [], cursor: 0, adjust: false });
assert.equal(run(CLOSED, ["Set menu", "Up"]).open, false);
assert.equal(run(CLOSED, ["Set menu", "Down", "Down"]).open, false);

// Into SOUND MENU (MANUAL SETUP > SOUND MENU)
const sound = run(CLOSED, ["Set menu", "Down", "Enter", "Down", "Enter"]);
assert.deepEqual(where(sound), [1, 1, 0]);

// ▲ on the first item selects the parent (SOUND MENU), one level up
assert.deepEqual(where(apply(sound, "Up")), pathOf("SOUND MENU"));
const room = run(CLOSED, ["Set menu", "Down", "Enter", "Enter"]);
assert.deepEqual(where(room), pathOf("ROOM"));
assert.deepEqual(where(apply(room, "Up")), pathOf("BASIC MENU"));

// ▼ past the last item selects the parent's next sibling (INPUT MENU)
const lastSound = run(sound, Array(9).fill("Down"));
assert.deepEqual(where(lastSound), pathOf("J) PR/SBch SELECT"));
assert.deepEqual(where(apply(lastSound, "Down")), pathOf("INPUT MENU"));

// From the last setting of the last item of the last menu, ▼ climbs until it finds a next sibling,
// and from OPTION MENU (last in MANUAL SETUP) and MANUAL SETUP (last at the top) it closes
const option = pathOf("OPTION MENU");
const deepLast: MenuState = { open: true, stack: [...option], cursor: 6, adjust: false }; // G) ZONE3 SET
assert.equal(apply(deepLast, "Down").open, false);
const zoneSetting: MenuState = { open: true, stack: [...pathOf("A) DISPLAY SET")], cursor: 4, adjust: false }; // CMPNT OSD
assert.deepEqual(where(apply(zoneSetting, "Down")), pathOf("B) MEMORY GUARD"));

// Settings forms: ◀ ▶ change values in place
let form = run(sound, ["Down", "Enter", "Down", "Right", "Left", "Enter"]);
assert.deepEqual(where(form), [1, 1, 1, 1]);
assert.equal(form.adjust, false);

// A single-setting item opens to a value; ▲ leaves the value and moves up
let leaf = run(CLOSED, ["Set menu", "Down", "Enter", "Down", "Down", "Enter", "Down", "Enter"]);
assert.deepEqual([where(leaf), leaf.adjust], [pathOf("B) INPUT MODE"), true]);
leaf = run(leaf, ["Right", "Up"]);
assert.deepEqual([where(leaf), leaf.adjust], [pathOf("A) I/O ASSIGNMENT"), false]);

// Back: ▲ presses until the parent is selected
assert.deepEqual(backKeys(form), ["Up", "Up"]);
assert.deepEqual(where(run(form, backKeys(form))), pathOf("B) SPEAKER LEVEL"));
assert.deepEqual(where(run(room, backKeys(room))), pathOf("BASIC MENU"));
assert.deepEqual(backKeys(run(CLOSED, ["Set menu"])), []);

// Close menu: ▲ presses until it closes, from anywhere
for (const row of all) {
  const st: MenuState = { open: true, stack: row.path.slice(0, -1), cursor: row.path[row.path.length - 1], adjust: false };
  assert.equal(run(st, closeKeys(st)).open, false, `close from ${row.node.label}`);
}

// Every item is reachable from several starting points, with no Return key
const starts: MenuState[] = [CLOSED, sound, lastSound, form, leaf, deepLast, room];
for (const start of starts) {
  for (const row of all) {
    const keys = routeTo(start, row.path);
    const end = run(start, keys);
    assert.deepEqual(where(end), row.path, `route to ${row.node.label}`);
    assert.equal(end.adjust, false);
  }
}

// Routes are short: from the first SOUND MENU item to SOUND MENU's sibling INPUT MENU
assert.deepEqual(routeTo(sound, pathOf("INPUT MENU")), ["Up", "Down"]);
assert.deepEqual(routeTo(lastSound, pathOf("A) I/O ASSIGNMENT")), ["Down", "Enter"]);

// Every item has a description for its tooltip
for (const row of all) assert.ok(row.node.desc.length > 5, `description for ${row.node.label}`);

// The map only lists children of expanded parents
assert.equal(mapRows(CLOSED, false).length, 2);
assert.ok(mapRows(CLOSED, (p) => p.length === 1).length < all.length);

console.log(`menuModel: ok (${all.length} items)`);
