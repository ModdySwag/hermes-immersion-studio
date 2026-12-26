import asyncio, json, sys, time, base64, io, hashlib
from playwright.async_api import async_playwright
from PIL import Image
from pathlib import Path
ART=Path(__file__).resolve().parent/'artifacts'; ART.mkdir(exist_ok=True)
sys.stdout.reconfigure(encoding='utf-8',errors='replace')
R=[]
def check(n,ok,d=''): R.append((n,bool(ok),d)); print(('PASS ' if ok else 'FAIL ')+n+' — '+str(d),flush=True)
async def mean_rgb(page,sel):
    b64=await page.evaluate("s=>document.querySelector(s).toDataURL('image/png')",sel)
    im=Image.open(io.BytesIO(base64.b64decode(b64.split(',')[1]))).convert('RGB').resize((64,64))
    px=list(im.getdata()); m=sum(sum(p) for p in px)/(len(px)*3); return m,im.size
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-background-timer-throttling'])
        ctx=await b.new_context(viewport={'width':1440,'height':1000})
        page=await ctx.new_page(); errs=[]
        page.on('pageerror',lambda e: errs.append('PAGEERROR '+str(e)[:300]))
        page.on('console',lambda m: errs.append('CONSOLE '+m.text[:250]) if m.type=='error' else None)
        page.on('response',lambda r: errs.append('RESP '+str(r.status)+' '+r.url[:220]) if r.status>=400 else None)
        url='https://moddys.net/studio/?livecheck='+str(int(time.time()))
        resp=await page.goto(url,wait_until='domcontentloaded',timeout=90000); print('goto status',resp.status if resp else None,flush=True)
        await page.wait_for_function('window.__studio && window.__studioWorkspace',timeout=90000); await page.wait_for_timeout(3000)
        info=await page.evaluate("() => ({title:document.title,view:window.__studioWorkspace.view,mode:document.getElementById('modechip').innerText,staticMode:window.__studio.staticMode,nav:[...document.querySelectorAll('.wsnav button')].map(x=>x.innerText),atlas:window.__studioWorkspace.discover.patterns.length,resources:performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes('/studio/')||n.includes('/kit/')).slice(0,12)})")
        check('live public studio boots with Studio 1.3 workspaces',info['atlas']==55 and len(info['nav'])==5 and 'discover' not in info['view'] and info['mode'].strip().lower()=='live demo',json.dumps({k:info[k] for k in ['mode','nav','atlas','staticMode']},ensure_ascii=False))
        meta=await page.locator('meta[name="description"]').get_attribute('content')
        check('live public studio metadata reflects Studio 1.3',bool(meta) and '55 source-linked design patterns' in meta and 'MCP hand-off' in meta,meta)
        check('live page loads vendor13/current modules',any('vendor13' in x or 'workspace.js' in x for x in info['resources']),str(info['resources'][:6]))
        await page.screenshot(path=str(ART/'live-studio-compose.png'))
        await page.locator('.wsnav button[data-view=discover]').click(); await page.wait_for_timeout(600)
        cards=await page.locator('.pat').count(); stats=(await page.locator('#disc-stats').inner_text()).replace('\n',' ')
        check('live Discover atlas renders all patterns',cards==55 and '55' in stats,f'{cards} cards · {stats}')
        await page.locator('#disc-q').fill('cursor recap'); await page.wait_for_timeout(250); names=await page.locator('.pat strong').all_inner_texts(); check('live Discover search works',len(names)==1 and 'Cursor as a light source' in names[0],str(names))
        await page.locator('.wsnav button[data-view=shader]').click(); await page.wait_for_timeout(1800)
        con=await page.locator('#sl-console').inner_text(); mean,size=await mean_rgb(page,'#sl-canvas'); check('live Shader Lab compiles and draws',con.startswith('Compiled') and mean>2,f'{con.splitlines()[0]} · {size} mean {mean:.1f}')
        await page.locator('.wsnav button[data-view=fluid]').click(); await page.wait_for_timeout(1200)
        mean2,size2=await mean_rgb(page,'#fl-canvas'); fw=await page.evaluate("document.querySelector('#fl-canvas').width"); fst=await page.evaluate('({paused:window.__studioWorkspace.fluidLab.paused,preset:window.__studioWorkspace.fluidLab.currentPresetId})'); check('live Fluid Lab draws its ink field',mean2>5 and fw>800,f'canvas width {fw} mean {mean2:.1f} {fst}')
        await page.locator('.wsnav button[data-view=review]').click(); await page.wait_for_timeout(800)
        rv=await page.evaluate("({checks:document.querySelectorAll('#rv-checks .rv-check').length,tools:document.querySelectorAll('#rv-tools li').length,chip:document.querySelector('#rv-bridge-chip').innerText,copy:document.querySelector('#rv-bridge-copy').innerText})")
        check('live Review preflight works; Agent Bridge is honest static mode',rv['checks']>=12 and rv['tools']==0 and 'preview' in rv['chip'].lower() and 'static preview' in rv['copy'].lower(),json.dumps(rv,ensure_ascii=False)[:300])
        await page.locator('.wsnav button[data-view=compose]').click(); await page.wait_for_timeout(700)
        await page.evaluate("""() => { window.__lt=[]; clearInterval(window.__lti); window.__lti=setInterval(()=>{const el=document.querySelector('#loader-demo .fx-loader'); const cs=el?getComputedStyle(el):null; const b=el?el.getBoundingClientRect():null; window.__lt.push({t:Math.round(performance.now()),present:!!el,visible:!!(el&&cs.display!=='none'&&Number(cs.opacity)>0.05&&b.height>0),p:el?Number(el.dataset.progress||0):null});},100); }""")
        await page.locator('#fxlist .fx').filter(has_text='Shader loader').click(); await page.wait_for_timeout(5200)
        trace=await page.evaluate('window.__lt'); await page.evaluate('clearInterval(window.__lti)')
        vals=[x['p'] for x in trace if x['p'] is not None]; resets=sum(1 for a,b in zip(vals,vals[1:]) if b+0.02<a); vis=sum(1 for x in trace if x['visible']); mx=max(vals) if vals else None
        check('LIVE loader plays once, reaches 100 and disappears',vis>0 and mx is not None and mx>=0.99 and resets==0 and trace[-1]['visible'] is False,f'samples {len(trace)} visible {vis} maxP {mx} resets {resets} lastPresent {trace[-1]["present"]}')
        await page.screenshot(path=str(ART/'live-studio-after-loader.png'))
        print('LIVE_ERRORS',json.dumps(errs[:25],ensure_ascii=False)); fails=[r for r in R if not r[1]]; print('SUMMARY',len(R)-len(fails),'/',len(R)); await b.close(); sys.exit(1 if fails or errs else 0)
asyncio.run(main())
