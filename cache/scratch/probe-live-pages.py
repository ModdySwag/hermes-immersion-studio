from playwright.sync_api import sync_playwright

PAGES = ["404.html", "downloads.html", "moddys-downloads.html", "podcasts.html",
         "radio.html", "ssh-it/", "world.html"]

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={"width": 1200, "height": 800})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    for rel in PAGES:
        pg.goto("https://moddys.net/" + rel, wait_until="load")
        pg.evaluate("() => localStorage.setItem('moddys-theme', 'black')")
        pg.reload(wait_until="load")
        pg.wait_for_timeout(300)
        got = pg.evaluate("""() => ({theme: document.documentElement.dataset.theme,
                                     stored: localStorage.getItem('moddys-theme'),
                                     strip: (document.getElementById('sc-theme-name') || {}).textContent,
                                     bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()})""")
        print("LIVE", rel, got)
    print("errors", errs[:3])
    # front door: first visit, chip menu open, screenshot
    fr = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    fr.goto("https://moddys.net/", wait_until="load")
    fr.evaluate("() => localStorage.clear()")
    fr.reload(wait_until="load")
    fr.wait_for_timeout(600)
    fr.click("#finishPick summary")
    fr.wait_for_timeout(250)
    menu = fr.evaluate("""() => ({open: document.getElementById('finishPick').open,
                                  rows: [...document.querySelectorAll('.finish-menu button')].map(b => b.dataset.finish),
                                  pressed: [...document.querySelectorAll('.finish-menu button')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.finish),
                                  names: [...document.querySelectorAll('.finish-menu button')].slice(0,2).map(b => b.textContent.trim())})""")
    print("MENU", menu)
    fr.screenshot(path=r"C:/Users/Moddy/immersive-g-clone/cache/scratch/live-menu-1440.png")
    b.close()
