"""Assemble or verify a deterministic, offline public replay ZIP."""

import argparse
import hashlib
import json
import stat
import zipfile
from datetime import datetime, timedelta
from io import BytesIO
from pathlib import Path


RELEASE = Path(__file__).resolve().parent
ROOT = RELEASE.parent
IST = timedelta(hours=5, minutes=30)
MODEL_ID = "7b59834e685828baf2c57fac6b64afdedb0a23de83fecbfc7338478465c81b6c"
VERSION = "whiteout-replay-policy-v1"
PINNED_ASSETS = {
    "model.json": ("frozen/model.json", "05e337902a680631569562de59e910dc78021b1041ad3eb50a547c5a10c27b59"),
    "policy.json": ("frozen/policy.json", "beee6348c5d7debae476d7972d7accbb6957872d6f268ff6920731eb2039f5e2"),
    "cedar_wasm.js": ("vendor/cedar_wasm.js", "4d19fb4be1637e5dbc340c33928b901831d93450b198fd1b2271c50585e47afb"),
    "cedar_wasm_bg.wasm": ("vendor/cedar_wasm_bg.wasm", "158c806ecb03dc28d9c04fe71a5928302bfef9a1719ac9b5e0d1d011c11cda07"),
    "licenses/Cedar-Apache-2.0.txt": ("vendor/Apache-2.0.txt", "09e8a9bcec8067104652c168685ab0931e7868f9c8284b66f5ae6edae5f1130b"),
    "licenses/Cedar-NOTICE.txt": ("vendor/CEDAR-NOTICE.txt", "03844ca1749f2008269484548dd96557d19998145eba62c6e2f1a9e5dfa9e0a4"),
}
ISSUES = {
    "hero": "2025122818",
    "random": "2026011918",
    "worst": "2026010717",
    "abstention": "2025120100",
}
ALLOWLIST = frozenset({
    "index.html", "style.css", "release.css", "view.js", "replay.js", "live.js",
    "cedar.js", "cedar-worker.js", "manifest.json", "licenses/Cedar-Attribution.txt", *PINNED_ASSETS,
    *(f"{folder}/{name}.json" for folder in ("issues", "truth") for name in ISSUES.values()),
})


def sha(data):
    return hashlib.sha256(data).hexdigest()


