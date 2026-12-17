"""Check the saved final replay without writing to the original run directory."""
import argparse
import json
import sys
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from shutil import copyfile
from subprocess import run
from tempfile import TemporaryDirectory
from unittest.mock import patch

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from whiteout import final, protocol
from whiteout.export import sha256
from whiteout.replay import verified

SEALED_PROTOCOL = "8caa6c8b45c3bc9a24bb33e5e282d2c72ced882ae4c4f1f8c215b018d1f17f8e"
SEALED_COMMIT = "87d908385ff1546ba64379f14970a03fe2d73586"
MIXED_CHECKOUT_FILES = {
    "tests/test_evaluation.py", "whiteout/final.py", "whiteout/protocol.py",
}


def replay_hashes(root):
    return {path.relative_to(root).as_posix(): sha256(path.read_bytes())
            for path in root.rglob("*") if path.is_file()}


def check_sources(sources, files, *, allow_mixed=False):
    """Verify raw bytes or a reproducible line-ending conversion."""
    if files != sources["files"]:
        raise ValueError("Source list differs from the sealed protocol")
    mixed = []
    for name, expected in files.items():
        data = (protocol.ROOT / name).read_bytes()
        if sha256(data) == expected:
            continue
        if not name.startswith(("whiteout/", "web/", "policy/", "tests/")):
            raise ValueError(f"Frozen source hash differs for {name}")
        blob = run(
            ["git", "--no-replace-objects", "cat-file", "blob", f"{sources['commit']}:{name}"],
            cwd=protocol.ROOT, capture_output=True, check=True,
        ).stdout
        text = blob.replace(b"\r\n", b"\n")
        if data.replace(b"\r\n", b"\n") != text:
            raise ValueError(f"Frozen source content differs for {name}")
        if expected not in (sha256(blob), sha256(text), sha256(text.replace(b"\n", b"\r\n"))):
            if not (allow_mixed and name in MIXED_CHECKOUT_FILES and sources["commit"] == SEALED_COMMIT):
                raise ValueError(f"Original mixed line endings unavailable for {name}")
            mixed.append(name)
    return mixed


def main(*, allow_mixed=False):
    original = final.FINAL
    digest = (original / "protocol.sha256").read_text(encoding="ascii").strip()
    record = verified(original / "protocol.json", digest)
    if allow_mixed and digest != SEALED_PROTOCOL:
        raise ValueError("Mixed checkout verification is specific to the 2025–26 protocol")
    sealed = json.loads(record)
    for key in ("model", "freeze"):
        verified(protocol.FROZEN / f"{key}.json", sealed[key])

    with TemporaryDirectory(prefix="whiteout-") as directory:
        scratch = Path(directory)
        (scratch / "protocol.json").write_bytes(record)
        for name in ("ledger.json", "ledger.sha256", "run.lock",
                     "snapshot.csv", "scorecard.json"):
            copyfile(original / name, scratch / name)
        mixed = []

        def verify_sources(files):
            mixed.extend(check_sources(sealed["sources"], files, allow_mixed=allow_mixed))

        try:
            final.FINAL = scratch
            # The reporter prints a success message before replay comparison.
            with redirect_stdout(StringIO()), patch.object(protocol, "verify_files", verify_sources):
                final.report()
        finally:
            final.FINAL = original
        staged = replay_hashes(scratch / "replay")
        if not staged or staged != replay_hashes(original / "replay"):
            raise ValueError("Saved replay differs from the recount")
    print(f"Scorecard and {len(staged)} replay files matched.")
    for name in mixed:
        print(f"Sealed Git content matched, original mixed line endings unavailable: {name}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify-mixed-checkout", action="store_true",
                        help="Use sealed Git content for the recorded mixed-ending files")
    args = parser.parse_args()
    main(allow_mixed=args.verify_mixed_checkout)
