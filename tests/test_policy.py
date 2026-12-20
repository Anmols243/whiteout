"""Exercise the real Cedar adapter with synthetic inputs and optional private replay parity."""

import json
import shutil
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from whiteout.export import _browser_path, json_bytes, sha256


ROOT = Path(__file__).resolve().parents[1]
PRIVATE_REPLAY = ROOT / "local/replay/issues"
PRIVATE_FREEZE = ROOT / "local/models/whiteout-v1"


@pytest.fixture
def gate(tmp_path, monkeypatch):
    from whiteout import gate

    runtime = ROOT / "live/node_modules/@cedar-policy/cedar-wasm"
    if not runtime.is_dir():
        pytest.skip("Install the pinned Cedar runtime with npm ci --prefix live")
    if shutil.which("node") is None:
        pytest.skip("Node.js is required for the Cedar authorization adapter")

    # Stage the adapter's research layout under pytest's scratch directory.
    root = tmp_path / "gate"
    cedar = root / "local/cedar/node_modules/@cedar-policy/cedar-wasm"
    shutil.copytree(runtime, cedar)
    for name in ("policy/authorize.cjs", "web/cedar.js", "web/cedar-worker.js"):
        destination = root / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, destination)
    monkeypatch.setattr(gate, "ROOT", root)
    monkeypatch.setattr(gate, "CEDAR", cedar)
    return gate


@pytest.fixture
def frozen(gate, tmp_path, monkeypatch):
    monkeypatch.setattr(gate, "FROZEN", tmp_path)

    def setup(outcome="AMBIGUOUS", cutoff=500):
        model = {
            "policy": {
                "version": "whiteout-replay-policy-v1", "gate_outcome": outcome,
                "cutoff_permille": cutoff, "band_permille": 10, "minimum_bin_support": 30,
                "bin_edges_permille": [100, 300], "tuning_bin_support": [29, 30, 60],
            },
            "transform": {"lower": [0, -1000, -1000, -1, 0], "upper": [4000, 2000, 2000, 20, 40],
                          "medians": [0, 0, 0, 0, 0, 2, 4, 0, 0]},
        }
        model_id = sha256(json_bytes(model))
        data = json_bytes(dict(model, model_id=model_id))
        (tmp_path / "model.json").write_bytes(data)
        (tmp_path / "freeze.json").write_bytes(json_bytes({
            "model_id": model_id, "model_file_sha256": sha256(data),
        }))
        return model_id

    return setup


def case(model_id, q=600, **changes):
    return {
        "modelId": model_id, "issue": "2024-12-01T08:00:00Z",
        "history": [{"issue": f"2024-12-01T0{hour}:00:00Z", "metres": 800} for hour in range(5, 9)],
        "features": [800, 0, 0, 0, 0, None, None, 0, 1],
        "score": {"probability": q / 1000, "permille": q, "alert": int(q >= 500)},
        **changes,
    }


def faults(model_id):
    return [
        case(model_id, issue="2024-12-01T09:00:00Z"),
        case(model_id, history=[], features=None, score={"probability": None, "permille": None, "alert": -1}),
        case(model_id, 99),
        case(model_id, features=[800, 0, 0, 0, 0, 21, 40, 0, 1]),
        case("0" * 64),
        case(model_id, 490),
        case(model_id, 510),
    ]


@pytest.mark.parametrize("outcome", ["GO", "AMBIGUOUS"])
def test_named_forbids(gate, frozen, outcome):
    model_id = frozen(outcome)
    rows = faults(model_id)
    denials = gate.authorize(rows, verified=True)
    for result, rule in zip(denials, [
        "StaleObservation", "MissingObservation", "LowBinSupport", "OutOfRange",
        "WrongModelVersion", "ProbabilityBand", "ProbabilityBand",
    ], strict=True):
        assert not result["permitted"] and not result["ShowForecast"]
        assert result["diagnostics"] == []
        assert result["traces"][2] == {
            "action": "ShowForecast", "decision": "Deny", "determining_rules": [rule], "errors": [],
        }
    assert not denials[4]["ReleaseModel"]
    allowed = gate.authorize([case(model_id, q) for q in (100, 299, 300, 489, 511, 1000)], verified=True)
    assert [r["support"] for r in allowed] == [30, 30, 60, 60, 60, 60]
    assert all(r["permitted"] and r["EvaluateModel"] and r["ReleaseModel"] and r["ShowForecast"]
               and not r["diagnostics"] for r in allowed)


