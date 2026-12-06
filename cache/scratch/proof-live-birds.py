"""Live proof of the bird relief backdrop on /surfaces/."""
import os
from playwright.sync_api import sync_playwright

URL = "https://moddys.net/surfaces/"
OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/surface-proof-shots"
os.makedirs(OUT, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])

    # motion allowed
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    errs, fail = [], []
    pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:140]) if m.type == "error" else None)
    pg.on("requestfailed", lambda r: fail.append(r.url.split("/")[-1]))
    pg.goto(URL + "?lb=1", wait_until="load", timeout=90000)
    pg.wait_for_function("() => !!window.__backdrop", timeout=60000)
    pg.wait_for_timeout(3500)
    state = pg.evaluate("""() => ({
      motion: document.documentElement.classList.contains('motion-on'),
      layers: window.__backdrop.layers.map(l=>l.name),
      frames: window.__backdrop.stats && window.__backdrop.stats.frames,
      overlap: document.documentElement.scrollWidth - innerWidth
    })""")
    pg.screenshot(path=os.path.join(OUT, "live-bird-motion-1440.png"))
    box = pg.locator(".plate").first.bounding_box()
    pg.mouse.move(box["x"] + box["width"]/2, box["y"] + box["height"]/2)
    pg.wait_for_timeout(1000)
    hover = pg.evaluate("""() => { const p=document.querySelector('.plate'); const v=p.querySelector('video.pv');
      return {playing:p.classList.contains('playing'), t:+v.currentTime.toFixed(2)}; }""")
    print("MOTION", state, hover, "errors", errs[:3], "reqfail", fail[:3])
    ctx.close()

    # reduced motion
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    pg = ctx.new_page()
    reqs, errs = [], []
    pg.on("request", lambda r: reqs.append(r.url))
    pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
    pg.goto(URL + "?lb=rm", wait_until="load", timeout=90000)
    pg.wait_for_timeout(1500)
    off = pg.evaluate("""() => ({
      motion: document.documentElement.classList.contains('motion-on'),
      backdrop: !!document.querySelector('script[src$="backdrop.js"]'),
      btn: document.getElementById('motion').textContent + '/' + document.getElementById('motion').getAttribute('aria-pressed'),
      overflow: document.documentElement.scrollWidth - innerWidth
    })""")
    pg.screenshot(path=os.path.join(OUT, "live-bird-still-1440.png"))
    got = [u.split("/")[-1] for u in reqs if "backdrop" in u or "birds.webp" in u]
    print("REDUCE", off, "requests", got, "errors", errs[:3])
    pg.click("#motion")
    pg.wait_for_function("() => !!window.__backdrop", timeout=60000)
    pg.wait_for_timeout(3000)
    opt = pg.evaluate("() => ({motion: document.documentElement.classList.contains('motion-on'), layers: window.__backdrop.layers.map(l=>l.name)})")
    pg.screenshot(path=os.path.join(OUT, "live-bird-optin-1440.png"))
    print("OPT-IN", opt)
    ctx.close(); b.close()
print("shots", OUT)
