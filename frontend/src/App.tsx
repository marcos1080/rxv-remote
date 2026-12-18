import { useEffect, useMemo, useState } from "react";
import { Command, Zone, getCommands, getHealth, send } from "./api";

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
  const hiddenGroups = useMemo(() => {
    const groups = new Map<string, Command[]>();
    for (const c of commands) {
      if (!c.group.startsWith("hidden:")) continue;
      const name = c.group.slice(7);
      groups.set(name, [...(groups.get(name) ?? []), c]);
    }
    return [...groups.entries()];
  }, [commands]);

  const z = zones[zone];
  const patchZone = (p: Partial<ZoneState>) => setZones((all) => ({ ...all, [zone]: { ...all[zone], ...p } }));

  async function fire(id: string, onOk?: () => void) {
    const cmd = byId[id];
    const time = new Date().toTimeString().slice(0, 8);
    try {
      const r = await send(id, zone);
      onOk?.();
      setLog((l) => [{ label: `${cmd?.label ?? id}`, code: r.code, time }, ...l].slice(0, 8));
    } catch (e) {
      setLog((l) => [{ label: cmd?.label ?? id, code: "—", time, error: String((e as Error).message) }, ...l].slice(0, 8));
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

      <div className="row">
        <section className="card grow">
          <h2>Sound mode</h2>
          {zone === "main" ? (
            <div className="chips">
              {modes.map((c) => (
                <button key={c.id} className="toggle chip" aria-pressed={mode === c.label} onClick={() => fire(c.id, () => setMode(c.label))}>
                  {c.label}
                </button>
              ))}
            </div>
          ) : (
            <p className="muted">Sound modes apply to the main zone only.</p>
          )}
        </section>

        <section className="card side">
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
        <section className="card hidden">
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
    </div>
  );
}
