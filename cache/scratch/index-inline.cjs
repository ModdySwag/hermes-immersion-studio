
(function(){
  "use strict";

  /* ---- finish switch ---- */
  var COLORS={graphite:'#0B0C0E',chrome:'#D9DDE1',valve:'#15100A',ice:'#070F14',oxblood:'#14090B',moss:'#0C110D',
              spray:'#120E18',paper:'#F4F1E8',blueprint:'#0A1626',observatory:'#0D0F1A',arcade:'#141B33'};
  var NAMES={graphite:'Graphite',chrome:'Chrome',valve:'Valve',ice:'Ice',oxblood:'Oxblood',moss:'Moss',
             spray:'Spray',paper:'Paper',blueprint:'Blueprint',observatory:'Observatory',arcade:'Arcade'};
  var picks=[].slice.call(document.querySelectorAll('.finish button'));
  var fName=document.getElementById('finishName'), fSw=document.getElementById('finishSw'),
      fPick=document.getElementById('finishPick');
  function setFinish(t){
    if(t==='black') t='graphite';
    if(!COLORS[t]) t='graphite';
    document.documentElement.dataset.theme=t;
    var mt=document.getElementById('meta-tc'); if(mt) mt.setAttribute('content',COLORS[t]);
    picks.forEach(function(b){ b.setAttribute('aria-pressed', String(b.dataset.finish===t)); });
    if(fName) fName.textContent=NAMES[t]||'Graphite';
    if(fSw) fSw.style.background=COLORS[t];
    try{ localStorage.setItem('moddys-theme',t); }catch(e){}
  }
  picks.forEach(function(b){ b.addEventListener('click', function(){
    setFinish(b.dataset.finish);
    if(fPick) fPick.removeAttribute('open');
  }); });
  /* the strip's picker can change the position too: keep this chip honest when it does */
  if(window.MutationObserver) new MutationObserver(function(){
    var t=document.documentElement.dataset.theme||'graphite';
    picks.forEach(function(b){ b.setAttribute('aria-pressed',String(b.dataset.finish===t)); });
    if(fName) fName.textContent=NAMES[t]||'Graphite';
    if(fSw) fSw.style.background=COLORS[t];
  }).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  if(fPick) document.addEventListener('click', function(e){
    if(!fPick.contains(e.target)) fPick.removeAttribute('open');
  });
  document.addEventListener('keydown', function(e){ if(e.key==='Escape' && fPick) fPick.removeAttribute('open'); });
  setFinish(document.documentElement.dataset.theme||'graphite');

  /* ---- rack monitor ---- */
  var units=[].slice.call(document.querySelectorAll('.unit'));
  var layers=[document.getElementById('shot-a'), document.getElementById('shot-b')];
  var front=0;
  var capName=document.getElementById('cap-name'), capLine=document.getElementById('cap-line');
  var capOpen=document.getElementById('cap-open'), plateName=document.getElementById('plate-name'), plateTag=document.getElementById('plate-tag');
  var reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SHORT=['radio','resonance','forge','anvil','synthhub','comics','the studio','SSH-it','the gallery'];
  var decoded={}, held=[], token=0;

  /* fetch and decode every still once; a hover then swaps paint-free, with no wait */
  function warm(){
    units.forEach(function(u){
      var src=u.dataset.shot, img=new Image();
      img.decoding='async';
      img.src=src;
      held.push(img);                       /* keep the reference: a dropped Image is collectable */
      if(img.decode){ img.decode().then(function(){ decoded[src]=true; }).catch(function(){}); }
      else { img.onload=function(){ decoded[src]=true; }; }
    });
  }
  if(reduce){ warm(); }
  else if('requestIdleCallback' in window){ requestIdleCallback(warm,{timeout:900}); }
  else { setTimeout(warm,120); }

  function show(u){
    var src=u.dataset.shot, href=u.getAttribute('href');
    var myToken=++token;                     /* invalidates any swap still in flight */
    units.forEach(function(x){ x.setAttribute('aria-current', String(x===u)); });
    capName.textContent=u.dataset.name;
    capLine.textContent=u.dataset.line;
    plateName.textContent=u.dataset.name.toUpperCase();
    plateTag.textContent=u.dataset.tag;
    capOpen.setAttribute('href',u.dataset.ctaHref || href);
    var idx=units.indexOf(u), shortName=SHORT[idx] || String(u.dataset.name||'').toLowerCase();
    /* a unit may name its own call to action (data-cta): SSH-it's says Download, the page it opens is the product page */
    capOpen.innerHTML=(u.dataset.cta || ('Open '+shortName))+' <span aria-hidden="true">→</span>';
    playLoop(u);
    if(layers[front].getAttribute('src')===src){ return; }

    var back=layers[1-front];
    if(back.getAttribute('src')!==src){ back.src=src; }
    function apply(){
      if(myToken!==token){ return; }         /* a newer hover already won */
      back.style.zIndex='2';                 /* the incoming frame fades in ON TOP */
      layers[front].style.zIndex='1';
      back.classList.add('on');
      layers[front].classList.remove('on');
      front=1-front;
    }
    if(reduce || decoded[src] || (back.complete && back.naturalWidth>0)){
      decoded[src]=true;
      apply();
      return;
    }
    back.onload=function(){ decoded[src]=true; apply(); };
    back.onerror=function(){ /* keep the frame that is already up */ };
  }

  /* ---- the moving preview ------------------------------------------------
     A short muted loop laid over the still, only where a pointer can hover
     and motion is allowed. The still underneath is already correct, so a
     missing loop or a refused play costs nothing: the video only fades in
     once it is actually running. */
  var vid=document.getElementById('shot-v');
  var LOOPS=['loop-radio','loop-resonance','loop-forge','loop-anvil','loop-synthhub','loop-comic','','loop-ssh-it',''];
  var motionOK = !reduce && window.matchMedia('(hover: hover)').matches &&
                 !(navigator.connection && navigator.connection.saveData);
  function loopFor(u){
    var i=units.indexOf(u); if(i<0 || !u.dataset.shot) return null;
    if(!LOOPS[i]) return null;                 /* a unit without a loop keeps its still */
    return u.dataset.shot.replace(/[^\/]+$/, '') + LOOPS[i] + '.mp4';
  }
  function playLoop(u){
    if(!vid || !motionOK) return;
    var src=loopFor(u); if(!src){ stopLoop(); return; }   /* a unit without a loop must not leave the last clip up */
    if(vid.getAttribute('src')!==src){ vid.setAttribute('src', src); }
    var p=vid.play();
    if(p && p.then){ p.then(function(){ vid.classList.add('on'); }).catch(function(){ vid.classList.remove('on'); }); }
    else { vid.classList.add('on'); }
  }
  function stopLoop(){
    if(!vid) return;
    try{ vid.pause(); }catch(e){}
    vid.classList.remove('on');
  }
  if(vid){ vid.addEventListener('error', function(){ vid.classList.remove('on'); }); }

  units.forEach(function(u){
    u.addEventListener('mouseenter', function(){ show(u); });
    u.addEventListener('focus', function(){ show(u); });
  });
  var rack=document.getElementById('units');
  if(rack){
    rack.addEventListener('mouseleave', stopLoop);
    rack.addEventListener('focusout', function(e){
      if(!rack.contains(e.relatedTarget)) stopLoop();
    });
  }
  show(units[0]);
})();
