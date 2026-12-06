"""Prove the /surfaces/ hover previews locally: plays on hover, stays still under
reduced motion, no layout overflow, no console errors."""
import os
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8897/surfaces/"
OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/surface-proof-shots"
os.makedirs(OUT, exist_ok=True)

def run(p, reduced):
    ctx = p.chromium.launch(headless=True)
    b = ctx
    context = b.new_context(viewport={"width": 1440, "height": 900},
                            reduced_motion="reduce" if reduced else "no-preference")
    pg = context.new_page()
    errs, reqfail = [], []
    pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:140]) if m.type == "error" else None)
    pg.on("requestfailed", lambda r: reqfail.append(r.url.split("/")[-1]))
    pg.goto(URL + "?proof=1", wait_until="load", timeout=60000)
    pg.wait_for_timeout(1200)
    tag = "reduce" if reduced else "motion"
    pg.screenshot(path=os.path.join(OUT, tag + "-1440.png"))
    plate = pg.locator(".plate").first
    box = plate.bounding_box()
    pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    pg.wait_for_timeout(1000)
    state = pg.evaluate("""() => {
      const p = document.querySelector('.plate');
      const v = p.querySelector('video.pv');
      return {playing: p.classList.contains('playing'), src: v.getAttribute('src'),
              t: v.currentTime, paused: v.paused, w: v.videoWidth, h: v.videoHeight};
    }""")
    pg.screenshot(path=os.path.join(OUT, tag + "-hover-1440.png"))
    if not reduced:
        pg.set_viewport_size({"width": 390, "height": 844})
        pg.wait_for_timeout(500)
        pg.screenshot(path=os.path.join(OUT, "motion-390.png"))
        ovf = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    else:
        ovf = None
    print(tag, "state", state, "errors", errs[:3], "reqfail", reqfail[:3], "overflow", ovf)
    context.close(); b.close()

with sync_playwright() as p:
    run(p, False)
    run(p, True)
print("shots", OUT)
