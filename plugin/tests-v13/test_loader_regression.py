#!/usr/bin/env python3
# Regression: the loader must load once and leave. No loop, no stuck overlay.
import asyncio, json, sys, time
from pathlib import Path
from playwright.async_api import async_playwright
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
REPO = Path(__file__).resolve().parents[2]
ART = Path(__file__).resolve().parent / 'artifacts'; ART.mkdir(exist_ok=True)
BASE = 'http://127.0.0.1:8899/studio/'
R = []
def check(n, ok, d=''): R.append((n, bool(ok), d)); print(('PASS ' if ok else 'FAIL ') + n + ' — ' + str(d), flush=True)
TRACE_JS = r'''() => {
  window.__loaderTrace = [];
  clearInterval(window.__loaderTimer);
  window.__loaderTimer = setInterval(() => {
    const el = document.querySelector('#loader-demo .fx-loader') || document.querySelector('.fx-loader');
    const cs = el ? getComputedStyle(el) : null;
    const b = el ? el.getBoundingClientRect() : null;
    window.__loaderTrace.push({ t: Math.round(performance.now()), present: !!el, visible: !!(el && cs.display !== 'none' && Number(cs.opacity) > 0.05 && b.height > 0), p: el ? Number(el.dataset.progress || 0) : null });
  }, 100);
}'''
def analyse(trace):
    vals=[x['p'] for x in trace if x['p'] is not None]
    resets=sum(1 for a,b in zip(vals,vals[1:]) if b + 0.02 < a)
    return {'samples':len(trace),'visibleSamples':sum(1 for x in trace if x['visible']),'lastVisible':trace[-1]['visible'] if trace else None,'lastPresent':trace[-1]['present'] if trace else None,'maxP':max(vals) if vals else None,'resets':resets,'head':trace[:4],'tail':trace[-4:]}
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-background-timer-throttling'])
        ctx=await b.new_context(viewport={'width':1440,'height':1000})
        page=await ctx.new_page(); errs=[]
        page.on('pageerror',lambda e: errs.append('PAGEERROR '+str(e))); page.on('console',lambda m: errs.append('CONSOLE '+m.text[:160]) if m.type=='error' else None); page.on('response',lambda r: errs.append('RESP '+str(r.status)+' '+r.url) if r.status>=400 else None)
        await page.goto(BASE+'?t='+str(time.time()),wait_until='domcontentloaded',timeout=60000); await page.wait_for_function('window.__studio && window.__studioWorkspace',timeout=60000); await page.wait_for_timeout(1400)
        # --- 1. Studio preview: add the loader chip by its real palette row ---
        row=page.locator('#fxlist .fx').filter(has_text='Shader loader')
        check('palette exposes Shader loader row',await row.count()==1,str(await row.count()))
        await page.evaluate(TRACE_JS); await row.click(); await page.wait_for_timeout(5200)
        trace=await page.evaluate('window.__loaderTrace'); await page.evaluate('clearInterval(window.__loaderTimer)')
        a=analyse(trace); print('studio trace',json.dumps(a,ensure_ascii=False))
        check('studio preview loader shows progress',a['visibleSamples']>0 and a['maxP'] is not None and a['maxP']>0.15, f"visible {a['visibleSamples']} maxP {a['maxP']}")
        check('studio preview loader never wraps back to the start',a['resets']==0,f"resets {a['resets']}")
        check('studio preview loader finishes and disappears',a['lastVisible'] is False and a['maxP'] is not None and a['maxP']>=0.99,f"lastVisible {a['lastVisible']} lastPresent {a['lastPresent']} maxP {a['maxP']}")
        # --- 2. Built page: Studio Build must drive the loader once from real assets ---
        await page.locator('#target').fill('studio-v13-loader-regression'); await page.locator('#target').dispatch_event('blur')
        await page.locator('#pagetitle').fill('Loader regression'); await page.locator('#build').click()
        await page.wait_for_function("document.querySelector('#toast').textContent.includes('built')",timeout=60000); await page.wait_for_timeout(400)
        built=REPO/'studio-builds'/'studio-v13-loader-regression'; src=(built/'src'/'scene.js').read_text(encoding='utf-8')
        check('studio build wires asset-driven one-shot loader',('DefaultLoadingManager.onProgress' in src) and ('load.done()' in src) and ('autoplay: true, loop: true' not in src),f'src bytes {len(src)}')
        p2=await ctx.new_page(); berr=[]; p2.on('pageerror',lambda e: berr.append(str(e))); p2.on('console',lambda m: berr.append(m.text[:160]) if m.type=='error' else None); p2.on('response',lambda r: berr.append(str(r.status)+' '+r.url) if r.status>=400 else None)
        await p2.add_init_script("window.__loaderTrace=[]; window.__loaderTimer=setInterval(()=>{const el=document.querySelector('.fx-loader'); const cs=el?getComputedStyle(el):null; const b=el?el.getBoundingClientRect():null; window.__loaderTrace.push({t:Math.round(performance.now()),present:!!el,visible:!!(el&&cs.display!=='none'&&Number(cs.opacity)>0.05&&b.height>0),p:el?Number(el.dataset.progress||0):null});},100);")
        await p2.goto('http://127.0.0.1:8899/studio-builds/studio-v13-loader-regression/',wait_until='load',timeout=60000); await p2.wait_for_function('!!window.__scene',timeout=60000); await p2.wait_for_timeout(4500)
        tr2=await p2.evaluate('window.__loaderTrace'); b2=analyse(tr2); print('built trace',json.dumps(b2,ensure_ascii=False)); print('built errors',berr[:4])
        check('built page shows the loader during asset loading',b2['visibleSamples']>0 and b2['maxP'] is not None and b2['maxP']>=0.98,f"visibleSamples {b2['visibleSamples']} maxP {b2['maxP']}")
        check('built page loader never wraps back to the start',b2['resets']==0,f"resets {b2['resets']}")
        check('built page loader leaves after assets finish',b2['lastVisible'] is False and b2['maxP'] is not None and b2['maxP']>=0.99,f"lastVisible {b2['lastVisible']} lastPresent {b2['lastPresent']} maxP {b2['maxP']} errs {berr[:1]}")
        await p2.screenshot(path=str(ART/'loader-regression-built.png')); await p2.close()
        print('ERRORS',json.dumps(errs[:20],ensure_ascii=False)); fails=[r for r in R if not r[1]]; print('SUMMARY',len(R)-len(fails),'/',len(R)); await b.close(); sys.exit(1 if fails or errs else 0)
asyncio.run(main())