#!/usr/bin/env python3
"""Site-wide audit: sitemap crawl (SEO/head/links/headers), then internal link targets."""
import concurrent.futures as cf
import json, re, sys, time, urllib.request, urllib.error, urllib.parse, os
from collections import Counter, defaultdict

UA = {"User-Agent": "MODDYS-audit/1.0 (+https://moddys.net/)"}
BASE = "https://moddys.net"
OUT = r"C:/Users/Moddy/immersive-g-clone/cache/scratch"
SM = os.path.join(OUT, "sitemap.xml")

def fetch(url, want_body=True, cap=600000):
    req = urllib.request.Request(url, headers=UA)
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            body = r.read(cap) if want_body else b""
            return {"url": url, "status": r.status, "final": r.geturl(),
                    "headers": dict(r.headers), "body": body, "ms": int((time.time()-t0)*1000)}
    except urllib.error.HTTPError as e:
        return {"url": url, "status": e.code, "final": url, "headers": dict(e.headers), "body": b"", "ms": 0, "err": str(e)}
    except Exception as e:
        return {"url": url, "status": 0, "final": url, "headers": {}, "body": b"", "ms": 0, "err": str(e)[:120]}

def rel(u):
    p = urllib.parse.urlparse(u)
    if p.netloc and p.netloc != "moddys.net":
        return None
    return (p.path or "/") + (("?" + p.query) if p.query else "")

def parse(html, base_url):
    d = {}
    d["title"] = (re.search(r"<title[^>]*>(.*?)</title>", html, re.S | re.I) or [None, ""])[1].strip()[:160]
    d["desc"] = (re.search(r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']*)', html, re.I) or [None, ""])[1].strip()
    d["canonical"] = (re.search(r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']([^"\']*)', html, re.I) or [None, ""])[1]
    d["robots"] = (re.search(r'<meta[^>]+name=["\']robots["\'][^>]+content=["\']([^"\']*)', html, re.I) or [None, ""])[1]
    d["lang"] = (re.search(r"<html[^>]+lang=[\"']([^\"']*)", html, re.I) or [None, ""])[1]
    d["viewport"] = bool(re.search(r'<meta[^>]+name=["\']viewport["\']', html, re.I))
    d["h1"] = len(re.findall(r"<h1\b", html, re.I))
    d["nimg"] = len(re.findall(r"<img\b", html, re.I))
    d["img_noalt"] = len([m for m in re.findall(r"<img\b[^>]*>", html, re.I) if not re.search(r"\balt\s*=", m, re.I)])
    d["dupid"] = [k for k, v in Counter(re.findall(r'\bid=["\']([^"\']+)', html)).items() if v > 1][:5]
    d["og"] = bool(re.search(r'property=["\']og:title["\']', html, re.I))
    d["jsonld"] = 0; d["jsonld_bad"] = 0
    for m in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', html, re.S | re.I):
        d["jsonld"] += 1
        try: json.loads(m)
        except Exception: d["jsonld_bad"] += 1
    links = re.findall(r'<a\b[^>]*href=["\']([^"\']+)["\']', html, re.I)
    d["links"] = links; d["internal"] = []
    for h in links:
        if h.startswith(("mailto:", "tel:", "javascript:", "data:")): continue
        r = rel(urllib.parse.urljoin(base_url, h))
        if r: d["internal"].append(r.split("#")[0])
    srcs = re.findall(r'<(?:script|img|link|source|video|audio)\b[^>]*(?:src|href)=["\']([^"\']+)["\']', html, re.I)
    d["mixed"] = [s for s in srcs if s.startswith("http://")]
    d["thirdparty"] = [s for s in srcs if s.startswith(("https://", "//")) and "moddys.net" not in s][:5]
    return d