def test_sandbox_isolation(gate, frozen):
    model_id = frozen()
    rows = [case(model_id), case(model_id, 99)]
    production = gate.authorize(rows, verified=True)
    sandbox = gate.authorize(rows, verified=True, minimum=61)
    assert production[0]["permitted"] and not production[1]["permitted"]
    assert not any(r["permitted"] for r in sandbox)
    assert sandbox[0]["traces"][2]["determining_rules"] == ["SandboxSupport"]
    assert sandbox[1]["traces"][2]["determining_rules"] == ["LowBinSupport", "SandboxSupport"]
    assert gate.authorize(rows, verified=True) == production
    assert not gate.authorize(rows, minimum=1, verified=True)[0]["permitted"]


def test_veto_and_default_denial(gate, frozen):
    row = case(frozen("NO-GO"))
    result, = gate.authorize([row], verified=True)
    assert result["EvaluateModel"] and result["ShowForecast"] and not result["ReleaseModel"]
    assert not result["permitted"] and result["traces"][1]["determining_rules"] == []
    row = case(frozen(cutoff=None), 500)
    assert gate.authorize([row], verified=True)[0]["permitted"]
    unverified, = gate.authorize([row])
    assert not unverified["ReleaseModel"] and not unverified["permitted"]


def test_faults_close_gate(gate, frozen, tmp_path):
    row = case(frozen())
    allowed, = gate.authorize([row], verified=True)
    assert allowed["permitted"] and allowed["diagnostics"] == []
    invalid = [None, {}, dict(row, score={}), dict(row, issue="bad"), dict(row, history=None),
               dict(row, score={"probability": .6, "permille": 100, "alert": 1})]
    rejected = gate.authorize(invalid, verified=True)
    assert len(rejected) == len(invalid)
    assert all(not r["permitted"] and r["diagnostics"] for r in rejected)
    assert not gate.authorize([row], timeout=.0001, verified=True)[0]["permitted"]
    (tmp_path / "model.json").write_bytes(b"{}")
    result, = gate.authorize([row], verified=True)
    assert not result["permitted"] and result["diagnostics"]


def test_cedar_diagnostic_and_malformed_answers(gate, frozen, tmp_path, monkeypatch):
    row = case(frozen())
    good, = gate.authorize([row], verified=True)
    assert good["permitted"] and good["diagnostics"] == []
    # An evaluation error can accompany an Allow. The application must still withhold.
    policy = json.loads(gate.POLICY.read_bytes())
    policy["OutOfRange"] = 'forbid(principal, action == Action::"ShowForecast", resource) when { context.unknown };'
    modified = tmp_path / "broken.json"
    modified.write_bytes(json_bytes(policy))
    monkeypatch.setattr(gate, "POLICY", modified)
    result, = gate.authorize([row], verified=True)
    assert result["traces"][2]["decision"] == "Allow" and result["traces"][2]["errors"]
    assert result["diagnostics"] and not result["permitted"] and not result["ShowForecast"]
    assert "600" not in json.dumps(result)
    unsafe = json.loads(json.dumps(result))
    unsafe["diagnostics"] = unsafe["traces"][2]["errors"] = ["sensitive input"]
    for response in [None, [], [{"permitted": True}], [dict(result, permitted=True)], [unsafe],
                     [dict(good, support=None)], [dict(good, raw="sensitive input")]]:
        monkeypatch.setattr(subprocess, "run", lambda *a, **k: subprocess.CompletedProcess(
            a, 0, stdout=json_bytes(response)))
        denied, = gate.authorize([row], verified=True)
        assert not denied["permitted"] and "sensitive input" not in json.dumps(denied)


@pytest.fixture
def browser_page(tmp_path):
    playwright = pytest.importorskip("playwright.sync_api", reason="Browser parity requires Playwright")
    (tmp_path / "index.html").write_text('<script src="cedar.js"></script><script src="model.js"></script>')

    def serve(route):
        name = urlsplit(route.request.url).path.removeprefix("/replay/")
        assert Path(name).name == name
        route.fulfill(path=ROOT / "web/model.js" if name == "model.js" else tmp_path / name)

    with playwright.sync_playwright() as driver:
        engine = driver.chromium.launch(executable_path=_browser_path())
        page = engine.new_page()
        page.route("**/*", serve)
        yield page
        engine.close()


