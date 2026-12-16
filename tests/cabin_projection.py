"""Optional UI check. Run python tests/cabin_projection.py with Playwright and Chromium.

This uses only synthetic data and the vendored Three.js, with no network access.
"""
import os
import shutil
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import fjord

ARCHIVE = {
    "daily": [{"date": "2025-02-12", "steps": 0, "resting_hr": 58}],
    "sleep": [{"date": "2025-02-13", "total_min": 408}],
    "activities": [],
    "coverage": {"activities": ["2025-02-12"]},
}
THREE = (ROOT / "fjord" / "vendor" / "three.min.js").read_bytes()


def check(browser, width, live):
    touch = width < 510
    page = browser.new_page(viewport={"width": width, "height": 820}, has_touch=touch,
                            is_mobile=touch, reduced_motion="reduce")
    page.set_default_timeout(30000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def route(request):
        if live and request.request.url == "https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.min.js":
            request.fulfill(body=THREE, content_type="application/javascript",
                            headers={"Access-Control-Allow-Origin": "*"})
        else:
            request.abort()

    page.route("**/*", route)
    page.set_content('<meta name="viewport" content="width=device-width,initial-scale=1">'
                     + fjord.widget([ARCHIVE]))
    page.locator("[data-kind=console]" if live else "#stillOpen").wait_for()
    rect = page.locator("#stage").bounding_box()
    activate = page.touchscreen.tap if touch else page.mouse.click
    activate(rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2)
    panel = page.locator("#watchPanel")
    panel.wait_for()
    assert "6时48分" in panel.inner_text()
    page.locator("#previousDay").click()
    assert "0 步" in panel.inner_text()
    page.locator("#second").click()
    assert "尚未导入" in panel.inner_text() and "0 步" not in panel.inner_text()
    page.keyboard.press("Escape")
    assert not panel.is_visible()
    page.locator("#openWatch").click()
    assert panel.is_visible()
    page.locator("#closeWatch").click()
    assert not panel.is_visible() and not errors, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        executable = os.environ.get("CHROMIUM_PATH") or shutil.which("chromium")
        browser = p.chromium.launch(executable_path=executable, args=[
            "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"
        ])
        for size, webgl in [(345, False), (736, False), (390, True), (736, True)]:
            check(browser, size, webgl)
            print(size, "WebGL" if webgl else "offline", "passed", flush=True)
        browser.close()
