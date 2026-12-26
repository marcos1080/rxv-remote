"""RX-V1500 remote API."""

from __future__ import annotations

import logging
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .commands import COMMANDS, ZONES
from .device import from_env
from .ir import broadlink_to_pulses, decode_nec, frame_to_yamaha_code, parse_yamaha_code, yamaha_to_broadlink

logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"))

APP_VERSION = os.environ.get("APP_VERSION", "dev")

app = FastAPI(title="RX-V1500 Remote", version=APP_VERSION)
blaster = from_env()


class SendRequest(BaseModel):
    command: str = Field(examples=["input_dvd"])
    zone: str = Field("main", examples=["main"])
    repeat: int = Field(0, ge=0, le=10)


class RawRequest(BaseModel):
    code: str = Field(examples=["7A-1A"])
    repeat: int = Field(0, ge=0, le=10)


class BroadlinkRequest(BaseModel):
    hex: str = Field(description="Broadlink IR packet as hex, e.g. from /api/learn")


class LearnRequest(BaseModel):
    seconds: float = Field(15, ge=3, le=60)


@app.get("/api/health")
async def health():
    return {"ok": True, "dry_run": blaster.dry_run, "version": APP_VERSION}


@app.get("/api/device")
async def device():
    return await blaster.info()


@app.get("/api/commands")
async def commands():
    return {"zones": list(ZONES), "commands": [c.to_dict() for c in COMMANDS.values()]}


@app.post("/api/send")
async def send(req: SendRequest):
    cmd = COMMANDS.get(req.command)
    if cmd is None:
        raise HTTPException(404, f"Unknown command {req.command!r}")
    if req.zone not in ZONES:
        raise HTTPException(400, f"Unknown zone {req.zone!r}")
    code = cmd.codes.get(req.zone)
    if code is None:
        raise HTTPException(400, f"{cmd.label} has no code for {req.zone}")
    await _send_code(code, req.repeat)
    return {"sent": cmd.id, "label": cmd.label, "zone": req.zone, "code": code, "dry_run": blaster.dry_run}


@app.post("/api/send/raw")
async def send_raw(req: RawRequest):
    """Send any Yamaha NEC code, e.g. to try codes that aren't in the catalogue."""
    await _send_code(req.code, req.repeat)
    return {"sent": req.code, "dry_run": blaster.dry_run}


@app.post("/api/send/broadlink")
async def send_broadlink(req: BroadlinkRequest):
    """Replay a learned packet as-is, for signals that aren't Yamaha NEC codes."""
    try:
        packet = bytes.fromhex(req.hex.strip())
    except ValueError as e:
        raise HTTPException(400, "Not valid hex") from e
    if len(packet) < 6 or packet[0] not in (0x26, 0xB2, 0xD7):
        raise HTTPException(400, "Doesn't look like a Broadlink IR/RF packet")
    try:
        await blaster.send(packet)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"Blaster error: {e}") from e
    return {"sent": f"{len(packet)} bytes", "dry_run": blaster.dry_run}


@app.post("/api/learn")
async def learn(req: LearnRequest):
    """Point the real remote at the blaster and press a button. Returns what it heard."""
    try:
        packet = await blaster.learn(req.seconds)
    except RuntimeError as e:
        raise HTTPException(409, str(e)) from e
    if packet is None:
        raise HTTPException(408, "Nothing received")
    frame = decode_nec(broadlink_to_pulses(packet))
    return {
        "broadlink_hex": packet.hex(),
        "yamaha_code": frame_to_yamaha_code(frame) if frame else None,
    }


async def _send_code(code: str, repeat: int) -> None:
    try:
        parse_yamaha_code(code)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    try:
        await blaster.send(yamaha_to_broadlink(code, repeat=repeat))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"Blaster error: {e}") from e


# Serve the built React app (if present) from the same origin
_static = Path(os.environ.get("STATIC_DIR", Path(__file__).resolve().parents[2] / "frontend" / "dist"))
if _static.is_dir():
    app.mount("/assets", StaticFiles(directory=_static / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        target = _static / path
        if path and target.is_file():
            return FileResponse(target)
        return FileResponse(_static / "index.html")
