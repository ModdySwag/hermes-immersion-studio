#!/usr/bin/env python3
"""Core site audit fixes: descriptions, dynamic h1s, anvil h1, security headers, studio/gallery head."""
import os, shutil, sys

D = r"C:/Users/Moddy/radio-browser/deploy"
IMM = r"C:/Users/Moddy/immersive-g-clone"
ANVIL_SRC = r"C:/Users/Moddy/anvil/index.html"
BAK = r"C:/Users/Moddy/immersive-g-clone/cache/scratch/before-audit"

RADIO_DESC_OLD = "MODDYS World Radio &amp; Podcasts — browse and play thousands of internet radio stations by country, genre and language, and search 58,795 podcasts. No account, no tracking."
RADIO_DESC_NEW = "MODDYS World Radio &amp; Podcasts — play thousands of internet radio stations by country, genre and language, plus 58,795 podcasts. No account, no tracking."
POD_DESC_OLD = "MODDYS Podcasts — 58,795 shows to search and browse, top charts by country, follow shows and pick episodes up exactly where you stopped. No account, no tracking."
POD_DESC_NEW = "MODDYS Podcasts — 58,795 shows to search and browse, top charts by country, follow shows and resume episodes. No account, no tracking."
SSH_DESC_OLD = "SSH-it drives the real OpenSSH client under a ConPTY: command blocks, a signed evidence chain, jump chains with per-hop keys, tmux control mode, SFTP with mirror and resume, and an agent surface. Free, MIT, no account."
SSH_DESC_NEW = "SSH-it — a native Windows SSH workspace on OpenSSH: command blocks, signed evidence, jump chains, tmux control and SFTP. Free, MIT, no account."

ANVIL_H1 = ('<h1 style="position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;'
            'clip:rect(0 0 0 0);white-space:nowrap;border:0">Anvil — browser synthesizer, drum machine and sequencer</h1>')

edits = {
  "radio.html": [
    (RADIO_DESC_OLD, RADIO_DESC_NEW, 1),
    ('<h1 style="font-size:22px;margin:0 0 10px">⚠ The station list could not be loaded</h1>',
     '<h2 style="font-size:22px;margin:0 0 10px">⚠ The station list could not be loaded</h2>', 1),
    ("'<h1 style=\"margin:0 0 12px;font-size:24px\">' + title + '</h1>",
     "'<h2 style=\"margin:0 0 12px;font-size:24px\">' + title + '</h2>", 1),
  ],
  "podcasts.html": [(POD_DESC_OLD, POD_DESC_NEW, 1)],
  "ssh-it/index.html": [(SSH_DESC_OLD, SSH_DESC_NEW, 1)],
  ".htaccess": [
    ('Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"',
     'Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"\n'
     '  Header always set X-Frame-Options "DENY"\n'
     '  # Camera/geolocation/payment are unused; microphone, USB and MIDI stay available for\n'
     '  # the synth/recorder pages (Anvil, Forge, SynthHub).\n'
     '  Header always set Permissions-Policy "camera=(), geolocation=(), payment=(), display-capture=()"', 1),
  ],
}

def edit(path, pairs, eol_forced=None):
    b = open(path, "rb").read()
    eol = eol_forced or ("\r\n" if b.count(b"\r\n") else "\n")
    t = b.decode("utf-8")
    for old, new, want in pairs:
        got = t.count(old)
        if got != want:
            raise SystemExit("COUNT %s %d != %d :: %r" % (path, got, want, old[:60]))
    for old, new, want in pairs:
        t = t.replace(old, new)
    os.makedirs(BAK, exist_ok=True)
    shutil.copy2(path, os.path.join(BAK, os.path.basename(path.replace('/', '_'))))
    open(path, "wb").write(t.encode("utf-8"))
    print("edited", path, len(b), "->", os.path.getsize(path))

for rel, pairs in edits.items():
    edit(os.path.join(D, rel), pairs)

# anvil: one static h1 for SEO/a11y in the deploted copy and the app source
for p in (os.path.join(D, "anvil/index.html"), ANVIL_SRC):
    b = open(p, "rb").read()
    eol = b"\r\n" if b.count(b"\r\n") else b"\n"
    anchor = b"<body>" + eol
    if b.count(anchor) != 1:
        print("SKIP anvil h1", p, "body anchor count", b.count(anchor))
        continue
    nb = b.replace(anchor, anchor + ANVIL_H1.encode() + eol, 1)
    shutil.copy2(p, os.path.join(BAK, "anvil-" + os.path.basename(os.path.dirname(p)) + ".html"))
    open(p, "wb").write(nb)
    print("anvil h1", p, len(b), "->", os.path.getsize(p))

# studio + gallery heads
for p, desc, canon in (
  (os.path.join(IMM, "studio/index.html"),
   "Mount a WebGL effect stack, tune it with live sliders and build an immersive page. Preview looks and five worked surfaces in the live demo.",
   "https://moddys.net/studio/"),
  (os.path.join(IMM, "surfaces-index/index.html"),
   "Five worked surfaces from the MODDYS Immersion Studio — Default, Ember, Paper cut, Tide and Film, each a real build on one chassis.",
   "https://moddys.net/surfaces/"),
):
    t = open(p, encoding="utf-8", newline="").read()
    eol = "\r\n" if "\r\n" in t else "\n"
    title = "<title>MODDYS Immersion Studio</title>" if "studio/index" in p else "<title>Immersive surfaces — MODDYS</title>"
    if t.count(title) != 1:
        raise SystemExit("title anchor " + p)
    add = (title + eol + '<meta name="description" content="' + desc + '">' + eol +
           '<link rel="canonical" href="' + canon + '">')
    t = t.replace(title, add)
    shutil.copy2(p, os.path.join(BAK, os.path.basename(p)))
    open(p, "w", encoding="utf-8", newline="").write(t)
    print("head", p, len(desc), "desc chars")

print("OK")
