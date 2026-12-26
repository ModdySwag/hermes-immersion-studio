import asyncio, json, sys, time, hashlib, base64, io
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright
sys.stdout.reconfigure(encoding='utf-8',errors='replace')
ART=Path(__file__).resolve().parent/'artifacts'; ART.mkdir(exist_ok=True)
BASE='http://127.0.0.1:8899/studio/'
results=[]
def check(name,ok,detail=''):
    results.append((name,bool(ok),detail)); print(('PASS ' if ok else 'FAIL ')+name+' — '+str(detail),flush=True)
async def pix(page):
    b64=await page.evaluate("() => document.querySelector('#fl-canvas').toDataURL('image/png')")
    im=Image.open(io.BytesIO(base64.b64decode(b64.split(',')[1]))).convert('RGB')
    small=im.resize((64,64)); px=list(small.getdata()); mean=sum(sum(p) for p in px)/(len(px)*3); r=sum(p[0] for p in px)/len(px); g=sum(p[1] for p in px)/len(px); bl=sum(p[2] for p in px)/len(px)
    return hashlib.sha256(im.tobytes()).hexdigest()[:16], im.size, mean, (r,g,bl)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-background-timer-throttling'])
        ctx=await b.new_context(viewport={'width':1440,'height':1000})
        page=await ctx.new_page(); errs=[]
        page.on('pageerror',lambda e: errs.append('PAGEERROR '+str(e))); page.on('console',lambda m: errs.append(m.type+' '+m.text[:180]) if m.type=='error' else None); page.on('response',lambda r: errs.append('RESP '+str(r.status)+' '+r.url) if r.status>=400 else None)
        await page.goto(BASE+'?t='+str(time.time()),wait_until='domcontentloaded',timeout=60000); await page.wait_for_function('window.__studio && window.__studioWorkspace',timeout=60000); await page.wait_for_timeout(1300)
        await page.locator('.wsnav button[data-view=fluid]').click(); await page.wait_for_timeout(1300)
        st=await page.evaluate('window.__studioWorkspace.fluidLab.status()'); check('fluid opens live', st['paused']==False and st['settings']['palette']=='lagoon', json.dumps(st))
        h1,sz,m1,rgb1=await pix(page); check('fluid frame nonblank and rendered', sz[0]>800 and m1>6, f'{sz} mean {m1:.1f} rgb {tuple(round(x,1) for x in rgb1)}')
        await page.wait_for_timeout(1500); h2,_,m2,_=await pix(page); check('fluid animates automatically', h1!=h2, f'{h1} -> {h2}')
        await page.locator('#fl-pause').click(); await page.wait_for_timeout(250); p1=await pix(page); await page.wait_for_timeout(650); p2=await pix(page); check('fluid Pause freezes frame', p1[0]==p2[0] and (await page.evaluate('window.__studioWorkspace.fluidLab.paused'))==True, p1[0]+' / '+p2[0])
        await page.locator('#fl-random').click(); await page.wait_for_timeout(250); p3=await pix(page); check('fluid Random splats changes paused frame', p3[0]!=p2[0], p2[0]+' -> '+p3[0])
        # pointer drag while paused must still inject ink
        box=await page.locator('#fl-canvas').bounding_box(); x=box['x']+box['width']*0.35; y=box['y']+box['height']*0.55
        await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x+180,y-110,steps=8); await page.mouse.up(); await page.wait_for_timeout(200); p4=await pix(page); check('fluid pointer drag splats', p4[0]!=p3[0], p3[0]+' -> '+p4[0])
        await page.keyboard.press('Space'); await page.wait_for_timeout(200); p5=await pix(page); check('fluid Space random splats', p5[0]!=p4[0], p4[0]+' -> '+p5[0])
        # exposure changes paused frame directly
        await page.locator('#fl-exposure').evaluate("(el)=>{el.value='2.4'; el.dispatchEvent(new Event('input',{bubbles:true}))}"); await page.wait_for_timeout(250); p6=await pix(page); ex=await page.evaluate('window.__studioWorkspace.fluidLab.settings.exposure'); check('fluid exposure live', ex==2.4 and p6[0]!=p5[0] and p6[2]>p5[2], f'{p5[2]:.1f} -> {p6[2]:.1f}')
        # palette + forced random splats while paused
        await page.locator('#fl-palette').select_option('ember'); await page.locator('#fl-random').click(); await page.wait_for_timeout(200); p7=await pix(page); pal=await page.evaluate('window.__studioWorkspace.fluidLab.settings.palette'); check('fluid palette changes splat colour', pal=='ember' and (p7[3][0]-p6[3][0])>(p7[3][2]-p6[3][2]), f'rgb {tuple(round(x,1) for x in p6[3])} -> {tuple(round(x,1) for x in p7[3])}')
        # preset via UI
        await page.locator('#fl-preset').select_option('blue-hour'); await page.wait_for_timeout(400); st=await page.evaluate('window.__studioWorkspace.fluidLab.status()'); check('fluid preset applies settings', st['settings']['palette']=='blue-hour' and abs(st['settings']['force']-0.9)<0.001, json.dumps(st['settings']))
        # P key toggles pause/resume
        await page.locator('#fl-canvas').click(position={'x':30,'y':30}); await page.keyboard.press('p'); await page.wait_for_timeout(700); st=await page.evaluate('window.__studioWorkspace.fluidLab.status()'); check('fluid P resumes live', st['paused']==False and await page.locator('#fl-state').inner_text()=='LIVE', json.dumps(st))
        await page.keyboard.press('p'); await page.wait_for_timeout(200); st=await page.evaluate('window.__studioWorkspace.fluidLab.status()'); check('fluid P pauses', st['paused']==True, json.dumps(st))
        async with page.expect_download(timeout=5000) as di: await page.locator('#fl-shot').click()
        dl=await di.value; check('fluid frame PNG downloads', dl.suggested_filename=='immersion-fluid.png', dl.suggested_filename)
        # persistence after reload: exposure 2.4 and palette blue-hour? Preset changed palette to blue-hour but exposure preset 1.32 via applySettings, then status shows. We test remembered presetId
        await page.reload(wait_until='domcontentloaded'); await page.wait_for_function('window.__studio && window.__studioWorkspace',timeout=60000); await page.wait_for_timeout(1200)
        await page.locator('.wsnav button[data-view=fluid]').click(); await page.wait_for_timeout(700); st=await page.evaluate('window.__studioWorkspace.fluidLab.status()'); check('fluid remembers last preset after reload', st['preset']=='blue-hour' and st['settings']['palette']=='blue-hour', json.dumps(st))
        print('ERRORS',json.dumps(errs[:20],ensure_ascii=False)); fails=[r for r in results if not r[1]]; print('SUMMARY',len(results)-len(fails),'/',len(results)); await b.close(); sys.exit(1 if fails or errs else 0)
asyncio.run(main())