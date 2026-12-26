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
async def pixhash(page,sel):
    b64=await page.evaluate("s=>document.querySelector(s).toDataURL('image/png')",sel)
    data=base64.b64decode(b64.split(',')[1])
    im=Image.open(io.BytesIO(data)).convert('RGB')
    return hashlib.sha256(im.tobytes()).hexdigest()[:16], im.size, (sum(im.resize((64,64)).convert('L').getdata())/4096)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-background-timer-throttling'])
        ctx=await b.new_context(viewport={'width':1440,'height':1000},permissions=['clipboard-read','clipboard-write'])
        page=await ctx.new_page(); errs=[]
        page.on('pageerror',lambda e: errs.append('PAGEERROR '+str(e))); page.on('console',lambda m: errs.append(m.type+' '+m.text[:200]) if m.type=='error' else None); page.on('response',lambda r: errs.append('RESP '+str(r.status)+' '+r.url) if r.status>=400 else None)
        await page.goto(BASE+'?t='+str(time.time()),wait_until='domcontentloaded',timeout=60000); await page.wait_for_function('window.__studio && window.__studioWorkspace',timeout=60000); await page.wait_for_timeout(1500)
        # ---------- Shader Lab ----------
        await page.locator('.wsnav button[data-view=shader]').click(); await page.wait_for_timeout(800)
        check('shader opens compiled', 'Compiled' in await page.locator('#sl-console').inner_text(), await page.locator('#sl-console').inner_text())
        h1,sz,mean=await pixhash(page,'#sl-canvas'); check('shader initial frame nonblank', mean>2 and sz[0]>300, f'{sz} mean {mean:.1f} {h1}')
        for sid in ['ink-currents','cloud-deck','silk-worm','chromatic-lens','voxel-rain']:
            await page.locator('#sl-preset').select_option(sid); await page.wait_for_timeout(900)
            con=await page.locator('#sl-console').inner_text(); hh,sz2,mm=await pixhash(page,'#sl-canvas')
            check('shader starter '+sid, con.startswith('Compiled') and mm>1.5, con.split('\n')[0]+f' mean {mm:.1f}')
        # invalid shader keeps last working frame, surfaces error
        if (await page.locator('#sl-play').inner_text()).strip().lower()=='pause': await page.locator('#sl-play').click()
        await page.wait_for_timeout(100); good=await pixhash(page,'#sl-canvas')
        await page.locator('#sl-code').fill('#version 300 es\nprecision highp float;\nout vec4 fragColor;\nvoid main(){ this is broken }')
        await page.wait_for_timeout(1200)
        con=await page.locator('#sl-console').inner_text(); cls=await page.locator('#sl-console').get_attribute('class'); state=await page.locator('#sl-state').inner_text()
        check('shader compile error is visible', 'bad' in cls and state=='ERROR' and 'ERROR' in con, con[:120])
        same=await pixhash(page,'#sl-canvas'); check('shader error keeps working frame', same[0]==good[0], same[0]+' vs '+good[0])
        # compile a valid change with Ctrl+Enter
        await page.locator('#sl-code').fill('#version 300 es\nprecision highp float;\nout vec4 fragColor;\nuniform float uTime;\nvoid main(){ fragColor=vec4(1.0,0.4+0.2*sin(uTime),0.1,1.0); }')
        await page.locator('#sl-code').press('Control+Enter'); await page.wait_for_timeout(500)
        con=await page.locator('#sl-console').inner_text(); check('shader custom fragment compiles', con.startswith('Compiled'), con[:80])
        # pause: time stops, step advances
        if (await page.locator('#sl-play').inner_text()).strip()=='Pause': await page.locator('#sl-play').click()
        await page.wait_for_timeout(200)
        t0=await page.evaluate('window.__studioWorkspace.shaderLab.time'); await page.wait_for_timeout(650); t1=await page.evaluate('window.__studioWorkspace.shaderLab.time')
        check('shader Pause freezes time', abs(t1-t0)<0.001, f'{t0} -> {t1}')
        await page.locator('#sl-step').click(); t2=await page.evaluate('window.__studioWorkspace.shaderLab.time'); check('shader Step advances 1/60', abs((t2-t1)-1/60)<0.002, f'{t1} -> {t2}')
        await page.locator('#sl-reset').click(); t3=await page.evaluate('window.__studioWorkspace.shaderLab.time'); check('shader Reset time zero', t3==0, str(t3))
        # custom save, persist, delete
        await page.locator('#sl-name').fill('V13 Test Shader'); await page.locator('#sl-save').click(); await page.wait_for_timeout(300)
        custom=await page.evaluate("JSON.parse(localStorage.getItem('immersion.shader.custom.v1')||'[]')")
        check('shader saves custom library entry', len(custom)==1 and custom[0]['name']=='V13 Test Shader', str([c['name'] for c in custom]))
        opts=await page.locator('#sl-preset option').all_inner_texts(); check('custom appears in preset picker','V13 Test Shader' in opts, str(opts))
        # export frag download
        async with page.expect_download(timeout=5000) as di: await page.locator('#sl-export').click()
        dl=await di.value; check('shader .frag downloads', dl.suggested_filename.endswith('.frag'), dl.suggested_filename)
        async with page.expect_download(timeout=5000) as di2: await page.locator('#sl-shot').click()
        dl2=await di2.value; check('shader PNG captures', dl2.suggested_filename.endswith('.png'), dl2.suggested_filename)
        await page.locator('#sl-delete').click(); await page.wait_for_timeout(200); custom=await page.evaluate("JSON.parse(localStorage.getItem('immersion.shader.custom.v1')||'[]')"); check('shader delete custom', len(custom)==0, str(len(custom)))
        print('ERRORS',json.dumps(errs[:20],ensure_ascii=False)); fails=[r for r in results if not r[1]]; print('SUMMARY',len(results)-len(fails),'/',len(results)); await b.close(); sys.exit(1 if fails or errs else 0)
asyncio.run(main())