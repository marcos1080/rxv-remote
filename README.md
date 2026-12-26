# RX-V1500 Remote

A web remote for a Yamaha RX-V1500 receiver, sending IR through a Broadlink RM mini blaster on the LAN.

- **backend/**: FastAPI app. It turns Yamaha NEC codes into Broadlink IR packets and sends them with [python-broadlink](https://github.com/mjg59/python-broadlink). No learning step is needed.
- **frontend/**: React + Vite + TypeScript UI. In production the API serves the built app, so everything runs on one port.

## Run it on the server (Docker)

```bash
cp .env.example .env        # set BROADLINK_HOST to the blaster's IP
docker compose pull
docker compose up -d
```

This pulls `docker-registry.beth.lan/rxv-remote:latest`. To run a specific
release, set `TAG`:

```bash
TAG=0.1.0 docker compose pull && TAG=0.1.0 docker compose up -d
```

To build from source on the server instead, use `docker compose up -d --build`.

For the actual deployment on **beth**, use `deploy/docker-compose.yml` instead
of this one: it never builds, and it carries the labels that let Arcane
auto-deploy new releases. See [deploy/README.md](deploy/README.md).

Then open `http://<server>:8000`. The interactive API docs are at `/docs`.
`/api/health` reports the running version.

The app talks to the Broadlink directly by IP over UDP, so normal port mapping works on Linux and on Docker Desktop for Windows or Mac. Discovery by broadcast is not used.

## Find the blaster's IP

If you do not know it, `scripts/discover-broadlink.ps1` broadcasts the Broadlink discovery
packet on every local interface and prints the IP, MAC and model of whatever answers:

```powershell
pwsh -File scripts/discover-broadlink.ps1
```

Give the device a static DHCP lease afterwards so the IP in `.env` stays correct.

## Develop locally

```bash
# API (dry-run if BROADLINK_HOST is unset: it logs instead of sending)
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt pytest httpx
BROADLINK_HOST=192.168.1.50 uvicorn app.main:app --reload
pytest

# UI (proxies /api to localhost:8000)
cd frontend
npm install
npm run dev
```

## Publishing

Images go to the local registry at `docker-registry.beth.lan`. There is no CI:
the registry is LAN-only, so releases are cut from a workstation.

Log in once (the credential is then cached by Docker):

```powershell
docker login docker-registry.beth.lan
```

Then cut a release:

```powershell
pwsh -File scripts/publish.ps1                  # version comes from ./VERSION
pwsh -File scripts/publish.ps1 -Version 0.2.0
pwsh -File scripts/publish.ps1 -WhatIfOnly      # build and verify, don't push
```

The script checks the registry is reachable, runs both test suites in
containers, builds a `linux/amd64` image stamped with the version and git
revision, starts it and checks `/api/health` and the UI, then pushes
`:<version>` and `:latest`. It warns if the tree is dirty or the `v<version>`
tag is missing, since either means the image's `revision` label doesn't pin
down what's inside it.

To cut a new version: bump `VERSION` (and `frontend/package.json` to match),
commit, `git tag -a v0.2.0 -m 'rxv-remote 0.2.0'`, then run the script.

### Trusting the registry's certificate

The registry uses a self-signed cert, and the **Docker daemon** must trust it
or the push fails with `x509: certificate signed by unknown authority`. The
publish script's own reachability probe deliberately skips cert validation, so
it will pass even when the daemon would refuse — treat an x509 error on push as
this, not as an outage.

On Docker Desktop (Windows/Mac), add the registry to *Settings → Docker Engine*:

```json
{
  "insecure-registries": ["docker-registry.beth.lan"]
}
```

and *Apply & restart*. On a Linux host, put the same key in
`/etc/docker/daemon.json` and `systemctl restart docker`. The tidier
alternative on Linux is to install the cert instead, which keeps TLS verified:

```bash
sudo mkdir -p /etc/docker/certs.d/docker-registry.beth.lan
sudo cp registry-ca.crt /etc/docker/certs.d/docker-registry.beth.lan/ca.crt
```

### Dependency pinning

`backend/requirements.txt` holds the direct dependencies at exact versions;
`backend/requirements.lock.txt` is the full transitive set and is what the
image installs, so rebuilding a given commit gives the same image. After
changing `requirements.txt`, regenerate the lock:

```powershell
pwsh -File scripts/lock-deps.ps1
```

### A note on access

The API is unauthenticated: anyone who can reach port 8000 can control the
receiver, and `/api/send/raw` and `/api/learn` are open too. That is fine on a
trusted LAN, which is all this is built for. Don't expose it to the internet
without putting auth in front of it.

## Getting the Broadlink ready

1. Give it a static DHCP lease.
2. Make sure it is **not** registered with the Broadlink cloud app. A cloud-locked device usually refuses local control. If local control fails, factory-reset it, rejoin your Wi-Fi with `python -m broadlink.cli` / `broadlink.setup()` without adding it in the app, then block its internet access at the router.
3. Check that it responds: `curl http://<server>:8000/api/device`.

## API

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/api/health` | | `dry_run` tells you whether a blaster is configured |
| GET | `/api/device` | | Connects and reports the blaster type |
| GET | `/api/commands` | | Full catalogue with codes per zone |
| POST | `/api/send` | `{"command": "input_dvd", "zone": "main", "repeat": 0}` | `zone` is `main`, `zone2` or `zone3` |
| POST | `/api/send/raw` | `{"code": "7A-1A"}` | Try any Yamaha code |
| POST | `/api/learn` | `{"seconds": 15}` | Press a button on the real remote; returns the decoded Yamaha code |

Example: `curl -X POST localhost:8000/api/send -H 'content-type: application/json' -d '{"command":"power_on"}'`

## Codes

`backend/app/commands.py` holds the catalogue.

- **Verified** (`verified: true`) codes come from the RX-V1500 service manual (RAV350 remote, p.124).
- **Hidden** (`x_*`) codes are generic Yamaha extended codes that aren't on the remote. Most Yamaha receivers of this era accept them, but they're untested on this model.
- The zone 2 and zone 3 power codes were matched to keys from a poorly scanned page. Check them first.

**Checking the encoder against your hardware:** call `/api/learn`, press *Volume +* on the original remote, and confirm it returns `7A-1A`. If it does, the encoding matches.

### How the encoding works

Yamaha writes codes as `custom-data`, for example `7A-1A`. These map to a standard NEC frame: `7A-1A` → bytes `7A 85 1A E5`. A 4-digit part replaces the byte and its inverse, so `7A-651A` → `7A 85 65 1A`. Each byte is sent LSB first with standard NEC timing, then encoded in Broadlink's 32.84 µs ticks. `backend/tests/test_ir.py` checks this against an independent LIRC capture of a Yamaha remote.
