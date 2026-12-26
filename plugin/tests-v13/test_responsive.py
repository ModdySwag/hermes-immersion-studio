import asyncio, json, sys, time
from pathlib import Path
from playwright.async_api import async_playwright
sys.stdout.reconfigure(encoding='utf-8',errors='replace')
ART=Path(__file__).resolve().parent/'artifacts'; ART.mkdir(exist_ok=True)
BASE='http://127.0.0.1:8899/studio/'; OUT=Path(__file__).resolve().parent/'artifacts'
R=[]
def check(n,ok,d=''): R.append((n,bool(ok),d)); print(('PASS ' if ok else 'FAIL ')+n+' — '+str(d),flush=True)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        for W,H in [(390,844),(768,900),(1024,900),(1280,900)]:
            ctx=await b.new_context(viewport={'width':W,'height':H}); page=await ctx.new_page(); errs=[]; page.on('pageerror',lambda e: errs.append(str(e)))
            await page.goto(BASE+'?t='+str(time.time()),wait_until='domcontentloaded',timeout=60000); await page.wait_for_function('window.__studio && window.__studioWorkspace',timeout=60000); await page.wait_for_timeout(1300)
            mt=await page.evaluate("() => { const q=s=>document.querySelector(s)?.getBoundingClientRect(); const n=q('.wsnav'), a=q('.acts'), m=q('.mast'); return {sw:document.documentElement.scrollWidth,iw:innerWidth,nav:n&&{l:n.left,r:n.right,w:n.width},acts:a&&{l:a.left,r:a.right,w:a.width},mast:m&&{h:m.height},navBtns:[...document.querySelectorAll('.wsnav button')].map(e=>({t:e.innerText,w:e.getBoundingClientRect().width,l:e.getBoundingClientRect().left,r:e.getBoundingClientRect().right}))} }" )
            check(f'{W}px compose has no page overflow', mt['sw']<=mt['iw']+1, f"scroll {mt['sw']} / {mt['iw']} nav {mt['nav']} acts {mt['acts']} mastH {mt['mast']['h']}")
            if W==390: print('nav buttons at 390',[(round(x['w']),round(x['l']),round(x['r'])) for x in mt['navBtns']])
            for view in ['discover','shader','fluid','review']:
                await page.locator(f'.wsnav button[data-view={view}]').click(); await page.wait_for_timeout(850 if view in ['review','fluid','discover'] else 450)
                m=await page.evaluate("""() => { const root=document.getElementById('ws-root').getBoundingClientRect(); const s=[...document.querySelectorAll('.ws-screen')].find(x=>!x.hidden); const r=s.getBoundingClientRect(); const bad=[...s.querySelectorAll('button,select,input')].filter(el=>{const b=el.getBoundingClientRect(); if(!b.width||!b.height) return false; const cs=getComputedStyle(el); if(cs.position==='absolute'||cs.position==='fixed') return false; return b.right>innerWidth+2 || b.left<-2;}).slice(0,4).map(el=>({tag:el.tagName,id:el.id,txt:(el.innerText||'').slice(0,25),l:el.getBoundingClientRect().left,r:el.getBoundingClientRect().right})); return {docSW:document.documentElement.scrollWidth,iw:innerWidth,root:{t:root.top,l:root.left,w:root.width,h:root.height},screen:{sw:s.scrollWidth,cw:s.clientWidth,sh:s.scrollHeight,ch:s.clientHeight,overflowY:getComputedStyle(s).overflowY},outsideControls:bad,view:window.__studioWorkspace.view}; }""")
                check(f'{W}px {view} fits and is usable', m['view']==view and m['docSW']<=W+1 and m['root']['w']>=W-1 and len(m['outsideControls'])==0 and m['root']['h']>100, f"root {round(m['root']['w'])}x{round(m['root']['h'])} screen scroll {m['screen']['sw']}/{m['screen']['cw']} y:{m['screen']['overflowY']} outside {m['outsideControls']}")
                if W==390: await page.screenshot(path=str(ART/('v13-mobile-'+view+'.png')))
            if errs: print('PAGE ERRORS',W,errs[:5])
            await ctx.close()
        fails=[r for r in R if not r[1]]; print('SUMMARY',len(R)-len(fails),'/',len(R)); await b.close(); sys.exit(1 if fails else 0)
asyncio.run(main())