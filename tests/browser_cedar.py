"""Run on the local validation bundle and, separately, on the saved ledger replay."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from playwright.sync_api import expect, sync_playwright

from whiteout.export import _browser_path


@pytest.mark.parametrize("width", [1366, 375])
@pytest.mark.parametrize("saved", [True, False])
def test_cedar_receipts(width, saved, tmp_path):
    final = os.getenv("WHITEOUT_SAVED") == "1"
    root = Path("local/final/replay" if final and saved else "local/rehearsal" if saved else "local/validated")
    if not root.is_dir():
        pytest.skip(f"Private Cedar rehearsal package is absent: {root.as_posix()}")
    assert (root / "policy.json").is_file(), "Missing Cedar rehearsal package"
    manifest = json.loads((root / "manifest.json").read_bytes())
    assert manifest["saved"] == saved
    if saved:
        assert not (root / "model.js").exists()
        assert set(manifest["report"]) == {"eligible", "released", "displayed", "methods", "intervals", "bins"}
        assert "hero_metres" not in manifest["report"]
    with sync_playwright() as driver:
        engine = driver.chromium.launch(executable_path=_browser_path())
        page = engine.new_page(viewport={"width": width, "height": 920})
        errors, paths = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))

        def serve(route):
            name = urlsplit(route.request.url).path.removeprefix("/winter/") or "index.html"
            assert (root / name).resolve().is_relative_to(root.resolve())
            paths.append(name)
            route.fulfill(path=root / name)

        def capture(name):
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=tmp_path / f"{name}-{width}.png", full_page=True, animations="disabled")

        page.route("**/*", serve)
        page.goto("https://whiteout.test/winter/")
        if saved:
            assert "model.js" not in paths
        action = page.locator("#action")
        decision = page.locator("#policy")
        expect(action).to_be_enabled()
        if saved:
            expect(page.locator("#final-results")).to_contain_text("2025")
            expect(page.locator("#reading")).to_have_text("600 m")
        action.click()
        expect(decision).to_contain_text("ReleaseModel")
        expect(decision).to_contain_text("ShowForecast")
        expect(decision).to_contain_text("whiteout-replay-policy-v1")
        assert "cedar_wasm_bg.wasm" in paths and not any(p.startswith("truth/") for p in paths)
        capture("hero")
        action.click()
        expect(page.locator("#stage")).to_have_text("Actual revealed")
        if final and saved:
            expect(page.locator("#actual")).to_contain_text("250 m")
        capture("revealed")
        page.locator("#example").click()
        action.click()
        expect(decision).to_contain_text("ValidatedRelease")
        expect(decision).to_contain_text("EligibleIssue")
        expect(page.locator("#verdict")).to_contain_text("%")
        original = page.locator("#verdict").inner_text()
        assert original not in ("0.0% risk", "100.0% risk")
        page.locator("#sandbox summary").click()
        page.locator("#minimum").fill("1500")
        page.locator("#apply").click()
        expect(page.locator("#sandbox-result")).to_contain_text("SandboxSupport")
        expect(page.locator("#sandbox-result")).to_contain_text("Deny")
        expect(page.locator("#verdict")).to_have_text(original)
        capture("sandbox")
        page.locator("#abstention").click()
        expect(decision).to_be_hidden()
        expect(page.locator("#verdict")).not_to_contain_text("%")
        action.click()
        expect(decision).to_contain_text("Deny")
        if not final or not saved:
            expect(decision).to_contain_text("MissingObservation")
        expect(page.locator("#verdict")).to_have_text("Withheld")
        expect(page.locator("#sandbox")).to_be_hidden()
        assert "%" not in page.locator("#instrument").inner_text()
        capture("abstain")
        assert not errors
        engine.close()
