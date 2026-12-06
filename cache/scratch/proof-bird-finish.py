"""Finish switch + motion toggle on the bird backdrop."""
import os
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8897/surfaces/"
OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/surface-proof-shots"

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
    pg.on("console", lambda m: errs.append("console:" + m.text[:140]) if m.type == "error" else None)
    pg.goto(URL + "?finish=1", wait_until="load", timeout=60000)
    pg.wait_for_function("() => !!window.__backdrop", timeout=60000)
    pg.wait_for_timeout(3000)
    pg.click("#finish summary")
    pg.click('#finish [data-set="paper"]')
    pg.wait_for_timeout(3000)
    paper = pg.evaluate("""() => ({
      finish: document.documentElement.dataset.finish,
      layers: window.__backdrop.layers.map(l=>l.name),
      canvas: getComputedStyle(document.getElementById('backdrop')).display,
      surface: getComputedStyle(document.documentElement).getPropertyValue('--fx-surface').trim()
    })""")
    pg.screenshot(path=os.path.join(OUT, "bird-motion-paper-1440.png"))
    pg.click("#finish summary")
    pg.click('#finish [data-set="graphite"]')
    pg.wait_for_timeout(2500)
    # motion off via the button
    pg.click("#motion")
    pg.wait_for_timeout(400)
    off = pg.evaluate("""() => ({
      motion: document.documentElement.classList.contains('motion-on'),
      canvas: getComputedStyle(document.getElementById('backdrop')).display,
      btn: document.getElementById('motion').textContent
    })""")
    pg.click("#motion")
    pg.wait_for_timeout(600)
    on = pg.evaluate("() => document.documentElement.classList.contains('motion-on')")
    print("paper", paper)
    print("off", off, "back on", on)
    print("errors", errs[:4])
    ctx.close(); b.close()
