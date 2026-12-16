"""Check the offline HTML in a browser using synthetic meals, workouts and photos only."""

from argparse import ArgumentParser
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def exercise(page, source, width, shots):
    errors = []
    page.set_default_timeout(7000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: errors.append("Unexpected network request to " + r.url[:25]))
    page.on("dialog", lambda d: d.accept())
    page.set_content(source)
    phone = page.locator("#phone")

    def capture(name):
        assert not errors, errors
        assert page.evaluate("""() => {
            const el=document.querySelector('#scroll');
            return el.scrollWidth<=el.clientWidth+1 && ![...document.images].some(e=>e.complete&&!e.naturalWidth);
        }"""), name
        if shots and width in (390, 430):
            page.locator("#toast").filter(has_text="已改示例").wait_for(state="hidden")
            page.screenshot(path=shots / f"{name}-{width}.png")

    capture("today")
    assert "42" in phone.inner_text() and "8426" in phone.inner_text().replace(",", "")
    if width >= 900:
        page.click("#tryMeal")
    else:
        page.click('[data-action="meal"]')
    capture("photo")
    page.click(".shutter")
    assert "620" in phone.inner_text()
    capture("meal")
    page.click("[data-action=weight]")
    page.fill(".sheet input", "500")
    capture("grams")
    page.click("[data-action=revise].strong")
    assert "689" in phone.inner_text()
    capture("weighed")
    page.click("[data-action=save]")
    assert "已记 2 餐" in phone.inner_text()
    page.click(".food-total")
    capture("diary")
    page.locator("[data-action=meal]").filter(has_text="鸡腿饭").first.click()
    assert "500" in phone.inner_text()
    page.click("#head button")
    page.click("#head button")
    page.click(".hero")
    capture("sleep")
    page.click("#head button")
    page.locator("#tabbar button").nth(1).click()
    capture("workouts")
    page.click("[data-action=details]")
    page.locator("[data-action=focus]").first.click()
    capture("source")
    page.locator("[data-action=openSession]").first.click()
    capture("lift")
    page.locator("[data-action=edit]").first.click()
    capture("edit")
    page.select_option("select", "2")
    page.click("button.field")
    capture("choose")
    page.get_by_text("上斜杠铃卧推", exact=True).first.click()
    page.fill("input[data-key=kg]", "40.5")
    capture("one")
    page.click("[data-action=save]")
    assert "40.5" in phone.inner_text()
    capture("changed")
    page.click("[data-action=reset]")
    assert "40.5" not in phone.inner_text()
    page.click("#head button")
    page.locator("#tabbar button").last.click()
    capture("trends")
    assert "晚练后的睡眠平均短 18 分钟" in phone.inner_text()
    page.click('[data-span="90"]')
    assert page.locator(".bar").count() == 90
    page.click("[data-action=pairs]")
    page.click("[data-action=dates]")
    page.locator("[data-action=record]").first.click()
    page.click("#head button")
    page.click(".watch")
    assert page.locator("#guide").is_visible()
    page.click("#guide button")
    assert not errors, errors


def cost(page):
    page.set_content((ROOT / "docs/cost.html").read_text())

    def text(name):
        return page.locator("#" + name).inner_text()

    assert text("images") == "198" and text("checks") == "396" and text("bill") == "待填报价"
    for w in [320, 375, 390, 430, 1024]:
        page.set_viewport_size({"width": w, "height": 850})
        assert page.evaluate("document.documentElement.scrollWidth") <= w
    # Arbitrary local test inputs exercise the formula, not vendor prices.
    page.fill("#fixed", "17")
    page.fill("#included", "100")
    page.fill("#unit", "0.1")
    assert text("bill") == "待填报价"
    page.select_option("#mode", "included")
    assert text("bill") == "¥26.80"
    page.select_option("#mode", "extra")
    assert text("bill") == "待填报价"
    page.fill("#free", "10")
    page.fill("#price", "0.01")
    assert text("bill") == "¥30.66"
    page.click('[data-n="1"]')
    assert text("images") == "99" and text("bill") == "¥18.88"
    page.select_option("#mode", "pooled")
    assert text("bill") == "待填报价"
    page.fill("#pool", "200")
    assert text("bill") == "待填报价"
    page.fill("#cost", "0.1")
    assert text("bill") == "¥26.70" and "297 次" in text("note")
    page.fill("#pool", "297")
    assert text("bill") == "¥17.00"
    page.select_option("#mode", "extra")
    assert text("bill") == "¥18.88"
    page.click("#clear")
    assert text("bill") == "待填报价"


if __name__ == "__main__":
    cli = ArgumentParser(description=__doc__)
    cli.add_argument("preview", type=Path)
    cli.add_argument("--browser", default="chromium", choices=["chromium", "webkit"])
    cli.add_argument("--executable")
    cli.add_argument("--shots", type=Path)
    args = cli.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    html = args.preview.read_text()
    with sync_playwright() as api:
        flags = (
            ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] if args.browser == "chromium" else []
        )
        browser = getattr(api, args.browser).launch(executable_path=args.executable, args=flags)
        try:
            for width, height in [(1300, 900), (390, 844), (320, 720), (430, 932)]:
                page = browser.new_page(
                    viewport={"width": width, "height": height},
                    device_scale_factor=2 if args.shots and width in [390, 430] else 1,
                    color_scheme="dark" if width == 430 else "light",
                )
                exercise(page, html, width, args.shots)
                page.close()
                print(args.browser, width, "OK")
            page = browser.new_page()
            cost(page)
            print(args.browser, "cost projection OK")
        finally:
            browser.close()
