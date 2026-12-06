import json, os, time, urllib.request
from playwright.sync_api import sync_playwright

OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch"
AXE_PATH = os.path.join(OUT, "axe.min.js")
if not os.path.exists(AXE_PATH):
    urllib.request.urlretrieve("https://cdn.jsdelivr.net/npm/axe-core@4.10.2/axe.min.js", AXE_PATH)
AXE = open(AXE_PATH, encoding="utf-8").read()

PAGES = ["/", "/radio.html", "/podcasts.html", "/world.html", "/downloads.html",
         "/moddys-downloads.html", "/anvil/", "/forge/", "/synthhub/", "/comicfoundry/",
         "/ssh-it/", "/studio/", "/surfaces/", "/surfaces/default/", "/surfaces/film/",
         "/musichub/"]
PHONE = {"/", "/radio.html", "/downloads.html", "/studio/", "/surfaces/", "/surfaces/default/", "/anvil/"}

def run(pg, url):
    pg.goto("https://moddys.net" + url + "?cb=" + str(int(time.time())), wait_until="load", timeout=90000)
    pg.wait_for_timeout(3500 if url not in ("/studio/", "/surfaces/", "/surfaces/default/", "/surfaces/film/") else 6500)
    try:
        pg.evaluate(AXE)
        res = pg.evaluate("""async () => {
            const r = await axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
            return r.violations.map(v => ({id:v.id, impact:v.impact, n:v.nodes.length,
                help:v.help, sample:v.nodes.slice(0,2).map(n=>n.target.join(' '))}));
        }""")
    except Exception as e:
        res = [{"id": "AXE-FAILED", "impact": "critical", "n": 1, "help": str(e)[:160], "sample": []}]
    met = pg.evaluate("""() => {
        const all=[...document.querySelectorAll('a,button,input,select,textarea,[role=button],[role=tab]')]
          .filter(e=>{const r=e.getBoundingClientRect(); const s=getComputedStyle(e);
            return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';});
        const small=all.filter(e=>{const r=e.getBoundingClientRect(); return r.width<44||r.height<44;}).length;
        const noName=[...document.querySelectorAll('a,button')].filter(e=>{
            const t=(e.textContent||'').trim(); const a=e.getAttribute('aria-label')||e.getAttribute('title');
            return !t && !a;}).length;
        const nav=performance.getEntriesByType('navigation')[0]||{};
        const res=performance.getEntriesByType('resource');
        const bytes=res.reduce((a,r)=>a+(r.transferSize||0),0);
        return {overflow:document.documentElement.scrollWidth-innerWidth,
                small, smallTotal: all.length, noName,
                ttfb:Math.round(nav.responseStart||0), dcl:Math.round(nav.domContentLoadedEventEnd||0),
                load:Math.round(nav.loadEventEnd||0), reqs:res.length, kb:Math.round(bytes/1024)};
    }""")
    return res, met

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    report = []
    for url in PAGES:
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:100]))
        pg.on("console", lambda m: errs.append("console:" + m.text[:100]) if m.type == "error" else None)
        try:
            v, met = run(pg, url)
        except Exception as e:
            v, met = [{"id": "LOAD-FAILED", "impact": "critical", "n": 1, "help": str(e)[:120], "sample": []}], {}
        report.append({"url": url, "w": 1440, "violations": v, "metrics": met, "errors": errs[:4]})
        ser = [x for x in v if x["impact"] in ("critical", "serious")]
        print(f"1440 {url:24} viol={len(v)} ser={len(ser)} small={met.get('small')}/{met.get('smallTotal')} "
              f"noname={met.get('noName')} ovf={met.get('overflow')} ttfb={met.get('ttfb')} load={met.get('load')} "
              f"req={met.get('reqs')} kb={met.get('kb')} err={len(errs)}")
        for x in ser[:6]:
            print(f"    {x['impact']:8} {x['id']:28} x{x['n']:<2} {x['sample'][:1]}")
        ctx.close()
    for url in sorted(PHONE):
        ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:100]))
        try:
            v, met = run(pg, url)
        except Exception as e:
            v, met = [{"id": "LOAD-FAILED", "impact": "critical", "n": 1, "help": str(e)[:120], "sample": []}], {}
        report.append({"url": url, "w": 390, "violations": v, "metrics": met, "errors": errs[:4]})
        ser = [x for x in v if x["impact"] in ("critical", "serious")]
        print(f"390  {url:24} viol={len(v)} ser={len(ser)} small={met.get('small')}/{met.get('smallTotal')} "
              f"noname={met.get('noName')} ovf={met.get('overflow')} err={len(errs)}")
        for x in ser[:5]:
            print(f"    {x['impact']:8} {x['id']:28} x{x['n']:<2} {x['sample'][:1]}")
        ctx.close()
    b.close()
json.dump(report, open(os.path.join(OUT, "audit-axe.json"), "w", encoding="utf-8"), indent=1)
print("saved audit-axe.json")
