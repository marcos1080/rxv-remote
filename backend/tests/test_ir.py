import pytest

from app.commands import COMMANDS
from app.ir import (
    broadlink_to_pulses,
    decode_nec,
    frame_to_yamaha_code,
    nec_pulses,
    parse_yamaha_code,
    yamaha_to_broadlink,
)


def test_parse_forms():
    assert parse_yamaha_code("7A-1A") == bytes([0x7A, 0x85, 0x1A, 0xE5])
    assert parse_yamaha_code("7A-651A") == bytes([0x7A, 0x85, 0x65, 0x1A])
    assert parse_yamaha_code("7F01-4A") == bytes([0x7F, 0x01, 0x4A, 0xB5])
    with pytest.raises(ValueError):
        parse_yamaha_code("nope")


def test_matches_lirc_rav16():
    # LIRC's RAV16 config lists pre_data 0x5EA1 and Power 0xF807 (MSB-first, as received).
    # That must be Yamaha 7A-1F sent LSB-first.
    frame = parse_yamaha_code("7A-1F")
    bits = "".join(f"{b:08b}"[::-1] for b in frame)
    assert int(bits, 2) == 0x5EA1F807


def test_pulse_count():
    assert len(nec_pulses(parse_yamaha_code("7A-1A"))) == 2 + 64 + 2


@pytest.mark.parametrize("cmd", list(COMMANDS.values()), ids=lambda c: c.id)
def test_every_code_round_trips(cmd):
    for code in cmd.codes.values():
        packet = yamaha_to_broadlink(code)
        assert packet[0] == 0x26
        frame = decode_nec(broadlink_to_pulses(packet))
        assert frame == parse_yamaha_code(code)
        assert parse_yamaha_code(frame_to_yamaha_code(frame)) == frame
