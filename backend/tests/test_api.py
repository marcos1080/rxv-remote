from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_commands_listed():
    r = client.get("/api/commands")
    assert r.status_code == 200
    ids = {c["id"] for c in r.json()["commands"]}
    assert {"power_on", "input_dvd", "x_mute_on"} <= ids


def test_send_dry_run():
    r = client.post("/api/send", json={"command": "input_dvd", "zone": "zone2"})
    assert r.status_code == 200
    assert r.json()["code"] == "7A-CD"
    assert r.json()["dry_run"] is True


def test_send_errors():
    assert client.post("/api/send", json={"command": "nope"}).status_code == 404
    assert client.post("/api/send", json={"command": "input_multi_ch", "zone": "zone2"}).status_code == 400
    assert client.post("/api/send/raw", json={"code": "zz"}).status_code == 400


def test_experimental_presets():
    cmds = {c["id"]: c for c in client.get("/api/commands").json()["commands"]}
    assert cmds["e_preset_p1"]["codes"]["main"] == "7A-E5"
    assert cmds["e_preset_p8"]["codes"]["main"] == "7A-EC"


def test_send_raw_and_broadlink():
    assert client.post("/api/send/raw", json={"code": "7A-1A"}).status_code == 200
    from app.ir import yamaha_to_broadlink

    good = yamaha_to_broadlink("7A-1A").hex()
    assert client.post("/api/send/broadlink", json={"hex": good}).status_code == 200
    assert client.post("/api/send/broadlink", json={"hex": "zz"}).status_code == 400
    assert client.post("/api/send/broadlink", json={"hex": "00112233445566"}).status_code == 400


def test_learn_needs_device():
    assert client.post("/api/learn", json={}).status_code == 409
