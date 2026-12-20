"""Live ledger panel states in the packaged page, desktop and phone."""

import json
import shutil
import subprocess
import zipfile
from datetime import datetime, timedelta
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import pytest
from playwright.sync_api import expect, sync_playwright

from release.browser_replay import QuietHandler
from release.build import build
from whiteout.export import _browser_path

ROOT = Path(__file__).resolve().parents[1]
CEDAR = ROOT / "live/node_modules/@cedar-policy/cedar-wasm"
pytestmark = pytest.mark.skipif(not CEDAR.is_dir(), reason="run npm ci in live/ first")
# At 23:00 UTC the standard fog input releases a non-alert. The older
# false-alert scene must still be present in this ledger.
FIXTURE_NOW = datetime.fromisoformat("2026-12-19T23:45:00+00:00")


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    folder = tmp_path_factory.mktemp("live-release")
    build(folder / "whiteout.zip")
    with zipfile.ZipFile(folder / "whiteout.zip") as bundle:
        bundle.extractall(folder / "site")
    (folder / "site/live").mkdir()
    fixtures = folder / "fixtures"
    subprocess.run(["node", str(ROOT / "live/test/make-fixtures.cjs"), str(fixtures),
                    str(int(FIXTURE_NOW.timestamp() * 1000))],
                   check=True, timeout=120)
    handler = partial(QuietHandler, directory=folder / "site")
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/", folder / "site/live/ledger.json", fixtures
        finally:
            server.shutdown()
            thread.join()


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as driver:
        engine = driver.chromium.launch(executable_path=_browser_path())
        yield engine
        engine.close()


STATES = {
    "released": ("released", "Cedar released the forecast"),
    "withheld": ("withheld", "Denied by MissingObservation"),
    "stale": ("stale", "No new entry since"),
    "tampered": ("invalid", "failed its integrity check"),
    None: ("unavailable", "not published on this host"),
}


def test_live_panel_marks_three_hour_old_issue_stale(browser, site):
    url, ledger, fixtures = site
    shutil.copyfile(fixtures / "released.json", ledger)
    issue = json.loads(ledger.read_text(encoding="utf-8"))["records"][-1]["issue_utc"]
    simulated_now = datetime.fromisoformat(issue) + timedelta(hours=3)
    page = browser.new_page()
    try:
        page.clock.set_fixed_time(simulated_now)
        page.goto(url)
        expect(page.locator("#today-latest")).to_have_attribute("data-state", "stale")
    finally:
        page.close()


def test_summary_counts_unavailable_targets_separately(browser, site):
    url, ledger, fixtures = site
    data = json.loads((fixtures / "released.json").read_bytes())
    data["records"][0]["verification"] = {"status": "unavailable"}
    ledger.write_text(json.dumps(data), encoding="utf-8")
    page = browser.new_page()
    try:
        page.clock.set_fixed_time(FIXTURE_NOW)
        page.goto(url)
        expect(page.locator("#ledger-stats dd")).to_have_text(["3", "1", "1", "1", "33.3%"])
        expect(page.locator("#missing-targets")).to_contain_text("1")
        unavailable = page.locator("#ledger-rows tr").filter(has_text="No report at the target time")
        expect(unavailable.locator('[data-label="Observed 2 h later"]')).to_have_text("Unavailable")
        data["records"] = []
        ledger.write_text(json.dumps(data), encoding="utf-8")
        page.reload()
        expect(page.locator("#today-latest")).to_have_attribute("data-state", "empty")
        expect(page.locator("#ledger-stats")).to_be_hidden()
    finally:
        page.close()


