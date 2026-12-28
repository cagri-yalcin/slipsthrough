"""Uses the page in Chromium, on a desk and on a phone, and asks axe-core about it.

python bench/check_page.py [axe.min.js] [--pictures]
"""

from __future__ import annotations

import functools
import pathlib
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import Page, expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
CARD = """
  main, footer, .lead { display: none !important }
  body { font-size: 18px } header { height: 630px; padding: 0 64px; border: 0; background: linear-gradient(#c3d6bd 548px, #13241a 548px, #13241a 553px, #c3d6bd 553px) }
  h1 { font-size: 88px } .words { padding: 130px 0 0 } .door { height: 480px; align-self: start; margin-top: 68px }
  .note { font-size: 30px; padding: 18px 24px } .leaf code { font-size: 25px }
"""
WIDE = """w => [...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > w)
  .map(e => e.outerHTML.slice(0, 120)).slice(-3)"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_: object) -> None:
        pass


def use(page: Page, address: str) -> None:
    answer, box, rows = page.locator("#answer"), page.locator("#pattern"), page.locator("#list > *")
    page.goto(address)
    expect(answer).to_have_text("Something slips through in 5 of 7 languages.")
    expect(rows).to_have_count(10)
    expect(page.locator(".fix:visible code")).to_have_text('re.fullmatch(r"[a-z]+", text)')
    rows.filter(has_text="Ruby").locator("summary").click()
    expect(rows.filter(has_text="Ruby").locator(".fix code")).to_have_text(r"text.match?(/\A[a-z]+\z/)")
    page.get_by_role("button", name="^cat|dog$").click()
    expect(answer).to_have_text("Something slips through in 7 of 7 languages.")
    expect(page.locator("#note")).to_contain_text("anything")
    box.fill("^[a-z]+$")
    page.get_by_label("m", exact=True).check()
    expect(rows.first).to_contain_text("abc↵anything")
    page.get_by_label("m", exact=True).uncheck()
    box.fill("(?<=a)b")
    expect(answer).to_have_text("This pattern could not be tested.")
    box.fill("<img src=x>")
    expect(page.locator("#sign")).to_have_text("<img src=x>")
    box.fill("^[a-z]+$")
    page.fill("#good", "123")
    expect(rows.first).to_contain_text("turns your own example down")
    box.fill("")
    expect(answer).to_have_text("Type a pattern.")


def main() -> None:
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT / "site")))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    address = f"http://127.0.0.1:{server.server_port}/"
    axe = [a for a in sys.argv[1:] if a.endswith(".js")]
    with sync_playwright() as play:
        browser = play.chromium.launch()
        for width, height in ((1280, 900), (390, 844), (320, 640)):
            page = browser.new_context(viewport={"width": width, "height": height}, bypass_csp=bool(axe)).new_page()
            said: list[str] = []
            page.on("console", lambda m, said=said: said.append(m.text))
            page.on("pageerror", lambda e, said=said: said.append(str(e)))
            outside: list[str] = []
            page.on("request", lambda r, o=outside: None if r.url.startswith((address, "data:")) else o.append(r.url))
            use(page, address)
            page.goto("about:blank")
            page.goto(address)
            for text in (None, "^" + "w" * 60 + "|[a-z]{40}$", "("):
                if text:
                    page.fill("#pattern", text)
                wide = page.evaluate(WIDE, width)
                assert page.evaluate("document.documentElement.scrollWidth") <= width, f"wider than {width}: {wide}"
                if axe:
                    page.evaluate(pathlib.Path(axe[0]).read_text("utf-8"))
                    found = page.evaluate("axe.run().then(r => r.violations.map(v => [v.id, v.nodes[0].html]))")
                    assert not found, found
            assert not said, said
            assert not outside, outside
            print(f"{width} x {height}: fine")
        if "--pictures" in sys.argv:
            card = browser.new_context(viewport={"width": 1200, "height": 630}, bypass_csp=True).new_page()
            card.goto(address)
            card.add_style_tag(content=CARD)
            card.evaluate("document.fonts.ready")
            card.screenshot(path=str(ROOT / "site" / "card.png"))
            demo = browser.new_page(viewport={"width": 1280, "height": 1180})
            demo.goto(address)
            demo.evaluate("document.fonts.ready")
            demo.screenshot(path=str(ROOT / "docs" / "demo.png"))
        browser.close()


if __name__ == "__main__":
    main()
