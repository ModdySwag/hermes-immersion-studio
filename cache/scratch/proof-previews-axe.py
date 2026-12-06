"""axe + weight on the proof page: no new violations, zero video bytes at rest."""
import os
from playwright.sync_api import sync_playwright

AXE = open(r"C:/Users/Moddy/immersive-g-clone/cache/scratch/axe.min.js", encoding="utf-8").read()
URL = "http://127.0.0.1:8897/surfaces/?axe=1"

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.goto(URL, wait_until="load", timeout=60000)
    pg.wait_for_timeout(1500)
    rest = pg.evaluate("""() => {
      const res = performance.getEntriesByType('resource');
      return { reqs: res.length, kb: Math.round(res.reduce((a,r)=>a+(r.transferSize||0),0)/1024),
               videos: res.filter(r=>/\\.mp4/.test(r.name)).length };
    }""")
    pg.evaluate(AXE)
    viol = pg.evaluate("""async () => {
      const r = await axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
      return r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length}));
    }""")
    # hover one plate, then re-read the transferred bytes for that video
    box = pg.locator(".plate").first.bounding_box()
    pg.mouse.move(box["x"] + box["width"]/2, box["y"] + box["height"]/2)
    pg.wait_for_timeout(900)
    after = pg.evaluate("""() => {
      const v = document.querySelector('.plate video.pv');
      const e = performance.getEntriesByType('resource').filter(r=>r.name.includes('previews/'));
      return {src: v.getAttribute('src'), t: +v.currentTime.toFixed(2), videoKB:
              Math.round(e.reduce((a,r)=>a+(r.transferSize||0),0)/1024)};
    }""")
    print("rest", rest)
    print("axe", viol or "0 violations")
    print("hover", after)
    ctx.close(); b.close()
