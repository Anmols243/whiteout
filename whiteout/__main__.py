"""Local command-line entry point for Whiteout development audits."""

import argparse
import csv
import json
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile
from subprocess import SubprocessError

from .audit import development_audit
from .train import freeze_candidate


def main():
    parser = argparse.ArgumentParser(prog="whiteout")
    subcommands = parser.add_subparsers(dest="command", required=True)
    for name in ("validate", "acquire", "evaluate", "recount"):
        subcommands.add_parser(name)
    audit = subcommands.add_parser("audit", help="verify the five development snapshots and aligned comparisons")
    audit.add_argument("--archive-dir", type=Path, default=Path("local/audit/remeasured"))
    audit.add_argument("--phase-one", type=Path, default=Path("local/evidence/phase-1.json"))
    audit.add_argument("--output", type=Path, default=Path("local/audit"))
    train = subcommands.add_parser("train", help="freeze the verified development-only browser candidate")
    train.add_argument("--archive-dir", type=Path, default=Path("local/audit/remeasured"))
    train.add_argument("--phase-one", type=Path, default=Path("local/evidence/phase-1.json"))
    train.add_argument("--audit-record", type=Path, default=Path("local/audit/development.json"))
    train.add_argument("--output", type=Path, default=Path("local/models/whiteout-v1"))
    args = parser.parse_args()
    if args.command in ("validate", "acquire", "evaluate", "recount"):
        from . import final, protocol
        commands = {"validate": protocol.validate, "acquire": final.acquire,
                    "evaluate": final.evaluate, "recount": final.report}
        commands[args.command]()
        return 0

    if args.command == "train":
        try:
            record = freeze_candidate(args.archive_dir, args.phase_one, args.audit_record, args.output)
        except (OSError, ValueError, KeyError, csv.Error, SubprocessError) as exc:
            print(f"Freeze stopped: {exc}", file=sys.stderr)
            return 1
        parity = record["browser_parity"]
        print(f"Frozen model {record['model_id']}")
        print(f"Browser matched {parity['cases']:,} rows, max error {parity['max_error']:.3g}")
        print(f"Freeze record: {args.output / 'freeze.json'}")
        return 0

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