def main():
    sm = open(SM, encoding="utf-8").read()
    urls = re.findall(r"<loc>([^<]+)</loc>", sm)
    print("sitemap urls", len(urls))
    pages = {}
    with cf.ThreadPoolExecutor(max_workers=8) as ex:
        for res in ex.map(lambda u: fetch(u), urls):
            pages[res["url"]] = res
    rows = []
    for u, r in pages.items():
        row = {"url": u, "status": r["status"], "final": r["final"], "ms": r["ms"],
               "ctype": r["headers"].get("Content-Type", ""), "len": len(r["body"])}
        if "html" in row["ctype"]:
            row.update(parse(r["body"].decode("utf-8", "replace"), r["final"]))
        row["hdr"] = {k.lower(): v for k, v in r["headers"].items()}
        rows.append(row)
    json.dump(rows, open(os.path.join(OUT, "audit-pages.json"), "w", encoding="utf-8"), indent=1)

    # ---- summaries
    ok = [r for r in rows if 200 <= r["status"] < 300]
    bad = [r for r in rows if not (200 <= r["status"] < 300)]
    print("statuses", Counter(r["status"] for r in rows))
    if bad:
        print("\nNON-2XX SITEMAP URLS")
        for r in bad[:30]: print(" ", r["status"], r["url"], r.get("err", ""))

    seo_rows = [r for r in rows if "html" in r.get("ctype", "")]
    print("\nHTML pages", len(seo_rows))
    for key, label in (("title", "no title"), ("desc", "no description"), ("canonical", "no canonical")):
        miss = [r["url"] for r in seo_rows if not r.get(key)]
        if miss: print(f"{label}: {len(miss)}", miss[:6])
    bad_desc = [(r["url"], len(r["desc"])) for r in seo_rows if r.get("desc") and len(r["desc"]) > 160]
    if bad_desc: print("description >160:", len(bad_desc), bad_desc[:6])
    h1bad = [(r["url"], r.get("h1")) for r in seo_rows if r.get("h1") != 1]
    if h1bad: print("h1 != 1:", len(h1bad), h1bad[:8])
    nolang = [r["url"] for r in seo_rows if r.get("lang", "").lower() not in ("en", "en-au", "en-gb", "en-us")]
    if nolang: print("lang missing/odd:", len(nolang), nolang[:6])
    noview = [r["url"] for r in seo_rows if not r.get("viewport")]
    if noview: print("no viewport:", len(noview), noview[:6])
    alts = [(r["url"], r["img_noalt"]) for r in seo_rows if r.get("img_noalt")]
    if alts: print("images without alt:", sum(a for _, a in alts), "on", len(alts), "pages", alts[:6])
    dup = [(r["url"], r["dupid"]) for r in seo_rows if r.get("dupid")]
    if dup: print("duplicate ids:", len(dup), dup[:5])
    jb = [(r["url"], r["jsonld_bad"]) for r in seo_rows if r.get("jsonld_bad")]
    if jb: print("bad JSON-LD:", jb[:5])
    mixed = [(r["url"], r["mixed"]) for r in seo_rows if r.get("mixed")]
    if mixed: print("mixed content:", len(mixed), mixed[:5])
    tp = [(r["url"], r["thirdparty"]) for r in seo_rows if r.get("thirdparty")]
    if tp: print("third-party assets:", len(tp), tp[:5])

    # duplicate titles/descriptions
    for key, label in (("title", "titles"), ("desc", "descriptions")):
        c = Counter(r.get(key, "") for r in seo_rows if r.get(key))
        dups = [(t, n) for t, n in c.items() if n > 1]
        if dups: print(f"duplicate {label}: {len(dups)}", [(t[:50], n) for t, n in dups[:5]])

    # security headers on HTML
    for h, label in (("content-security-policy", "CSP"), ("x-content-type-options", "nosniff"),
                     ("referrer-policy", "referrer"), ("permissions-policy", "permissions"),
                     ("strict-transport-security", "HSTS")):
        miss = [r["url"] for r in seo_rows if h not in r["hdr"]]
        print(f"{label}: {len(miss)}/{len(seo_rows)} pages lack it", miss[:4])

    # ---- internal link targets
    targets = defaultdict(set)
    for r in seo_rows:
        for t in r.get("internal", []):
            targets[t].add(r["url"])
    # sitemap paths for membership
    smpaths = {rel(u) for u in urls}
    asset_ext = re.compile(r"\.(?:js|css|png|jpe?g|webp|svg|woff2?|mp4|webm|glb|json|xml|txt|zip|apk|ipa|exe|pdf|ico)(?:\?|$)", re.I)
    page_targets = [t for t in targets if not asset_ext.search(t)]
    asset_targets = [t for t in targets if asset_ext.search(t)]
    print(f"\nunique internal targets: {len(targets)} (pages {len(page_targets)}, assets {len(asset_targets)})")
    not_in_sm = [t for t in page_targets if t.split("?")[0] not in smpaths and t not in ("/", "/index.html")]
    print("linked pages not in sitemap:", len(not_in_sm), sorted(not_in_sm)[:10])

    def check(t):
        u = BASE + t
        r = fetch(u, want_body=False)
        return t, r["status"], len(targets[t]), r.get("final")
    broken = []
    with cf.ThreadPoolExecutor(max_workers=10) as ex:
        for t, st, n, fin in ex.map(check, sorted(targets)):
            if st >= 400 or st == 0: broken.append((st, t, n))
    print("broken internal targets:", len(broken))
    for st, t, n in sorted(broken)[:40]: print(" ", st, t, f"({n} pages)")
    json.dump({"broken": broken, "not_in_sitemap": not_in_sm,
               "targets": {k: sorted(v) for k, v in targets.items()}},
              open(os.path.join(OUT, "audit-links.json"), "w", encoding="utf-8"), indent=1)

if __name__ == "__main__":
    main()
