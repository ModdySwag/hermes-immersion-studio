from playwright.sync_api import sync_playwright

OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/"

def state(pg):
    return pg.evaluate("""() => {
        const cs = getComputedStyle(document.documentElement);
        const rack = document.querySelector('.rack');
        const rs = rack ? getComputedStyle(rack) : null;
        return {theme: document.documentElement.dataset.theme,
                chip: (document.getElementById('finishName') || {}).textContent,
                bg: cs.getPropertyValue('--bg').trim(),
                accent: cs.getPropertyValue('--accent').trim(),
                rackImage: rs ? rs.backgroundImage.slice(0, 80) : null,
                rackBlend: rs ? rs.backgroundBlendMode : null,
                rackColor: rs ? rs.backgroundColor : null};
    }""")

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={"width": 1440, "height": 900},
                        permissions=["clipboard-read", "clipboard-write"])
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("https://moddys.net/", wait_until="load")
    pg.evaluate("() => localStorage.clear()")
    pg.reload(wait_until="load"); pg.wait_for_timeout(700)
    print("FD default", state(pg))
    pg.screenshot(path=OUT + "live-fd-graphite.png")

    for theme in ("paper", "chrome"):
        pg.evaluate("t => localStorage.setItem('moddys-theme', t)", theme)
        pg.reload(wait_until="load"); pg.wait_for_timeout(700)
        print("FD", theme, state(pg))
        pg.screenshot(path=OUT + f"live-fd-{theme}.png")

    # body page on the new paper
    pg.goto("https://moddys.net/radio.html", wait_until="load")
    pg.evaluate("() => localStorage.setItem('moddys-theme','paper')")
    pg.reload(wait_until="load"); pg.wait_for_timeout(900)
    print("RADIO paper", pg.evaluate("""() => {
        const cs = getComputedStyle(document.documentElement);
        return {theme: document.documentElement.dataset.theme,
                bg: cs.getPropertyValue('--bg').trim(),
                accent: cs.getPropertyValue('--accent').trim(),
                body: getComputedStyle(document.body).backgroundColor};
    }"""))
    pg.screenshot(path=OUT + "live-radio-paper.png")

    # gallery
    pg.goto("https://moddys.net/surfaces/", wait_until="load"); pg.wait_for_timeout(700)
    print("GALLERY", pg.evaluate("""() => {
        const cta = document.querySelector('.head .cta');
        const r = cta ? cta.getBoundingClientRect() : null;
        return {brand: (document.querySelector('.brand') || {}).getAttribute && document.querySelector('.brand').getAttribute('href'),
                cta: cta ? cta.textContent.trim() : null,
                ctaHref: cta ? cta.getAttribute('href') : null,
                ctaBottom: r ? Math.round(r.bottom) : null,
                studioLinks: [...document.querySelectorAll('a[href="/studio/"]')].length,
                overflow: document.documentElement.scrollWidth - innerWidth,
                theme: document.documentElement.dataset.finish};
    }"""))
    pg.screenshot(path=OUT + "live-gallery-1440.png")
    pg2 = b.new_context(viewport={"width": 390, "height": 844}).new_page()
    pg2.goto("https://moddys.net/surfaces/", wait_until="load"); pg2.wait_for_timeout(700)
    print("GALLERY 390", pg2.evaluate("() => ({overflow: document.documentElement.scrollWidth - innerWidth, cta: !!document.querySelector('.head .cta')})"))
    pg2.screenshot(path=OUT + "live-gallery-390.png")

    # studio install card
    st = b.new_context(viewport={"width": 1440, "height": 900},
                       permissions=["clipboard-read", "clipboard-write"]).new_page()
    st.goto("https://moddys.net/studio/", wait_until="load", timeout=90000)
    st.wait_for_function("() => window.__studio && window.__studio.lookRegistry.looks.length > 0", timeout=60000)
    st.wait_for_timeout(900)
    st.evaluate("() => localStorage.removeItem('immersive-studio-firstrun')")
    st.reload(wait_until="load"); st.wait_for_timeout(1200)
    print("STUDIO firstrun", st.evaluate("() => { const f = document.getElementById('firstrun'); return f ? !f.hidden : null; }"))
    st.click("#frinstall"); st.wait_for_timeout(400)
    clip = st.evaluate("() => navigator.clipboard.readText()")
    print("STUDIO clip", len(clip), "| repo", "hermes-immersion-studio" in clip, "| toast", st.evaluate("() => (document.getElementById('toast')||{}).textContent"))
    st.click("#modechip"); st.wait_for_timeout(300)
    print("STUDIO pop", st.evaluate("""() => { const p = document.getElementById('modepop'); const r = p.getBoundingClientRect();
        return {open: !p.hidden, w: Math.round(r.width), right: Math.round(innerWidth - r.right),
                preLen: ((p.querySelector('[data-install-text]')||{}).textContent||'').length,
                copy: !!p.querySelector('[data-copy-install]')}; }"""))
    st.screenshot(path=OUT + "live-install-card.png")
    st.click("[data-help]"); st.wait_for_timeout(300)
    print("STUDIO help", st.evaluate("""() => { const h = document.querySelector('.helpcard');
        return {open: !document.getElementById('helpdlg').hidden,
                reloadLine: h.textContent.includes('What survives a reload'),
                art: h.textContent.includes('A built project is your art'),
                github: !!h.querySelector('a[href*="github.com/ModdySwag"]')}; }"""))
    st.screenshot(path=OUT + "live-help.png")
    print("errors", errs[:3])
    b.close()
print("done")
