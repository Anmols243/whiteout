import json
import stat
import zipfile

import pytest

from release.build import ALLOWLIST, assets, build, verify_bundle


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


def test_deterministic_replay_bundle(tmp_path):
    paths = [tmp_path / name for name in ("first.zip", "second.zip")]
    for path in paths:
        build(path)
    assert paths[0].read_bytes() == paths[1].read_bytes()
    with zipfile.ZipFile(paths[0]) as bundle:
        assert bundle.namelist() == sorted(ALLOWLIST)
        assert len(bundle.namelist()) == 23
        assert bundle.testzip() is None
        manifest = json.loads(bundle.read("manifest.json"))
        assert len(manifest["issues"]) == 4
        assert "report" not in manifest and manifest["saved"] is True
        assert "model.js" not in bundle.namelist()
        denied = json.loads(bundle.read("issues/2025120100.json"))
        assert denied["recorded"] == {"allowed": False}
        assert [point["metres"] for point in denied["history"]] == [None, 2100]
        assert set(denied) == {"issue", "recorded", "history"}
