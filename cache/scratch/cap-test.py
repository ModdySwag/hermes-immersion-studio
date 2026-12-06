"""Which capture path sees the WebGL canvas? Screenshot vs video recording."""
import os
import shutil
from playwright.sync_api import sync_playwright
from PIL import Image, ImageStat

URL = "https://moddys.net/surfaces/default/?cap=1"
OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/cap-test"
os.makedirs(OUT, exist_ok=True)

def std(path):
    im = Image.open(path).convert("RGB")
    s = ImageStat.Stat(im)
    return round(sum(s.stddev) / 3, 2)

with sync_playwright() as p:
    # 1. headless screenshot
    b = p.chromium.launch(headless=True, args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    ctx = b.new_context(viewport={"width": 960, "height": 600})
    pg = ctx.new_page()
    pg.goto(URL, wait_until="load", timeout=90000)
    pg.wait_for_timeout(6000)
    shot = os.path.join(OUT, "headless-shot.png")
    pg.screenshot(path=shot)
    print("headless screenshot std", std(shot))
    ctx.close(); b.close()

    # 2. headed video
    d = os.path.join(OUT, "vid")
    shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    b = p.chromium.launch(channel="msedge", headless=False,
                          args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader",
                                "--disable-features=CalculateNativeWinOcclusion",
                                "--disable-backgrounding-occluded-windows",
                                "--disable-renderer-backgrounding"])
    ctx = b.new_context(viewport={"width": 960, "height": 600},
                        record_video_dir=d, record_video_size={"width": 960, "height": 600})
    pg = ctx.new_page()
    pg.goto(URL, wait_until="load", timeout=90000)
    pg.wait_for_timeout(5000)
    path = pg.video.path()
    ctx.close(); b.close()
    dest = os.path.join(OUT, "headed.webm")
    shutil.move(path, dest)
    os.system(f'ffmpeg -y -v error -ss 1.0 -i "{dest}" -frames:v 1 "{OUT}/headed.png"')
    print("headed video frame std", std(os.path.join(OUT, "headed.png")))
