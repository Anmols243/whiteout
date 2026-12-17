"""Prepare development-only baselines, evidence and the single-use protocol."""
import json
import subprocess
import numpy as np

from .archive import DEVELOPMENT_YEARS, read_winter, winter_range
from .audit import GATE_COMMIT
from .evaluate import actions, choose_cutoff, fit_logistic, permille, target
from .export import json_bytes, sha256
from .features import pair_exact
from .replay import ROOT, verified

FROZEN = ROOT / "local/models/whiteout-v1"
ANCHOR = "90b90f58f29a63848f5854367df0243ee2f2fdfc476e1e5175ab04c114c06040"
MODEL = "05e337902a680631569562de59e910dc78021b1041ad3eb50a547c5a10c27b59"
INDEX = {"calibrated_persistence": ("persistence",), "hour_climatology": ("hour",),
         "persistence_plus_hour": ("persistence", "hour")}


def verify_files(files):
    for path, expected in files.items():
        verified(ROOT / path, expected)


def development():
    from .final import parse
    record = json.loads(verified(FROZEN / "freeze.json", ANCHOR))
    model = json.loads(verified(FROZEN / "model.json", MODEL))
    if record["gate_commit"] != GATE_COMMIT or model["model_id"] != record["model_id"]:
        raise ValueError("Invalid frozen identity")
    for path, digest in record["source_sha256"].items():
        verified(ROOT / path, digest, source=True)
    verified(ROOT / "docs/planning/EVALUATION_GATE.md", record["gate_sha256"], source=True)
    winters = {}
    for year in DEVELOPMENT_YEARS:
        path = ROOT / f"local/audit/remeasured/vidp-{year}.csv"
        digest = record["snapshot_sha256"][str(year)]
        parsed = parse(path, digest, *winter_range(year))
        if parsed != read_winter(path, year):
            raise ValueError("Reader differs from audited parser")
        winters[year] = list(pair_exact(parsed[0]))
    return model, winters


def key(name, row):
    return "/".join(str(int(row[k])) for k in INDEX[name])


def reference_scores(name, rows, params):
    if name in INDEX:
        return (np.array([params["rates"].get(key(name, row), .5) for row in rows]),
                np.ones(len(rows), dtype=bool))
    x = np.array([row["current"] for row in rows])
    z = (x - params["mean"]) / params["scale"]
    logits = z * params["coef"] + params["intercept"]
    return (1 / (1 + np.exp(params["a"] * logits + params["b"])),
            (x >= params["lower"]) & (x <= params["upper"]))


def freeze_references(winters):
    fit = sum((winters[y] for y in (2020, 2021, 2022)), [])
    cal, tune = winters[2023], winters[2024]
    budget = sum(row["persistence"] and not row["label"] for row in tune)
    refs = {}
    for name in INDEX:
        counts = {}
        for row in cal:
            pair = counts.setdefault(key(name, row), [1, 2])
            pair[0] += int(row["label"])
            pair[1] += 1
        refs[name] = {"rates": {k: a/b for k, (a, b) in counts.items()}}
    plain = fit_logistic(fit, cal, plain=True)
    sigmoid = plain.calibrator.calibrated_classifiers_[0].calibrators[0]
    refs["plain_logistic"] = dict(
        mean=float(plain.scaler.mean_[0]), scale=float(plain.scaler.scale_[0]),
        coef=float(plain.estimator.coef_[0, 0]), intercept=float(plain.estimator.intercept_[0]),
        a=float(sigmoid.a_), b=float(sigmoid.b_), lower=float(plain.lower[0]), upper=float(plain.upper[0]))
    for name, params in refs.items():
        p, inside = reference_scores(name, tune, params)
        if name == "plain_logistic" and not np.allclose(plain.predict(tune)[0], p, rtol=0, atol=1e-12):
            raise ValueError("Baseline export mismatch")
        cutoff, support = choose_cutoff(p, target(tune), inside, budget)
        params.update(cutoff=cutoff, support=support.tolist())
    return refs


def comparisons(rows, refs):
    result = {}
    for name, params in refs.items():
        p, valid = reference_scores(name, rows, params)
        issued = actions(permille(p), valid, np.array(params["support"]), params["cutoff"])
        result[name] = [[float(v), int(a)] for v, a in zip(p, issued, strict=True)]
    return result


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def source_lock():
    if git("status", "--porcelain"):
        raise ValueError("Commit reviewed sources before validation")
    files = git("ls-files", "whiteout", "web", "policy", "uv.lock", "tests").splitlines()
    runtime = ROOT / "local/cedar/node_modules/@cedar-policy/cedar-wasm"
    files += [p.relative_to(ROOT).as_posix() for p in runtime.rglob("*") if p.is_file()]
    return dict(commit=git("rev-parse", "HEAD"), files={p: sha256((ROOT / p).read_bytes()) for p in files})


