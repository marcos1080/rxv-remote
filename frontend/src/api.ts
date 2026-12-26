export type Zone = "main" | "zone2" | "zone3";

export interface Command {
  id: string;
  label: string;
  group: string;
  codes: Partial<Record<Zone, string>>;
  verified: boolean;
}

export interface SendResult {
  sent: string;
  label: string;
  zone: Zone;
  code: string;
  dry_run: boolean;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).detail ?? detail;
    } catch {
      /* not JSON */
    }
    throw new Error(detail);
  }
  return res.json();
}

export async function getCommands(): Promise<Command[]> {
  const data = await json<{ commands: Command[] }>(await fetch("/api/commands"));
  return data.commands;
}

export async function getHealth(): Promise<{ ok: boolean; dry_run: boolean }> {
  return json(await fetch("/api/health"));
}

function post(path: string, body: unknown) {
  return fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export async function sendRaw(code: string): Promise<{ sent: string; dry_run: boolean }> {
  return json(await post("/api/send/raw", { code }));
}

export async function sendBroadlink(hex: string): Promise<{ sent: string; dry_run: boolean }> {
  return json(await post("/api/send/broadlink", { hex }));
}

export interface LearnResult {
  broadlink_hex: string;
  yamaha_code: string | null;
}

export async function learn(seconds = 15): Promise<LearnResult> {
  return json(await post("/api/learn", { seconds }));
}

export async function send(command: string, zone: Zone): Promise<SendResult> {
  return json(
    await fetch("/api/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command, zone }),
    }),
  );
}
