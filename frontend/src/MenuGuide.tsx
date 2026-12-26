import { useEffect, useState } from "react";
import { MenuKey, MenuNode, MenuState, backKeys, breadcrumb, closeKeys, describeKeys, mapRows, nodeAt, routeTo } from "./menuModel";

/** Tooltip text: what it does, and its values */
const tip = (n: MenuNode) => (n.values ? `${n.desc}\nValues: ${n.values}` : n.desc);

interface Props {
  state: MenuState;
  busy: boolean;
  onKey: (key: MenuKey) => void;
  /** Non-navigation menu buttons, by command id */
  onCommand: (id: string) => void;
  onRunRoute: (keys: MenuKey[]) => void;
}

const EXTRA_KEYS: [string, string][] = [
  ["on_screen", "On screen"],
  ["level", "Level"],
  ["test", "Test tone"],
  ["input_mode", "Input mode"],
  ["sleep", "Sleep"],
];

/**
 * The Menu section: controls on the left (sticky on wide screens),
 * where-you-are and the menu map on the right. The map hides on small screens.
 */
const pathKey = (p: number[]) => p.join(".");

export default function MenuGuide({ state, busy, onKey, onCommand, onRunRoute }: Props) {
  const [route, setRoute] = useState<{ label: string; keys: MenuKey[] } | null>(null);
  // Which parents are open in the map. MANUAL SETUP starts open.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(["1"]));
  // Follow the cursor: open every parent you've navigated into
  const stackKey = pathKey(state.stack);
  useEffect(() => {
    if (!state.open || !state.stack.length) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      for (let i = 1; i <= state.stack.length; i++) next.add(pathKey(state.stack.slice(0, i)));
      return next.size === prev.size ? prev : next;
    });
  }, [state.open, stackKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (p: number[]) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      const k = pathKey(p);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  const allParents = mapRows({ open: false, stack: [], cursor: 0, adjust: false }, true)
    .filter((r) => r.node.children)
    .map((r) => pathKey(r.path));
  const rows = mapRows(state, (p) => expanded.has(pathKey(p)));
  const back = backKeys(state);
  const close = closeKeys(state);
  const node = nodeAt(state.stack);
  const items = node.children ?? [];
  const selected = items[state.cursor];
  const warn = selected?.warn ?? node.warn;
  const key = (k: MenuKey) => () => {
    setRoute(null);
    onKey(k);
  };

  return (
    <section className="card menu-section" aria-labelledby="menu-h">
      <div className="menu-head">
        <h2 id="menu-h">Menu</h2>
        <span className={state.open ? "badge on" : "badge"}>{state.open ? "Tracking · best guess" : "Menu closed"}</span>
      </div>
      <p className="muted small-text">
        The guide follows these keys to show where you are in SET MENU. IR can't read the receiver back, so it's a best
        guess. ▲ on the first item selects the parent; ▼ past the last moves on to the next one.
      </p>

      <div className="menu-layout">
        <aside className="menu-controls" aria-label="Menu keys">
          <div className="dpad">
            <button className="up" aria-label="Up" disabled={busy} onClick={key("Up")}>
              <Chevron dir="up" />
            </button>
            <button className="left" aria-label="Left" disabled={busy} onClick={key("Left")}>
              <Chevron dir="left" />
            </button>
            <button className="enter" disabled={busy} onClick={key("Enter")}>
              Enter
            </button>
            <button className="right" aria-label="Right" disabled={busy} onClick={key("Right")}>
              <Chevron dir="right" />
            </button>
            <button className="down" aria-label="Down" disabled={busy} onClick={key("Down")}>
              <Chevron dir="down" />
            </button>
          </div>
          <div className="grid2">
            <button className="primary" disabled={busy} onClick={key("Set menu")}>
              Set menu
            </button>
            <button
              disabled={busy || !back.length}
              title="Presses ▲ until the parent is selected"
              onClick={() => {
                setRoute(null);
                onRunRoute(back);
              }}
            >
              Back{back.length > 1 ? ` (▲×${back.length})` : ""}
            </button>
            {EXTRA_KEYS.map(([id, label]) => (
              <button key={id} onClick={() => onCommand(id)}>
                {label}
              </button>
            ))}
          </div>
          <button
            className="resync"
            disabled={busy || !close.length}
            onClick={() => {
              setRoute(null);
              onRunRoute(close);
            }}
          >
            Close menu{close.length ? ` (▲×${close.length})` : ""}
          </button>
          <p className="muted small-text">
            Out of sync? Any Sound mode button closes the receiver's menu, then press Set menu to start again.
          </p>
        </aside>

        <div className="menu-main">
          <section className="guide-screen" aria-label="Where you are" aria-live="polite">
            <div className="crumb">{state.open ? breadcrumb(state).join("  ›  ") : "SET MENU"}</div>
            {state.open ? (
              <>
                <ol className="osd">
                  {items.map((item, i) => {
                    const here = i === state.cursor;
                    return (
                      <li key={item.label} title={tip(item)} className={here ? (state.adjust ? "here adjusting" : "here") : undefined}>
                        <span className="mark">{here ? "▸" : ""}</span>
                        <span className="name">{item.label}</span>
                        <span className="more">{item.values ?? (item.children ? "›" : "")}</span>
                      </li>
                    );
                  })}
                </ol>
                <div className="guide-notes">
                  {selected?.desc && <p className="desc">{selected.desc}</p>}
                  {warn && <p className="note-warn">Careful: {warn}</p>}
                  {node.form && !state.adjust && (
                    <p className="note-adjust">This is a settings form: ◀ ▶ change the highlighted setting, ▲ ▼ move between them.</p>
                  )}
                  {state.adjust && (
                    <p className="note-adjust">Adjusting on the TV: ◀ ▶ change the value. ▲ ▼ go back to the list.</p>
                  )}
                </div>
              </>
            ) : (
              <p className="closed">Menu closed. Press Set menu to open it.</p>
            )}
          </section>

          <section className="guide-map" aria-labelledby="map-h">
            <h3 id="map-h">Menu map</h3>
            <p className="muted small-text">Hover for what each setting does. Tap an entry to see the keys that get you there.</p>
            {route && (
              <div className="route">
                <p className="small-text">
                  To <strong>{route.label}</strong>:{" "}
                  <span className="route-keys">{route.keys.length ? describeKeys(route.keys) : "you're already there"}</span>
                </p>
                <div className="inline">
                  {route.keys.length > 0 && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => {
                        onRunRoute(route.keys);
                        setRoute(null);
                      }}
                    >
                      Send {route.keys.length} keys
                    </button>
                  )}
                  <button onClick={() => setRoute(null)}>Cancel</button>
                </div>
              </div>
            )}
            <div className="inline map-tools">
              <button onClick={() => setExpanded(new Set(allParents))}>Expand all</button>
              <button onClick={() => setExpanded(new Set())}>Collapse all</button>
            </div>
            <ul className="map">
              {rows.map((row) => {
                const k = pathKey(row.path);
                const open = expanded.has(k);
                return (
                  <li key={k} style={{ paddingLeft: row.depth * 16 }}>
                    {row.node.children ? (
                      <button
                        className="twisty"
                        aria-expanded={open}
                        aria-label={`${open ? "Collapse" : "Expand"} ${row.node.label}`}
                        onClick={() => toggle(row.path)}
                      >
                        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
                      </button>
                    ) : (
                      <span className="twisty-gap" />
                    )}
                    <button
                      className={["entry", row.isHere ? "here" : "", row.onPath ? "path" : "", `d${row.depth}`].join(" ")}
                      aria-current={row.isHere ? "location" : undefined}
                      title={tip(row.node)}
                      onClick={() => setRoute({ label: row.node.label, keys: routeTo(state, row.path) })}
                    >
                      <span className="mark">{row.isHere ? "●" : ""}</span>
                      <span className="label">{row.node.label}</span>
                      {row.node.values && <span className="vals">{row.node.values}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>

      <p className="muted small-text">
        Menu structure from the RX-V1500 owner's manual. Navigation as tested on the receiver; settings the manual marks
        as sometimes hidden are always listed, so the guide can be one row out in those lists.
      </p>
    </section>
  );
}

const CHEVRON_ROTATION = { up: 0, right: 90, down: 180, left: 270 } as const;

function Chevron({ dir }: { dir: keyof typeof CHEVRON_ROTATION }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ transform: `rotate(${CHEVRON_ROTATION[dir]}deg)` }}
    >
      <path d="M6 15l6-6 6 6" />
    </svg>
  );
}
