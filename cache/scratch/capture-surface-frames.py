"""Deterministic frame capture for the /surfaces/ hover loops.

Playwright *screenshots* see the WebGL canvas; video recording does not. So we
take over the engine's rAF, step it at exactly 1/30 s, drive the pointer (and,
for the film page, scroll), and screenshot each frame. ffmpeg then assembles a
silent 30 fps loop that matches the plate thumbnails (960x600 = 1.6 aspect).
"""
import os
import shutil
import sys

from playwright.sync_api import sync_playwright

OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/surface-loops"
HIDE = """
main.page, footer, header, .surf-foot, #nogfx { display: none !important; }
#scene { position: fixed !important; inset: 0 !important; width: 100% !important; height: 100% !important; }
"""

SETUP = r"""
() => {
  const e = window.__scene;
  if (!e) return false;
  e.running = true;
  cancelAnimationFrame(e.raf);
  e.clock.getDelta = () => 1 / 30;
  window.__cap = {
    step(px, py, scroll) {
      if (scroll != null) {
        const se = document.scrollingElement || document.documentElement;
        se.scrollTop = scroll;
      }
      if (px != null) {
        window.dispatchEvent(new PointerEvent('pointermove', {
          clientX: px, clientY: py, bubbles: true, pointerType: 'mouse'
        }));
      }
      cancelAnimationFrame(e.raf);
      e.tick();
      cancelAnimationFrame(e.raf);
      return e.stats.frames;
    }
  };
  return true;
}
"""

PAGES = {
    "default": ("https://moddys.net/surfaces/default/", False),
    "ember": ("https://moddys.net/surfaces/ember/", False),
    "paper-cut": ("https://moddys.net/surfaces/paper-cut/", False),
    "tide": ("https://moddys.net/surfaces/tide/", False),
    "film": ("https://moddys.net/surfaces/film/", True),
}

FRAMES = 90  # 3.0 s at 30 fps

def capture(browser, name, url, scroll_mode):
    frames_dir = os.path.join(OUT, "seq", name)
    shutil.rmtree(frames_dir, ignore_errors=True)
    os.makedirs(frames_dir)
    ctx = browser.new_context(viewport={"width": 960, "height": 600})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:140]))
    pg.goto(url + "?frames=1", wait_until="load", timeout=90000)
    pg.wait_for_function("() => !!window.__scene", timeout=60000)
    pg.wait_for_timeout(4500)
    pg.add_style_tag(content=HIDE)
    pg.wait_for_timeout(400)
    if not pg.evaluate(SETUP):
        print(name, "NO SCENE"); ctx.close(); return
    for i in range(FRAMES):
        t = i / FRAMES
        px = 480 + 330 * __import__("math").sin(t * 6.283 * 1.7)
        py = 300 + 185 * __import__("math").sin(t * 6.283 * 2.6 + 1.0)
        scroll = (420 * (0.5 - 0.5 * __import__("math").cos(t * 6.283))) if scroll_mode else None
        pg.evaluate("(a) => window.__cap.step(a[0], a[1], a[2])", [round(px, 1), round(py, 1), scroll])
        pg.screenshot(path=os.path.join(frames_dir, "%04d.png" % i))
    print(name, "frames", FRAMES, "errs", errs[:2])
    ctx.close()

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    only = sys.argv[1:] or list(PAGES)
    for name in only:
        url, sm = PAGES[name]
        capture(b, name, url, sm)
    b.close()
print("done")