def test_live_panel_keeps_newest_issue_first_after_a_late_append(browser, site):
    url, ledger, fixtures = site
    shutil.copyfile(fixtures / "delayed.json", ledger)
    records = json.loads(ledger.read_text(encoding="utf-8"))["records"]
    newest = datetime.fromisoformat(records[-2]["issue_utc"]) + timedelta(hours=5, minutes=30)
    stamp = f"{newest.day} {newest:%b}, {newest:%H:%M} IST"
    page = browser.new_page()
    try:
        page.clock.set_fixed_time(FIXTURE_NOW)
        page.goto(url)
        headings = page.locator("#today-latest h2")
        expect(headings).to_have_count(2)
        expect(headings.first).to_contain_text(stamp)
        page.locator("#today summary").click()
        expect(page.locator("#ledger-rows tr").first.get_by_role("rowheader")).to_have_text(stamp)
        trend = page.locator("#ledger-trend")
        expect(trend).to_have_accessible_name(
            "Forecast probability by issue, oldest first: 60.0%, withheld, 44.4%, 32.5%."
        )
        expect(trend.locator("circle")).to_have_count(3)
        expect(trend.locator("line")).to_have_count(1)
    finally:
        page.close()


@pytest.mark.parametrize("width", [1366, 375])
@pytest.mark.parametrize("fixture", list(STATES))
def test_live_panel_state(browser, site, fixture, width):
    url, ledger, fixtures = site
    if fixture is None:
        ledger.unlink(missing_ok=True)
    else:
        shutil.copyfile(fixtures / f"{fixture}.json", ledger)
    page = browser.new_page(viewport={"width": width, "height": 860}, is_mobile=width == 375, has_touch=width == 375)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.clock.set_fixed_time(FIXTURE_NOW)
    page.goto(url)
    state, text = STATES[fixture]
    card = page.locator("#today-latest")
    expect(card).to_have_attribute("data-state", state)
    expect(card).to_contain_text(text)
    # The replay still loads beside the panel.
    expect(page.locator("#hero")).to_be_enabled()
    expect(page.locator("#comparison")).to_contain_text("35.26% Brier skill")
    rows = page.locator("#ledger-rows tr")
    stats = page.locator("#ledger-stats")
    if state in ("released", "withheld", "stale"):
        expect(stats).to_be_visible()
        expect(stats.locator("dt")).to_have_text(["Issued", "Verified", "Pending", "Withheld", "Abstention rate"])
        expected = {
            "released": ["3", "2", "1", "1", "33.3%"],
            "withheld": ["3", "2", "1", "2", "66.7%"],
            "stale": ["2", "2", "0", "1", "50.0%"],
        }
        expect(stats.locator("dd")).to_have_text(expected[state])
        expect(stats.locator("svg circle")).to_have_count(2 if state == "released" else 1)
        expect(stats.locator("svg line")).to_have_count(0)
        expect(rows.first).to_be_hidden()
        page.locator("#today summary").click()
        expect(rows.first).to_be_visible()
        expect(rows).to_have_count(3 if state != "stale" else 2)
        expect(page.locator("#ledger-rows")).to_contain_text("False alert")
        expect(page.locator("#ledger-rows")).to_contain_text("Withheld, low visibility observed")
    else:
        expect(stats).to_be_hidden()
        expect(page.locator("#ledger-wrap")).to_be_hidden()
    if state == "released":
        for value in ("600 m", "32.5%", "34.9%", "No alert", "04:30 IST", "06:30 IST",
                      "ValidatedRelease", "EligibleIssue"):
            assert value in card.inner_text()
    if state == "withheld":
        expect(card).to_contain_text("17 Dec, 23:30 IST")
        expect(card).not_to_contain_text("%")
    width_px = page.evaluate("document.documentElement.scrollWidth")
    assert width_px <= width, "panel causes horizontal overflow"
    shots = ROOT / "local/live/screens"
    shots.mkdir(parents=True, exist_ok=True)
    page.locator("#today").screenshot(path=str(shots / f"today-{state}-{width}.png"))
    assert not errors
    page.close()


def test_open_tab_expires_at_target_then_goes_stale(browser, site):
    url, ledger, fixtures = site
    shutil.copyfile(fixtures / "released.json", ledger)
    page = browser.new_page()
    try:
        page.clock.install(time=FIXTURE_NOW)
        page.goto(url)
        card = page.locator("#today-latest")
        expect(card).to_contain_text("32.5%")
        page.clock.fast_forward("01:15:00")
        expect(card).to_have_attribute("data-state", "expired")
        expect(card).not_to_contain_text("%")
        page.clock.fast_forward("00:31:00")
        expect(card).to_have_attribute("data-state", "stale")
        expect(card).not_to_contain_text("%")
    finally:
        page.close()


