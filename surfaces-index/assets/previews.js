/* Hover previews — a short silent loop of the surface itself, laid over its still.
   Only where a pointer can hover and motion is allowed. The still underneath is
   already correct, so a missing clip or a refused play costs nothing: the video
   fades in only once it is actually playing. */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var hover = window.matchMedia("(hover: hover)");
  var saveData = navigator.connection && navigator.connection.saveData;
  var plates = [].slice.call(document.querySelectorAll(".plate"));

  function videoOf(plate) { return plate.querySelector("video.pv"); }
  function stop(plate) {
    plate.classList.remove("playing");
    var v = videoOf(plate);
    if (v) { try { v.pause(); } catch (e) {} }
  }
  function stopAll() { plates.forEach(stop); }

  if (reduce.matches || !hover.matches || saveData) return;

  plates.forEach(function (plate) {
    var v = videoOf(plate);
    if (!v) return;
    var loaded = false;
    var active = false;

    function start() {
      if (active) return;
      active = true;
      if (!loaded) {
        v.src = v.getAttribute("data-src");
        loaded = true;
      }
      plate.classList.add("playing");
      var p = v.play();
      if (p && p.then) p.catch(function () { plate.classList.remove("playing"); });
    }
    function leave() {
      active = false;
      stop(plate);
    }

    plate.addEventListener("pointerenter", start);
    plate.addEventListener("pointerleave", leave);
    plate.addEventListener("focus", start);
    plate.addEventListener("blur", leave);
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stopAll();
  });
  if (reduce.addEventListener) {
    reduce.addEventListener("change", function (e) { if (e.matches) stopAll(); });
  }
})();
