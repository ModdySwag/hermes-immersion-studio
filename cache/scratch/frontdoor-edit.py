#!/usr/bin/env python3
"""Front door: add the Surfaces unit and rename the Black position to Graphite.

Assert-first: every anchor is counted before anything is written; one mismatch
aborts the whole set. Backups land in cache/scratch before-frontdoor/.
"""
import os, shutil, sys

D = r"C:/Users/Moddy/radio-browser/deploy"
BAK = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/before-frontdoor"

def read(p):
    with open(p, "rb") as f:
        return f.read()

def eol_of(b):
    return "\r\n" if b.count(b"\r\n") else "\n"

edits = []  # (relpath, [(old, new, expected_count), ...])

MIG = ("var t=localStorage.getItem('moddys-theme')||'graphite';"
       "if(t==='black'){t='graphite';localStorage.setItem('moddys-theme',t);}")

# ---------------------------------------------------------------- front door
edits.append(("index.html", [
 ("<!-- MODDYS front door — RACK · live 2026-10-30 · six units, one monitor, six finishes -->",
  "<!-- MODDYS front door — RACK · eight machines + the gallery · one monitor · eleven finishes, graphite first -->", 1),
 ("<!-- source of truth: moddys-landing/frontdoor-2026-10-30/v1-rack.html (publish copy, not a draft) -->",
  "<!-- source: radio-browser/deploy/index.html, shipped by upload-site.py; design origin moddys-landing/frontdoor-2026-10-30 -->", 1),
 ('<html lang="en" data-theme="black">', '<html lang="en" data-theme="graphite">', 1),
 ("(function(){try{var t=localStorage.getItem('moddys-theme')||'black';",
  "(function(){try{" + MIG, 1),
 ("var c={black:'#0B0C0E',", "var c={graphite:'#0B0C0E',", 1),
 (':root, :root[data-theme="black"]{', ':root, :root[data-theme="graphite"]{', 1),
 ('.finish button[data-finish="black"] .sw{', '.finish button[data-finish="graphite"] .sw{', 1),
 ('<span id="finishName">Black</span>', '<span id="finishName">Graphite</span>', 1),
 ('<button type="button" data-finish="black" aria-pressed="true"><i class="sw" aria-hidden="true"></i>Black</button>',
  '<button type="button" data-finish="graphite" aria-pressed="true"><i class="sw" aria-hidden="true"></i>Graphite</button>', 1),
 ('<span class="grp"><i class="screw" aria-hidden="true"></i>RACK / 8 UNITS</span>',
  '<span class="grp"><i class="screw" aria-hidden="true"></i>RACK / 8 UNITS + GALLERY</span>', 1),
 ("</ul>", "</ul>", 1),  # placement asserted below; replaced by insert
 ('<a href="https://moddys.net/moddys-downloads.html">downloads</a>',
  '<a href="https://moddys.net/surfaces/">surfaces</a>\n    <a href="https://moddys.net/moddys-downloads.html">downloads</a>', 1),
 ("var COLORS={black:'#0B0C0E',", "var COLORS={graphite:'#0B0C0E',", 1),
 ("var NAMES={black:'Black',", "var NAMES={graphite:'Graphite',", 1),
 ("if(!COLORS[t]) t='black';", "if(t==='black') t='graphite';\n    if(!COLORS[t]) t='graphite';", 1),
 ("if(fName) fName.textContent=NAMES[t]||'Black';", "if(fName) fName.textContent=NAMES[t]||'Graphite';", 2),
 ("var t=document.documentElement.dataset.theme||'black';", "var t=document.documentElement.dataset.theme||'graphite';", 1),
 ("setFinish(document.documentElement.dataset.theme||'black');", "setFinish(document.documentElement.dataset.theme||'graphite');", 1),
 ("var SHORT=['radio','resonance','forge','anvil','synthhub','comics','the studio','SSH-it'];",
  "var SHORT=['radio','resonance','forge','anvil','synthhub','comics','the studio','SSH-it','the gallery'];", 1),
 ("var LOOPS=['loop-radio','loop-resonance','loop-forge','loop-anvil','loop-synthhub','loop-comic','','loop-ssh-it'];",
  "var LOOPS=['loop-radio','loop-resonance','loop-forge','loop-anvil','loop-synthhub','loop-comic','','loop-ssh-it',''];", 1),
 ("site-chrome.js?v=5", "site-chrome.js?v=9", 1),
]))

