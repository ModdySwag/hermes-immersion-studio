import hashlib, os, time, urllib.request

SITE = r"C:/Users/Moddy/radio-browser/deploy"
FILES = ["index.html", "site-chrome.js", "theme-tokens.css", "themes.css", "404.html",
         "downloads.html", "moddys-downloads.html", "podcasts.html", "radio.html",
         "ssh-it/index.html", "world.html", "frontdoor/surfaces.webp"]
cb = str(int(time.time()))

def fetch(url):
    req = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "Pragma": "no-cache"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.status, r.read()

ok = 0
for rel in FILES:
    url = "https://moddys.net/" + ("" if rel == "index.html" else rel) + "?cb=" + cb
    st, body = fetch(url)
    local = open(os.path.join(SITE, rel), "rb").read()
    same = hashlib.sha256(body).hexdigest() == hashlib.sha256(local).hexdigest()
    ok += same
    print("%-26s %s %7d  %s" % (rel, st, len(body), "MATCH " + hashlib.sha256(body).hexdigest()[:8] if same else "DIFF  live=%s local=%s" % (hashlib.sha256(body).hexdigest()[:8], hashlib.sha256(local).hexdigest()[:8])))
print("%d/%d in sync" % (ok, len(FILES)))
