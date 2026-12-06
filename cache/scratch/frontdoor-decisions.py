#!/usr/bin/env python3
"""S2 + S3 decisions on the moddys.net front door.

S2: one paper — the Machine Room plaster (#F2EEE3 / #FFFCF4 panels / #17150F ink)
    replaces the old site paper (#F4F1E8 / rust accent); accent becomes the
    Machine Room teal #1F6F6F, ledger #2E7D4E.
S3: flat surfaces + generated grain — the rack and monitor stop using
    --metal gradients / --brushed repeating gradients and take the kit's
    paper-grain (light positions) / graphite-grain (dark positions) tiles.

Assert-first: all anchors counted; nothing written on a mismatch.
"""
import os, re, shutil, sys

D = r"C:/Users/Moddy/radio-browser/deploy"
KIT = r"C:/Users/Moddy/immersive-g-clone/kit/assets/finish"
BAK = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/before-decisions"

def read(p):
    with open(p, "rb") as f:
        return f.read()

PAPER_OLD = """:root[data-theme="paper"]{
  color-scheme:light;
  --bg:#F4F1E8; --panel:#EDE9DD; --panel2:#E3DED0; --line:#C9C2B0; --line-soft:#D8D2C2;
  --ink:#1C2620; --mut:#4C5C53; --dim:#66746B;
  --accent:#B5482A; --accent-ink:#FFFFFF; --led:#2F7D57;
  --metal:linear-gradient(180deg,#FBF8F0 0%,#F1EDE2 46%,#E5E0D2 100%);
  --brushed:repeating-linear-gradient(90deg,rgba(0,0,0,.02) 0 1px,transparent 1px 3px);
  --sheen:.05; --shadow:0 20px 44px rgba(40,34,20,.16);
}"""
PAPER_NEW = """:root[data-theme="paper"]{
  color-scheme:light;
  --bg:#F2EEE3; --panel:#FFFCF4; --panel2:#FFFFFF; --line:#CFCBC1; --line-soft:#E0DCD1;
  --ink:#17150F; --mut:#4C4942; --dim:#66635B;
  --accent:#1F6F6F; --accent-ink:#FFFFFF; --led:#2E7D4E;
  --mat:url(frontdoor/paper-grain.png); --mat-size:420px; --mat-blend:multiply;
  --sheen:.05; --shadow:0 20px 44px rgba(40,34,20,.16);
}"""

RACK_OLD = """.rack{border:1px solid var(--line);border-radius:3px;background:var(--metal);box-shadow:var(--shadow);
  position:relative;overflow:hidden}
.rack::before{content:"";position:absolute;inset:0;background:var(--brushed);pointer-events:none;opacity:.9}"""
RACK_NEW = """.rack{border:1px solid var(--line);border-radius:3px;background-color:var(--panel);
  background-image:var(--mat);background-size:var(--mat-size);background-blend-mode:var(--mat-blend);
  box-shadow:var(--shadow);position:relative;overflow:hidden}"""

MON_OLD = """.monitor{border:1px solid var(--line);border-radius:3px;background:var(--metal);box-shadow:var(--shadow);
  padding:12px;position:relative}
.monitor::before{content:"";position:absolute;inset:0;background:var(--brushed);pointer-events:none;border-radius:3px}"""
MON_NEW = """.monitor{border:1px solid var(--line);border-radius:3px;background-color:var(--panel);
  background-image:var(--mat);background-size:var(--mat-size);background-blend-mode:var(--mat-blend);
  box-shadow:var(--shadow);padding:12px;position:relative}"""

TOK_OLD = """:root[data-theme="paper"]{
  color-scheme:light;
  --bg:#F4F1E8; --bg2:#EDE9DD; --panel:#EDE9DD; --panel2:#E3DED0; --line:#C9C2B0; --line-soft:#D8D2C2;
  --ink:#1C2620; --mut:#4C5C53; --dim:#66746B;
  --accent:#B5482A; --accent-ink:#FFFFFF; --led:#2F7D57; --led-ink:#FFFFFF;
}"""
TOK_NEW = """:root[data-theme="paper"]{
  color-scheme:light;
  --bg:#F2EEE3; --bg2:#FFFCF4; --panel:#FFFCF4; --panel2:#FFFFFF; --line:#CFCBC1; --line-soft:#E0DCD1;
  --ink:#17150F; --mut:#4C4942; --dim:#66635B;
  --accent:#1F6F6F; --accent-ink:#FFFFFF; --led:#2E7D4E; --led-ink:#FFFFFF;
}"""

