"""Run against the private build with uv run --with playwright==1.66.0 pytest tests/browser_replay.py."""
import json
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from playwright.sync_api import expect, sync_playwright

from whiteout.export import _browser_path


ROOT = Path("local/replay")
pytestmark = pytest.mark.skipif(not ROOT.is_dir(), reason="Private development replay package is absent: local/replay")


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as driver:
        engine = driver.chromium.launch(executable_path=_browser_path())
        yield engine
        engine.close()


@pytest.mark.parametrize("prefix,width", [("/", 1366), ("/whiteout/", 375)])
def test_traveller(browser, prefix, width, tmp_path):
    assert Path("web/index.html").exists(), "Traveller replay is missing"
    assert (ROOT / "index.html").exists(), "Build local assets with python -m whiteout.replay"
    page = browser.new_page(viewport={"width": width, "height": 860}, timezone_id="America/Chicago")
    requests, errors = [], []
    truth_override = None
    page.on("pageerror", lambda error: errors.append(str(error)))

    def serve(route):
        path = urlsplit(route.request.url).path
        assert path.startswith(prefix)
        asset = path[len(prefix):] or "index.html"
        assert (ROOT / asset).resolve().is_relative_to(ROOT.resolve())
        requests.append(asset)
        if truth_override and asset.startswith("truth/"):
            route.fulfill(path=truth_override)
            return
        route.fulfill(path=ROOT / asset)

    page.route("**/*", serve)
    page.goto("https://whiteout.test" + prefix)
    manifest = json.loads((ROOT / "manifest.json").read_text())

    def capture(name):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=tmp_path / f"{name}-{width}.png", full_page=True, animations="disabled")

    def truth():
        return [r for r in requests if r.startswith("truth/")]

    def neutral_review():
        shortcut = page.locator("#worst")
        expect(shortcut).to_have_text("Review case")
        expect(shortcut).to_have_accessible_name("Review case")
        expect(page.locator("#plot")).to_have_accessible_name("Visibility history in metres")
        expect(page.locator("#context")).to_contain_text("tuning winter")
        context = page.locator("#context").inner_text().lower()
        description = page.locator("#description").inner_text().lower()
        instrument = page.locator("#instrument").inner_text().lower()
        assert "21:30 ist 400 m" not in description
        for hint in ("miss", "failure", "risk", "lowest", "worst", "below", "400 m"):
            assert hint not in context
        for hint in ("missed", "worst miss", "failure", "lowest", "risk"):
            assert hint not in description
            assert hint not in instrument

    expect(page.get_by_text("Historical replay · No operational use", exact=True)).to_be_visible()
    expect(page.locator("#reading")).to_have_text("600 m")
    expect(page.locator("#target")).to_contain_text("29 Dec")
    expect(page.locator("#target")).to_contain_text("01:30")
    expect(page.locator("#plot")).to_have_accessible_name("Visibility history in metres")
    expect(page.locator("#action")).to_have_text("Commit forecast")
    expect(page.locator("#worst")).to_have_accessible_name("Review case")
    capture("hidden")
    page.locator("#action").click()
    expect(page.locator("#verdict")).to_have_text("Withheld")
    expect(page.locator("#action")).to_have_text("Reveal actual")
    page.locator("#receipt summary").click()
    expect(page.locator("#receipt")).to_contain_text(manifest["modelId"])
    page.locator("#receipt summary").click()
    assert not truth()
    assert "%" not in page.locator("#instrument").inner_text()
    capture("committed")
    page.locator("#action").click()
    expect(page.locator("#stage")).to_have_text("Actual revealed")
    assert len(truth()) == 1
    actual = json.loads((ROOT / truth()[0]).read_text())
    expect(page.locator("#actual")).to_contain_text(f"{actual['metres']:,} m")
    capture("revealed")
    slider = page.get_by_role("slider")
    slider.press("ArrowLeft")
    expect(page.locator("#stage")).to_have_text("Future hidden")
    expect(page.locator("#actual")).to_be_empty()
    expect(page.locator("#action")).to_have_text("Commit forecast")
    expect(page.locator("#hour")).to_have_value("22")
    for shortcut, issue in [
        ("random", manifest["random"]), ("worst", manifest["misses"][0]),
        ("abstention", manifest["abstention"]),
    ]:
        page.locator("#" + shortcut).click()
        expect(page.locator("#instrument")).to_have_attribute("data-issue", issue)
        expect(page.locator("#action")).to_be_enabled()
        if shortcut == "worst":
            neutral_review()
        if shortcut != "abstention":
            page.locator("#action").click()
            if shortcut == "worst":
                expect(page.locator("#stage")).to_have_text("Forecast committed")
                neutral_review()
            assert len(truth()) == (1 if shortcut == "random" else 2)
            page.locator("#action").click()
            expect(page.locator("#stage")).to_have_text("Actual revealed")
            if shortcut == "worst":
                expect(page.locator("#actual")).to_contain_text("400 m")
                expect(page.locator("#context")).to_contain_text("Worst miss")
                expect(page.locator("#context")).to_contain_text("tuning winter")
                context = page.locator("#context").inner_text().lower()
                assert not any(term in context for term in ("risk", "lowest", "probability", "%"))
            capture(shortcut)
            if shortcut == "worst":
                page.locator("#reset").click()
                expect(page.locator("#stage")).to_have_text("Future hidden")
                neutral_review()
    page.locator("#action").click()
    expect(page.locator("#verdict")).to_have_text("Withheld")
    capture("abstention")
    page.locator("#reset").click()
    expect(page.locator("#stage")).to_have_text("Future hidden")
    expect(page.locator("#receipt")).to_be_hidden()
    assert len(truth()) == 3
    page.locator("#day").select_option("2020-12-02")
    page.locator("#hour").select_option("0")
    expect(page.locator("#reading")).to_have_text("Missing")
    page.locator("#action").click()
    expect(page.locator("#verdict")).to_have_text("Withheld")
    page.locator("#action").click()
    expect(page.locator("#stage")).to_have_text("Actual unavailable")
    truth_override = ROOT / "truth/2024122818.json"  # Wrong target time
    page.locator("#worst").click()
    expect(page.locator("#stage")).to_have_text("Future hidden")
    page.locator("#action").click()
    expect(page.locator("#action")).to_have_text("Reveal actual")
    page.locator("#action").click()
    expect(page.locator("#stage")).to_have_text("Actual unavailable")
    neutral_review()
    # Test injection for the selected review case. Preserve its target timestamp.
    review = json.loads((ROOT / truth()[-1]).read_text())
    truth_override = tmp_path / "threshold.json"
    truth_override.write_text(json.dumps({**review, "metres": 500}))
    page.locator("#reset").click()
    expect(page.locator("#instrument")).to_have_attribute("data-issue", manifest["misses"][0])
    page.locator("#action").click()
    expect(page.locator("#action")).to_have_text("Reveal actual")
    page.locator("#action").click()
    expect(page.locator("#stage")).to_have_text("Actual revealed")
    expect(page.locator("#actual")).to_have_text("500 m · At or above 500 m")
    assert "miss" not in page.locator("#context").inner_text().lower()
    page.get_by_role("link", name="Compare results").click()
    expect(page.locator(".notice")).to_be_in_viewport()
    assert page.locator(".scroll").evaluate("node => node.scrollWidth <= node.clientWidth")
    expect(page.locator("#comparison")).to_contain_text("95%")
    expect(page.locator("#comparison")).to_contain_text("Ambiguous")
    evidence = json.loads(Path("local/evidence/phase-1.json").read_text(encoding="utf-8-sig"))
    for i, fold in enumerate(evidence["folds"], start=1):
        metrics = fold["metrics"]
        candidate = metrics["candidate"]
        low, high = evidence["intervals"][f"fold_{i}"]["brier_skill"]["ci95"]
        assert page.locator("tbody tr").nth(i-1).locator("td").all_text_contents() == [
            str(metrics["hard_persistence"]["fp"]), str(candidate["fp"]),
            f"{candidate['pre_coverage']:.2%}", f"{candidate['brier_skill']:.3f}",
            f"{low:.3f} to {high:.3f}",
        ]
    assert "accuracy" not in page.locator("body").inner_text().lower()
    assert not errors
    page.close()
