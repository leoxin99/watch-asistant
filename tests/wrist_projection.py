"""Run python tests/wrist_projection.py PATH_TO_WRIST after installing Playwright.

Read-only, synthetic browser checks. Blocks all network traffic. The asset
directory comes from the revision listed in docs/fjord.md.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import wrist_cabin

RECORD = {
    "daily": [{"date": "2025-02-12", "steps": 4567, "unknown": "not-for-display"}],
    "sleep": [{"date": "2025-02-13", "start": "2025-02-12 23:04",
               "end": "2025-02-13 06:51", "total_min": 452}],
    "activities": [{"id": "hidden-id", "type": "run</script><img src=x onerror=window.injected=1>",
                    "start_local": "2025-02-12 17:22", "duration_sec": 1500}],
    "coverage": {"activities": ["2025-02-12"]},
}


def test_package(client):
    html = wrist_cabin.build(client)
    assert '"mode":"demo"' in html and '"records":[]' in html
    assert "useWatchSummary" in html and "not-for-display" not in html
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        for name in wrist_cabin.ASSETS:
            shutil.copyfile(client / name, root / name)
        (root / "engine.js").write_text("untrusted", encoding="utf-8")
        try:
            wrist_cabin.build(root)
        except ValueError as error:
            assert "Unrecognised dashboard" in str(error)
        else:
            raise AssertionError("Unreviewed client should be rejected")
    return html


def check(browser, html, width, webgl):
    touch = width < 600
    page = browser.new_page(viewport={"width": width, "height": 820}, has_touch=touch,
                            is_mobile=touch, reduced_motion="reduce")
    errors, requests = [], []
    page.set_default_timeout(30000)
    page.on("pageerror", lambda error: errors.append(str(error)))

    def block(route):
        requests.append(route.request.resource_type)
        route.abort()

    page.route("**/*", block)
    if not webgl:
        disable = "<script>HTMLCanvasElement.prototype.getContext=()=>null</script>"
        html = html.replace("<head>", "<head>" + disable, 1)
    page.set_content(html)

    def tap(target):
        target.tap() if touch else target.click()

    def launch():
        date = page.locator(".date-picker").input_value()
        tap(page.locator("#viewWrist"))
        child = page.frame_locator("#dashboard iframe")
        child.locator("#asOf").wait_for(state="attached")
        assert child.locator("#asOf").input_value() == date
        return child

    control = page.locator("[data-kind=console]" if webgl else "#stillWatch")
    control.wait_for()
    click = page.touchscreen.tap if touch else page.mouse.click
    click(width / 2, 410)
    viewer = launch()
    assert "示例" in viewer.locator("#source").inner_text()
    assert viewer.locator(".stage").count() == 1
    tap(viewer.locator('a[href="#trend"]'))
    assert viewer.locator("#main h1").inner_text() == "个人趋势"
    tap(page.locator("#dashboard .viewHeader button"))
    page.locator("#dashboard").wait_for(state="detached")
    tap(page.locator("#close"))
    tap(control)
    page.locator("#viewWrist").wait_for()
    tap(page.locator("#close"))
    if not webgl:
        tap(page.locator("#bay"))
        assert not control.is_visible()
        tap(page.locator("#home"))
        tap(page.locator("#files"))
        with page.expect_file_chooser() as chosen:
            tap(page.get_by_text("导入 JSON", exact=True).first)
        chosen.value.set_files({"name": "sample.json", "mimeType": "application/json",
                                "buffer": json.dumps(RECORD).encode()})
        viewer = launch()
        assert "4,567" in viewer.locator("#main").inner_text()
        assert not viewer.locator('img[src="x"]').count()
        tap(viewer.locator('a[href="#train"]'))
        assert "not-for-display" not in viewer.locator("body").inner_text()
        assert "hidden-id" not in viewer.locator("body").inner_text()
        tap(viewer.locator(".logo"))
        page.locator("#dashboard").wait_for(state="detached")
        tap(page.locator(".tabs button").nth(1))
        viewer = launch()
        assert "示例" in viewer.locator("#source").inner_text()
        assert "4,567" not in viewer.locator("#main").inner_text()
    assert not errors and not requests, (errors, requests)
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("client", type=Path)
    cli = parser.parse_args()
    contents = test_package(cli.client)
    with sync_playwright() as api:
        engine = api.chromium.launch(
            executable_path=os.environ.get("CHROMIUM") or shutil.which("chromium"),
            args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"],
        )
        for size, live in [(320, False), (360, True), (1024, True)]:
            check(engine, contents, size, live)
            print(size, "WebGL" if live else "still", "passed", flush=True)
        engine.close()
