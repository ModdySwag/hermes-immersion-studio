import sys, os
from playwright.sync_api import sync_playwright

OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/surfaces-shot.png"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={"width": 1600, "height": 1000}, device_scale_factor=1,
                        color_scheme="dark")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    r = pg.goto("https://moddys.net/surfaces/", wait_until="load")
    print("status", r.status if r else None)
    pg.wait_for_timeout(1200)
    pg.evaluate("() => document.fonts && document.fonts.ready")
    pg.wait_for_timeout(400)
    print("title", pg.title())
    print("theme", pg.evaluate("() => document.documentElement.dataset.theme || document.documentElement.dataset.finish"))
    pg.screenshot(path=OUT, full_page=False)
    print("errors", errs[:3])
    b.close()
print("shot", OUT, os.path.getsize(OUT))
