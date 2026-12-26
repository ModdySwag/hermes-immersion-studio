import asyncio, sys, time, json, hashlib, base64, io
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright
sys.stdout.reconfigure(encoding='utf-8',errors='replace')
ART=Path(__file__).resolve().parent/'artifacts'; ART.mkdir(exist_ok=True)
R=[]
def check(n,ok,d=''): R.append((n,bool(ok),d)); print(('PASS ' if ok else 'FAIL ')+n+' — '+str(d),flush=True)
async def ph(page,sel):
    b64=await page.evaluate("s=>document.querySelector(s).toDataURL('image/png')",sel); im=Image.open(io.BytesIO(base64.b64decode(b64.split(',')[1]))).convert('RGB'); return hashlib.sha256(im.tobytes()).hexdigest()[:16]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-background-timer-throttling'])
        ctx=await b.new_context(viewport={'width':1440,'height':1000},reduced_motion='reduce'); page=await ctx.new_page(); errs=[]; page.on('pageerror',lambda e: errs.append(str(e))); page.on('console',lambda m: errs.append(m.text[:160]) if m.type=='error' else None)
        await page.goto('http://127.0.0.1:8899/studio/?t='+str(time.time()),wait_until='domcontentloaded',timeout=60000); await page.wait_for_function('window.__studio && window.__studioWorkspace',timeout=60000); await page.wait_for_timeout(1000)
        check('Compose detects OS reduced motion', await page.evaluate('window.__studio.engine.reduceMotion')==True, 'engine.reduceMotion')
        await page.locator('.wsnav button[data-view=shader]').click(); await page.wait_for_timeout(700)
        s=await page.evaluate("({playing:window.__studioWorkspace.shaderLab.playing,time:window.__studioWorkspace.shaderLab.time,err:window.__studioWorkspace.shaderLab.error,state:document.querySelector('#sl-state').innerText})"); h1=await ph(page,'#sl-canvas'); await page.wait_for_timeout(750); s2=await page.evaluate("({playing:window.__studioWorkspace.shaderLab.playing,time:window.__studioWorkspace.shaderLab.time})"); h2=await ph(page,'#sl-canvas'); check('Shader Lab starts as still under reduced motion', s['playing']==False and s['time']==0 and s2['time']==0 and not s['err'] and h1==h2 and 'STILL' in s['state'].upper(), json.dumps(s)+' '+s['state'])
        btn=(await page.locator('#sl-play').inner_text()).lower(); check('Shader Play offers explicit opt-in', btn=='play', btn); await page.keyboard.press('p'); await page.wait_for_timeout(800); t=await page.evaluate('window.__studioWorkspace.shaderLab.time'); st=await page.locator('#sl-state').inner_text(); check('user can start shader motion explicitly', t>0.3 and st=='LIVE', f't={t} state={st}')
        await page.locator('.wsnav button[data-view=fluid]').click(); await page.wait_for_timeout(900)
        f=await page.evaluate("({paused:window.__studioWorkspace.fluidLab.paused,state:document.querySelector('#fl-state').innerText,btn:document.querySelector('#fl-pause').innerText})"); p1=await ph(page,'#fl-canvas'); await page.wait_for_timeout(800); p2=await ph(page,'#fl-canvas'); check('Fluid Lab holds a still frame under reduced motion', f['paused']==True and p1==p2 and 'STILL' in f['state'].upper() and f['btn'].lower()=='resume', json.dumps(f)+' '+p1+' '+p2)
        await page.locator('#fl-random').click(); await page.wait_for_timeout(300); p3=await ph(page,'#fl-canvas'); check('user-driven fluid splats still work when still', p3!=p2, p2+' -> '+p3)
        await page.locator('#fl-pause').click(); await page.wait_for_timeout(900); f2=await page.evaluate("({paused:window.__studioWorkspace.fluidLab.paused,state:document.querySelector('#fl-state').innerText,fps:window.__studioWorkspace.fluidLab.fps})"); p4=await ph(page,'#fl-canvas'); check('Resume opt-in starts fluid motion', f2['paused']==False and f2['state']=='LIVE' and p4!=p3, json.dumps(f2))
        await page.locator('.wsnav button[data-view=review]').click(); await page.wait_for_timeout(700); classes=await page.locator('#rv-checks .rv-check').evaluate_all('els=>els.map(e=>e.className)'); labels=await page.locator('#rv-checks .rv-head b').all_inner_texts(); idx=labels.index('Reduced-motion stories'); check('Review passes reduced-motion story check', idx>=0 and 'pass' in classes[idx], f'{len(classes)} checks · {labels[idx] if idx>=0 else "missing"} = {classes[idx] if idx>=0 else ""}')
        print('ERRORS',errs[:10]); fails=[r for r in R if not r[1]]; print('SUMMARY',len(R)-len(fails),'/',len(R)); await b.close(); sys.exit(1 if fails or errs else 0)
asyncio.run(main())