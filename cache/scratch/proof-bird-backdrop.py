"""Proof: carved bird relief backdrop, motion on/off and opt-in under RM."""
import os
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8897/surfaces/"
OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/surface-proof-shots"
os.makedirs(OUT, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])

    # A. motion allowed
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    errs, fail = [], []
    pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:140]) if m.type == "error" else None)
    pg.on("requestfailed", lambda r: fail.append(r.url.split("/")[-1]))
    pg.goto(URL + "?m=1", wait_until="load", timeout=60000)
    pg.wait_for_function("() => !!window.__backdrop", timeout=60000)
    pg.wait_for_timeout(4000)
    state = pg.evaluate("""() => ({
      motionOn: document.documentElement.classList.contains('motion-on'),
      canvas: getComputedStyle(document.getElementById('backdrop')).display,
      layers: window.__backdrop.layers.map(l=>l.name),
      frames: window.__backdrop.stats && window.__backdrop.stats.frames,
      overflow: document.documentElement.scrollWidth - innerWidth
    })""")
    pg.screenshot(path=os.path.join(OUT, "bird-motion-1440.png"))
    box = pg.locator(".plate").first.bounding_box()
    pg.mouse.move(box["x"] + box["width"]/2, box["y"] + box["height"]/2)
    pg.wait_for_timeout(1200)
    hover = pg.evaluate("""() => { const p=document.querySelector('.plate'); const v=p.querySelector('video.pv');
      return {playing:p.classList.contains('playing'), t:+v.currentTime.toFixed(2)}; }""")
    pg.screenshot(path=os.path.join(OUT, "bird-motion-hover-1440.png"))
    print("MOTION", state, hover, "errors", errs[:3], "reqfail", fail[:3])
    ctx.close()

    # B. reduced motion: still carving, no backdrop bundle until opt-in
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    pg = ctx.new_page()
    errs, fail, reqs = [], [], []
    pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:140]) if m.type == "error" else None)
    pg.on("requestfailed", lambda r: fail.append(r.url.split("/")[-1]))
    pg.on("request", lambda r: reqs.append(r.url))
    pg.goto(URL + "?rm=1", wait_until="load", timeout=60000)
    pg.wait_for_timeout(1500)
    off = pg.evaluate("""() => ({
      motionOn: document.documentElement.classList.contains('motion-on'),
      btn: document.getElementById('motion').textContent + '/' + document.getElementById('motion').getAttribute('aria-pressed'),
      backdropLoaded: !!document.querySelector('script[src$="backdrop.js"]'),
      overflow: document.documentElement.scrollWidth - innerWidth
    })""")
    pg.screenshot(path=os.path.join(OUT, "bird-still-1440.png"))
    got = [u.split("/")[-1] for u in reqs if "backdrop" in u or "birds.webp" in u]
    print("REDUCE", off, "requests", got, "errors", errs[:3], "reqfail", fail[:3])
    # explicit opt-in
    pg.click("#motion")
    pg.wait_for_function("() => !!window.__backdrop", timeout=60000)
    pg.wait_for_timeout(3500)
    on = pg.evaluate("""() => ({
      motionOn: document.documentElement.classList.contains('motion-on'),
      btn: document.getElementById('motion').textContent + '/' + document.getElementById('motion').getAttribute('aria-pressed'),
      layers: window.__backdrop.layers.map(l=>l.name), overflow: document.documentElement.scrollWidth - innerWidth
    })""")
    pg.screenshot(path=os.path.join(OUT, "bird-optin-1440.png"))
    print("OPT-IN", on)
    ctx.close()
    b.close()
print("shots", OUT)
