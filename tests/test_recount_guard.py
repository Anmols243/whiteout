"""Exercise the recount command with disposable inputs and a fake reporter."""
import json
from subprocess import CompletedProcess

import pytest

from tools import recount
from whiteout import final, protocol
from whiteout.export import sha256


@pytest.fixture
def saved(tmp_path, monkeypatch):
    original = tmp_path / "final"
    frozen = tmp_path / "frozen"
    frozen.mkdir()
    (original / "replay").mkdir(parents=True)
    monkeypatch.setattr(final, "FINAL", original)
    monkeypatch.setattr(protocol, "FROZEN", frozen)
    inputs = {}
    for key in ("model", "freeze"):
        data = key.encode()
        (frozen / f"{key}.json").write_bytes(data)
        inputs[key] = sha256(data)
    record = json.dumps(inputs).encode()
    (original / "protocol.json").write_bytes(record)
    (original / "protocol.sha256").write_text(sha256(record), encoding="ascii")
    for name in ("ledger.json", "ledger.sha256", "run.lock", "scorecard.json", "snapshot.csv"):
        (original / name).write_bytes(name.encode())
    (original / "replay/manifest.json").write_bytes(b"saved")
    return original


def test_failed_report_discards_partial_writes(saved, monkeypatch):
    def fail():
        scratch = final.FINAL
        (scratch / "replay").mkdir(exist_ok=True)
        (scratch / "replay/manifest.json").write_bytes(b"partial")
        (scratch / "scorecard.json").write_bytes(b"changed")
        raise ValueError("policy mismatch")

    monkeypatch.setattr(final, "report", fail)
    with pytest.raises(ValueError, match="policy mismatch"):
        recount.main()
    assert final.FINAL == saved
    assert (saved / "replay/manifest.json").read_bytes() == b"saved"
    assert (saved / "scorecard.json").read_bytes() == b"scorecard.json"


def test_checkout_endings_only(tmp_path, monkeypatch):
    name = "whiteout/example.py"
    source = tmp_path / name
    source.parent.mkdir()
    source.write_bytes(b"first\r\nsecond\r\n")
    frozen = b"first\nsecond\n"
    files = {name: sha256(frozen)}
    monkeypatch.setattr(protocol, "ROOT", tmp_path)
    monkeypatch.setattr(
        recount, "run", lambda *args, **kwargs: CompletedProcess(args, 0, stdout=b"first\nsecond\n")
    )
    recount.check_sources({"commit": "sealed", "files": files}, files)
    source.write_bytes(b"first\r\nchanged\r\n")
    with pytest.raises(ValueError, match="Frozen source content differs"):
        recount.check_sources({"commit": "sealed", "files": files}, files)


def test_unrelated_frozen_digest_rejected(tmp_path, monkeypatch):
    name = "whiteout/final.py"
    source = tmp_path / name
    source.parent.mkdir()
    source.write_bytes(b"first\r\nsecond\r\n")
    files = {name: sha256(b"unrelated")}
    monkeypatch.setattr(protocol, "ROOT", tmp_path)
    monkeypatch.setattr(
        recount, "run", lambda *args, **kwargs: CompletedProcess(args, 0, stdout=b"first\nsecond\n")
    )
    with pytest.raises(ValueError, match="Original mixed line endings unavailable"):
        recount.check_sources({"commit": "sealed", "files": files}, files)
    with pytest.raises(ValueError, match="Original mixed line endings unavailable"):
        recount.check_sources({"commit": "sealed", "files": files}, files, allow_mixed=True)


def test_mixed_checkout_requires_known_protocol(saved):
    with pytest.raises(ValueError, match="specific to the 2025–26 protocol"):
        recount.main(allow_mixed=True)


def test_binary_hash_never_uses_checkout_fallback(tmp_path, monkeypatch):
    name = "local/cedar.wasm"
    source = tmp_path / name
    source.parent.mkdir()
    source.write_bytes(b"changed")
    files = {name: sha256(b"frozen")}
    monkeypatch.setattr(protocol, "ROOT", tmp_path)
    monkeypatch.setattr(recount, "run", lambda *args, **kwargs: pytest.fail("Unexpected Git fallback"))
    with pytest.raises(ValueError, match="Frozen source hash differs"):
        recount.check_sources({"commit": "sealed", "files": files}, files)


@pytest.mark.parametrize("name", ["protocol", "freeze", "model"])
def test_hash_mismatch_stops_before_reporting(saved, monkeypatch, name):
    root = saved if name == "protocol" else protocol.FROZEN
    (root / f"{name}.json").write_bytes(b"{}")
    monkeypatch.setattr(final, "report", lambda: pytest.fail("report ran"))
    with pytest.raises(ValueError, match=name):
        recount.main()


@pytest.mark.parametrize("change", ["content", "path", "extra", "missing", None])
def test_only_matching_replay_passes(saved, monkeypatch, change):
    (saved / "unrelated").touch()
    staged = []

    def report():
        root = final.FINAL
        staged.append(root)
        assert not (root / "unrelated").exists()
        for name in ("ledger.json", "ledger.sha256", "protocol.json", "run.lock",
                     "scorecard.json", "snapshot.csv"):
            assert (root / name).read_bytes() == (saved / name).read_bytes()
        replay = root / "replay"
        replay.mkdir()
        if change != "missing":
            name = "other.json" if change == "path" else "manifest.json"
            (replay / name).write_bytes(b"changed" if change == "content" else b"saved")
        if change == "extra":
            (replay / "issues").mkdir()
            (replay / "issues/extra.json").touch()

    monkeypatch.setattr(final, "report", report)
    if change:
        with pytest.raises(ValueError, match="replay"):
            recount.main()
    else:
        recount.main()
    assert final.FINAL == saved
    assert not staged[0].exists()
    assert (saved / "replay/manifest.json").read_bytes() == b"saved"
