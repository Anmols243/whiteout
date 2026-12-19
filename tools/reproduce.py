"""Recompute the published Whiteout scorecard with frozen models and Cedar."""

import argparse
import json
import math
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import HTTPRedirectHandler, Request, build_opener

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from whiteout import final, protocol, scorecard
from whiteout.export import json_bytes, sha256
from whiteout.features import HOUR, pair_exact
from whiteout.replay import reading, utc, verified


ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT_SHA256 = "64a9986c12664dd08f68ae7f4e4da00b000b342e6d5adefc677fa764920abd28"
REFERENCES_SHA256 = "fbe2e1f67bfd137d3bef2d6b6cd6f900ded072af5e6221d698de82bd5fa846bc"
GATE_SHA256 = "f9b400e9383ecf404b0bf1ae7aee35238b2a8285a5a7a6af02e5cb6043fbe74f"
LAST_TUNING_TARGET = datetime.fromisoformat("2025-01-31T23:00:00+00:00")
MAX_SNAPSHOT_BYTES = 5_000_000

CEDAR_RUNNER = """
const fs = require('node:fs');
const { load } = require('./live/frozen.cjs');
const { evaluate, identity } = load();
const contexts = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify({ identity, decisions: evaluate(contexts) }));
"""


class RejectRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch_snapshot():
    request = Request(final.QUERY, headers={"User-Agent": "Whiteout/1.0 (historical evaluation reproduction)"})
    with build_opener(RejectRedirects()).open(request, timeout=90) as response:
        data = response.read(MAX_SNAPSHOT_BYTES + 1)
    if len(data) > MAX_SNAPSHOT_BYTES:
        raise ValueError("IEM snapshot exceeds the 5 MB download limit")
    return data


def evaluate_snapshot(snapshot, expected_sha256):
    with snapshot.open("rb") as stream:
        actual_sha256 = sha256(stream.read(MAX_SNAPSHOT_BYTES + 1))
    if actual_sha256 != expected_sha256:
        raise ValueError(f"IEM snapshot SHA-256 differs (expected {expected_sha256}, got {actual_sha256})")
    observations, counts = final.parse(snapshot, expected_sha256, final.START, final.END)
    if not observations or min(observations) - 3 * HOUR - LAST_TUNING_TARGET < 24 * HOUR:
        raise ValueError("Missing holdout observations or invalid embargo")
    pairs = list(pair_exact(observations))
    if not pairs:
        raise ValueError("The holdout contains no exact two-hour pairs")

    verified(ROOT / "docs/planning/EVALUATION_GATE.md", GATE_SHA256, source=True)
    model = json.loads(verified(ROOT / "release/frozen/model.json", protocol.MODEL))
    refs = json.loads((ROOT / "reports/frozen-references.json").read_bytes())
    if sha256(json_bytes(refs)) != REFERENCES_SHA256:
        raise ValueError("Frozen comparison parameters differ")

    scores = final.predict(model, [row["features"] for row in pairs])
    contexts = []
    for row, score in zip(pairs, scores, strict=True):
        at = row["at"]
        times = [at - lag * HOUR for lag in range(8, -1, -1)]
        contexts.append(dict(issue=utc(at), features=row["features"], modelId=model["model_id"],
                             history=[reading(t, observations.get(t)) for t in times], score=score))
    process = subprocess.run(["node", "-e", CEDAR_RUNNER], cwd=ROOT, input=json_bytes(contexts),
                             capture_output=True, check=True, timeout=60)
    cedar = json.loads(process.stdout)
    rows = final.combine(pairs, scores, cedar["decisions"], protocol.comparisons(pairs, refs))
    final.reconcile(observations, rows)
    report = scorecard.score(rows)
    scorecard.recount(rows, report)
    return dict(report, observation_counts=counts, valid=len(observations),
                missing_target=len(observations) - len(rows), snapshot_sha256=actual_sha256,
                references_sha256=REFERENCES_SHA256, gate_sha256=GATE_SHA256,
                gate=model["policy"]["gate_outcome"], cutoff_permille=model["policy"]["cutoff_permille"],
                source=final.QUERY, frozen=cedar["identity"])


def verify_published_result(report):
    expected_counts = ("AMBIGUOUS", 349, 1487, 1456, 1424, 1333, 1304, 40, 45)
    displayed = report["displayed"]
    counts = (report["gate"], report["cutoff_permille"], report["observation_counts"]["raw"],
              report["valid"], report["eligible"], report["paired"]["n"], report["released"],
              displayed["fp"], report["methods"]["hard_persistence"]["fp"])
    skill = displayed["brier_skill"]
    interval = report["intervals"]["brier_skill"]["ci95"]
    if counts != expected_counts or skill is None or interval is None or not all(
        math.isclose(actual, expected, rel_tol=0, abs_tol=1e-12)
        for actual, expected in zip([skill, *interval],
                                    [0.3526002489171475, 0.18899456253983501, 0.46483960696568544], strict=True)
    ):
        raise ValueError("Recomputed results differ from the published scorecard")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", type=Path, help="Verify and reuse a locally downloaded IEM CSV")
    args = parser.parse_args()
    try:
        if args.snapshot is not None:
            report = evaluate_snapshot(args.snapshot, SNAPSHOT_SHA256)
        else:
            with TemporaryDirectory(prefix="whiteout-reproduction-") as folder:
                snapshot = Path(folder) / "vidp.csv"
                snapshot.write_bytes(fetch_snapshot())
                report = evaluate_snapshot(snapshot, SNAPSHOT_SHA256)
        verify_published_result(report)
    except subprocess.SubprocessError as error:
        parser.exit(1, f"Cedar verification failed ({type(error).__name__}). Run npm ci --prefix live first.\n")
    except (OSError, ValueError) as error:
        parser.exit(1, f"Reproduction stopped: {error}\n")
    print(json.dumps(report, indent=2, sort_keys=True, allow_nan=False))


if __name__ == "__main__":
    main()