def serialize(obj):
    return (json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode()


def replace(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f"Expected one overlay anchor: {old[:80]!r}")
    return source.replace(old, new, 1)


def replace_section(source, start, end, new=""):
    if source.count(start) != 1 or source.count(end) != 1:
        raise ValueError(f"Expected unique overlay boundaries: {start!r}, {end!r}")
    first = source.index(start)
    last = source.index(end, first + len(start))
    return source[:first] + new + source[last:]


def web(name):
    return (ROOT / "web" / name).read_text(encoding="utf-8")


def overlay(name):
    return (RELEASE / "overlay" / name).read_text(encoding="utf-8")


def public_html():
    page = replace(web("index.html"), '  <script defer src="model.js"></script>\n',
                   '  <link rel="stylesheet" href="release.css">\n')
    page = replace(page, '  <script defer src="view.js"></script>\n',
                   '  <script defer src="view.js"></script>\n  <script defer src="live.js"></script>\n')
    page = replace(page, '      <button id="example" hidden disabled>Policy demo</button>\n', "")
    page = replace(page, '      <button id="random" disabled>Random day</button>',
                   '      <button id="random" disabled>Seeded random day</button>')
    page = replace_section(page, '      <div class="controls">', '    </div>\n    <p id="context">')
    return replace_section(page, '    <section id="comparison"', '  </main>',
                           overlay("today.html") + overlay("results.html") + overlay("footer.html"))


def public_view():
    view = replace_section(web("view.js"), "  function comparison(report, year)", "  async function start()")
    view = replace(view, '  const clock = hour => String(hour).padStart(2, "0") + ":30";\n', "")
    view = replace_section(view, "    const { issues,", "    new ResizeObserver", overlay("scene-view.js"))
    view = replace_section(view, "      const hours = dates.get(slot.date);",
                           "      try {\n        const input = await replay.seek(slot.issue);",
                           '      text("context", notes[scene]);\n')
    view = replace(view, '        if (slot.missing) text("reason", "The issue reading is missing. You can still record an abstention.");',
                   '        if (selection === "abstention") text("reason", "The earlier hourly reading is missing.");')
    view = replace(view, '        if (version === revision) fail("This hour could not be verified. Choose another hour or reset.");',
                   '        if (version === revision) fail("This scene could not be verified. Choose another scene or reset.");')
    view = replace_section(view, "    for (const [key, issue]", "    let edit = 0;", """    for (const [key, issue] of Object.entries(scenes)) {
      el(key).disabled = false;
      el(key).onclick = () => seek(slots.get(issue), key);
    }
    el("reset").disabled = false;
    el("reset").onclick = () => seek(active, scene);

""")
    view = replace(view, "function showPolicy(ticket)", "function showPolicy(ticket, scene)")
    view = replace(view, "      el(\"sandbox\").hidden = false;",
                   "      if (scene !== \"hero\") return;\n      el(\"sandbox\").hidden = false;")
    view = replace(view, "showPolicy(ticket);", "showPolicy(ticket, scene);")
    view = replace(view, '          text("stage", "Forecast committed");',
                   '          text("stage", probability === null ? "Abstention committed" : "Forecast committed");')
    view = replace(view, '          text("reason", reason || "Probability of visibility below 500 m at the target time.");',
                   """          text("reason", reason || (ticket.decision.alert === 1
            ? "Low visibility alert at the fixed cutoff."
            : "No low visibility alert at the fixed cutoff."));""")
    view = replace(view, '            text("context", saved ? "Worst miss in the saved winter. This low reading was not flagged." :\n'
                         '              "Worst miss from the tuning winter. The model did not flag this low visibility reading.");',
                   '            text("context", "Worst issued miss in the saved winter. This low reading was unflagged.");')
    return replace(view, "if (!target && i % (compact ? 4 : 2) === 0)",
                   "if (!target && (i === last || (!compact && i % 2 === 0) || (compact && i === 0)))")


def public_replay():
    replay = replace_section(web("replay.js"), "  async function read(", "  function filename(", """  const isDigest = hash => typeof hash === "string" && hash.length === 64 && !/[^0-9a-f]/.test(hash);
  const decode = bytes => new TextDecoder().decode(bytes);

  async function fetchBytes(path) {
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) throw new Error("Replay asset unavailable");
    return response.arrayBuffer();
  }

  async function read(path, expected) {
    if (!isDigest(expected)) throw new Error("Missing or invalid replay asset digest");
    const bytes = await fetchBytes(path);
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
    if (hex !== expected) throw new Error("Replay asset digest mismatch");
    return decode(bytes);
  }

""")
    replay = replace_section(replay, "  async function open(", "    let run,", """  async function open() {
    const manifest = JSON.parse(decode(await fetchBytes("manifest.json")));
    const { modelHash, modelId, policyHash, issues, saved } = manifest;
    if (!modelId || !isDigest(modelHash) || !isDigest(policyHash) || saved !== true || !Array.isArray(issues)) {
      throw new Error("Invalid saved replay manifest");
    }
    const targetHashes = new Map(), digests = new Map();
    for (const slot of issues) {
      const { issue, digest, truthHash } = slot;
      const at = Date.parse(issue);
      if (typeof issue !== "string" || !Number.isFinite(at) || at % 3600000 !== 0 ||
          new Date(at).toISOString().replace(".000Z", "Z") !== issue ||
          digests.has(issue) || !isDigest(digest) || !isDigest(truthHash)) {
        throw new Error("Invalid or duplicate replay issue");
      }
      digests.set(issue, digest);
      targetHashes.set(issue, truthHash);
    }
    const serialized = await read("model.json", modelHash);
    if (JSON.parse(serialized).model_id !== modelId) throw new Error("Wrong model");
    const authorize = await WhiteoutCedar.open(manifest);
""")
    replay = replace_section(replay, "      current = { issue,", "    }\n\n    async function decide",
                             overlay("saved-input.js"))
    replay = replace(replay, "      const score = Object.freeze(manifest.saved ? recorded.score : model.score(features));",
                     "      const score = Object.freeze(recorded.score ?? { probability: null, permille: null, alert: -1 });")
    return replace(replay, 'if (permitted) return { probability, reason: "" };',
                   'if (permitted) return { probability, alert, reason: "" };')


def timestamp(at):
    return at.isoformat().replace("+00:00", "Z")


def reading(at, metres):
    if metres is not None and (type(metres) is not int or not 0 <= metres <= 10000 or metres == 9999):
        raise ValueError("Invalid visibility in scene extract")
    return {"issue": timestamp(at), "metres": metres, "low": metres == 0, "high": metres == 10000}


def replay_assets(scenes, model_policy):
    if scenes.keys() != ISSUES.keys():
        raise ValueError("Unexpected scene selectors")
    cutoff = model_policy["cutoff_permille"]
    band = model_policy["band_permille"]
    assets, issues = {}, []
    names = {}
    for label, name in ISSUES.items():
        scene = scenes[label]
        released = label != "abstention"
        expected = {"issue", "history_metres", "actual_metres"} | ({"released"} if released else set())
        if scene.keys() != expected:
            raise ValueError(f"Unexpected scene fields: {label}")
        at = datetime.fromisoformat(scene["issue"])
        if scene["issue"] != timestamp(at) or not scene["issue"].endswith(":00:00Z") or at.strftime("%Y%m%d%H") != name:
            raise ValueError(f"Wrong issue timestamp: {label}")
        names[label] = timestamp(at)
        values = scene["history_metres"]
        if (not isinstance(values, list) or scene["actual_metres"] is None or
                (released and (len(values) != 4 or None in values)) or
                (not released and (len(values) != 2 or values[0] is not None or values[1] is None))):
            raise ValueError(f"Wrong visibility history or target: {label}")
        history = [reading(at - timedelta(hours=hours), value)
                   for hours, value in zip(range(len(values) - 1, -1, -1), values, strict=True)]
        record = {"allowed": released}
        current = {"issue": timestamp(at), "history": history, "recorded": record}
        if released:
            decision = scene["released"]
            if decision.keys() != {"alert", "probability", "spread", "wind"}:
                raise ValueError(f"Unexpected forecast fields: {label}")
            alert, probability = decision["alert"], decision["probability"]
            if (type(alert) is not int or alert not in (0, 1) or
                    type(probability) not in (float, int) or not 0 <= probability <= 1 or
                    any(type(decision[key]) is not int for key in ("spread", "wind"))):
                raise ValueError(f"Invalid saved forecast: {label}")
            probability_permille = int(1000 * probability + 0.5)
            if cutoff is not None and abs(probability_permille - cutoff) <= band:
                raise ValueError(f"Released forecast falls within the frozen probability band: {label}")
            if alert != int(cutoff is not None and probability_permille >= cutoff):
                raise ValueError(f"Recorded alert disagrees with the frozen cutoff: {label}")
            record["score"] = {"alert": alert, "probability": probability, "permille": probability_permille}
            current["policyInputs"] = {key: decision[key] for key in ("spread", "wind")}
        issue = serialize(current)
        actual = serialize(reading(at + timedelta(hours=2), scene["actual_metres"]))
        issues.append({"issue": timestamp(at), "digest": sha(issue), "truthHash": sha(actual)})
        assets[f"issues/{name}.json"] = issue
        assets[f"truth/{name}.json"] = actual
    assets["manifest.json"] = serialize({
        "modelId": MODEL_ID, "version": VERSION, "saved": True, "issues": issues,
        "modelHash": PINNED_ASSETS["model.json"][1], "policyHash": PINNED_ASSETS["policy.json"][1],
        "hero": names["hero"], "random": names["random"], "misses": [names["worst"]],
        "abstention": names["abstention"],
    })
    return assets


def assets():
    payloads = {}
    for target, (source, expected) in PINNED_ASSETS.items():
        data = (RELEASE / source).read_bytes()
        if sha(data) != expected:
            raise ValueError(f"Pinned asset digest mismatch: {source}")
        payloads[target] = data
    scenes = json.loads((RELEASE / "scenes.json").read_bytes())
    payloads.update(replay_assets(scenes, json.loads(payloads["model.json"])["policy"]))
    payloads.update({
        "index.html": public_html().encode(),
        "replay.js": public_replay().encode(),
        "view.js": public_view().encode(),
        "release.css": overlay("release.css").encode(),
        "licenses/Cedar-Attribution.txt": (RELEASE / "vendor/NOTICE.txt").read_text(encoding="utf-8").encode(),
        **{name: web(name).encode() for name in ("cedar.js", "cedar-worker.js", "style.css", "live.js")},
    })
    verify_names(payloads.keys())
    return payloads


def verify_names(names):
    names = list(names)
    added = set(names) - ALLOWLIST
    missing = ALLOWLIST - set(names)
    if added or missing or len(names) != len(ALLOWLIST):
        raise ValueError(f"ZIP allowlist mismatch (unexpected {sorted(added)}, missing {sorted(missing)}, entries {len(names)})")


def verify_bundle(path, payloads=None):
    payloads = assets() if payloads is None else payloads
    actual = path.read_bytes()
    with zipfile.ZipFile(BytesIO(actual)) as bundle:
        verify_names(bundle.namelist())
        for member in bundle.infolist():
            unix_kind = stat.S_IFMT(member.external_attr >> 16) if member.create_system == 3 else 0
            if (member.orig_filename != member.filename or member.external_attr & 0x10 or
                    unix_kind not in (0, stat.S_IFREG)):
                raise ValueError(f"Non-regular ZIP member: {member.orig_filename}")
            expected = payloads[member.filename]
            if member.file_size != len(expected) or bundle.read(member) != expected:
                raise ValueError(f"Unexpected asset contents: {member.filename}")
    if actual != render_bundle(payloads):
        raise ValueError("ZIP bytes differ from the canonical release")


def render_bundle(payloads):
    output = BytesIO()
    with zipfile.ZipFile(output, mode="w", compression=zipfile.ZIP_STORED) as bundle:
        for name, data in sorted(payloads.items()):
            member = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            member.create_system = 3
            member.external_attr = 0o100644 << 16
            bundle.writestr(member, data)
    return output.getvalue()


def build(path):
    payloads = assets()
    canonical = render_bundle(payloads)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as output:
        output.write(canonical)
    verify_bundle(path, payloads)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    parser.add_argument("--verify", action="store_true", help="Check an existing ZIP against the release inputs")
    args = parser.parse_args()
    try:
        if args.verify:
            verify_bundle(args.zip)
        else:
            build(args.zip)
        print(f"{sha(args.zip.read_bytes())}  {args.zip}")
    except (OSError, ValueError, zipfile.BadZipFile) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
