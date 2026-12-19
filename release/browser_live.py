"""Live ledger panel states in the packaged page, desktop and phone."""

import shutil
import subprocess
import time
import zipfile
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


@pytest.fixture(scope="module")
def site(tmp_path_factory):
    folder = tmp_path_factory.mktemp("live-release")
    build(folder / "whiteout.zip")
    with zipfile.ZipFile(folder / "whiteout.zip") as bundle:
        bundle.extractall(folder / "site")
    (folder / "site/live").mkdir()
    fixtures = folder / "fixtures"
    subprocess.run(["node", str(ROOT / "live/test/make-fixtures.cjs"), str(fixtures), str(int(time.time() * 1000))],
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
    page.goto(url)
    state, text = STATES[fixture]
    card = page.locator("#today-latest")
    expect(card).to_have_attribute("data-state", state)
    expect(card).to_contain_text(text)
    # The replay still loads beside the panel.
    expect(page.locator("#hero")).to_be_enabled()
    expect(page.locator("#comparison")).to_contain_text("35.26% Brier skill")
    rows = page.locator("#ledger-rows tr")
    if state in ("released", "withheld", "stale"):
        expect(rows).to_have_count(3 if state != "stale" else 2)
        expect(page.locator("#ledger-rows")).to_contain_text("False alert")
        expect(page.locator("#ledger-rows")).to_contain_text("Withheld, low visibility observed")
    else:
        expect(page.locator("#ledger-wrap")).to_be_hidden()
    if state == "withheld":
        expect(card).not_to_contain_text("%")
    width_px = page.evaluate("document.documentElement.scrollWidth")
    assert width_px <= width, "panel causes horizontal overflow"
    shots = ROOT / "local/live/screens"
    shots.mkdir(parents=True, exist_ok=True)
    page.locator("#today").screenshot(path=str(shots / f"today-{state}-{width}.png"))
    assert not errors
    page.close()
