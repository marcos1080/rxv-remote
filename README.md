# RX-V1500 Remote

A web remote for a Yamaha RX-V1500 receiver, sending IR through a Broadlink RM mini blaster on the LAN.

- **backend/**: FastAPI app. It turns Yamaha NEC codes into Broadlink IR packets and sends them with [python-broadlink](https://github.com/mjg59/python-broadlink). No learning step is needed.
- **frontend/**: React + Vite + TypeScript UI. In production the API serves the built app, so everything runs on one port.

## Run it on the server (Docker)

```bash
cp .env.example .env        # set BROADLINK_HOST to the blaster's IP
docker compose up -d --build
```

Then open `http://<server>:8000`. The interactive API docs are at `/docs`.

The container uses host networking because the Broadlink protocol is UDP and needs to reach the device directly on your LAN.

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
