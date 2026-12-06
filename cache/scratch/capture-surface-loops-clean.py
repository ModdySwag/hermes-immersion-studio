"""Capture pure-effect loops for the /surfaces/ shelf: chrome and hero hidden.

Same five looks, 960x600 (the thumbnails' 1.6 aspect), no page text or chrome, so
the hover video matches the still plate instead of jumping to a page screenshot.
"""
import os
import shutil

from playwright.sync_api import sync_playwright

OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/surface-loops"
RAW = os.path.join(OUT, "raw-clean")
os.makedirs(RAW, exist_ok=True)

PAGES = [
    ("default", "https://moddys.net/surfaces/default/"),
    ("ember", "https://moddys.net/surfaces/ember/"),
    ("paper-cut", "https://moddys.net/surfaces/paper-cut/"),
    ("tide", "https://moddys.net/surfaces/tide/"),
    ("film", "https://moddys.net/surfaces/film/"),
]

HIDE = """
main.page, footer, header, .surf-foot, #nogfx { display: none !important; }
#scene { position: fixed !important; inset: 0 !important; width: 100% !important; height: 100% !important; }
html, body { background: var(--fx-surface); }
"""

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    for name, url in PAGES:
        d = os.path.join(RAW, name)
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d)
        ctx = browser.new_context(viewport={"width": 960, "height": 600},
                                  record_video_dir=d, record_video_size={"width": 960, "height": 600})
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
        pg.goto(url + "?loop=clean", wait_until="load", timeout=90000)
        pg.add_style_tag(content=HIDE)
        pg.wait_for_timeout(5000)
        for _ in range(2):
            pg.mouse.move(150, 340)
            pg.mouse.move(820, 300, steps=40)
            pg.mouse.move(480, 140, steps=30)
            pg.mouse.move(480, 500, steps=30)
        if name == "film":
            pg.mouse.wheel(0, 420)
            pg.wait_for_timeout(900)
            pg.mouse.wheel(0, -420)
            pg.wait_for_timeout(600)
        pg.wait_for_timeout(1500)
        path = pg.video.path()
        ctx.close()
        dest = os.path.join(RAW, name + ".webm")
        shutil.move(path, dest)
        print(name, os.path.getsize(dest), "B", "errs", errs[:2])
    browser.close()
print("done", OUT)
