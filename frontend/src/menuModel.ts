/**
 * A model of the RX-V1500 SET MENU, used to track where the on-screen cursor
 * probably is. IR is one-way, so this is a best guess that follows key presses.
 *
 * Structure from the owner's manual. Navigation confirmed on the receiver:
 * - ◀ ▶ or Enter open an item; in a settings form, ◀ ▶ change the value instead
 * - ▲ on the first item of a list selects its parent (one level up)
 * - ▼ on the last item leaves the list and selects the parent's next sibling
 * - At the top level, ▲ on AUTO SETUP or ▼ on MANUAL SETUP closes the menu
 * - There is no working Return key
 * Assumptions (not confirmed on hardware):
 * - Single-setting items (e.g. B) INPUT MODE) open to a value changed with ◀ ▶
 * - Settings the manual says are sometimes hidden (e.g. SBL/SBR) are always shown here,
 *   so the tracker can drift by one row in those lists
 */

export type MenuKey = "Set menu" | "Up" | "Down" | "Left" | "Right" | "Enter";

/** Command ids in the API catalogue for each key */
export const MENU_KEY_COMMANDS: Record<MenuKey, string> = {
  "Set menu": "menu_set",
  Up: "menu_up",
  Down: "menu_down",
  Left: "menu_left",
  Right: "menu_right",
  Enter: "menu_enter",
};

export interface MenuNode {
  label: string;
  desc: string;
  warn?: string;
  /** Values a setting can take, shown beside it */
  values?: string;
  /** A settings form: ▲▼ move between settings, ◀ ▶ change the value in place */
  form?: boolean;
  children?: MenuNode[];
}

const n = (label: string, desc: string, extra: Partial<MenuNode> = {}): MenuNode => ({ label, desc, ...extra });
/** A setting inside a form, changed with ◀ ▶ */
const p = (label: string, values: string, desc: string): MenuNode => ({ label, desc, values });
/** A lettered item that opens a form of settings */
const f = (label: string, desc: string, children: MenuNode[]): MenuNode => ({ label, desc, form: true, children });

