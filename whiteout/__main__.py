"""Local command-line entry point for Whiteout development audits."""

import argparse
import csv
import json
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile

from .audit import development_audit


def main():
    parser = argparse.ArgumentParser(prog="whiteout")
    subcommands = parser.add_subparsers(dest="command", required=True)
    audit = subcommands.add_parser("audit", help="verify the five development snapshots and aligned comparisons")
    audit.add_argument("--archive-dir", type=Path, default=Path("local/audit/remeasured"))
    audit.add_argument("--phase-one", type=Path, default=Path("local/evidence/phase-1.json"))
    audit.add_argument("--output", type=Path, default=Path("local/audit"))
    args = parser.parse_args()

    try:
        result = development_audit(args.archive_dir, args.phase_one)
        args.output.mkdir(parents=True, exist_ok=True)
        path = args.output / "development.json"
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=args.output, delete=False) as temp:
            temporary_path = Path(temp.name)
            try:
                json.dump(result, temp, indent=2, allow_nan=False)
                temp.write("\n")
            except (OSError, ValueError):
                temp.close()
                temporary_path.unlink()
                raise
        try:
            temporary_path.replace(path)
        finally:
            temporary_path.unlink(missing_ok=True)
    except (OSError, ValueError, KeyError, csv.Error) as exc:
        print(f"Audit stopped: {exc}", file=sys.stderr)
        return 1

    print("Development audit matches the accepted Phase 1 evidence.")
    for fold in result["folds"]:
        candidate = fold["metrics"]["candidate"]
        print(f"{fold['score']}–{fold['score'] + 1}: {len(fold['ledger']):,} exact pairs, "
              f"{candidate['scored']:,} candidate scores, "
              f"{candidate['fp']} vs {candidate['persistence_fp']} false-alert hours")
    print(f"Private evidence: {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
