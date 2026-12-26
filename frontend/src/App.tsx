import { useEffect, useMemo, useState } from "react";
import { Command, LearnResult, Zone, getCommands, getHealth, learn, send, sendBroadlink, sendRaw } from "./api";
import MenuGuide from "./MenuGuide";
import { CLOSED, MENU_KEY_COMMANDS, MenuKey, MenuState, apply as applyMenuKey } from "./menuModel";

const ZONES: { id: Zone; label: string; display: string }[] = [
  { id: "main", label: "Main", display: "MAIN" },
  { id: "zone2", label: "Zone 2", display: "ZONE 2" },
  { id: "zone3", label: "Zone 3", display: "ZONE 3" },
];

interface ZoneState {
  power: boolean;
  input: string;
  muted: boolean;
  vol: number;
}

interface LogEntry {
  label: string;
  code: string;
  time: string;
  error?: string;
}

const initialZone: ZoneState = { power: true, input: "—", muted: false, vol: 0 };

export default function App() {
  const [commands, setCommands] = useState<Command[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dryRun, setDryRun] = useState(false);
  const [zone, setZone] = useState<Zone>("main");
  const [zones, setZones] = useState<Record<Zone, ZoneState>>({
    main: initialZone,
    zone2: initialZone,
    zone3: initialZone,
  });
  const [mode, setMode] = useState("—");
  const [log, setLog] = useState<LogEntry[]>([]);

  useEffect(() => {
    getCommands().then(setCommands).catch((e) => setLoadError(String(e.message ?? e)));
    getHealth().then((h) => setDryRun(h.dry_run)).catch(() => {});
  }, []);

  const byId = useMemo(() => Object.fromEntries(commands.map((c) => [c.id, c])), [commands]);
  const group = (g: string) => commands.filter((c) => c.group === g && c.codes[zone]);
  const groupsWithPrefix = (prefix: string) => {
    const groups = new Map<string, Command[]>();
    for (const c of commands) {
      if (!c.group.startsWith(prefix)) continue;
      const name = c.group.slice(prefix.length);
      groups.set(name, [...(groups.get(name) ?? []), c]);
    }
    return [...groups.entries()];
  };
  const hiddenGroups = useMemo(() => groupsWithPrefix("hidden:"), [commands]);
  const experimentalGroups = useMemo(() => groupsWithPrefix("experimental:"), [commands]);

  const [rawCode, setRawCode] = useState("");
  const [learning, setLearning] = useState(false);
  const [learned, setLearned] = useState<LearnResult | null>(null);
  const [learnError, setLearnError] = useState<string | null>(null);

  function addLog(entry: LogEntry) {
    setLog((l) => [entry, ...l].slice(0, 8));
  }

  async function fireRaw(code: string) {
    const time = new Date().toTimeString().slice(0, 8);
    try {
      await sendRaw(code.trim().toUpperCase());
      addLog({ label: "Raw code", code: code.trim().toUpperCase(), time });
    } catch (e) {
      addLog({ label: "Raw code", code: "—", time, error: (e as Error).message });
    }
  }

  async function replayLearned() {
    if (!learned) return;
    const time = new Date().toTimeString().slice(0, 8);
    try {
      if (learned.yamaha_code) await sendRaw(learned.yamaha_code);
      else await sendBroadlink(learned.broadlink_hex);
      addLog({ label: "Learned signal", code: learned.yamaha_code ?? "raw", time });
    } catch (e) {
      addLog({ label: "Learned signal", code: "—", time, error: (e as Error).message });
    }
  }

  async function startLearning() {
    setLearning(true);
    setLearned(null);
    setLearnError(null);
    try {
      setLearned(await learn(15));
    } catch (e) {
      setLearnError((e as Error).message);
    } finally {
      setLearning(false);
    }
  }

  const z = zones[zone];
  const patchZone = (p: Partial<ZoneState>) => setZones((all) => ({ ...all, [zone]: { ...all[zone], ...p } }));

  async function fire(id: string, onOk?: () => void): Promise<boolean> {
    const cmd = byId[id];
    const time = new Date().toTimeString().slice(0, 8);
    try {
      const r = await send(id, zone);
      onOk?.();
      setLog((l) => [{ label: `${cmd?.label ?? id}`, code: r.code, time }, ...l].slice(0, 8));
      return true;
    } catch (e) {
      setLog((l) => [{ label: cmd?.label ?? id, code: "—", time, error: String((e as Error).message) }, ...l].slice(0, 8));
      return false;
    }
  }

  // Menu guide: the tracker only moves when the key was actually sent
  const [menu, setMenu] = useState<MenuState>(CLOSED);
  const [menuBusy, setMenuBusy] = useState(false);

  function pressKey(key: MenuKey) {
    return fire(MENU_KEY_COMMANDS[key], () => setMenu((m) => applyMenuKey(m, key)));
  }

  async function runKeys(keys: MenuKey[]) {
    setMenuBusy(true);
    try {
      for (const key of keys) {
        if (!(await pressKey(key))) break;
        await new Promise((r) => setTimeout(r, 250)); // give the receiver time to redraw
      }
    } finally {
      setMenuBusy(false);
    }
  }


  const inputs = group("input");
  const modes = zone === "main" ? group("mode") : [];

  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>Yamaha RX-V1500</h1>
          <p className="sub">
            Broadlink IR remote{dryRun && <span className="pill">dry run, no blaster configured</span>}
          </p>
        </div>
        <div className="seg" role="group" aria-label="Zone">
          {ZONES.map((zo) => (
            <button key={zo.id} aria-pressed={zone === zo.id} onClick={() => setZone(zo.id)}>
              {zo.label}
            </button>
          ))}
        </div>
      </header>

      {loadError && <p className="error">Couldn't reach the API: {loadError}</p>}

      <div className="row">
        <section className="display" aria-label="Display" aria-live="polite">
          <div className="display-top">
            <span>{ZONES.find((zo) => zo.id === zone)!.display}</span>
            <span className={z.power ? "on" : "off"}>● {z.power ? "ON" : "STANDBY"}</span>
          </div>
          <div className="display-main">{!z.power ? "STANDBY" : z.input === "—" ? "READY" : z.input.toUpperCase()}</div>
          <div className="display-meta">
            {zone === "main" && <span>DSP · {mode.toUpperCase()}</span>}
            <span>MUTE · {z.muted ? "ON" : "OFF"}</span>
            <span>
              VOL · {z.vol > 0 ? "+" : ""}
              {z.vol} steps
            </span>
          </div>
          <p className="note">IR is one-way, so this shows what was last sent, not what the receiver reports.</p>
        </section>

        <section className="card controls" aria-label="Power and volume">
          <div className="grid2">
            <button className="primary" onClick={() => fire("power_on", () => patchZone({ power: true }))}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M12 3v9" />
                <path d="M6.4 6.4a8 8 0 1 0 11.2 0" />
              </svg>
              On
            </button>
            <button onClick={() => fire("standby", () => patchZone({ power: false }))}>Standby</button>
          </div>
          <div className="grid2">
            <button className="big" aria-label="Volume down" onClick={() => fire("volume_down", () => patchZone({ vol: z.vol - 1 }))}>
              −
            </button>
            <button className="big" aria-label="Volume up" onClick={() => fire("volume_up", () => patchZone({ vol: z.vol + 1 }))}>
              +
            </button>
          </div>
          <div className="grid2">
            <button aria-pressed={z.muted} className="toggle" onClick={() => fire("mute", () => patchZone({ muted: !z.muted }))}>
              Mute
            </button>
            {zone === "main" && (
              <button onClick={() => fire("x_mute_20db", () => patchZone({ muted: true }))}>Mute −20 dB</button>
            )}
          </div>
        </section>
      </div>

      <section className="card">
        <h2>Input</h2>
        <div className="inputs">
          {inputs.map((c) => (
            <button
              key={c.id}
              className="toggle input"
              aria-pressed={z.input === c.label}
              onClick={() => fire(c.id, () => patchZone({ input: c.label, power: true }))}
            >
              <span className="label">{c.label}</span>
              <span className="code">{c.codes[zone]}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Sound mode</h2>
        {zone === "main" ? (
          <div className="chips">
            {modes.map((c) => (
              <button key={c.id} className="toggle chip" aria-pressed={mode === c.label} onClick={() => fire(c.id, () => { setMode(c.label); setMenu(CLOSED); })}>
                {c.label}
              </button>
            ))}
          </div>
        ) : (
          <p className="muted">Sound modes and the setup menu apply to the main zone only.</p>
        )}
      </section>

      {zone === "main" && (
        <MenuGuide
          state={menu}
          busy={menuBusy}
          onKey={pressKey}
          onCommand={(id) => fire(id)}
          onRunRoute={runKeys}
        />
      )}

      <div className="row">
      {zone === "main" && (
        <section className="card hidden grow">
          <div className="hidden-head">
            <h2>Hidden commands</h2>
            <span className="warn">Extended Yamaha codes, not on the remote · untested on the RX-V1500</span>
          </div>
          <div className="hidden-grid">
            {hiddenGroups.map(([name, cmds]) => (
              <div key={name}>
                <h3>{name}</h3>
                <div className="chips small">
                  {cmds.map((c) => (
                    <button
                      key={c.id}
                      title={c.codes.main}
                      onClick={() =>
                        fire(c.id, () => {
                          if (c.id === "x_mute_on") patchZone({ muted: true });
                          if (c.id === "x_mute_off") patchZone({ muted: false });
                        })
                      }
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

        <section className="card side sent">
          <h2>Sent</h2>
          {log.length === 0 && <p className="muted">Commands you send appear here.</p>}
          <ol className="log">
            {log.map((l, i) => (
              <li key={i} className={l.error ? "bad" : undefined}>
                <span>{l.label}</span>
                <span className="code">{l.error ? l.error : `${l.code} · ${l.time}`}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {zone === "main" && (
        <details className="card experimental">
          <summary>
            <h2>Experimental</h2>
            <span className="warn">Best-guess codes and tools for filling the gaps. Some of these may do nothing.</span>
          </summary>

          <div className="hidden-grid">
            {experimentalGroups.map(([name, cmds]) => (
              <div key={name}>
                <h3>{name}</h3>
                <div className="chips small">
                  {cmds.map((c) => (
                    <button key={c.id} title={c.codes.main} onClick={() => fire(c.id)}>
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="tools">
            <form
              className="tool"
              onSubmit={(e) => {
                e.preventDefault();
                if (rawCode.trim()) fireRaw(rawCode);
              }}
            >
              <h3>
                <label htmlFor="raw-code">Send any Yamaha code</label>
              </h3>
              <p className="muted small-text">Format like 7A-1A or 7E-B4. Useful for trying codes from other Yamaha lists.</p>
              <div className="inline">
                <input
                  id="raw-code"
                  value={rawCode}
                  onChange={(e) => setRawCode(e.target.value)}
                  placeholder="7A-1A"
                  spellCheck={false}
                  autoComplete="off"
                />
                <button type="submit" className="primary">
                  Send
                </button>
              </div>
            </form>

            <div className="tool">
              <h3>Learn from the original remote</h3>
              <p className="muted small-text">
                Press Learn, then point the Yamaha remote at the Broadlink and press a button within 15 seconds. Use this
                for Speakers A/B, tone controls, or anything else missing here.
              </p>
              <div className="inline">
                <button className="primary" onClick={startLearning} disabled={learning}>
                  {learning ? "Listening…" : "Learn"}
                </button>
                {learned && <button onClick={replayLearned}>Send it back</button>}
              </div>
              <div aria-live="polite">
                {learnError && <p className="error small-text">{learnError}</p>}
                {learned && (
                  <p className="small-text">
                    {learned.yamaha_code ? (
                      <>
                        Yamaha code: <code className="code-big">{learned.yamaha_code}</code>
                      </>
                    ) : (
                      "Captured, but it isn't a Yamaha NEC code. Send it back replays the raw signal."
                    )}
                  </p>
                )}
              </div>
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
