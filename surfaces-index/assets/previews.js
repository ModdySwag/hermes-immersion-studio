/* Motion control + hover previews.
   Motion is off by default under prefers-reduced-motion; an explicit choice is
   remembered and wins. When on: the carved bird relief loads (once, on demand)
   and the plate previews play on hover/focus. When off: no WebGL bundle, no
   video requests — the page keeps its still carving. */
(function () {
  "use strict";
  var root = document.documentElement;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var hover = window.matchMedia("(hover: hover)");
  var saveData = navigator.connection && navigator.connection.saveData;
  var btn = document.getElementById("motion");
  var stored = null;
  try { stored = localStorage.getItem("moddys.motion"); } catch (e) {}
  var canPlay = hover.matches && !saveData;

  function loadBackdrop() {
    if (window.__backdropRequested) return;
    window.__backdropRequested = true;
    var s = document.createElement("script");
    s.src = "assets/backdrop.js?v=9a542eae";
    s.defer = true;
    document.body.appendChild(s);
  }

  function set(on, persist) {
    root.classList.toggle("motion-on", on);
    if (btn) {
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = on ? "MOTION ON" : "MOTION OFF";
    }
    if (persist) {
      try { localStorage.setItem("moddys.motion", on ? "on" : "off"); } catch (e) {}
    }
    document.dispatchEvent(new CustomEvent("motionchange", { detail: { on: on } }));
    if (on) loadBackdrop();
  }

  set(stored ? stored === "on" : !reduce.matches && !saveData, false);
  if (btn) {
    btn.addEventListener("click", function () {
      set(!root.classList.contains("motion-on"), true);
    });
  }

  /* plate previews */
  var plates = [].slice.call(document.querySelectorAll(".plate"));
  function videoOf(p) { return p.querySelector("video.pv"); }
  function stop(p) {
    p.classList.remove("playing");
    var v = videoOf(p);
    if (v) { try { v.pause(); } catch (e) {} }
  }
  function stopAll() { plates.forEach(stop); }

  plates.forEach(function (p) {
    var v = videoOf(p);
    if (!v) return;
    var loaded = false;
    var active = false;
    function start() {
      if (!canPlay || !root.classList.contains("motion-on") || active) return;
      active = true;
      if (!loaded) {
        v.src = v.getAttribute("data-src");
        loaded = true;
      }
      p.classList.add("playing");
      var pr = v.play();
      if (pr && pr.then) pr.catch(function () { p.classList.remove("playing"); });
    }
    function leave() { active = false; stop(p); }
    p.addEventListener("pointerenter", start);
    p.addEventListener("pointerleave", leave);
    p.addEventListener("focus", start);
    p.addEventListener("blur", leave);
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stopAll();
  });
  document.addEventListener("motionchange", function (e) {
    if (!e.detail.on) stopAll();
  });
})();
