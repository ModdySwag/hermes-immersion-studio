"""Capture short silent loops of the five live surfaces, for the /surfaces/ shelf."""
import os
import shutil
import time

from playwright.sync_api import sync_playwright

OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/surface-loops"
RAW = os.path.join(OUT, "raw")
os.makedirs(RAW, exist_ok=True)

PAGES = [
    ("default", "https://moddys.net/surfaces/default/"),
    ("ember", "https://moddys.net/surfaces/ember/"),
    ("paper-cut", "https://moddys.net/surfaces/paper-cut/"),
    ("tide", "https://moddys.net/surfaces/tide/"),
    ("film", "https://moddys.net/surfaces/film/"),
]

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    for name, url in PAGES:
        d = os.path.join(RAW, name)
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d)
        ctx = browser.new_context(viewport={"width": 960, "height": 540},
                                  record_video_dir=d, record_video_size={"width": 960, "height": 540})
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
        pg.goto(url + "?loop=1", wait_until="load", timeout=90000)
        pg.wait_for_timeout(5000)  # settle the scene
        # stir the effect: a slow sweep across the frame, twice
        for _ in range(2):
            pg.mouse.move(140, 300)
            pg.mouse.move(820, 260, steps=40)
            pg.mouse.move(480, 120, steps=30)
            pg.mouse.move(480, 460, steps=30)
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
