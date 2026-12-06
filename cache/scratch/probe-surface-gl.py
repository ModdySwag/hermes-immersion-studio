"""Is the WebGL scene actually rendering in this capture environment?"""
from playwright.sync_api import sync_playwright

URL = "https://moddys.net/surfaces/default/?diag=1"

def probe(p, headed):
    kw = dict(headless=not headed,
              args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader",
                    "--disable-features=CalculateNativeWinOcclusion",
                    "--disable-backgrounding-occluded-windows",
                    "--disable-renderer-backgrounding"])
    if headed:
        kw["channel"] = "msedge"
    b = p.chromium.launch(**kw)
    ctx = b.new_context(viewport={"width": 960, "height": 600})
    pg = ctx.new_page()
    logs = []
    pg.on("console", lambda m: logs.append(m.type + ":" + m.text[:140]))
    pg.goto(URL, wait_until="load", timeout=90000)
    pg.wait_for_timeout(7000)
    state = pg.evaluate("""() => {
      const c = document.getElementById('scene');
      const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
      return {
        scene: !!window.__scene,
        layers: window.__scene ? window.__scene.layers.map(l => l.name) : null,
        frames: window.__scene ? window.__scene.stats && window.__scene.stats.frames : null,
        bodyClass: document.body.className,
        canvas: c ? [c.width, c.height] : null,
        webgl2: !!(c && c.getContext('webgl2')),
        vendor: gl ? gl.getParameter(gl.VERSION) : null
      };
    }""")
    print(("HEADED" if headed else "HEADLESS"), state)
    print("  logs:", logs[:6])
    ctx.close(); b.close()

with sync_playwright() as p:
    probe(p, False)
    probe(p, True)
