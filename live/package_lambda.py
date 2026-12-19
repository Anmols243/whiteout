"""Stage the Lambda code for `sam deploy` and smoke-test the staged copy.

Usage: uv run --python 3.12 python live/package_lambda.py
Writes dist/lambda/ (gitignored). Every frozen file is copied unchanged and its digest is
re-checked by loading the staged copy with Node before the folder is accepted.
"""

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist/lambda"
CEDAR = Path("live/node_modules/@cedar-policy/cedar-wasm")
FILES = [
    "LICENSE",
    "live/lambda.js", "live/handler.cjs", "live/core.cjs", "live/metar.cjs", "live/frozen.cjs",
    "live/store.cjs", "live/package.json",
    "web/model.js", "web/cedar.js",
    "release/frozen/model.json", "release/frozen/policy.json",
    "release/vendor/Apache-2.0.txt", "release/vendor/CEDAR-NOTICE.txt", "release/vendor/NOTICE.txt",
    *(str(CEDAR / name) for name in ("package.json", "nodejs/cedar_wasm.js", "nodejs/cedar_wasm_bg.wasm",
                                     "nodejs/package.json")),
]


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    for name in FILES:
        source = ROOT / name
        if not source.is_file():
            sys.exit(f"Missing {name}. Run `npm ci` in live/ first.")
        target = OUT / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
    check = ("const f=require('./live/frozen.cjs').load(process.cwd());"
             "console.log(JSON.stringify(f.identity))")
    result = subprocess.run(["node", "-e", check], cwd=OUT, capture_output=True, text=True, timeout=60)
    if result.returncode:
        sys.exit("Staged Lambda failed its frozen asset check:\n" + result.stderr)
    print(f"Staged {len(FILES)} files in {OUT.relative_to(ROOT).as_posix()}")
    print(result.stdout.strip())


if __name__ == "__main__":
    main()