export const MENU_TREE: MenuNode = n("SET MENU", "", {
  children: [
    n("AUTO SETUP", "Runs YPAO: plays test tones, listens with the supplied microphone at your seat, and sets speaker sizes, levels, distances and EQ for you."),
    n("MANUAL SETUP", "Every setting by hand. BASIC MENU is a quick setup; SOUND, INPUT and OPTION MENU hold the details.", {
      children: [
        n("BASIC MENU", "A quick setup: room size, subwoofer, presence speakers and how many speakers you have.", {
          warn: "Changing anything in BASIC MENU resets every SOUND MENU setting.",
          form: true,
          children: [
            n("ROOM", "Approximate size of your listening room.", { values: "S / M / L" }),
            n("SWFR", "Is a subwoofer connected?", { values: "YES / NONE" }),
            n("PRESENCE", "Are presence speakers connected?", { values: "YES / NONE" }),
            n("SPEAKERS", "Number of connected speakers. The layouts on offer depend on PRESENCE.", { values: "2–9" }),
            n("SET / CANCEL", "SET applies the changes and plays a test tone from each speaker. CANCEL discards them.", {
              values: "SET / CANCEL",
            }),
            n("CHECK OK?", "YES exits if the test tones sounded right. NO opens speaker level adjustment.", {
              values: "YES / NO",
            }),
          ],
        }),
        n("SOUND MENU", "Speaker sizes, levels, distances, EQ and other sound settings. Auto setup fills most of these in.", {
          children: [
            f("A) SPEAKER SET", "Speaker sizes, subwoofer routing and crossover.", [
              p("CENTER SP", "NONE / SML / LRG", "Center speaker size. NONE if you have no center speaker, and its sound goes to the fronts."),
              p("FRONT SP", "SMALL / LARGE", "Front speaker size. LARGE plays full-range bass; SMALL sends bass below the crossover to the subwoofer."),
              p("SURR L/R SP", "NONE / SML / LRG", "Surround speaker size. NONE switches to Virtual CINEMA DSP, which fakes surrounds with the fronts."),
              p("SURR B L/R SP", "LRGx2 / LRGx1 / SMLx2 / SMLx1 / NONE", "Surround back speakers behind you: size, and whether there are one or two."),
              p("PRESENCE SP", "NONE / YES", "Presence speakers sit high above the fronts and add height effects in CINEMA DSP."),
              p("LFE/BASS OUT", "SWFR / FRNT / BOTH", "Where the LFE (.1) channel and redirected bass go: subwoofer, front speakers, or both. THX recommends SWFR."),
              p("CROSS OVER", "40–200 Hz", "Bass below this frequency from SMALL speakers is sent to the subwoofer instead. THX recommends 80 Hz."),
            ]),
            f("B) SPEAKER LEVEL", "Balances each speaker's volume against front left so no channel stands out. −10 to +10 dB.", [
              p("FR", "±10 dB", "Front right level, relative to front left."),
              p("C", "±10 dB", "Center level, relative to front left."),
              p("SL", "±10 dB", "Surround left level, relative to front left."),
              p("SBL", "±10 dB", "Surround back left level, relative to front left. Shown only with two surround back speakers."),
              p("SBR", "±10 dB", "Surround back right level, relative to front left. Shown only with two surround back speakers."),
              p("SR", "±10 dB", "Surround right level, relative to front left."),
              p("SWFR", "±10 dB", "Subwoofer level, relative to front left."),
              p("PRES", "±10 dB", "Presence speakers level, relative to front left."),
            ]),
            f("C) SP DISTANCE", "Distance from your seat to each speaker, so the receiver can time sound from every speaker to arrive together.", [
              p("UNIT", "m / ft", "Units for the distances below."),
              p("FRONT L", "0.3–24 m", "Front left."),
              p("FRONT R", "0.3–24 m", "Front right."),
              p("CENTER", "0.3–24 m", "Center."),
              p("SURR L", "0.3–24 m", "Surround left."),
              p("SURR R", "0.3–24 m", "Surround right."),
              p("SB L", "0.3–24 m", "Surround back left. Shown as SURR B with one surround back speaker."),
              p("SB R", "0.3–24 m", "Surround back right. Hidden with one surround back speaker."),
              p("SWFR", "0.3–24 m", "Subwoofer."),
              p("PRES L", "0.3–24 m", "Presence left."),
              p("PRES R", "0.3–24 m", "Presence right."),
            ]),
            f("D) GRAPHIC EQ", "Tone shaping per channel. Choose the auto setup EQ or adjust a 7-band graphic EQ.", [
              p("EQ SELECT", "PEQ / GEQ", "PEQ uses the auto setup equaliser. GEQ uses the 7-band graphic equaliser."),
              p("EQ", "±6 dB × 7 bands", "Per channel: 63 Hz, 160 Hz, 400 Hz, 1 kHz, 2.5 kHz, 6.3 kHz, 16 kHz."),
            ]),
            f("E) LFE LEVEL", "How loud the LFE (.1) bass effects channel is, −20 to 0 dB.", [
              p("SPEAKER", "−20–0 dB", "LFE level for the speakers."),
              p("HEADPHONE", "−20–0 dB", "LFE level for headphones."),
            ]),
            f("F) DYNAMIC RANGE", "Compression for quiet listening: MIN narrows the gap between soft and loud parts, MAX plays them as recorded. STD is for general use.", [
              p("SP", "MIN / STD / MAX", "Speakers."),
              p("HP", "MIN / STD / MAX", "Headphones."),
            ]),
            f("G) LOW FRQ. TEST", "Plays a low test tone so you can match the subwoofer's level to another speaker.", [
              p("TEST TONE", "OFF / ON", "Plays the test tone."),
              p("OUTPUT", "FRONT L/R … PRESENCE", "Speaker to compare with the subwoofer."),
              p("FRQ", "35–250 Hz / WIDE", "Test frequency. Starts at 88 Hz."),
            ]),
            f("H) HP TONE CTRL", "Bass and treble for headphones only.", [
              p("BASS", "±6 dB", "Headphone bass."),
              p("TRBL", "±6 dB", "Headphone treble."),
            ]),
            f("I) AUDIO SET", "What mute does, lip-sync delay, and dialogue lift.", [
              p("MUTE", "MUTE / −20 dB", "Whether mute silences everything or just drops the volume by 20 dB."),
              p("AUDIO DELAY", "0–240 ms", "Delays audio up to 240 ms to fix lip sync when the picture lags behind the sound."),
              p("DIALG.LIFT", "OFF / ON", "Moves dialogue up toward the presence speakers so voices seem to come from the screen. Shown only when presence speakers are YES."),
            ]),
            n("J) PR/SBch SELECT", "Chooses whether the shared amplifier channels drive the presence or the surround back speakers.", { values: "PRch / SBch" }),
          ],
        }),
        n("INPUT MENU", "Which jacks belong to which source, input names, and multi-channel input.", {
          children: [
            f("A) I/O ASSIGNMENT", "Which source each digital and component jack belongs to.", [
              p("CMPNT-V IN A", "source", "Component video input A. Default DVD."),
              p("CMPNT-V IN B", "source", "Component video input B. Default DTV."),
              p("OPTICAL OUT 1", "source", "Optical output 1. Default MD/TAPE."),
              p("OPTICAL OUT 2", "source", "Optical output 2. Default CD-R."),
              p("OPTICAL IN 3", "source", "Optical input 3."),
              p("OPTICAL IN 4", "source", "Optical input 4."),
              p("OPTICAL IN 5", "source", "Optical input 5."),
              p("OPTICAL IN 6", "source", "Optical input 6."),
              p("COAXIAL IN 7", "source", "Coaxial input 7. Coaxial wins over optical for the same source."),
              p("COAXIAL IN 8", "source", "Coaxial input 8."),
              p("COAXIAL IN 9", "source", "Coaxial input 9."),
            ]),
            n("B) INPUT MODE", "Input mode for digital sources at power on. AUTO detects the signal; LAST reuses the last mode.", {
              values: "AUTO / LAST",
            }),
            n("C) INPUT RENAME", "Rename inputs, up to 8 characters. ▲ ▼ change the letter, ◀ ▶ move along."),
            f("D) MULTI CH INPUT", "Routing for an external multi-channel decoder.", [
              p("6ch/8ch", "6ch / 8ch", "Number of channels from the decoder."),
              p("FRNT", "source", "With 8ch: which analog input carries the front channels."),
              p("CENTER", "CENTER / FRONT", "Where the CENTER jack's signal goes."),
              p("SWFR", "SWFR / FRONT", "Where the SUBWOOFER jack's signal goes."),
              p("SL/SR", "SL/SR / FRONT", "Where the SURROUND jacks' signals go."),
            ]),
          ],
        }),
        n("OPTION MENU", "Display, setting locks, resets, speaker impedance and zones.", {
          children: [
            f("A) DISPLAY SET", "Display brightness, on-screen position and background, and video conversion.", [
              p("DIMMER", "−4–0", "Front panel display brightness."),
              p("OSD SHIFT", "−5–+5", "Moves the on-screen display up or down."),
              p("GRAY BACK", "AUTO / OFF", "Gray background when there's no video."),
              p("V CONV.", "ON / OFF", "Converts composite and S-video up to component on MONITOR OUT."),
              p("CMPNT OSD", "ON / OFF", "Shows menus on the component video output."),
            ]),
            n("B) MEMORY GUARD", "Locks sound field parameters, SET MENU items, speaker levels and display mode so they can't be changed by accident.", { values: "OFF / ON" }),
            n("C) PARAM. INI", "Resets the parameters of a sound field program group. Blocked while MEMORY GUARD is ON."),
            n("D) SP IMP. SET", "Speaker impedance. Choose 6Ω if any of your speakers are rated 6 ohms, otherwise 8Ω.", { values: "6Ω / 8Ω" }),
            n("E) ZONE SET", "Where the SPEAKERS B terminals are used. Sub-settings not covered here."),
            n("F) ZONE2 SET", "Zone 2 settings. Sub-settings not covered here."),
            n("G) ZONE3 SET", "Zone 3 settings. Sub-settings not covered here."),
          ],
        }),
      ],
    }),
  ],
});

