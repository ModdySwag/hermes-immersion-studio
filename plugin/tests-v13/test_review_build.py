import asyncio, json, sys, time, re
from pathlib import Path
from playwright.async_api import async_playwright
sys.stdout.reconfigure(encoding='utf-8',errors='replace')
ART=Path(__file__).resolve().parent/'artifacts'; ART.mkdir(exist_ok=True)
BASE='http://127.0.0.1:8899/studio/'; REPO=Path(__file__).resolve().parents[2]
R=[]
def check(n,ok,d=''): R.append((n,bool(ok),d)); print(('PASS ' if ok else 'FAIL ')+n+' — '+str(d),flush=True)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-background-timer-throttling'])
        ctx=await b.new_context(viewport={'width':1440,'height':1000},permissions=['clipboard-read','clipboard-write'])
        page=await ctx.new_page(); errs=[]
        page.on('pageerror',lambda e: errs.append('PAGEERROR '+str(e))); page.on('console',lambda m: errs.append(m.type+' '+m.text[:160]) if m.type=='error' else None); page.on('response',lambda r: errs.append(str(r.status)+' '+r.url) if r.status>=400 else None)
        await page.goto(BASE+'?t='+str(time.time()),wait_until='domcontentloaded',timeout=60000); await page.wait_for_function('window.__studio && window.__studioWorkspace',timeout=60000); await page.wait_for_timeout(1500)
        await page.locator('.wsnav button[data-view=review]').click(); await page.wait_for_timeout(1200)
        tools=await page.locator('#rv-tools li').count(); chip=(await page.locator('#rv-bridge-chip').inner_text()).lower(); bridge=await page.locator('#rv-bridge-copy').inner_text(); check('review Agent Bridge reads live MCP info', tools==15 and chip=='connected' and '15 MCP tools' in bridge and 'v1.3.0' in bridge, f'{tools} tools, {chip}, {bridge[:100]}')
        await page.locator('.rv-tools summary').click(); await page.wait_for_timeout(150); tnames=await page.locator('#rv-tools li code').all_inner_texts(); check('bridge lists new read-only catalogs', all(n in tnames for n in ['studio_overview','inspirations_list','shader_list','fluid_presets']), ','.join(tnames[-4:]))
        rows=await page.locator('#rv-checks .rv-check').count(); check('preflight renders live checks', rows>=12, str(rows)+' checks')
        score0=await page.locator('#rv-score').inner_text(); print('initial score',score0.replace('\n',' | '))
        # Fix actions lead to fields
        await page.get_by_role('button',name='Write description').click(); await page.wait_for_timeout(300); st=await page.evaluate("({view:window.__studioWorkspace.view,focus:document.activeElement?.id})"); check('preflight fix jumps to description', st['view']=='compose' and st['focus']=='p-description', json.dumps(st))
        desc='A luminous test page for the Studio 1.3 preflight, metadata and build checks.'
        await page.locator('#p-description').fill(desc); await page.locator('#p-canonical').fill('https://example.com/immersive-test/'); await page.locator('#pagetitle').fill('Aurora — Studio 1.3 test'); await page.locator('#target').fill('studio-v13-test'); await page.locator('#target').dispatch_event('blur'); await page.wait_for_timeout(900)
        await page.locator('.wsnav button[data-view=review]').click(); await page.wait_for_timeout(900)
        labels=await page.locator('#rv-checks .rv-head b').all_inner_texts(); classes=await page.locator('#rv-checks .rv-check').evaluate_all('els=>els.map(e=>e.className)'); m=dict(zip(labels,classes)); check('metadata checks turn green after editing', all('pass' in m.get(k,'') for k in ['Page title is authored','Meta description','Canonical URL','Build folder']), json.dumps({k:m.get(k) for k in ['Page title is authored','Meta description','Canonical URL','Build folder']}))
        # clipboard report
        await page.locator('#rv-copy-report').click(); await page.wait_for_timeout(250); clip=await page.evaluate('navigator.clipboard.readText()'); check('preflight report copies as Markdown', clip.startswith('# Immersion Studio preflight') and 'Ready to build — ' in clip and 'Page title is authored' in clip and 'Meta description' in clip, clip[:100].replace('\n',' | '))
        await page.locator('#rv-copy-config').click(); await page.wait_for_timeout(250); cfg=await page.evaluate('navigator.clipboard.readText()'); check('Agent Bridge copies valid Hermes YAML', 'mcp_servers:' in cfg and 'design-effects:' in cfg and 'plugin/server.mjs' in cfg, cfg.strip())
        await page.locator('#rv-copy-mcp').click(); await page.wait_for_timeout(400); calltxt=await page.evaluate('navigator.clipboard.readText()'); call=json.loads(calltxt); a=call['arguments']; check('Copy MCP includes metadata, tokens, grade-capable scene', call['tool']=='deploy_build' and a['title']=='Aurora — Studio 1.3 test' and a['description']==desc and a['canonical']=='https://example.com/immersive-test/' and len(a['effects'])==2 and 'tokens' in a and 'param' not in a, json.dumps({k:a.get(k) for k in ['out','title','description','canonical','effects']},ensure_ascii=False))
        print('desktop overflow',await page.evaluate('({sw:document.documentElement.scrollWidth,iw:innerWidth})'))
        # Build and inspect disk + built page
        await page.locator('.wsnav button[data-view=compose]').click(); await page.wait_for_timeout(500); await page.locator('#build').click(); await page.wait_for_function("document.querySelector('#toast').textContent.includes('built')",timeout=60000); await page.wait_for_timeout(500); toast=await page.locator('#toast').inner_text(); check('Build project succeeds from upgraded studio', 'built' in toast, toast)
        built=REPO/'studio-builds'/'studio-v13-test'; html=(built/'index.html').read_text(encoding='utf-8'); scene=(built/'src'/'scene.js').read_text(encoding='utf-8'); bundle=built/'dist'/'scene.js'
        meta_ok=('name="description" content="'+desc+'"' in html or 'content="'+desc+'"' in html) and 'rel="canonical" href="https://example.com/immersive-test/"' in html and 'property="og:url" content="https://example.com/immersive-test/"' in html
        check('built page carries description and canonical tags', meta_ok and bundle.exists() and bundle.stat().st_size>100000, f'html {len(html)}B · bundle {bundle.stat().st_size if bundle.exists() else 0}B')
        check('metadata stays out of scene PARAMS', desc not in scene and 'https://example.com/immersive-test/' not in scene, 'scene source clean')
        check('build status buttons enabled', not await page.locator('#open').is_disabled() and not await page.locator('#zip').is_disabled(), 'open+zip enabled')
        # actual built page loads and renders
        p2=await ctx.new_page(); berr=[]; p2.on('pageerror',lambda e: berr.append(str(e))); p2.on('console',lambda m: berr.append(m.text[:160]) if m.type=='error' else None); p2.on('response',lambda r: berr.append(str(r.status)+' '+r.url) if r.status>=400 else None)
        await p2.goto('http://127.0.0.1:8899/studio-builds/studio-v13-test/',wait_until='load',timeout=60000); await p2.wait_for_function('!!window.__scene',timeout=60000); await p2.wait_for_timeout(4500); info=await p2.evaluate("({title:document.title,desc:document.querySelector('meta[name=description]')?.content,scene:!!window.__scene,h1:document.querySelector('h1')?.innerText,canvas:!!document.querySelector('canvas')})"); check('built page boots with metadata and live scene', info['title'].startswith('Aurora') and info['desc']==desc and info['scene'] and info['canvas'] and len(berr)==0, json.dumps(info,ensure_ascii=False)+' errs '+str(berr[:2]))
        await p2.screenshot(path=str(ART/'v13-built-page.png')); await p2.close()
        # metadata persists through reload
        await page.reload(wait_until='domcontentloaded'); await page.wait_for_function('window.__studio && window.__studioWorkspace',timeout=60000); await page.wait_for_timeout(1000); vals=await page.evaluate("({d:document.getElementById('p-description').value,c:document.getElementById('p-canonical').value,t:document.getElementById('pagetitle').value})"); check('metadata autosaves and restores', vals['d']==desc and vals['c']=='https://example.com/immersive-test/' and vals['t']=='Aurora — Studio 1.3 test', json.dumps(vals,ensure_ascii=False)[:160])
        print('ERRORS',json.dumps(errs[:20],ensure_ascii=False)); fails=[r for r in R if not r[1]]; print('SUMMARY',len(R)-len(fails),'/',len(R)); await b.close(); sys.exit(1 if fails or errs else 0)
asyncio.run(main())