# ---------------------------------------------------------------- shared chrome
edits.append(("site-chrome.js", [
 ('["black", "Black", "#0B0C0E"]', '["graphite", "Graphite", "#0B0C0E"]', 1),
 ('var META = {black:"#0B0C0E",', 'var META = {graphite:"#0B0C0E",', 1),
 ('var t = document.documentElement.getAttribute("data-theme") || "black";',
  'var t = document.documentElement.getAttribute("data-theme") || "graphite";', 1),
 ('if (!META[t]) t = "black";',
  'if (t === "black") t = "graphite";\n    if (!META[t]) t = "graphite";', 1),
]))

# ---------------------------------------------------------------- shared tokens
edits.append(("theme-tokens.css", [
 (':root[data-theme="black"]{', ':root[data-theme="graphite"]{', 1),
 ("/* the fallback is the black position, so a page renders correctly even if",
  "/* the fallback is the graphite position, so a page renders correctly even if", 1),
]))

# ---------------------------------------------------------------- the seven pages
for rel in ("404.html", "downloads.html", "moddys-downloads.html", "podcasts.html",
            "radio.html", "ssh-it/index.html", "world.html"):
    edits.append((rel, [
      ('data-theme="black"', 'data-theme="graphite"', 1),
      ("(function(){try{var t=localStorage.getItem('moddys-theme')||'black';",
       "(function(){try{" + MIG, 1),
      ("var c={black:'#0B0C0E',", "var c={graphite:'#0B0C0E',", 1),
      ("theme-tokens.css?v=1", "theme-tokens.css?v=2", 1),
      ("site-chrome.js?v=8", "site-chrome.js?v=9", 1),
    ]))

# ---------------------------------------------------------------- count pass
fail = False
for rel, pairs in edits:
    p = os.path.join(D, rel)
    b = read(p)
    for old, new, want in pairs:
        if rel == "index.html" and old == "</ul>":
            continue  # inserted block handled separately
        got = b.count(old.encode("utf-8"))
        if got != want:
            print("COUNT MISMATCH %-22s %2d != %d  :: %r" % (rel, got, want, old[:70]))
            fail = True
if fail:
    print("nothing written"); sys.exit(1)

# ---------------------------------------------------------------- write pass
GALLERY = """        <li><a class="unit" href="https://moddys.net/surfaces/" data-shot="frontdoor/surfaces.webp"
               data-name="Surfaces" data-line="Five worked surfaces on one chassis — the same effect stack in five rooms. Open the gallery and walk through them." data-tag="GALLERY"
               data-cta="Open the gallery">
          <span class="no">09</span>
          <span class="nm">Surfaces<small>Gallery</small></span>
          <span class="led" aria-hidden="true"></span>
          <span class="arrow">→</span>
        </a></li>"""

outputs = []
for rel, pairs in edits:
    p = os.path.join(D, rel)
    b = read(p)
    eol = eol_of(b)
    txt = b.decode("utf-8")
    for old, new, want in pairs:
        if rel == "index.html" and old == "</ul>":
            anchor = eol + "      </ul>"
            assert txt.count(anchor) == 1, "rack </ul> not unique"
            block = eol + GALLERY.replace("\n", eol) + eol + "      </ul>"
            txt = txt.replace(anchor, block)
            continue
        old_f = old if eol in old else old.replace("\n", eol)
        new_f = new if eol in new else new.replace("\n", eol)
        assert txt.count(old_f) == want, (rel, old[:60], txt.count(old_f))
        txt = txt.replace(old_f, new_f)
    # no stale position key anywhere in the shipped page
    for bad in ('data-theme="black"', 'data-finish="black"', "||'black'"):
        assert bad not in txt, (rel, bad)
    outputs.append((rel, p, b, txt, eol))

for rel, p, b, txt, eol in outputs:
    dst = os.path.join(BAK, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copy2(p, dst)
    with open(p, "wb") as f:
        f.write(txt.encode("utf-8"))
    print("wrote", rel, len(b), "->", os.path.getsize(p), "eol", repr(eol))

print("OK: %d files edited; backups in %s" % (len(edits), BAK))