export interface MenuState {
  open: boolean;
  /** Indices of the opened items from the root */
  stack: number[];
  /** Highlighted index in the current list */
  cursor: number;
  /** Inside a setting, changing its value */
  adjust: boolean;
}

export const CLOSED: MenuState = { open: false, stack: [], cursor: 0, adjust: false };

export function nodeAt(stack: number[]): MenuNode {
  let node = MENU_TREE;
  for (const i of stack) node = node.children![i];
  return node;
}

export function apply(st: MenuState, key: MenuKey): MenuState {
  if (key === "Set menu") return { open: true, stack: [], cursor: 0, adjust: false };
  if (!st.open) return st;
  const stack = [...st.stack];
  let { cursor, adjust } = st;
  const parent = nodeAt(stack);
  const items = parent.children!;
  const item = items[cursor];

  if (adjust) {
    // ◀ ▶ change the value; anything else leaves the value first
    if (key === "Left" || key === "Right") return st;
    adjust = false;
    if (key === "Enter") return { ...st, adjust: false };
  }

  // In a settings form, ◀ ▶ change the highlighted value in place
  if (parent.form && (key === "Left" || key === "Right" || key === "Enter")) return { ...st, adjust: false };

  if (key === "Up") {
    if (cursor > 0) cursor--;
    else if (stack.length) cursor = stack.pop()!; // first item: select the parent
    else return CLOSED; // ▲ on AUTO SETUP closes the menu
  } else if (key === "Down") {
    if (cursor < items.length - 1) cursor++;
    else {
      // last item: climb out to the next sibling of the parent (or further up)
      for (;;) {
        if (!stack.length) return CLOSED; // ▼ on MANUAL SETUP closes the menu
        const idx = stack.pop()!;
        if (idx + 1 < nodeAt(stack).children!.length) {
          cursor = idx + 1;
          break;
        }
      }
    }
  } else if (key === "Left" || key === "Right" || key === "Enter") {
    if (item.children) {
      stack.push(cursor);
      cursor = 0;
    } else adjust = true;
  }
  return { open: true, stack, cursor, adjust };
}

