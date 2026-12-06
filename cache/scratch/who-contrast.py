"""Which node fails colour contrast on /surfaces/ with Motion on?"""
from playwright.sync_api import sync_playwright

AXE = open(r"C:/Users/Moddy/immersive-g-clone/cache/scratch/axe.min.js", encoding="utf-8").read()

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto("https://moddys.net/surfaces/?axe2=1", wait_until="load", timeout=90000)
    pg.wait_for_timeout(3500)
    pg.evaluate(AXE)
    v = pg.evaluate("""async () => {
      const r = await axe.run(document, {runOnly:{type:'rule',values:['color-contrast']}});
      return r.violations.flatMap(v => v.nodes.map(n => ({
        target: n.target.join(' '), html: (n.html||'').slice(0,140),
        summary: (n.failureSummary||'').replace(/\\n/g,' | ')
      })));
    }""")
    for n in v:
        print(n)
    b.close()
