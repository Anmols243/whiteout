"""Use the pinned Playwright dependency to test the packaged app over HTTP."""

import zipfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

import pytest
from playwright.sync_api import expect, sync_playwright

from release.build import ALLOWLIST, build
from whiteout.export import _browser_path

# Generated live data served beside the verified ZIP, never inside it.
GENERATED = frozenset({"live/ledger.json"})


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass


@pytest.fixture(scope="module")
def preview(tmp_path_factory):
    folder = tmp_path_factory.mktemp("public-release")
    bundle_file = folder / "whiteout.zip"
    build(bundle_file)
    with zipfile.ZipFile(bundle_file) as bundle:
        for mount in (folder / "site", folder / "site" / "whiteout"):
            bundle.extractall(mount)
    handler = partial(QuietHandler, directory=folder / "site")
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            thread.join()


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as driver:
        engine = driver.chromium.launch(executable_path=_browser_path())
        yield engine
        engine.close()


@pytest.mark.parametrize("width, mount, system", [(1366, "/", "light"), (375, "/whiteout/", "dark")])
def test_theme_opens_with_system_preference_and_remembers_override(browser, preview, width, mount, system):
    page = browser.new_page(viewport={"width": width, "height": 860}, color_scheme=system)
    try:
        page.goto(preview + mount)
        toggle = page.get_by_role("switch", name="Light theme")
        expect(toggle).to_be_visible(timeout=2000)
        expect(toggle).to_have_attribute("aria-checked", str(system == "light").lower())
        expect(page.locator("html")).to_have_css("color-scheme", system)
        chosen = "light" if system == "dark" else "dark"
        toggle.press("Space")
        expect(toggle).to_have_attribute("aria-checked", str(chosen == "light").lower())
        expect(page.locator("html")).to_have_css("color-scheme", chosen)
        page.reload()
        expect(toggle).to_have_attribute("aria-checked", str(chosen == "light").lower())
        expect(page.locator("html")).to_have_css("color-scheme", chosen)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    finally:
        page.close()


def test_saved_theme_is_applied_before_body_render(browser, preview):
    page = browser.new_page(color_scheme="light", reduced_motion="reduce")
    try:
        page.add_init_script("""(() => {
          new MutationObserver(() => {
            if (!document.body) return;
            window.themeWhenBodyAppeared ??= document.documentElement.dataset.theme ?? "unset";
          }).observe(document, { childList: true, subtree: true });
        })();""")
        page.goto(preview + "/")
        page.get_by_role("switch", name="Light theme").click(timeout=2000)
        page.reload()
        assert page.evaluate("themeWhenBodyAppeared") == "dark"
        expect(page.locator("html")).to_have_css("color-scheme", "dark")
    finally:
        page.close()


def test_daylight_dial_responds_to_drag_and_keyboard(browser, preview):
    page = browser.new_page(color_scheme="dark", reduced_motion="reduce")
    try:
        page.goto(preview + "/")
        dial = page.get_by_role("switch", name="Light theme")
        expect(dial).to_be_visible(timeout=2000)
        expect(dial).to_have_attribute("aria-checked", "false")
        box = dial.bounding_box()
        center_x = box["x"] + box["width"] / 2
        y = box["y"] + box["height"] / 4
        page.mouse.move(center_x - box["width"] / 4, y)
        page.mouse.down()
        page.mouse.move(center_x + box["width"] / 4, y, steps=6)
        page.mouse.up()
        expect(dial).to_have_attribute("aria-checked", "true")
        expect(page.locator("html")).to_have_css("color-scheme", "light")
        dial.press("Home")
        expect(dial).to_have_attribute("aria-checked", "false")
        expect(page.locator("html")).to_have_css("color-scheme", "dark")
    finally:
        page.close()


