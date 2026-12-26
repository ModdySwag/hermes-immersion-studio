import asyncio, sys, time, json
from pathlib import Path
from playwright.async_api import async_playwright
sys.stdout.reconfigure(encoding='utf-8',errors='replace')
ART=Path(__file__).resolve().parent/'artifacts'; ART.mkdir(exist_ok=True)
R=[]
def check(n,ok,d=''): R.append((n,bool(ok),d)); print(('PASS ' if ok else 'FAIL ')+n+' — '+str(d),flush=True)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(headless=True,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--mute-audio'])
    ctx=await b.new_context(viewport={'width':1440,'height':1000})
    page=await ctx.new_page(); errs=[]
    page.on('pageerror',lambda e: errs.append('PAGEERROR '+str(e)[:220])); page.on('console',lambda m: errs.append('CONSOLE '+m.text[:180]) if m.type=='error' else None); page.on('response',lambda r: errs.append(str(r.status)+' '+r.url[:180]) if r.status>=400 else None)
    n=str(int(time.time()))
    # --- front door
    await page.goto('https://moddys.net/?surfaceaudit='+n,wait_until='load',timeout=90000); await page.wait_for_timeout(1800)
    row=page.locator('a.row[href="/studio/"]'); check('front door has Studio row',await row.count()==1,str(await row.count()))
    txt=' '.join((await row.inner_text()).split()); check('front door row copy updated','Inspiration Atlas' in txt and 'GLSL' in txt and 'preflight' in txt,txt[:220])
    await row.scroll_into_view_if_needed(); await row.hover(); await page.wait_for_timeout(1400)
    im=await page.evaluate("""() => [...document.querySelectorAll('img')].filter(i=>i.src.includes('studio-v13.webp')).map(i=>({src:i.getAttribute('src'),w:i.naturalWidth,h:i.naturalHeight,complete:i.complete,visible:!!(i.getBoundingClientRect().width&&i.getBoundingClientRect().height&&getComputedStyle(i).opacity!=='0')}))""")
    check('front door selected preview loads new Studio 1.3 thumbnail',any(x['complete'] and x['w']==1600 and x['h']==1000 for x in im),json.dumps(im)[:300])
    await page.screenshot(path=str(ART/'live-frontdoor-studio.png'))
    # --- portfolio
    await page.goto('https://moddys.net/portfolio/?surfaceaudit='+n,wait_until='load',timeout=90000); await page.wait_for_timeout(1200)
    card=page.locator('article.project').filter(has=page.locator('h4 a[href="/studio/"]'))
    check('portfolio has Studio card',await card.count()==1,str(await card.count()))
    ct=' '.join((await card.inner_text()).split()); check('portfolio Studio copy updated','Inspiration Atlas' in ct and 'GLSL' in ct and 'preflight' in ct and 'MCP hand-off' in ct,ct[:260])
    await card.scroll_into_view_if_needed(); await page.wait_for_timeout(1200)
    cim=await card.locator('img').evaluate_all("els=>els.map(i=>({src:i.getAttribute('src'),w:i.naturalWidth,h:i.naturalHeight,complete:i.complete}))")
    check('portfolio card loads new Studio 1.3 thumbnail',any('studio-v13.webp' in x['src'] and x['complete'] and x['w']==1600 for x in cim),json.dumps(cim)[:260])
    await card.screenshot(path=str(ART/'live-portfolio-studio-card.png'))
    # --- downloads
    await page.goto('https://moddys.net/moddys-downloads.html?surfaceaudit='+n,wait_until='load',timeout=90000); await page.wait_for_timeout(800)
    h=page.locator('#immersion-studio'); check('downloads page has Immersion Studio card',await h.count()==1,str(await h.count()))
    card=page.locator('div.card').filter(has=h); dt=' '.join((await card.inner_text()).split())
    dtl=dt.lower(); check('downloads card states Studio 1.3 and install details',all(x in dtl for x in ['v1.3.0','15 tools','design-effects-mcp-0.2.0.tgz','immersive-kit-0.2.0.tgz','npm install']),dt[:360])
    links=await card.locator('a.go').evaluate_all("els=>els.map(a=>({text:a.innerText.trim(),href:a.href}))")
    rel=[x for x in links if '/releases/download/1.3.0/' in x['href']]; check('downloads card links both GitHub installer assets',len(rel)==2 and any('design-effects-mcp-0.2.0.tgz' in x['href'] for x in rel) and any('immersive-kit-0.2.0.tgz' in x['href'] for x in rel),json.dumps(rel))
    await card.scroll_into_view_if_needed(); await page.wait_for_timeout(400); await card.screenshot(path=str(ART/'live-downloads-studio-card.png'))
    print('SURFACE_ERRORS',json.dumps(errs[:20],ensure_ascii=False)); fails=[r for r in R if not r[1]]; print('SUMMARY',len(R)-len(fails),'/',len(R))
    await b.close(); sys.exit(1 if fails or errs else 0)
asyncio.run(main())
