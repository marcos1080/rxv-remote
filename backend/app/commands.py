"""The RX-V1500 command catalogue.

Codes marked verified=True come from the RX-V1500 service manual (RAV350
remote, p.124). The rest are generic Yamaha extended codes and may not all
work on this model.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

ZONES = ("main", "zone2", "zone3")


@dataclass(frozen=True)
class Command:
    id: str
    label: str
    group: str
    codes: dict[str, str]  # zone -> Yamaha code
    verified: bool = True

    def to_dict(self) -> dict:
        return asdict(self)


def _z(main: str, zone2: str | None = None, zone3: str | None = None) -> dict[str, str]:
    codes = {"main": main}
    if zone2:
        codes["zone2"] = zone2
    if zone3:
        codes["zone3"] = zone3
    return codes


_ROWS: list[tuple] = [
    # id, label, group, codes, verified
    ("power_on", "Power on", "power", _z("7E-7E", "7E-BA", "7A-ED"), True),
    ("standby", "Standby", "power", _z("7E-7F", "7E-BB", "7A-EE"), True),
    ("volume_up", "Volume +", "volume", _z("7A-1A", "7A-DA", "7A-FD"), True),
    ("volume_down", "Volume −", "volume", _z("7A-1B", "7A-DB", "7A-FE"), True),
    ("mute", "Mute", "volume", _z("7A-1C", "7A-DC", "7A-FF"), True),
    ("input_phono", "Phono", "input", _z("7A-14", "7A-D0", "7A-F1"), True),
    ("input_cd", "CD", "input", _z("7A-15", "7A-D1", "7A-F2"), True),
    ("input_tuner", "Tuner", "input", _z("7A-16", "7A-D2", "7A-F3"), True),
    ("input_md_tape", "MD / Tape", "input", _z("7A-18", "7A-D3", "7A-F4"), True),
    ("input_cdr", "CD-R", "input", _z("7A-19", "7A-D4", "7A-F5"), True),
    ("input_dvd", "DVD", "input", _z("7A-C1", "7A-CD", "7A-FC"), True),
    ("input_dtv", "DTV", "input", _z("7A-54", "7A-D9", "7A-F6"), True),
    ("input_cbl_sat", "CBL / SAT", "input", _z("7A-C0", "7A-CC", "7A-F7"), True),
    ("input_vcr1", "VCR 1", "input", _z("7A-0F", "7A-D6", "7A-F9"), True),
    ("input_dvr_vcr2", "DVR / VCR 2", "input", _z("7A-13", "7A-D7", "7A-FA"), True),
    ("input_vaux", "V-AUX", "input", _z("7A-55", "7A-D8", "7A-F0"), True),
    ("input_multi_ch", "Multi CH", "input", _z("7A-87"), True),
    ("mode_straight", "Straight", "mode", _z("7A-56"), True),
    ("mode_pure_direct", "Pure Direct", "mode", _z("7A-DD"), True),
    ("mode_stereo", "Stereo", "mode", _z("7A-88"), True),
    ("mode_hall", "Hall", "mode", _z("7A-89"), True),
    ("mode_jazz", "Jazz", "mode", _z("7A-8A"), True),
    ("mode_rock", "Rock", "mode", _z("7A-8B"), True),
    ("mode_entertain", "Entertain", "mode", _z("7A-8C"), True),
    ("mode_music", "Music", "mode", _z("7A-8D"), True),
    ("mode_tv_theatre", "TV Theatre", "mode", _z("7A-8E"), True),
    ("mode_movie", "Movie", "mode", _z("7A-8F"), True),
    ("mode_thx", "THX", "mode", _z("7A-90"), True),
    ("mode_standard", "Standard", "mode", _z("7A-91"), True),
    ("mode_extd_sur", "Extd Sur", "mode", _z("7A-97"), True),
    ("mode_night", "Night", "mode", _z("7A-95"), True),
    ("menu_set", "Set menu", "menu", _z("7A-9C"), True),
    ("menu_up", "Up", "menu", _z("7A-98"), True),
    ("menu_down", "Down", "menu", _z("7A-99"), True),
    ("menu_left", "Left", "menu", _z("7A-53"), True),
    ("menu_right", "Right", "menu", _z("7A-52"), True),
    ("menu_enter", "Enter", "menu", _z("7A-DE"), True),
    ("on_screen", "On screen", "menu", _z("7A-C2"), True),
    ("level", "Level", "menu", _z("7A-86"), True),
    ("test", "Test tone", "menu", _z("7A-85"), True),
    ("sleep", "Sleep", "menu", _z("7A-57"), True),
    ("input_mode", "Input mode", "menu", _z("7A-C3"), True),
    # Hidden / extended codes (not on the remote; untested on RX-V1500)
    ("x_mute_on", "Mute on", "hidden:Discrete", _z("7E-A2"), False),
    ("x_mute_off", "Mute off", "hidden:Discrete", _z("7E-A3"), False),
    ("x_mute_20db", "Mute −20 dB", "hidden:Discrete", _z("7E-DF"), False),
    ("x_pure_direct_on", "Pure Direct on", "hidden:Discrete", _z("7E-80"), False),
    ("x_pure_direct_off", "Pure Direct off", "hidden:Discrete", _z("7E-82"), False),
    ("x_fm", "FM", "hidden:Tuner", _z("7E-BC"), False),
    ("x_am", "AM", "hidden:Tuner", _z("7E-BD"), False),
    ("x_autotune_down", "Auto tune −", "hidden:Tuner", _z("7E-BF"), False),
    ("x_autotune_up", "Auto tune +", "hidden:Tuner", _z("7E-BE"), False),
    ("x_pro_logic", "Pro Logic", "hidden:Decoders", _z("7E-C9"), False),
    ("x_pliix_movie", "PLIIx Movie", "hidden:Decoders", _z("7E-67"), False),
    ("x_pliix_music", "PLIIx Music", "hidden:Decoders", _z("7E-68"), False),
    ("x_pliix_game", "PLIIx Game", "hidden:Decoders", _z("7E-C7"), False),
    ("x_neo6_movie", "Neo:6 Movie", "hidden:Decoders", _z("7E-69"), False),
    ("x_neo6_music", "Neo:6 Music", "hidden:Decoders", _z("7E-6A"), False),
    ("x_extd_sur_on", "Extd Sur on", "hidden:Decoders", _z("7E-B8"), False),
    ("x_extd_sur_off", "Extd Sur off", "hidden:Decoders", _z("7E-B9"), False),
    ("x_extd_sur_auto", "Extd Sur auto", "hidden:Decoders", _z("7E-7C"), False),
    ("x_hall_munich", "Hall in Munich", "hidden:Direct DSP programs", _z("7E-E1"), False),
    ("x_hall_vienna", "Hall in Vienna", "hidden:Direct DSP programs", _z("7E-E5"), False),
    ("x_chamber", "Chamber", "hidden:Direct DSP programs", _z("7E-AF"), False),
    ("x_cellar_club", "Cellar Club", "hidden:Direct DSP programs", _z("7E-CD"), False),
    ("x_roxy", "The Roxy Theatre", "hidden:Direct DSP programs", _z("7E-ED"), False),
    ("x_bottom_line", "The Bottom Line", "hidden:Direct DSP programs", _z("7E-EC"), False),
    ("x_scifi", "Sci-Fi", "hidden:Direct DSP programs", _z("7E-FA"), False),
    ("x_spectacle", "Spectacle", "hidden:Direct DSP programs", _z("7E-F9"), False),
    ("x_adventure", "Adventure", "hidden:Direct DSP programs", _z("7E-FB"), False),
    ("x_sports", "Sports", "hidden:Direct DSP programs", _z("7E-F8"), False),
    ("x_mono_movie", "Mono Movie", "hidden:Direct DSP programs", _z("7E-F7"), False),
    ("x_2ch_stereo", "2ch Stereo", "hidden:Direct DSP programs", _z("7E-C0"), False),
    ("x_7ch_stereo", "7ch Stereo", "hidden:Direct DSP programs", _z("7E-FF"), False),
    # Experimental: best guesses for features with no confirmed RX-V1500 code.
    # Tuner preset +/- come from a generic Yamaha list. P1-P8 are inferred from the
    # service manual: eight unlabelled codes 7A-E5..7A-EC sit beside the P1-P8 keys.
    ("e_preset_up", "Preset +", "experimental:Tuner", _z("7A-10"), False),
    ("e_preset_down", "Preset −", "experimental:Tuner", _z("7A-11"), False),
    ("e_preset_group", "Preset group A–E", "experimental:Tuner", _z("7A-12"), False),
    *[(f"e_preset_p{i}", f"P{i}", "experimental:Tuner", _z(f"7A-{0xE4 + i:02X}"), False) for i in range(1, 9)],
    # Discrete sleep timer and power toggle from Yamaha's extended code tables for later models
    ("e_sleep_120", "Sleep 120 min", "experimental:Sleep & power", _z("7E-B4"), False),
    ("e_sleep_90", "Sleep 90 min", "experimental:Sleep & power", _z("7E-B5"), False),
    ("e_sleep_60", "Sleep 60 min", "experimental:Sleep & power", _z("7E-B6"), False),
    ("e_sleep_30", "Sleep 30 min", "experimental:Sleep & power", _z("7E-B7"), False),
    ("e_power_toggle", "Power toggle", "experimental:Sleep & power", _z("7E-2A"), False),
    ("e_effect_on", "Effect on", "experimental:Sound", _z("7E-27"), False),
]

COMMANDS: dict[str, Command] = {
    r[0]: Command(id=r[0], label=r[1], group=r[2], codes=r[3], verified=r[4]) for r in _ROWS
}