@pytest.mark.parametrize("width", [1366, 375])
def test_what_if_shows_cedar_decision_for_selected_archived_hour(browser, preview, width, tmp_path):
    page = browser.new_page(viewport={"width": width, "height": 860}, timezone_id="America/Chicago",
                            is_mobile=width == 375, has_touch=width == 375, reduced_motion="reduce")
    paths, errors = [], []
    page.on("request", lambda request: paths.append(urlsplit(request.url).path))
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        page.goto(preview + "/whiteout/")
        expect(page.locator("#hero")).to_be_enabled()
        panel = page.get_by_role("region", name="What if you left at a different hour?")
        picker = panel.get_by_label("Archived issue hour")
        expect(picker).to_be_enabled()
        expect(picker.locator("option")).to_have_count(5)
        expect(panel).to_contain_text("No operational, travel or flight use.")
        picker.focus()
        picker.press("Home")
        picker.press("ArrowDown")
        picker.press("Enter")
        expect(picker).to_have_value("2025-12-01T00:00:00Z")
        expect(panel.locator("#what-if-result")).to_have_text("Forecast withheld")
        expect(panel).to_contain_text("ShowForecast · Deny · MissingObservation")
        assert "%" not in panel.inner_text()

        picker.select_option("2025-12-28T18:00:00Z")
        expect(panel.locator("#what-if-target")).to_have_text("29 Dec 2025, 01:30 IST")
        expect(panel.locator("#what-if-result")).to_have_text("60.0%")
        expect(panel).to_contain_text("ReleaseModel · Allow · ValidatedRelease")
        expect(panel).to_contain_text("ShowForecast · Allow · EligibleIssue")
        assert "/whiteout/cedar_wasm_bg.wasm" in paths
        panel.screenshot(path=tmp_path / f"what-if-{width}.png", animations="disabled")

        picker.select_option("2026-01-07T17:00:00Z")
        expect(panel.locator("#what-if-result")).to_have_text("<0.1%")
        # The planner must not switch cases or fetch its own target.
        expect(page.locator("#actual")).to_contain_text("250 m")
        assert [p for p in paths if "/truth/" in p] == ["/whiteout/truth/2025122818.json"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors
    finally:
        page.close()


def test_what_if_never_displays_score_when_cedar_is_unavailable(browser, preview):
    page = browser.new_page()
    try:
        page.route("**/cedar_wasm_bg.wasm", lambda route: route.abort())
        page.goto(preview + "/", wait_until="domcontentloaded")
        picker = page.get_by_label("Archived issue hour")
        expect(picker).to_be_enabled()
        picker.select_option("2025-12-28T18:00:00Z")
        panel = page.locator("#what-if")
        # The worker may take up to ten seconds to fail closed.
        expect(panel.locator("#what-if-result")).to_have_text("Forecast withheld", timeout=15000)
        expect(panel).to_contain_text("Cedar authorization was unavailable")
        assert "%" not in panel.inner_text()
    finally:
        page.close()


@pytest.mark.parametrize("width", [1366, 375])
def test_failure_gallery(browser, preview, width, tmp_path):
    page = browser.new_page(viewport={"width": width, "height": 860},
                            is_mobile=width == 375, has_touch=width == 375, reduced_motion="reduce")
    try:
        page.goto(preview + "/#failure-gallery")
        gallery = page.get_by_role("region", name="Failure gallery")
        expect(gallery.locator(".gallery-issue")).to_have_count(7)
        misses = gallery.get_by_role("region", name="Worst issued misses")
        expect(misses.locator("time")).to_have_text(["7 Jan 2026, 22:30", "11 Jan 2026, 02:30", "10 Jan 2026, 05:30"])
        expect(misses).to_contain_text("66.67%, 95% interval 51.40% to 78.26%")
        onsets = gallery.get_by_role("region", name="Onset cases")
        expect(onsets.locator(".gallery-issue").first).to_contain_text("After 1 h 500 m After 2 h 250 m")
        expect(onsets).to_contain_text("23.81% to 66.67%")
        expect(onsets).to_contain_text("12.49% to 41.67%")
        seeded = gallery.get_by_role("region", name="Seeded random days")
        expect(seeded.locator("time")).to_have_text(["19 Jan 2026, 23:30", "29 Dec 2025, 23:30"])
        results = page.locator("#comparison")
        for value in ("Detection evidence was ambiguous.", "Whiteout 40 · Persistence 45", "Whiteout 40 · Persistence 37"):
            expect(results).to_contain_text(value)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        gallery.screenshot(path=tmp_path / f"gallery-{width}.png", animations="disabled")
    finally:
        page.close()


@pytest.mark.parametrize("mount", ["/", "/whiteout/"])
@pytest.mark.parametrize("width", [1366, 375])
def test_packaged_replay(browser, preview, mount, width, tmp_path):
    page = browser.new_page(
        viewport={"width": width, "height": 860},
        timezone_id="America/Chicago",
        is_mobile=width == 375,
        has_touch=width == 375,
    )
    paths, errors = [], []
    page.on("request", lambda request: paths.append(request.url))
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda response: errors.append(f"HTTP {response.status} {response.url}")
            if not response.ok and not response.url.endswith("/live/ledger.json") else None)
    page.goto(preview + mount)

    def truth_requests():
        return [url for url in paths if "/truth/" in url]

    def screenshot(name):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=tmp_path / f"{name}.png", full_page=True, animations="disabled")

    expect(page.locator("#film + main > :first-child")).to_have_id("today")
    expect(page.locator("#film .film-word")).to_be_in_viewport()
    expect(page.locator("#today-heading")).not_to_be_in_viewport()
    expect(page.locator('.rail a[href="#film"] + a[href="#today"] + a[href="#what-if"]')).to_have_count(1)
    jump = page.locator('#film a[href="#today"]')
    expect(jump).to_be_in_viewport()
    jump.press("Enter")
    expect(page.locator("#today-heading")).to_be_in_viewport()
    expect(page.locator("#today + #what-if ~ #instrument")).to_have_count(1)
    expect(page.locator(".notice")).to_contain_text("No operational")
    expect(page.locator("[data-call], #action, #reset, #you, .dock, .story")).to_have_count(0)
    for phrase in ("your call", "commit forecast", "reveal actual", "sealed", "future hidden"):
        assert phrase not in page.locator("body").inner_text().lower()

    def check_case(verdict, decision, actual, filename):
        expect(page.locator("#verdict")).to_have_text(verdict)
        expect(page.locator("#policy")).to_contain_text("Cedar WASM")
        expect(page.locator("#policy")).to_contain_text("ReleaseModel · Allow · ValidatedRelease")
        expect(page.locator("#policy")).to_contain_text(decision)
        expect(page.locator("#actual")).to_contain_text(actual)
        assert truth_requests()[-1] == preview + mount + "truth/" + filename

    check_case("60.0% risk", "ShowForecast · Allow · EligibleIssue", "250 m · Below 500 m", "2025122818.json")
    expect(page.locator("#reading")).to_have_text("600 m")
    expect(page.locator("#target")).to_have_text("29 Dec 2025, 01:30 IST")
    expect(page.locator("#drivers li")).to_have_count(6)
    expect(page.locator("#probe-risk")).to_have_text("60.0%")
    expect(page.locator("#plot")).to_have_accessible_name("Visibility history in metres")
    expect(page.locator("#reason")).to_have_text("Low visibility alert at the fixed cutoff.")
    expect(page.locator("#policy")).to_contain_text("159")
    expect(page.locator("#target")).to_have_text("29 Dec 2025, 01:30 IST")
    screenshot("featured")
    page.locator("#sandbox summary").press("Enter")
    expect(page.locator("#minimum")).to_have_value("160")
    page.locator("#apply").press("Enter")
    expect(page.locator("#sandbox-result")).to_have_text("ShowForecast · Deny · SandboxSupport")
    expect(page.locator("#verdict")).to_have_text("60.0% risk")
    expect(page.locator("#policy")).to_contain_text("ShowForecast · Allow · EligibleIssue")
    assert len(truth_requests()) == 1
    screenshot("sandbox")

    page.locator("#abstention").press("Enter")
    check_case("Withheld", "ShowForecast · Deny · MissingObservation", "1,600 m · At or above 500 m", "2025120100.json")
    expect(page.locator("#description")).to_contain_text("Missing")
    expect(page.locator("#sandbox")).to_be_hidden()
    expect(page.locator("#why-body")).to_be_hidden()
    expect(page.locator("#probe")).to_be_hidden()
    assert "%" not in page.locator("#instrument").inner_text()
    screenshot("abstention")

    page.locator("#worst").press("Enter")
    check_case("<0.1% risk", "ShowForecast · Allow · EligibleIssue", "100 m · Below 500 m", "2026010717.json")
    expect(page.locator("#reason")).to_have_text("No low visibility alert at the fixed cutoff.")
    expect(page.locator("#context")).to_contain_text("Worst issued miss")
    expect(page.locator("#model")).to_contain_text("Miss")

    page.locator("#random").press("Enter")
    check_case("<0.1% risk", "ShowForecast · Allow · EligibleIssue", "1,800 m · At or above 500 m", "2026011918.json")
    expect(page.locator("#issued")).to_have_text("19 Jan 2026, 23:30 IST")
    expect(page.locator("#context")).not_to_contain_text("miss")
    expect(page.locator("#random")).to_be_focused()
    assert len(truth_requests()) == 4
    page.get_by_role("link", name="Compare results", exact=True).press("Enter")
    results = page.locator("#comparison")
    for value in (
        "35.26% Brier skill", "18.90% to 46.48%", "10 of 22", "23.81% to 66.67%", "10 of 40",
        "12.49% to 41.67%", "Whiteout 40 · Persistence 45", "Whiteout 40 · Persistence 37",
        "−13.34 to +13.68", "1,333 of 1,424", "released 1,304",
    ):
        expect(results).to_contain_text(value)
    page.get_by_text("Calibration by forecast bin", exact=True).press("Enter")
    expect(results.get_by_text("0–99 permille", exact=False)).to_be_visible()
    expect(results.get_by_text("8.47% to 32.43%", exact=False)).to_be_visible()
    expect(results.get_by_text("51.03% to 75.50%", exact=False)).to_be_visible()
    for mean_with_interval in (
        "0.42% (0.30% to 0.53%)", "18.39% (16.95% to 19.91%)", "67.90% (60.95% to 73.36%)",
    ):
        expect(results.get_by_text(f"Mean forecast {mean_with_interval}", exact=False)).to_be_visible()
    screenshot("results")
    assert preview + mount + "cedar_wasm_bg.wasm" in paths
    assert all(url.startswith(preview + mount) for url in paths)
    for url in paths:
        asset = Path(urlsplit(url).path.removeprefix(mount) or "index.html").as_posix()
        assert asset in ALLOWLIST or asset in GENERATED
    assert not errors
    page.close()


