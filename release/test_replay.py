import json
import stat
import zipfile

import pytest

from release.build import ALLOWLIST, RELEASE, assets, build, replay_assets, verify_bundle


@pytest.mark.parametrize("extra", ["snapshot.csv", "issues/hidden.json", "../escaped.txt"])
def test_bundle_allowlist(tmp_path, extra):
    path = tmp_path / "whiteout.zip"
    build(path)
    verify_bundle(path)
    with zipfile.ZipFile(path, mode="a") as bundle:
        bundle.writestr(extra, b"unexpected")
    with pytest.raises(ValueError, match="ZIP allowlist mismatch") as error:
        verify_bundle(path)
    assert extra in str(error.value)


def test_bundle_missing_and_tampered_assets(tmp_path):
    payloads = assets()
    path = tmp_path / "whiteout.zip"
    with zipfile.ZipFile(path, "w") as bundle:
        for name, data in payloads.items():
            if name != "index.html":
                bundle.writestr(name, data)
    with pytest.raises(ValueError, match=r"missing \['index.html'\]"):
        verify_bundle(path)
    with zipfile.ZipFile(path, "a") as bundle:
        bundle.writestr("index.html", b"tampered")
    with pytest.raises(ValueError, match="Unexpected asset contents: index.html"):
        verify_bundle(path)


def test_bundle_duplicate_member(tmp_path):
    path = tmp_path / "whiteout.zip"
    build(path)
    with zipfile.ZipFile(path, mode="a") as bundle, pytest.warns(UserWarning, match="Duplicate name"):
        bundle.writestr("index.html", b"duplicate")
    with pytest.raises(ValueError, match="ZIP allowlist mismatch"):
        verify_bundle(path)


def test_bundle_rejects_symlink_member(tmp_path):
    path = tmp_path / "whiteout.zip"
    with zipfile.ZipFile(path, "w") as bundle:
        for name, data in assets().items():
            member = zipfile.ZipInfo(name)
            if name == "index.html":
                member.create_system = 3
                member.external_attr = (stat.S_IFLNK | 0o777) << 16
            bundle.writestr(member, data)
    with pytest.raises(ValueError, match="Non-regular ZIP member: index.html"):
        verify_bundle(path)


@pytest.mark.parametrize("metadata", ["prefix", "suffix", "archive-comment", "member-comment", "extra-field"])
def test_bundle_rejects_noncanonical_metadata(tmp_path, metadata):
    path = tmp_path / "whiteout.zip"
    build(path)
    if metadata == "prefix":
        path.write_bytes(b"sample prefix" + path.read_bytes())
    elif metadata == "suffix":
        with path.open("ab") as file:
            file.write(b"sample suffix")
    elif metadata == "archive-comment":
        with zipfile.ZipFile(path, "a") as bundle:
            bundle.comment = b"sample archive comment"
    else:
        changed = tmp_path / "whiteout-with-metadata.zip"
        with zipfile.ZipFile(path) as original, zipfile.ZipFile(changed, "w") as bundle:
            for member in original.infolist():
                data = original.read(member)
                if member.filename == "index.html":
                    if metadata == "member-comment":
                        member.comment = b"sample member comment"
                    else:
                        member.extra = bytes.fromhex("ff ff 01 00 00")
                bundle.writestr(member, data)
        path = changed
    with pytest.raises(ValueError, match="ZIP bytes differ from the canonical release"):
        verify_bundle(path)


def test_deterministic_replay_bundle(tmp_path):
    paths = [tmp_path / name for name in ("first.zip", "second.zip")]
    for path in paths:
        build(path)
    assert paths[0].read_bytes() == paths[1].read_bytes()
    with zipfile.ZipFile(paths[0]) as bundle:
        assert bundle.namelist() == sorted(ALLOWLIST)
        assert len(bundle.namelist()) == 35
        assert "licenses/React-MIT.txt" in bundle.namelist()
        assert bundle.testzip() is None
        manifest = json.loads(bundle.read("manifest.json"))
        assert len(manifest["issues"]) == 4
        assert "report" not in manifest and manifest["saved"] is True
        assert "model.js" not in bundle.namelist()
        assert "live/ledger.json" not in bundle.namelist()
        assert "live.js" in bundle.namelist()
        assert "licenses/Whiteout-MIT.txt" in bundle.namelist()
        page = bundle.read("index.html").decode("utf-8")
        assert "Anmol Singh, Shabeeh (Dominic), Shivam Agarwal" in page
        denied = json.loads(bundle.read("issues/2025120100.json"))
        assert denied["recorded"] == {"allowed": False}
        assert [point["metres"] for point in denied["history"]] == [None, 2100]
        assert set(denied) == {"issue", "recorded", "history"}


@pytest.mark.parametrize(
    "probability,alert,message",
    [
        (0.6003651210885771, 0, "Recorded alert disagrees with the frozen cutoff"),
        (0.339, 0, "Released forecast falls within the frozen probability band"),
        (0.359, 1, "Released forecast falls within the frozen probability band"),
    ],
)
def test_saved_forecast_respects_frozen_cutoff(probability, alert, message):
    model_policy = json.loads(assets()["model.json"])["policy"]
    scenes = json.loads((RELEASE / "scenes.json").read_bytes())
    scenes["hero"]["released"].update(probability=probability, alert=alert)
    with pytest.raises(ValueError, match=message + ": hero"):
        replay_assets(scenes, model_policy)
