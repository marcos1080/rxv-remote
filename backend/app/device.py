"""Talks to the Broadlink blaster. Falls back to dry-run when no host is configured."""

from __future__ import annotations

import asyncio
import logging
import os
import threading
import time

log = logging.getLogger("rxv.device")


class Blaster:
    def __init__(self, host: str | None, timeout: float = 5.0) -> None:
        self.host = host or None
        self.timeout = timeout
        self._dev = None
        self._lock = threading.Lock()

    @property
    def dry_run(self) -> bool:
        return self.host is None

    def _connect(self):
        import broadlink  # imported lazily so tests run without the device

        dev = broadlink.hello(self.host, timeout=self.timeout)
        dev.auth()
        log.info("Connected to %s (type 0x%04x)", self.host, dev.devtype)
        return dev

    def _device(self):
        if self._dev is None:
            self._dev = self._connect()
        return self._dev

    def _send_sync(self, packet: bytes) -> None:
        with self._lock:
            try:
                self._device().send_data(packet)
            except Exception:
                # Session may have expired; reconnect once and retry
                log.warning("Send failed, reconnecting", exc_info=True)
                self._dev = None
                self._device().send_data(packet)

    def _learn_sync(self, seconds: float) -> bytes | None:
        with self._lock:
            dev = self._device()
            dev.enter_learning()
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                time.sleep(0.5)
                try:
                    return dev.check_data()
                except Exception:  # "storage full"/no data yet
                    continue
            return None

    def _info_sync(self) -> dict:
        with self._lock:
            dev = self._device()
            return {"host": self.host, "type": f"0x{dev.devtype:04x}", "model": getattr(dev, "model", None)}

    async def send(self, packet: bytes) -> None:
        if self.dry_run:
            log.info("[dry-run] would send %d bytes", len(packet))
            return
        await asyncio.to_thread(self._send_sync, packet)

    async def learn(self, seconds: float = 15) -> bytes | None:
        if self.dry_run:
            raise RuntimeError("Learning needs a real device (set BROADLINK_HOST)")
        return await asyncio.to_thread(self._learn_sync, seconds)

    async def info(self) -> dict:
        if self.dry_run:
            return {"host": None, "dry_run": True}
        try:
            return {**await asyncio.to_thread(self._info_sync), "dry_run": False, "connected": True}
        except Exception as e:  # noqa: BLE001
            return {"host": self.host, "dry_run": False, "connected": False, "error": str(e)}


def from_env() -> Blaster:
    return Blaster(os.environ.get("BROADLINK_HOST"), float(os.environ.get("BROADLINK_TIMEOUT", "5")))
