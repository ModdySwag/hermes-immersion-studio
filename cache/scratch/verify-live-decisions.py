import hashlib, os, time, urllib.request

DEPLOY = r"C:/Users/Moddy/radio-browser/deploy"
IMM = r"C:/Users/Moddy/immersive-g-clone"
cb = str(int(time.time()))
FILES = [
  ("index.html", os.path.join(DEPLOY, "index.html")),
  ("site-chrome.js", os.path.join(DEPLOY, "site-chrome.js")),
  ("theme-tokens.css", os.path.join(DEPLOY, "theme-tokens.css")),
  ("themes.css", os.path.join(DEPLOY, "themes.css")),
  ("404.html", os.path.join(DEPLOY, "404.html")),
  ("downloads.html", os.path.join(DEPLOY, "downloads.html")),
  ("moddys-downloads.html", os.path.join(DEPLOY, "moddys-downloads.html")),
  ("podcasts.html", os.path.join(DEPLOY, "podcasts.html")),
  ("radio.html", os.path.join(DEPLOY, "radio.html")),
  ("ssh-it/index.html", os.path.join(DEPLOY, "ssh-it/index.html")),
  ("world.html", os.path.join(DEPLOY, "world.html")),
  ("frontdoor/paper-grain.png", os.path.join(DEPLOY, "frontdoor/paper-grain.png")),
  ("frontdoor/graphite-grain.png", os.path.join(DEPLOY, "frontdoor/graphite-grain.png")),
  ("studio/", os.path.join(IMM, "deploy/studio-site/studio/index.html")),
  ("studio/studio.js", os.path.join(IMM, "deploy/studio-site/studio/studio.js")),
  ("surfaces/", os.path.join(IMM, "surfaces-index/index.html")),
]

def fetch(url):
    req = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "Pragma": "no-cache"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.status, r.read()

ok = 0
for rel, local in FILES:
    url = "https://moddys.net/" + rel + ("&" if "?" in rel else "?") + "cb=" + cb
    st, body = fetch(url)
    lb = open(local, "rb").read()
    same = hashlib.sha256(body).hexdigest() == hashlib.sha256(lb).hexdigest()
    ok += same
    print("%-30s %s %8d  %s" % (rel, st, len(body),
          "MATCH " + hashlib.sha256(body).hexdigest()[:8] if same else
          "DIFF live=%s local=%s" % (hashlib.sha256(body).hexdigest()[:8], hashlib.sha256(lb).hexdigest()[:8])))
print("%d/%d in sync" % (ok, len(FILES)))