const stateKey = (s: MenuState) => `${s.open ? 1 : 0}|${s.stack.join(".")}|${s.cursor}|${s.adjust ? 1 : 0}`;

/** Shortest key sequence until `done` holds, searching over the keys that move the cursor */
function search(from: MenuState, done: (s: MenuState) => boolean, keys: MenuKey[]): MenuKey[] | null {
  if (done(from)) return [];
  const seen = new Set([stateKey(from)]);
  let frontier: { st: MenuState; path: MenuKey[] }[] = [{ st: from, path: [] }];
  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { st, path } of frontier) {
      for (const k of keys) {
        if (k === "Set menu" && st.open) continue; // only used to open a closed menu
        const ns = apply(st, k);
        const key = stateKey(ns);
        if (seen.has(key)) continue;
        seen.add(key);
        const np = [...path, k];
        if (done(ns)) return np;
        next.push({ st: ns, path: np });
      }
    }
    frontier = next;
  }
  return null;
}

/** Keys that move the cursor from the current state to the item at `target` */
export function routeTo(from: MenuState, target: number[]): MenuKey[] {
  const at = (s: MenuState) =>
    s.open && !s.adjust && s.stack.length === target.length - 1 && s.stack.every((v, i) => v === target[i]) && s.cursor === target[target.length - 1];
  return search(from, at, ["Set menu", "Up", "Down", "Enter"]) ?? [];
}

/** ▲ presses that leave the current list and select its parent */
export function backKeys(st: MenuState): MenuKey[] {
  if (!st.open || !st.stack.length) return [];
  const depth = st.stack.length;
  return search(st, (s) => !s.open || s.stack.length < depth, ["Up"]) ?? [];
}

/** ▲ presses that close the menu from where the tracker thinks you are */
export function closeKeys(st: MenuState): MenuKey[] {
  if (!st.open) return [];
  return search(st, (s) => !s.open, ["Up"]) ?? [];
}

export interface MapRow {
  path: number[];
  node: MenuNode;
  depth: number;
  isHere: boolean;
  onPath: boolean;
}

/**
 * Items in the tree, in order, with where the cursor is. `expand` decides whether a
 * parent's children are listed: true lists everything, a function decides per path.
 */
export function mapRows(st: MenuState, expand: boolean | ((path: number[]) => boolean) = true): MapRow[] {
  const here = st.open ? [...st.stack, st.cursor] : null;
  const rows: MapRow[] = [];
  const walk = (node: MenuNode, path: number[], depth: number) =>
    node.children?.forEach((child, i) => {
      const p = [...path, i];
      const isHere = !!here && here.length === p.length && p.every((v, k) => v === here[k]);
      const onPath = !!here && !isHere && p.length < here.length && p.every((v, k) => v === here[k]);
      rows.push({ path: p, node: child, depth, isHere, onPath });
      if (child.children && (expand === true || (typeof expand === "function" && expand(p)))) walk(child, p, depth + 1);
    });
  walk(MENU_TREE, [], 0);
  return rows;
}

export function breadcrumb(st: MenuState): string[] {
  const out = [MENU_TREE.label];
  let node = MENU_TREE;
  for (const i of st.stack) {
    node = node.children![i];
    out.push(node.label);
  }
  return out;
}

/** "Down ×3, Enter" */
export function describeKeys(keys: MenuKey[]): string {
  const runs: { k: MenuKey; n: number }[] = [];
  for (const k of keys) {
    const last = runs[runs.length - 1];
    if (last && last.k === k) last.n++;
    else runs.push({ k, n: 1 });
  }
  return runs.map((r) => (r.n > 1 ? `${r.k} ×${r.n}` : r.k)).join(", ");
}
