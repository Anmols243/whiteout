"""Bind a caller-verified development release to the frozen model and Cedar policies."""

import json
import shutil
import subprocess
from pathlib import Path

from .export import json_bytes, sha256


ROOT = Path(__file__).resolve().parents[1]
FROZEN = ROOT / "local/models/whiteout-v1"
POLICY = ROOT / "policy/whiteout.json"
CEDAR = ROOT / "local/cedar/node_modules/@cedar-policy/cedar-wasm"
VERSION = "whiteout-replay-policy-v1"
ACTIONS = ("EvaluateModel", "ReleaseModel", "ShowForecast")
PERMITS = ("RetrospectiveOnly", "ValidatedRelease", "EligibleIssue")
FORBIDS = {"StaleObservation", "MissingObservation", "LowBinSupport",
           "OutOfRange", "WrongModelVersion", "ProbabilityBand"}
INVALID = "Invalid evidence or Cedar response"
SAFE_ERRORS = {"Evaluation error"} | {f"Evaluation error in {rule}" for rule in (*PERMITS, *FORBIDS)}


def _assets(verified):
    freeze = json.loads((FROZEN / "freeze.json").read_bytes())
    model = (FROZEN / "model.json").read_bytes()
    data = json.loads(model)
    if not isinstance(data, dict):
        raise ValueError("Malformed frozen model")
    model_id = data.pop("model_id")
    if (sha256(model) != freeze["model_file_sha256"] or model_id != freeze["model_id"]
            or sha256(json_bytes(data)) != model_id or data["policy"]["version"] != VERSION):
        raise ValueError("Frozen model mismatch")
    wasm_hash = sha256((CEDAR / "web/cedar_wasm_bg.wasm").read_bytes())
    if (json.loads((CEDAR / "package.json").read_bytes())["version"] != "4.16.0"
            or sha256((CEDAR / "nodejs/cedar_wasm_bg.wasm").read_bytes()) != wasm_hash):
        raise ValueError("Cedar WASM mismatch")
    policy = json_bytes({
        "policies": json.loads(POLICY.read_bytes()), "verified": verified is True,
        "modelHash": sha256(model), "modelId": model_id, "version": VERSION, "wasmHash": wasm_hash,
    })
    manifest = dict(modelId=model_id, modelHash=sha256(model), policyHash=sha256(policy), version=VERSION)
    return manifest, policy, model


def package(output: Path, *, verified=False):
    """Copy only the static web bindings and the bound policy. Return manifest fields."""
    manifest, policy, model = _assets(verified)
    if (output / "model.json").read_bytes() != model:
        raise ValueError("Replay model mismatch")
    for path in (ROOT / "web/cedar.js", ROOT / "web/cedar-worker.js",
                 CEDAR / "web/cedar_wasm.js", CEDAR / "web/cedar_wasm_bg.wasm"):
        shutil.copyfile(path, output / path.name)
    (output / "policy.json").write_bytes(policy)
    return manifest


def _closed(error):
    return {
        **dict.fromkeys(ACTIONS, False), "permitted": False, "support": None,
        "version": VERSION, "diagnostics": [error],
        "traces": [dict(action=a, decision="Deny", determining_rules=[], errors=[error]) for a in ACTIONS],
    }


def _valid(result, forbids):
    if (not isinstance(result, dict)
            or result.keys() != {*ACTIONS, "permitted", "support", "version", "traces", "diagnostics"}
            or result["version"] != VERSION or not isinstance(result["traces"], list)
            or len(result["traces"]) != len(ACTIONS)
            or not isinstance(result["diagnostics"], list)):
        return False
    if result["diagnostics"] == [INVALID]:
        return result == _closed(INVALID)
    support = result["support"]
    if support is not None and (type(support) is not int or not 0 <= support < 2**53):
        return False
    errors = []
    for action, permit, trace in zip(ACTIONS, PERMITS, result["traces"], strict=True):
        if not isinstance(trace, dict) or trace.keys() != {"action", "decision", "determining_rules", "errors"}:
            return False
        rules = trace["determining_rules"]
        if (trace["action"] != action or trace["decision"] not in ("Allow", "Deny")
                or not isinstance(rules, list) or len(set(rules)) != len(rules)
                or not isinstance(trace["errors"], list) or not set(trace["errors"]) <= SAFE_ERRORS
                or (trace["decision"] == "Allow" and rules != [permit])
                or (trace["decision"] == "Deny" and not set(rules) <= forbids)
                or result[action] is not (trace["decision"] == "Allow" and not trace["errors"])):
            return False
        errors.extend(trace["errors"])
    return (result["diagnostics"] == errors and (support is not None or not result["ShowForecast"])
            and result["permitted"] is (result["ReleaseModel"] and result["ShowForecast"] and not errors))


def authorize(contexts, *, verified=False, minimum=None, timeout=60):
    """Batch retrospective evaluation, model release, and independent row eligibility."""
    try:
        manifest, policy, model = _assets(verified)
        request = dict(manifest=manifest, policy=policy.decode(), model=model.decode(),
                       contexts=contexts, minimum=minimum)
        proc = subprocess.run(["node", str(ROOT / "policy/authorize.cjs")], input=json_bytes(request),
                              capture_output=True, check=True, timeout=timeout)
        results = json.loads(proc.stdout)
        forbids = FORBIDS if minimum is None else FORBIDS | {"SandboxSupport"}
        if (not isinstance(results, list) or len(results) != len(contexts)
                or not all(_valid(r, forbids) for r in results)):
            raise ValueError("Invalid Cedar batch")
        return results
    except subprocess.TimeoutExpired:
        return [_closed("Authorization timeout") for _ in contexts]
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        return [_closed("Authorization unavailable") for _ in contexts]