def preview(output, observations, rows, start, end, hero, *, saved, report=None):
    """Build a private static replay. Final issues consume immutable scores only."""
    import shutil
    from .features import HOUR
    from .gate import package
    from .replay import selections, utc, write_issue
    from datetime import datetime

    output.mkdir(parents=True, exist_ok=True)
    for name in ("view.js", "style.css", "replay.js"):
        shutil.copyfile(ROOT / "web" / name, output / name)
    page = (ROOT / "web/index.html").read_text(encoding="utf-8")
    if saved:
        page = page.replace('<script defer src="model.js"></script>', '')
        (output / "model.js").unlink(missing_ok=True)
    else:
        shutil.copyfile(ROOT / "web/model.js", output / "model.js")
    (output / "index.html").write_text(page, encoding="utf-8")
    shutil.copyfile(FROZEN / "model.json", output / "model.json")
    for subdir in ("truth", "issues"):
        (output / subdir).mkdir(exist_ok=True)
    inputs = [dict(at=datetime.fromisoformat(r["issue"]), label=r["label"]) for r in rows]
    manifest = selections(inputs, [r["score"] for r in rows], hero)
    manifest.update(package(output, verified=True))
    fields = ("eligible", "released", "displayed", "methods", "intervals", "bins")
    aggregate = {field: report[field] for field in fields} if report else None
    manifest.update(saved=saved, issues=[], report=aggregate,
                    example=next((r["issue"] for r in rows if r["displayed"] >= 0), None))
    by_time = {r["issue"]: r for r in rows}
    at = start
    while at < end:
        slot = write_issue(output, observations, at)
        filename = at.strftime("%Y%m%d%H.json")
        if saved:
            path = output / "issues" / filename
            data = json.loads(path.read_bytes())
            row = by_time.get(utc(at))
            data["recorded"] = None if row is None else dict(score=row["score"], allowed=row["displayed"] >= 0)
            path.write_bytes(json_bytes(data))
            slot["digest"] = sha256(path.read_bytes())
        slot["truthHash"] = sha256((output / "truth" / filename).read_bytes())
        manifest["issues"].append(slot)
        at += HOUR
    (output / "manifest.json").write_bytes(json_bytes(manifest))
    return manifest["policyHash"]


def rehearse():
    from datetime import datetime, timezone
    from .final import run
    from .scorecard import recount, score

    model, winters = development()
    refs = freeze_references(winters)
    obs, _ = read_winter(ROOT / "local/audit/remeasured/vidp-2024.csv", 2024)
    rows = run(obs, model, refs, development=True)
    report = score(rows)
    recount(rows, report)
    if (report["eligible"], report["displayed"]["fp"], report["displayed"]["scored"]) != (1456, 40, 1409):
        raise ValueError("Frozen tuning receipt mismatch")
    start, end = winter_range(2024)
    hero = datetime(2024, 12, 28, 18, tzinfo=timezone.utc)
    policy = preview(ROOT / "local/validated", obs, rows, start, end, hero, saved=False)
    preview(ROOT / "local/rehearsal", obs, rows, start, end, hero, saved=True, report=report)
    return dict(references=refs, policy=policy, last_tuning_target=winters[2024][-1]["target_at"].isoformat())



def validate():
    from .final import FINAL, QUERY, store
    from datetime import datetime, timezone
    import sys
    import playwright.sync_api  # Require browser parity tests, never silently skip.

    if (FINAL / "protocol.json").exists() or (FINAL / "run.lock").exists():
        raise FileExistsError("The protocol is already sealed")
    sources = source_lock()
    result = rehearse()
    subprocess.run([sys.executable, "-m", "pytest", "-q", "-x", "tests/test_policy.py",
                    "tests/test_evaluation.py", "tests/browser_cedar.py"], check=True, cwd=ROOT)
    if sources != source_lock():
        raise ValueError("Run inputs changed during validation")
    FINAL.mkdir(parents=True, exist_ok=True)
    protocol = dict(**result, sources=sources, gate="AMBIGUOUS", freeze=ANCHOR, model=MODEL,
                    query=QUERY, parity=True, validated=datetime.now(timezone.utc).isoformat())
    store(FINAL / "protocol.json", protocol)
    digest = sha256(json_bytes(protocol))
    with (FINAL / "protocol.sha256").open("x", encoding="ascii") as out:
        out.write(digest)
    print("Validated and sealed protocol", digest)
