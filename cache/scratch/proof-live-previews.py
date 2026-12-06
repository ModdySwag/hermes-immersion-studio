"""Prove the deployed /surfaces/ previews on the live host."""
import os
from playwright.sync_api import sync_playwright

URL = "https://moddys.net/surfaces/"
OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/surface-proof-shots"
os.makedirs(OUT, exist_ok=True)

def run(p, reduced):
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={"width": 1440, "height": 900},
                        reduced_motion="reduce" if reduced else "no-preference")
    pg = ctx.new_page()
    errs, reqfail = [], []
    pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:140]) if m.type == "error" else None)
    pg.on("requestfailed", lambda r: reqfail.append(r.url.split("/")[-1]))
    pg.goto(URL + "?live=1", wait_until="load", timeout=90000)
    pg.wait_for_timeout(1500)
    tag = "live-reduce" if reduced else "live"
    pg.screenshot(path=os.path.join(OUT, tag + "-1440.png"))
    box = pg.locator(".plate").first.bounding_box()
    pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    pg.wait_for_timeout(1200)
    state = pg.evaluate("""() => {
      const p = document.querySelector('.plate');
      const v = p.querySelector('video.pv');
      return {playing: p.classList.contains('playing'), src: v.getAttribute('src'),
              t: +v.currentTime.toFixed(2), paused: v.paused, w: v.videoWidth, h: v.videoHeight};
    }""")
    pg.screenshot(path=os.path.join(OUT, tag + "-hover-1440.png"))
    ovf = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    if not reduced:
        pg.set_viewport_size({"width": 390, "height": 844})
        pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(OUT, "live-390.png"))
    print(tag, state, "errors", errs[:3], "reqfail", reqfail[:3], "overflow", ovf)
    ctx.close(); b.close()

with sync_playwright() as p:
    run(p, False)
    run(p, True)
print("shots", OUT)
