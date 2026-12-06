"""Does a headless screenshot see the WebGL canvas with the DOM overlay hidden?"""
import os
from playwright.sync_api import sync_playwright
from PIL import Image, ImageStat

OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/cap-test"
HIDE = "main.page, footer, header, .surf-foot, #nogfx { display:none !important; }"

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    ctx = b.new_context(viewport={"width": 960, "height": 600})
    pg = ctx.new_page()
    pg.goto("https://moddys.net/surfaces/default/?shot=hide", wait_until="load", timeout=90000)
    pg.add_style_tag(content=HIDE)
    pg.wait_for_timeout(6000)
    path = os.path.join(OUT, "hide-shot.png")
    pg.screenshot(path=path)
    im = Image.open(path).convert("RGB")
    s = ImageStat.Stat(im)
    print("hidden-DOM screenshot std", round(sum(s.stddev) / 3, 2), "mean", [round(x, 1) for x in s.mean])
    ctx.close(); b.close()