@pytest.mark.parametrize("width", [1366, 375])
def test_visibility_change_uses_issue_history_and_leaves_release_alone(browser, site, width):
    url, ledger, fixtures = site
    shutil.copyfile(fixtures / "delayed.json", ledger)
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width == 375)
    try:
        page.clock.set_fixed_time(FIXTURE_NOW)
        page.goto(url)
        group = page.get_by_role("group", name="Observed visibility change")
        expect(group).to_be_visible(timeout=2000)
        result = group.get_by_role("status")
        expect(result).to_contain_text("Down 50 m")
        expect(result).to_contain_text("650 m · 20 Dec, 03:30 IST")
        group.get_by_role("radio", checked=True).press("ArrowRight")
        expect(result).to_contain_text("Down 200 m")
        expect(result).to_contain_text("800 m · 20 Dec, 02:30 IST")
        choice = group.get_by_text("3 h earlier")
        if width == 375:
            choice.tap()
        else:
            choice.click()
        expect(result).to_contain_text("Down 600 m")
        expect(result).to_contain_text("1,200 m · 20 Dec, 01:30 IST")
        for value in ("32.5%", "No alert", "34.9%", "ValidatedRelease", "EligibleIssue"):
            expect(page.locator("#today-latest")).to_contain_text(value)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    finally:
        page.close()


def test_visibility_change_respects_missing_and_bounded_reports(browser, site):
    url, ledger, fixtures = site
    page = browser.new_page()
    try:
        page.clock.set_fixed_time(FIXTURE_NOW)
        group = page.get_by_role("group", name="Observed visibility change")
        result = group.get_by_role("status")
        shutil.copyfile(fixtures / "withheld.json", ledger)
        page.goto(url)
        expect(result).to_contain_text("Down 50 m", timeout=2000)
        group.get_by_text("3 h earlier").click()
        expect(result).to_contain_text("No report")
        expect(result).to_contain_text("01:30 IST")
        expect(result).not_to_contain_text("Down")
        expect(page.locator("#today-latest")).not_to_contain_text("%")
        shutil.copyfile(fixtures / "limits.json", ledger)
        page.reload()
        expect(result).to_contain_text("Unchanged")
        for hours, bound in [(2, "10 km or more"), (3, "below 50 m")]:
            group.get_by_text(f"{hours} h earlier").click()
            expect(result).to_contain_text(bound)
            expect(result).to_contain_text("Exact change unavailable")
    finally:
        page.close()


def test_failed_source_is_not_a_cedar_denial(browser, site):
    url, ledger, fixtures = site
    shutil.copyfile(fixtures / "pipeline.json", ledger)
    page = browser.new_page()
    try:
        page.clock.set_fixed_time(FIXTURE_NOW)
        page.goto(url)
        card = page.locator("#today-latest")
        expect(card).to_have_attribute("data-state", "withheld")
        text = card.inner_text()
        for value in ("Pipeline", "Chance of visibility below 500 m", "Unavailable", "No previous release", "2 h"):
            assert value in text
        assert "Denied" not in text and "%" not in text
        expect(card.get_by_role("radio")).to_have_count(0)
    finally:
        page.close()


@pytest.mark.parametrize("fault", ["truthy", "absent", "missing", "denial", "unnamed", "diagnostics", "errors"])
def test_hash_valid_record_requires_clean_cedar_release(browser, site, fault):
    url, ledger, fixtures = site
    shutil.copyfile(fixtures / f"invalid-{fault}.json", ledger)
    page = browser.new_page()
    try:
        page.clock.set_fixed_time(FIXTURE_NOW)
        page.goto(url)
        card = page.locator("#today-latest")
        expect(card).to_have_attribute("data-state", "invalid", timeout=2000)
        expect(card).to_contain_text("failed its integrity check")
        expect(page.locator("#ledger-stats")).to_be_hidden()
        expect(page.locator("#ledger-wrap")).to_be_hidden()
        assert "%" not in page.locator("#today").inner_text()
    finally:
        page.close()
