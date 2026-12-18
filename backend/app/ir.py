"""Turn Yamaha-style NEC codes into Broadlink IR packets.

Yamaha writes codes as "<custom>-<data>", e.g. "7A-1A". Each part is 1 or 2
bytes of hex. They map onto a standard 4-byte NEC frame like this:

    7A-1A      ->  7A, ~7A, 1A, ~1A    (8-bit custom, 8-bit data)
    7A-651A    ->  7A, ~7A, 65, 1A     (8-bit custom, 16-bit data)
    7F01-4A    ->  7F, 01,  4A, ~4A    (16-bit custom, 8-bit data)
    7F01-6F10  ->  7F, 01,  6F, 10     (16-bit custom, 16-bit data)

Bytes are sent least-significant bit first, as in standard NEC.
"""

from __future__ import annotations

import re

# NEC timings in microseconds
_HDR_MARK = 9000
_HDR_SPACE = 4500
_BIT_MARK = 562
_ONE_SPACE = 1687
_ZERO_SPACE = 562
_GAP = 40000

# One Broadlink tick is 269/8192 milliseconds, about 32.84 microseconds
BROADLINK_TICK_US = 269 / 8192 * 1000

_CODE_RE = re.compile(r"^([0-9A-Fa-f]{2}|[0-9A-Fa-f]{4})-([0-9A-Fa-f]{2}|[0-9A-Fa-f]{4})$")


def parse_yamaha_code(code: str) -> bytes:
    """Return the 4 NEC frame bytes for a Yamaha code such as '7A-1A'."""
    m = _CODE_RE.match(code.strip())
    if not m:
        raise ValueError(f"Not a Yamaha NEC code: {code!r}")
    custom, data = (bytes.fromhex(p) for p in m.groups())
    if len(custom) == 1:
        custom = bytes([custom[0], custom[0] ^ 0xFF])
    if len(data) == 1:
        data = bytes([data[0], data[0] ^ 0xFF])
    return custom + data


def nec_pulses(frame: bytes) -> list[int]:
    """Alternating mark/space durations (microseconds) for one NEC frame."""
    pulses = [_HDR_MARK, _HDR_SPACE]
    for byte in frame:
        for bit in range(8):  # LSB first
            pulses.append(_BIT_MARK)
            pulses.append(_ONE_SPACE if (byte >> bit) & 1 else _ZERO_SPACE)
    pulses.append(_BIT_MARK)  # stop bit
    pulses.append(_GAP)
    return pulses


def pulses_to_broadlink(pulses: list[int], repeat: int = 0) -> bytes:
    """Encode pulses in the Broadlink IR packet format (0x26 = IR)."""
    body = bytearray()
    for p in pulses:
        ticks = max(1, round(p / BROADLINK_TICK_US))
        if ticks < 256:
            body.append(ticks)
        else:
            body.append(0x00)
            body += ticks.to_bytes(2, "big")
    body += b"\x0d\x05"  # end-of-signal marker
    header = bytes([0x26, repeat & 0xFF]) + len(body).to_bytes(2, "little")
    return header + bytes(body)


def broadlink_to_pulses(packet: bytes) -> list[int]:
    """Decode a Broadlink IR packet back into microseconds (for comparing learned codes)."""
    length = int.from_bytes(packet[2:4], "little")
    body = packet[4 : 4 + length]
    pulses, i = [], 0
    while i < len(body):
        if body[i:i + 2] == b"\x0d\x05" and i >= len(body) - 2:
            break
        if body[i] == 0:
            ticks = int.from_bytes(body[i + 1 : i + 3], "big")
            i += 3
        else:
            ticks = body[i]
            i += 1
        pulses.append(round(ticks * BROADLINK_TICK_US))
    return pulses


def decode_nec(pulses: list[int]) -> bytes | None:
    """Best-effort decode of an NEC frame from learned pulses. None if it doesn't look like NEC."""
    if len(pulses) < 67 or not (7000 < pulses[0] < 11000 and 3500 < pulses[1] < 5500):
        return None
    out = bytearray()
    for byte_i in range(4):
        value = 0
        for bit in range(8):
            space = pulses[2 + (byte_i * 8 + bit) * 2 + 1]
            if space > 1100:
                value |= 1 << bit
        out.append(value)
    return bytes(out)


def frame_to_yamaha_code(frame: bytes) -> str:
    """Inverse of parse_yamaha_code, using the shortest form."""
    c = f"{frame[0]:02X}" if frame[1] == frame[0] ^ 0xFF else f"{frame[0]:02X}{frame[1]:02X}"
    d = f"{frame[2]:02X}" if frame[3] == frame[2] ^ 0xFF else f"{frame[2]:02X}{frame[3]:02X}"
    return f"{c}-{d}"


def yamaha_to_broadlink(code: str, repeat: int = 0) -> bytes:
    return pulses_to_broadlink(nec_pulses(parse_yamaha_code(code)), repeat=repeat)
