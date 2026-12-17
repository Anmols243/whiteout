"""One sealed winter. Acquisition and scoring require a validated, committed protocol."""
import csv
import json
from collections import Counter, defaultdict
from datetime import datetime, timezone
import numpy as np

from .archive import _observed_fields
from .evaluate import RANGE_FEATURES, actions, permille
from .export import json_bytes, sha256
from .features import HOUR
from .replay import ROOT, utc

FINAL = ROOT / "local/final"
START = datetime(2025, 12, 1, tzinfo=timezone.utc)
END = datetime(2026, 2, 1, tzinfo=timezone.utc)
HERO = datetime(2025, 12, 28, 18, tzinfo=timezone.utc)
QUERY = ("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station=VIDP&data=metar"
         "&year1=2025&month1=12&day1=1&year2=2026&month2=2&day2=1&tz=Etc%2FUTC&format=onlycomma"
         "&latlon=no&elev=no&missing=M&trace=T&direct=no&report_type=3")


def store(path, data):
    with path.open("xb") as stream:
        stream.write(json_bytes(data))


def claim(directory, protocol):
    # Exclusive create is the point of no return. Never remove on error.
    store(directory / "run.lock", dict(protocol=protocol, started=utc(datetime.now(timezone.utc))))


def parse(path, expected, start, end):
    """Apply the audited parser to an explicitly hash-bound interval."""
    if sha256(path.read_bytes()) != expected:
        raise ValueError("Snapshot digest mismatch")
    hours = defaultdict(dict)
    counts = Counter()
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source, strict=True)
        if reader.fieldnames != ["station", "valid", "metar"]:
            raise ValueError("Invalid IEM header")
        for row in reader:
            counts["raw"] += 1
            if None in row or row["station"] != "VIDP" or not row["valid"] or not row["metar"]:
                counts["invalid_row"] += 1
                continue
            try:
                at = datetime.strptime(row["valid"], "%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc)
            except ValueError:
                counts["invalid_time"] += 1
                continue
            if not start <= at < end:
                counts["out_of_range"] += 1
                continue
            if at.minute:
                counts["off_hour"] += 1
                continue
            raw = row["metar"].strip(" =")
            item = _observed_fields(raw, at)
            if item is None:
                counts["unsupported_report"] += 1
                continue
            if item.corrected:
                counts["corrections_as_issued_unverified"] += 1
            if raw in hours[at]:
                counts["identical_duplicates"] += 1
            hours[at][raw] = item
    if sha256(path.read_bytes()) != expected:
        raise ValueError("Snapshot changed during parsing")
    counts["conflicting_hours"] = sum(len(group) > 1 for group in hours.values())
    counts["conflicting_reports"] = sum(len(group) for group in hours.values() if len(group) > 1)
    return {at: next(iter(g.values())) for at, g in sorted(hours.items()) if len(g) == 1}, counts


def predict(model, vectors):
    """Apply the frozen affine transform, logistic weights, sigmoid and evidence rules."""
    transform, logistic, sigmoid = (model[k] for k in ("transform", "logistic", "sigmoid"))
    raw = np.array([x if x is not None else [np.nan]*9 for x in vectors], float)
    present = np.isfinite(raw[:, 0])
    filled = np.where(np.isnan(raw), transform["medians"], raw)
    scaled = (filled - transform["mean"]) / transform["scale"]
    logits = scaled @ logistic["coefficients"] + logistic["intercept"]
    p = 1 / (1 + np.exp(sigmoid["a"] * logits + sigmoid["b"]))
    if not np.isfinite(p).all():
        raise ValueError("Invalid frozen probabilities")
    p[~present] = np.nan
    numeric = filled[:, RANGE_FEATURES]
    inside = present & ((numeric >= transform["lower"]) & (numeric <= transform["upper"])).all(axis=1)
    policy = model["policy"]
    q = permille(p)
    issued = actions(q, inside, np.array(policy["tuning_bin_support"]), policy["cutoff_permille"])
    return [dict(probability=float(p[i]) if present[i] else None,
                 permille=int(q[i]) if present[i] else None, alert=int(issued[i])) for i in range(len(raw))]


def combine(rows, scores, decisions, comparisons):
    ledger = []
    for i, (row, score, decision) in enumerate(zip(rows, scores, decisions, strict=True)):
        issued = score["alert"]
        if (decision["diagnostics"] or not decision["EvaluateModel"] or
                decision["ShowForecast"] != (issued != -1) or
                decision["permitted"] != (decision["ReleaseModel"] and decision["ShowForecast"])):
            raise ValueError(f"Cedar integrity or research parity failure at {row['at']}")
        forecasts = {name: series[i] for name, series in comparisons.items()}
        forecasts["candidate"] = [score["probability"], issued]
        ledger.append(dict(issue=utc(row["at"]), current=row["current"], label=row["label"],
                           onset=row["onset_eligible"], forecasts=forecasts, score=score,
                           cedar=decision, displayed=issued if decision["permitted"] else -1))
    return ledger


def run(observations, model, refs, *, development=False):
    from .export import _browser_scores
    from .features import pair_exact
    from .gate import authorize
    from .protocol import comparisons
    from .replay import reading

    rows = list(pair_exact(observations))
    scores = predict(model, [r["features"] for r in rows])
    if development:
        js = _browser_scores(model, rows)["scores"]
        for a, b in zip(scores, js, strict=True):
            if (a["permille"] != b["permille"] or a["alert"] != b["alert"] or
                    abs((a["probability"] or 0) - (b["probability"] or 0)) > 1e-6):
                raise ValueError("Browser inference mismatch")
    contexts = []
    for row, score in zip(rows, scores, strict=True):
        at = row["at"]
        history = [reading(t, observations.get(t)) for t in (at-i*HOUR for i in range(8, -1, -1))]
        contexts.append(dict(issue=utc(at), features=row["features"], history=history,
                             modelId=model["model_id"], score=score))
    decisions = authorize(contexts, verified=True)
    return combine(rows, scores, decisions, comparisons(rows, refs))


def check_protocol():
    from .protocol import ANCHOR, FROZEN, MODEL, source_lock, verify_files
    from .replay import verified
    if (FINAL / "run.lock").exists() or (FINAL / "ledger.json").exists():
        raise FileExistsError("Final run already claimed. Use the saved ledger.")
    digest = (FINAL / "protocol.sha256").read_text(encoding="ascii").strip()
    protocol = json.loads(verified(FINAL / "protocol.json", digest))
    if (protocol["sources"] != source_lock() or protocol["query"] != QUERY
            or protocol["model"] != MODEL or protocol["freeze"] != ANCHOR
            or not protocol["parity"] or protocol["gate"] != "AMBIGUOUS"):
        raise ValueError("Validation changed")
    verify_files(protocol["sources"]["files"])
    verified(FROZEN / "freeze.json", ANCHOR)
    model = json.loads(verified(FROZEN / "model.json", MODEL))
    return protocol, digest, model


def acquire():
    from urllib.request import urlopen
    protocol, digest, _ = check_protocol()
    with urlopen(protocol["query"], timeout=90) as response:
        if response.geturl() != QUERY:
            raise ValueError("Unexpected source")
        data = response.read(5_000_000)
    if len(data) >= 5_000_000 or not data.lstrip(b"\xef\xbb\xbf").startswith(b"station,valid,metar"):
        raise ValueError("Invalid response")
    with (FINAL / "snapshot.csv").open("xb") as stream:
        stream.write(data)
    store(FINAL / "snapshot.json", dict(protocol=digest, sha256=sha256(data), acquired=utc(datetime.now(timezone.utc))))


def evaluate():
    protocol, digest, model = check_protocol()
    snapshot = json.loads((FINAL / "snapshot.json").read_bytes())
    if snapshot["protocol"] != digest:
        raise ValueError("Snapshot is not bound to this validation")
    claim(FINAL, digest)
    observed, counts = parse(FINAL / "snapshot.csv", snapshot["sha256"], START, END)
    if not observed or (min(observed) - 3*HOUR - datetime.fromisoformat(protocol["last_tuning_target"])) < 24*HOUR:
        raise ValueError("Missing final winter or invalid embargo")
    ledger = run(observed, model, protocol["references"])
    path = FINAL / "ledger.json"
    store(path, dict(protocol=digest, snapshot=snapshot, counts=counts, eligible=ledger))
    with (FINAL / "ledger.sha256").open("x", encoding="ascii") as stream:
        stream.write(sha256(path.read_bytes()))
    print(f"Locked {len(ledger)} exact pairs. All further work reads the ledger only.")



def reconcile(observed, rows):
    """Verify saved timestamps, labels and policy decisions without invoking inference."""
    eligible = sorted(at for at in observed if at + 2*HOUR in observed)
    for at, row in zip(eligible, rows, strict=True):
        current = observed[at].visibility
        onset = at + HOUR in observed and observed[at + HOUR].visibility >= 500
        score, auth = row["score"], row["cedar"]
        if (row["issue"] != utc(at) or current != row["current"] or row["onset"] != onset or
                row["label"] != (observed[at + 2*HOUR].visibility < 500) or
                row["forecasts"]["candidate"] != [score["probability"], score["alert"]] or
                auth["diagnostics"] or not auth["EvaluateModel"] or
                auth["ShowForecast"] != (score["alert"] >= 0) or
                auth["permitted"] != (auth["ReleaseModel"] and auth["ShowForecast"]) or
                row["displayed"] != (score["alert"] if auth["permitted"] else -1)):
            raise ValueError(f"Ledger mismatch at {at}")


def report():
    from .protocol import preview, verify_files
    from .replay import verified
    from .scorecard import score, recount

    digest = (FINAL / "ledger.sha256").read_text(encoding="ascii").strip()
    ledger = json.loads(verified(FINAL / "ledger.json", digest))
    protocol = json.loads(verified(FINAL / "protocol.json", ledger["protocol"]))
    lock = json.loads((FINAL / "run.lock").read_bytes())
    if lock["protocol"] != ledger["protocol"] or ledger["snapshot"]["protocol"] != ledger["protocol"]:
        raise ValueError("Mismatched protocol")
    verify_files(protocol["sources"]["files"])
    observed, counts = parse(FINAL / "snapshot.csv", ledger["snapshot"]["sha256"], START, END)
    if counts != ledger["counts"]:
        raise ValueError("Snapshot exclusions changed")
    rows = ledger["eligible"]
    reconcile(observed, rows)
    result = score(rows)
    recount(rows, result)
    result.update(ledger=digest, protocol=ledger["protocol"], source=ledger["snapshot"],
                  observation_counts=counts, valid=len(observed), missing_target=len(observed)-len(rows),
                  hero_metres=[observed[HERO + h*HOUR].visibility if HERO + h*HOUR in observed else None
                               for h in range(3)])
    if preview(FINAL / "replay", observed, rows, START, END, HERO, saved=True, report=result) != protocol["policy"]:
        raise ValueError("Cedar policy differs from the frozen run")
    path = FINAL / "scorecard.json"
    if path.exists():
        verified(path, sha256(json_bytes(result)))
    else:
        store(path, result)
    print("Independent recount matched. Private scorecard", path)
    print("Persistence", result["methods"]["hard_persistence"])
    print("Displayed", result["displayed"])
    print("Night readings", result["hero_metres"])