def browser_authorize(page, manifest, rows, minimum=None):
    return page.evaluate("""async ([manifest, rows, minimum]) => {
        const authorize = await WhiteoutCedar.open(manifest);
        return authorize.batch(rows, minimum);
    }""", [manifest, rows, minimum])


def test_browser_node_policy_boundaries(gate, frozen, tmp_path, browser_page):
    model_id = frozen()
    manifest = gate.package(tmp_path, verified=True)
    page = browser_page
    page.goto("https://whiteout.test/replay/index.html")
    rows = [case(model_id, q) for q in range(1001)] + faults(model_id) + [None, {}, case(model_id, score={})]
    for minimum in (None, 61):
        assert browser_authorize(page, manifest, rows, minimum) == gate.authorize(rows, minimum=minimum, verified=True)
    sequence = page.evaluate("""async ([manifest, row]) => {
        const authorize = await WhiteoutCedar.open(manifest);
        return Promise.all([null, 61, 31, null].map(value => authorize(row, value)));
    }""", [manifest, case(model_id)])
    assert [r["permitted"] for r in sequence] == [True, False, True, True]
    assert sequence[0] == sequence[-1]
    expired = page.evaluate("""async ([manifest, row]) =>
        (await WhiteoutCedar.open(manifest, 0))(row)""", [manifest, case(model_id)])
    assert not expired["permitted"] and expired["diagnostics"] == ["Authorization timeout"]
    for key in ("policyHash", "modelHash", "modelId", "version"):
        denied, = browser_authorize(page, dict(manifest, **{key: "0" * 64}), [case(model_id)])
        assert denied["diagnostics"] and not denied["permitted"]
    forged = page.evaluate("""async ([manifest, row]) => {
        const result = await (await WhiteoutCedar.open(manifest))(row);
        const original = window.Worker;
        window.Worker = class {
            postMessage(_, [port]) { port.postMessage([result]); }
        };
        try {
            const authorize = await WhiteoutCedar.open(manifest);
            result.raw = "sensitive input";
            const extra = await authorize(row);
            delete result.raw;
            result.ShowForecast = result.permitted = false;
            result.diagnostics = result.traces[2].errors = ["sensitive input"];
            return [extra, await authorize(row)];
        } finally { window.Worker = original; }
    }""", [manifest, case(model_id)])
    assert all(not r["permitted"] for r in forged)
    assert "sensitive input" not in json.dumps(forged)


@pytest.mark.skipif(
    not PRIVATE_REPLAY.is_dir() or not (PRIVATE_FREEZE / "freeze.json").is_file(),
    reason="Private development replay and its freeze are not shipped with the public repository",
)
def test_browser_node_private_development_parity(gate, tmp_path, monkeypatch, browser_page):
    monkeypatch.setattr(gate, "FROZEN", PRIVATE_FREEZE)
    model = (gate.FROZEN / "model.json").read_bytes()
    (tmp_path / "model.json").write_bytes(model)
    manifest = gate.package(tmp_path, verified=True)
    page = browser_page
    page.goto("https://whiteout.test/replay/index.html")
    issues = [json.loads(file.read_bytes()) for prefix in ("202412", "202501")
              for file in sorted(PRIVATE_REPLAY.glob(prefix + "*.json"))]
    assert len(issues) == 1488, "Build development replay first"
    scores = page.evaluate("""([data, issues]) => {
        const model = WhiteoutModel.parse(data);
        return issues.map(issue => model.score(issue.features));
    }""", [model.decode(), issues])
    rows = [dict(issue, score=score, modelId=manifest["modelId"])
            for issue, score in zip(issues, scores, strict=True)]
    evaluated = gate.authorize(rows, verified=True)
    assert browser_authorize(page, manifest, rows) == evaluated
    assert all(not r["diagnostics"] and r["ReleaseModel"] and r["ShowForecast"] == (s["alert"] != -1)
               for r, s in zip(evaluated, scores, strict=True))
