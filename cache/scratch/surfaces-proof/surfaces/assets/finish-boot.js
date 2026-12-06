/* finish before first paint — the site's key, graphite default.
   External so the host CSP (script-src 'self' + hashes) allows it without a hash. */
(function(){
  var f=null;try{f=localStorage.getItem('moddys-theme')}catch(e){}
  f=(f==='paper')?'paper':'graphite';
  document.documentElement.setAttribute('data-finish',f);
  var m=document.querySelector('meta[name="theme-color"]');
  if(m)m.setAttribute('content',f==='graphite'?'#0B0C0E':'#F2EEE3');
})();
