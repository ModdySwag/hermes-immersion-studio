import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8899/studio/?v=install-probe"
SHOT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/install-card.png"

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={"width": 1440, "height": 900},
                        permissions=["clipboard-read", "clipboard-write"])
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(BASE, wait_until="load", timeout=90000)
    pg.wait_for_function("() => window.__studio && window.__studio.lookRegistry.looks.length > 0", timeout=60000)
    pg.wait_for_timeout(800)

    # first-run card -> one-click copy
    fr = pg.evaluate("() => { localStorage.removeItem('immersive-studio-firstrun'); return true; }")
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1200)
    visible = pg.evaluate("() => { const f = document.getElementById('firstrun'); return !!f && !f.hidden; }")
    print("firstrun visible", visible)
    pg.click("#frinstall")
    pg.wait_for_timeout(400)
    clip = pg.evaluate("() => navigator.clipboard.readText()")
    toast = pg.evaluate("() => (document.getElementById('toast') || {}).textContent || ''")
    print("clipboard chars", len(clip), "| repo", "hermes-immersion-studio" in clip,
          "| npm", "npm install --prefix plugin" in clip, "| health", "8898/health" in clip)
    print("toast", toast)
    print("clip head", clip[:60].replace("\n", " / "))

    # mode popover: card content, prompt text, copy button
    pg.click("#modechip")
    pg.wait_for_timeout(300)
    pop = pg.evaluate("""() => {
        const p = document.getElementById('modepop');
        const r = p.getBoundingClientRect();
        return {open: !p.hidden, w: Math.round(r.width), right: Math.round(innerWidth - r.right),
                take: (p.querySelector('.mp-take') || {}).textContent,
                copy: !!p.querySelector('[data-copy-install]'),
                preLen: ((p.querySelector('[data-install-text]') || {}).textContent || '').length,
                note: (p.querySelector('.mp-note') || {}).textContent.slice(0, 40)};
    }""")
    print("pop", pop)
    pg.click("[data-copy-install]")
    pg.wait_for_timeout(400)
    clip2 = pg.evaluate("() => navigator.clipboard.readText()")
    print("popover copy chars", len(clip2), "same", clip2 == clip)
    print("errors", errs[:3])
    pg.click("#modechip")  # reopen for the shot
    pg.wait_for_timeout(200)
    pg.click("#modechip")
    pg.wait_for_timeout(250)
    pg.screenshot(path=SHOT)
    b.close()
print("shot", SHOT)
