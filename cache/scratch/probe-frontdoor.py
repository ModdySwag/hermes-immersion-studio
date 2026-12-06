import functools, os, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

SITE = r"C:/Users/Moddy/radio-browser/deploy"
OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch"

handler = functools.partial(SimpleHTTPRequestHandler, directory=SITE)
handler.log_message = lambda *a, **k: None
httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d/" % httpd.server_address[1]

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(base, wait_until="load")
    pg.wait_for_timeout(900)
    pg.hover(".unit >> nth=8")
    pg.wait_for_timeout(900)
    state = pg.evaluate("""() => {
        const on = [...document.querySelectorAll('.screen img')].find(i => i.classList.contains('on'));
        const open = document.getElementById('cap-open');
        return {src: on ? on.getAttribute('src') : null,
                loaded: on ? (on.naturalWidth + 'x' + on.naturalHeight) : null,
                cap: (document.getElementById('cap-name') || {}).textContent,
                cta: open ? open.textContent.trim() : null,
                href: open ? open.getAttribute('href') : null,
                chip: (document.getElementById('finishName') || {}).textContent,
                theme: document.documentElement.dataset.theme,
                rows: document.querySelectorAll('.unit').length};
    }""")
    print("HOVER9", state)
    box = pg.eval_on_selector(".monitor", "e => { const r = e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height}; }")
    print("MONITOR box", box)
    pg.screenshot(path=os.path.join(OUT, "fd-1440-gallery.png"), full_page=False)
    pg.screenshot(path=os.path.join(OUT, "fd-1440-full.png"), full_page=True)
    print("page errors", errs)

    # the seven tokens pages: a stored black must boot graphite and rewrite the key
    pages = ["404.html", "downloads.html", "moddys-downloads.html", "podcasts.html",
             "radio.html", "ssh-it/index.html", "world.html"]
    ctx = b.new_context(viewport={"width": 1200, "height": 800})
    p2 = ctx.new_page()
    perrs = []
    p2.on("pageerror", lambda e: perrs.append(str(e)))
    for rel in pages:
        p2.goto(base + rel, wait_until="load")
        p2.evaluate("() => localStorage.setItem('moddys-theme', 'black')")
        p2.reload(wait_until="load")
        p2.wait_for_timeout(250)
        got = p2.evaluate("""() => ({theme: document.documentElement.dataset.theme,
                                     stored: localStorage.getItem('moddys-theme'),
                                     stripName: (document.getElementById('sc-theme-name') || {}).textContent})""")
        print("PAGE", rel, got)
    print("page errors", perrs)

    # phone
    pg2 = b.new_context(viewport={"width": 390, "height": 844}).new_page()
    pg2.goto(base, wait_until="load")
    pg2.wait_for_timeout(600)
    pg2.evaluate("() => window.scrollTo(0, document.querySelector('.rack').getBoundingClientRect().top + window.scrollY - 10)")
    pg2.wait_for_timeout(200)
    pg2.screenshot(path=os.path.join(OUT, "fd-390-rack.png"), full_page=False)
    b.close()

httpd.shutdown()
print("done")
