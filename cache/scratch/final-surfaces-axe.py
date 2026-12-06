"""Final live check on /surfaces/: axe in both motion states + 390 overflow."""
import os
from playwright.sync_api import sync_playwright

AXE = open(r"C:/Users/Moddy/immersive-g-clone/cache/scratch/axe.min.js", encoding="utf-8").read()
URL = "https://moddys.net/surfaces/?final=1"

def axe(pg):
    pg.evaluate(AXE)
    return pg.evaluate("""async () => {
      const r = await axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
      return r.violations.map(v => v.id + ' x' + v.nodes.length);
    }""")

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    for label, rm in (("motion", "no-preference"), ("reduce", "reduce")):
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion=rm)
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:100]))
        pg.goto(URL, wait_until="load", timeout=90000)
        pg.wait_for_timeout(4000 if label == "motion" else 1500)
        v = axe(pg)
        pg.set_viewport_size({"width": 390, "height": 844})
        pg.wait_for_timeout(500)
        small = pg.evaluate("""() => ({
          ovf: document.documentElement.scrollWidth - innerWidth,
          motionBtn: getComputedStyle(document.getElementById('motion')).display,
          motion: document.documentElement.classList.contains('motion-on')
        })""")
        print(label, "axe", v or "0", "390", small, "errors", errs[:2])
        ctx.close()
    b.close()
