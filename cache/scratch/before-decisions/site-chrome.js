/* ============================================================================
   site-chrome.js — one strip at the bottom of every page: back, forward, the
   way around the site, and whatever is playing. No framework, no requests.

   Playback: the page that owns a player (radio.html via wr-core.js, podcasts.html) is the only
   one that makes a sound; this strip is a remote control over the "rbg-v1" channel, and it walks
   the visitor to that page rather than opening a window.
   already own one <audio> between them and talk over the "rbg-v1" channel.
   This strip is a remote control on that channel, so it can show and stop the
   stream from any page — and it keeps a host window alive so the stream
   survives a page navigation instead of dying with the document.
   ========================================================================== */
(function () {
  "use strict";
  if (window.__siteChrome) return;
  window.__siteChrome = true;

  var CHAN = "rbg-v1";
  var CID = "chrome-" + Math.random().toString(36).slice(2, 9);
  var HERE = location.pathname.replace(/\/index\.html$/, "/");

  /* ---------- the pages ---------- */
  var PAGES = [
    ["/", "Front door", "home"],
    ["/radio.html", "World Radio & Podcasts", "listen"],
    ["/podcasts.html", "Podcasts", "listen"],
    ["/world.html", "World View", "map"],
    ["/moddys-downloads.html", "Downloads", "apps"],
    ["https://github.com/ModdySwag", "GitHub", "code"]
  ];

  var bar, titleEl, kindEl, playBtn, stopBtn, backBtn, fwdBtn, menu, themeBox, hideBtn, hdl;

  /* the eleven positions, shared by every page the strip is on */
  var THEMES = [
    ["graphite", "Graphite", "#0B0C0E"], ["chrome", "Chrome", "#D9DDE1"], ["valve", "Valve", "#15100A"],
    ["ice", "Ice", "#070F14"], ["oxblood", "Oxblood", "#14090B"], ["moss", "Moss", "#0C110D"],
    ["spray", "Spray", "#FF2E93"], ["paper", "Paper", "#F4F1E8"], ["blueprint", "Blueprint", "#0A1626"],
    ["observatory", "Observatory", "#0D0F1A"], ["arcade", "Arcade", "#141B33"]
  ];
  var KEY = "moddys-theme";
  var META = {graphite:"#0B0C0E",chrome:"#D9DDE1",valve:"#15100A",ice:"#070F14",oxblood:"#14090B",moss:"#0C110D",
              spray:"#120E18",paper:"#F4F1E8",blueprint:"#0A1626",observatory:"#0D0F1A",arcade:"#141B33"};

  /* The picker only goes on a page that follows the position, i.e. one carrying data-theme on
     <html>. The app subsites have their own palettes, so they get the strip without a dead switch. */
  var THEMABLE = document.documentElement.hasAttribute("data-theme");

  function themeRow(t) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i][0] === t) return THEMES[i];
    return THEMES[0];
  }
  /* Paint the control from what the page is actually showing — the pre-paint script's choice, not
     only a choice this strip made. Without this the button is an empty ring on a first visit. */
  function syncTheme() {
    var t = document.documentElement.getAttribute("data-theme") || "graphite";
    var row = themeRow(t);
    var sw = document.getElementById("sc-sw"); if (sw) sw.style.background = row[2];
    var nm = document.getElementById("sc-theme-name"); if (nm) nm.textContent = row[1];
    var btn = document.querySelector(".sc-bar [data-sc='theme']");
    if (btn) { btn.setAttribute("title", "Theme — " + row[1]); btn.setAttribute("aria-label", "Theme — " + row[1]); }
    [].forEach.call(document.querySelectorAll("#sc-themes button"), function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-theme") === t));
    });
    /* A page may carry its own picker (the front door's FINISH chip with #finishName/#finishSw and
       a .finish menu). Keep that one in step from here too, so a page served from cache — one whose
       own script predates this strip — cannot disagree with the chip the visitor just used. */
    var fName = document.getElementById("finishName"), fSw = document.getElementById("finishSw");
    if (fName) fName.textContent = row[1];
    if (fSw) fSw.style.background = row[2];
    [].forEach.call(document.querySelectorAll(".finish button[data-finish]"), function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-finish") === t));
    });
  }
  function applyTheme(t) {
    if (t === "black") t = "graphite";
    if (!META[t]) t = "graphite";
    document.documentElement.setAttribute("data-theme", t);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", META[t]);
    syncTheme();
    try { localStorage.setItem(KEY, t); } catch (e) {}
  }

  /* ---------- channel ---------- */
  var chan = null;
  try { if (window.BroadcastChannel) chan = new BroadcastChannel(CHAN); } catch (e) { chan = null; }

  function post(msg) {
    if (!chan) return false;
    msg.from = CID;
    try { chan.postMessage(msg); return true; } catch (e) { return false; }
  }

  /* ---------- state ---------- */
  var state = { playing: false, title: "", kind: "", meta: null, mine: false };

  function store(meta) {
    try { if (meta) localStorage.setItem("sc-last", JSON.stringify(meta)); } catch (e) {}
  }
  function last() {
    try { return JSON.parse(localStorage.getItem("sc-last") || "null"); } catch (e) { return null; }
  }

  function paint() {
    if (!bar) return;
    bar.setAttribute("data-playing", state.playing ? "1" : "0");
    /* A page that owns a player can take the now-block over (radio.html writes the station name
       and its country / codec / bitrate there itself). The dot, the transport and the kind of
       thing playing still come from the state messages, so the strip never disagrees with the
       sound; only the two lines of text are left to the page. */
    var own = bar.getAttribute("data-own") === "1";
    var t = state.title || (state.meta && state.meta.n) || "";
    if (!own) {
      if (state.playing) {
        titleEl.innerHTML = "<b>" + esc(t || "Playing") + "</b>";
        kindEl.textContent = state.kind || "audio";
      } else {
        var l = last();
        titleEl.textContent = l && l.n ? "Paused — " + l.n
                                       : (window.innerWidth < 640 ? "Idle" : "Nothing playing");
        kindEl.textContent = l && l.n ? "resume" : "idle";
      }
    }
    playBtn.disabled = !state.playing && !last();
    playBtn.textContent = state.playing ? "❚❚" : "▶";
    playBtn.setAttribute("aria-label", state.playing ? "Pause" : "Play");
    stopBtn.disabled = !state.playing;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
    });
  }

  /* ---------- out of the way: the physical toggle, and the autohide a page can ask for ----
     Two separate things, and they must not fight:
       - the toggle in the bar folds the whole strip down to a tab and it stays folded until the
         tab is tapped (that is a person's decision, so nothing overrides it);
       - autohide (a page option — radio.html's toolbar switch) folds it while you scroll down and
         brings it back on the way up. It never runs while the toggle has been used. */
  var autoHideOn = false;     // the page's option
  var autoHidden = false;     // folded by a scroll
  var manualHidden = false;   // folded by the toggle
  var awayHidden = false;     // folded because the page asked (radio: while you are searching)
  var raf = 0;

  function isHidden() { return manualHidden || awayHidden || (autoHideOn && autoHidden); }

  function applyHide() {
    var h = isHidden();
    bar.setAttribute("data-hid", h ? "1" : "0");
    document.documentElement.classList.toggle("sc-hid", h);
    if (hdl) hdl.setAttribute("data-show", h ? "1" : "0");
    if (hideBtn) {
      var t = h ? "Show the bar" : "Hide the bar";
      hideBtn.title = h ? "Show the bar" : "Hide the bar — it folds down to a tab at the bottom";
      hideBtn.setAttribute("aria-label", t);
      hideBtn.setAttribute("aria-expanded", h ? "false" : "true");
    }
  }
  function showBar() { manualHidden = false; autoHidden = false; awayHidden = false; applyHide(); }
  function hideBar() { manualHidden = true; autoHidden = false; applyHide(); }
  function setAutoHide(on) { autoHideOn = !!on; if (!autoHideOn) autoHidden = false; applyHide(); }
  /* the page's own reason to fold (radio asks while you are typing in the search field). It is not
     the toggle: it clears itself, and any hand on the bar or a play beats it. */
  function setAway(on) { awayHidden = !!on; if (awayHidden) autoHidden = false; applyHide(); }

  var lastY = -1;
  function onScroll() {
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    if (lastY < 0) lastY = y;
    var dy = y - lastY;
    lastY = y;
    if (manualHidden || !autoHideOn || !bar) return;
    if (bar.contains(document.activeElement)) return;
    if ((menu && menu.getAttribute("data-open") === "1") ||
        (themeBox && themeBox.getAttribute("data-open") === "1")) return;
    if (dy > 6 && y > 120) autoHidden = true;
    else if (dy < -6) autoHidden = false;
    else return;
    applyHide();
  }

  /* ---------- the strip ---------- */
  function build() {
    bar = document.createElement("div");
    bar.className = "sc-bar";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Site navigation and playback");
    bar.innerHTML =
      '<div class="sc-group">' +
        /* Home is a plain link, not a button: it is the one destination that is the same on
           every page, and it must survive with JS half-alive (middle-click, open in new tab). */
        '<a class="sc-btn sc-home" href="/" title="Home — the front door" ' +
          'aria-label="Home — the moddys.net front door"' + (HERE === "/" ? ' aria-current="page"' : "") + ">" +
          '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false">' +
            '<path d="M8 1.4 1.3 6.9h2.1V14.6h3.2V10h2.8v4.6h3.2V6.9h2.1z" fill="currentColor"/>' +
          '</svg><span class="sc-home-t">HOME</span></a>' +
        '<button class="sc-btn" type="button" data-sc="back" title="Back" aria-label="Back">←</button>' +
        '<button class="sc-btn" type="button" data-sc="fwd" title="Forward" aria-label="Forward">→</button>' +
      "</div>" +
      '<div class="sc-sep" aria-hidden="true"></div>' +
      '<div class="sc-now" aria-live="polite">' +
        '<span class="sc-dot" aria-hidden="true"></span>' +
        '<span class="sc-title">Nothing playing</span>' +
        '<span class="sc-kind">idle</span>' +
      "</div>" +
      '<button class="sc-btn" type="button" data-sc="play" title="Play or pause" aria-label="Play">▶</button>' +
      '<button class="sc-btn" type="button" data-sc="stop" title="Stop" aria-label="Stop">■</button>' +
      '<div class="sc-sep" aria-hidden="true"></div>' +
      '<button class="sc-btn" type="button" data-sc="menu" aria-expanded="false" aria-controls="sc-menu" title="All pages">☰</button>' +
      (THEMABLE
        ? '<button class="sc-btn sc-theme-btn" type="button" data-sc="theme" aria-expanded="false" aria-controls="sc-themes" title="Theme"><i class="sc-sw" id="sc-sw" aria-hidden="true"></i><span class="sc-theme-name" id="sc-theme-name"></span></button>'
        : "") +
      /* the physical toggle: fold the whole bar away, leaving a tab to bring it back */
      '<button class="sc-btn sc-hide-btn" type="button" data-sc="hide" aria-expanded="true" ' +
        'title="Hide the bar — it folds down to a tab at the bottom" aria-label="Hide the bar">' +
        '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">' +
          '<path d="M3 6.2 8 11.2l5-5" fill="none" stroke="currentColor" stroke-width="1.8" ' +
          'stroke-linecap="round" stroke-linejoin="round"/></svg></button>';
    document.body.appendChild(bar);

    menu = document.createElement("nav");
    menu.className = "sc-menu";
    menu.id = "sc-menu";
    menu.setAttribute("aria-label", "All pages");
    var html = '<div class="sc-h">Everywhere on this site</div>';
    for (var i = 0; i < PAGES.length; i++) {
      var p = PAGES[i];
      var here = p[0] === HERE || (p[0] === "/" && HERE === "/");
      html += '<a href="' + p[0] + '"' + (here ? ' aria-current="page"' : "") + ">" +
        esc(p[1]) + "<span>" + esc(p[2]) + "</span></a>";
    }
    menu.innerHTML = html;
    document.body.appendChild(menu);

    if (THEMABLE) {
      themeBox = document.createElement("div");
      themeBox.className = "sc-themes";
      themeBox.id = "sc-themes";
      themeBox.setAttribute("role", "group");
      themeBox.setAttribute("aria-label", "Theme");
      themeBox.innerHTML = THEMES.map(function (t) {
        return '<button type="button" data-theme="' + t[0] + '" aria-pressed="false">' +
          '<i class="sc-sw" style="background:' + t[2] + '"></i>' + t[1] + "</button>";
      }).join("");
      document.body.appendChild(themeBox);
      themeBox.addEventListener("click", function (e) {
        var b = e.target.closest("[data-theme]");
        if (!b) return;
        applyTheme(b.getAttribute("data-theme"));
        toggleThemes(false);
        /* hand focus back to the control the panel came from */
        var tb = bar.querySelector("[data-sc='theme']"); if (tb) tb.focus();
      });
    }

    titleEl = bar.querySelector(".sc-title");
    kindEl = bar.querySelector(".sc-kind");
    playBtn = bar.querySelector('[data-sc="play"]');
    stopBtn = bar.querySelector('[data-sc="stop"]');
    backBtn = bar.querySelector('[data-sc="back"]');
    fwdBtn = bar.querySelector('[data-sc="fwd"]');
    hideBtn = bar.querySelector('[data-sc="hide"]');

    /* the tab the folded bar leaves behind: the one thing that is always on screen, so a bar
       nobody can find again is not a possibility */
    hdl = document.createElement("button");
    hdl.type = "button";
    hdl.className = "sc-hdl";
    hdl.title = "Show the site bar";
    hdl.setAttribute("aria-label", "Show the site bar");
    hdl.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">' +
      '<path d="M3 9.8 8 4.8l5 5" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round"/></svg>';
    hdl.addEventListener("click", showBar);
    document.body.appendChild(hdl);

    document.documentElement.classList.add("sc-on");
    applyHide();

    bar.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-sc]") : null;
      if (!b) return;
      var what = b.getAttribute("data-sc");
      if (what === "back") goBack();
      else if (what === "fwd") goForward();
      else if (what === "play") toggle();
      else if (what === "stop") stop();
      else if (what === "menu") toggleMenu();
      else if (what === "theme") toggleThemes();
      else if (what === "hide") hideBar();
    });

    window.addEventListener("scroll", function () {
      if (raf) return;
      raf = window.requestAnimationFrame(function () { raf = 0; onScroll(); });
    }, { passive: true });

    document.addEventListener("click", function (e) {
      var t = e.target;
      var near = function (sel) { return !!(t && t.closest && t.closest(sel)); };
      if (menu && menu.getAttribute("data-open") === "1" &&
          !menu.contains(t) && !near("[data-sc='menu']")) toggleMenu(false);
      if (themeBox && themeBox.getAttribute("data-open") === "1" &&
          !themeBox.contains(t) && !near("[data-sc='theme']")) toggleThemes(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (isHidden()) { showBar(); return; }
      toggleMenu(false);
      toggleThemes(false);
    });

    paint();

    /* Let the page in. radio.html adopts this bar as its player: it sets data-own/data-player on
       the element, moves its own controls in, and can ask for autohide. A page that never listens
       gets exactly the strip it always had. */
    window.__sc = {
      bar: function () { return bar; },
      hidden: function () { return isHidden(); },
      hide: hideBar,
      show: showBar,
      toggle: function () { if (isHidden()) showBar(); else hideBar(); },
      autohide: function (on) { if (on === undefined) return autoHideOn; setAutoHide(on); return autoHideOn; },
      away: function (on) { if (on === undefined) return awayHidden; setAway(on); return awayHidden; }
    };
    try {
      document.dispatchEvent(new CustomEvent("sc-ready", { detail: { bar: bar } }));
    } catch (e) {}
  }

  function toggleMenu(force) {
    var open = force === undefined ? menu.getAttribute("data-open") !== "1" : !!force;
    menu.setAttribute("data-open", open ? "1" : "0");
    bar.querySelector("[data-sc='menu']").setAttribute("aria-expanded", open ? "true" : "false");
    if (open) showBar();          /* a menu hanging off a hidden bar is a menu with no anchor */
  }

  function toggleThemes(force) {
    if (!themeBox) return;
    var open = force === undefined ? themeBox.getAttribute("data-open") !== "1" : !!force;
    themeBox.setAttribute("data-open", open ? "1" : "0");
    bar.querySelector("[data-sc='theme']").setAttribute("aria-expanded", open ? "true" : "false");
    if (open) toggleMenu(false);
    if (open) showBar();
  }

  /* ---------- back / forward ---------- */
  function hops() { try { return +(sessionStorage.getItem("sc-hops") || 0); } catch (e) { return 0; } }

  function goBack() {
    if (hops() > 0) history.back();
    else location.href = "/";
  }
  function goForward() { history.forward(); }

  function noteHop() {
    if (hops() === 0) {
      try { sessionStorage.setItem("sc-hops", "1"); } catch (e) {}
    }
  }

  /* ---------- playback ---------- */
  function toggle() {
    if (state.playing) { post({ type: "cmd", cmd: "stop" }); return; }
    /* Only the page that owns a player can make a sound, so the strip points the visitor at the
       right one: on that page it asks it to play (a DOM event its own code listens for), anywhere
       else it walks there — and the page resumes from rbg-now the moment it loads. */
    var rec = nowRec();
    var l = last();
    var here = location.pathname;
    var onPlayer = here === "/radio.html" || here === "/podcasts.html";
    var x = (rec && rec.x) || ((l && l.x === "podcast") ? "podcast" : "radio");
    var target = x === "podcast" ? "/podcasts.html" : "/radio.html";
    /* on a player page, that page decides what its own ▶ means (it knows whether it has an
       episode loaded); the strip only walks to it when the visitor is somewhere else. */
    if (onPlayer && (!rec || here === target)) {
      try { document.dispatchEvent(new Event("sc-play")); } catch (e) {}
      return;
    }
    location.href = target;
  }
  function stop() { post({ type: "cmd", cmd: "stop" }); }

  function apply(m) {
    if (!m || m.type !== "state") return;
    var was = state.playing;
    state.playing = !!m.playing;
    state.mine = !!m.mine;
    state.kind = m.kind === "pod" ? "podcast" : (m.kind === "pop" ? "radio" : (m.kind || "radio"));
    var meta = m.M || null;
    state.meta = meta;
    state.title = meta && (meta.n || meta.title) ? (meta.n || meta.title) : "";
    if (meta) store(meta);
    paint();
    /* the moment something starts, the bar comes back: the stop button must never be a scroll away */
    if (state.playing && !was) { autoHidden = false; applyHide(); }
  }

  /* ---------- where the sound lives ----------
     There is no pop-out host window any more (owner call, 2026-10-31). Audio belongs to the page
     that owns a player, and a page cannot keep a decoder alive through a navigation — so continuity
     is RESUME, not a second window: the player page writes `rbg-now` while it plays, and the next
     page reads it. The strip never opens anything. */
  function nowRec() {
    try { return JSON.parse(localStorage.getItem("rbg-now") || "null"); } catch (e) { return null; }
  }

  /* ---------- boot ---------- */
  function boot() {
    if (document.body.hasAttribute("data-sc-none")) return;
    build();
    /* only a themed page may take the stored position — an app subsite must keep its own palette */
    if (THEMABLE) { try { var stored = localStorage.getItem(KEY); if (stored) applyTheme(stored); } catch (e) {} }
    syncTheme();
    /* a page may have its own picker (the front door's FINISH control): follow whatever it sets */
    try {
      if (window.MutationObserver) {
        new MutationObserver(syncTheme).observe(document.documentElement,
          { attributes: true, attributeFilter: ["data-theme"] });
      }
    } catch (e) {}
    noteHop();
    if (chan) { chan.onmessage = function (e) { apply(e.data); }; }
    post({ type: "hello" });
    setTimeout(function () { post({ type: "hello" }); }, 600);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