THEMES_OLD = """html[data-theme="paper"]{
  --bg:#F4F1E8; --bg2:#EDE9DD; --panel:#EDE9DD; --panel2:#E3DED0; --line:#C9C2B0; --line-soft:#D8D2C2;
  --tx:#1C2620; --ink:#1C2620; --mut:#4C5C53; --dim:#66746B; --h1:#1C2620;
  --accent:#B5482A; --accent-ink:#FFFFFF; --led:#2F7D57; color-scheme:light;
}"""
THEMES_NEW = """html[data-theme="paper"]{
  --bg:#F2EEE3; --bg2:#FFFCF4; --panel:#FFFCF4; --panel2:#FFFFFF; --line:#CFCBC1; --line-soft:#E0DCD1;
  --tx:#17150F; --ink:#17150F; --mut:#4C4942; --dim:#66635B; --h1:#17150F;
  --accent:#1F6F6F; --accent-ink:#FFFFFF; --led:#2E7D4E; color-scheme:light;
}"""

edits = {
  "index.html": [(PAPER_OLD, PAPER_NEW, 1), (RACK_OLD, RACK_NEW, 1), (MON_OLD, MON_NEW, 1),
                 ("paper:'#F4F1E8'", "paper:'#F2EEE3'", 2),
                 ('style="background:#F4F1E8;box-shadow:inset 0 0 0 1px #b9b2a0"',
                  'style="background:#F2EEE3;box-shadow:inset 0 0 0 1px #cfcbc1"', 1),
                 ("site-chrome.js?v=9", "site-chrome.js?v=10", 1)],
  "theme-tokens.css": [(TOK_OLD, TOK_NEW, 1)],
  "themes.css": [(THEMES_OLD, THEMES_NEW, 1)],
  "site-chrome.js": [('["paper", "Paper", "#F4F1E8"]', '["paper", "Paper", "#F2EEE3"]', 1),
                     ('paper:"#F4F1E8"', 'paper:"#F2EEE3"', 1)],
}
for rel in ("404.html", "downloads.html", "moddys-downloads.html", "podcasts.html",
            "radio.html", "ssh-it/index.html", "world.html"):
    edits[rel] = [("paper:'#F4F1E8'", "paper:'#F2EEE3'", 1),
                  ("site-chrome.js?v=9", "site-chrome.js?v=10", 1),
                  ("theme-tokens.css?v=2", "theme-tokens.css?v=3", 1)]

# count pass
for rel, pairs in edits.items():
    txt = read(os.path.join(D, rel)).decode("utf-8")
    for old, new, want in pairs:
        got = txt.count(old)
        if got != want:
            print("COUNT %-22s %d != %d :: %r" % (rel, got, want, old[:60]))
            sys.exit(1)

outputs = []
for rel, pairs in edits.items():
    p = os.path.join(D, rel)
    b = read(p)
    eol = "\r\n" if b.count(b"\r\n") else "\n"
    txt = b.decode("utf-8")
    for old, new, want in pairs:
        old_f = old if eol in old else old.replace("\n", eol)
        new_f = new if eol in new else new.replace("\n", eol)
        assert txt.count(old_f) == want, (rel, old[:50], txt.count(old_f))
        txt = txt.replace(old_f, new_f)

    if rel == "index.html":
        # S3: the remaining ten --metal/--brushed pairs -> flat + grain.
        def mat(m):
            light = ("#FBFCFD" in m.group(0)) or ("#FBF8F0" in m.group(0))
            grain, size, blend = ("paper-grain", "420px", "multiply") if light else ("graphite-grain", "340px", "soft-light")
            return "  --mat:url(frontdoor/%s.png); --mat-size:%s; --mat-blend:%s;%s" % (grain, size, blend, eol)
        txt, n = re.subn(r"  --metal:linear-gradient\([^\r\n]*\);\r?\n  --brushed:repeating-linear-gradient\([^\r\n]*\);\r?\n", mat, txt)
        assert n == 10, ("material pairs", n)
        assert "--metal" not in txt and "--brushed" not in txt
    outputs.append((rel, p, b, txt, eol))

# copies for the rack material
for g in ("paper-grain.png", "graphite-grain.png"):
    src = os.path.join(KIT, g)
    assert os.path.isfile(src), src
    outputs.append(("frontdoor/" + g, os.path.join(D, "frontdoor", g), None, None, None))

for rel, p, b, txt, eol in outputs:
    dst = os.path.join(BAK, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if b is None:
        shutil.copy2(os.path.join(KIT, os.path.basename(rel)), p)
        print("copied", rel, os.path.getsize(p))
        continue
    shutil.copy2(p, dst)
    with open(p, "wb") as f:
        f.write(txt.encode("utf-8"))
    print("wrote", rel, len(b), "->", os.path.getsize(p), repr(eol))

print("OK", len(edits), "files edited")
