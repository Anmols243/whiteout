"""Check the saved final replay without writing to the original run directory."""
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


def replay_hashes(root):
    return {path.relative_to(root).as_posix(): sha256(path.read_bytes())
            for path in root.rglob("*") if path.is_file()}


def check_sources(sources, files):
    """Accept exact bytes or a CRLF-only checkout of the sealed Git blob."""
    if files != sources["files"]:
        raise ValueError("Source list differs from the sealed protocol")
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
        if data.replace(b"\r\n", b"\n") != blob.replace(b"\r\n", b"\n"):
            raise ValueError(f"Frozen source content differs for {name}")


def main():
    original = final.FINAL
    digest = (original / "protocol.sha256").read_text(encoding="ascii").strip()
    record = verified(original / "protocol.json", digest)
    sealed = json.loads(record)
    for key in ("model", "freeze"):
        verified(protocol.FROZEN / f"{key}.json", sealed[key])

    with TemporaryDirectory(prefix="whiteout-") as directory:
        scratch = Path(directory)
        (scratch / "protocol.json").write_bytes(record)
        for name in ("ledger.json", "ledger.sha256", "run.lock",
                     "snapshot.csv", "scorecard.json"):
            copyfile(original / name, scratch / name)
        try:
            final.FINAL = scratch
            # The reporter prints a success message before replay comparison.
            with redirect_stdout(StringIO()), patch.object(
                protocol, "verify_files", lambda files: check_sources(sealed["sources"], files)
            ):
                final.report()
        finally:
            final.FINAL = original
        staged = replay_hashes(scratch / "replay")
        if not staged or staged != replay_hashes(original / "replay"):
            raise ValueError("Saved replay differs from the recount")
    print(f"Scorecard and {len(staged)} replay files matched.")


if __name__ == "__main__":
    main()