@pytest.mark.parametrize(
    "field,value",
    [
        ("modelHash", None), ("policyHash", None), ("digest", None), ("truthHash", None),
        ("modelHash", "not-a-hash"), ("policyHash", "not-a-hash"), ("digest", "not-a-hash"),
        ("truthHash", "f" * 63 + "\n"), ("duplicate", None),
    ],
)
def test_rejects_missing_or_invalid_manifest_digest(browser, preview, field, value):
    page = browser.new_page()
    paths = []
    page.on("request", lambda request: paths.append(urlsplit(request.url).path))

    def serve_manifest(route):
        response = route.fetch(max_redirects=0)
        manifest = response.json()
        if field == "duplicate":
            manifest["issues"].append(manifest["issues"][0].copy())
        else:
            target = manifest["issues"][0] if field in ("digest", "truthHash") else manifest
            if value is None:
                del target[field]
            else:
                target[field] = value
        route.fulfill(response=response, json=manifest)

    page.route(preview + "/manifest.json", serve_manifest)
    page.goto(preview + "/")
    expect(page.locator("#stage")).to_have_text("Replay unavailable")
    expect(page.locator("#hero")).to_be_disabled()
    expect(page.locator("#actual")).to_be_empty()
    assert "/model.json" not in paths
    assert not any(path.startswith(("/issues/", "/truth/")) for path in paths)
    page.close()


def test_tampered_truth_is_never_shown(browser, preview):
    page = browser.new_page()
    truth_requests = []
    truth_url = preview + "/truth/2025122818.json"

    def serve_changed_truth(route):
        truth_requests.append(route.request.url)
        response = route.fetch(max_redirects=0)
        truth = response.json()
        truth["metres"] = 300
        route.fulfill(response=response, json=truth)

    page.route(truth_url, serve_changed_truth)
    page.goto(preview + "/")
    expect(page.locator("#stage")).to_have_text("Actual unavailable")
    expect(page.locator("#actual")).to_have_text("No exact pair available")
    expect(page.locator("#description")).not_to_contain_text("300 m")
    assert truth_requests == [truth_url]
    page.close()
