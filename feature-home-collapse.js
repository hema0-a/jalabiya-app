/* feature-home-collapse.js — الكروت الإضافية مطوية، وتفتح بالضغط على العنوان. لإلغائه: شيله من boot-loader.js */
(function(){
  var IDS = ['widget-promises','widget-today-focus','widget-daily-workplan','widget-production','widget-planning','widget-hold','widget-ready'];
  var KEY = 'jalabiya_open_cards';
  function opened(){ try{ return JSON.parse(localStorage.getItem(KEY))||[]; }catch(e){ return []; } }

  var css = document.createElement('style');
  css.textContent = IDS.map(function(id){
    return '#'+id+'>.section-title{cursor:pointer}'
      + '#'+id+'>.section-title::after{content:" ▾"}'
      + '#'+id+'.w-collapsed>.section-title::after{content:" ◂"}'
      + '#'+id+'.w-collapsed>:not(.section-title):not(style){display:none!important}';
  }).join('');
  document.head.appendChild(css);

  function apply(){
    var open = opened();
    IDS.forEach(function(id){
      var w = document.getElementById(id);
      if(w) w.classList.toggle('w-collapsed', open.indexOf(id)<0);
    });
  }

  document.addEventListener('click', function(e){
    var title = e.target.closest && e.target.closest('.section-title');
    if(!title || e.target.closest('button,a,input,select') ) return;
    var w = title.parentNode;
    if(!w || IDS.indexOf(w.id)<0) return;
    var open = opened().filter(function(x){ return x!==w.id; });
    if(w.classList.contains('w-collapsed')) open.push(w.id);
    try{ localStorage.setItem(KEY, JSON.stringify(open)); }catch(err){}
    w.classList.toggle('w-collapsed');
  });

  function init(){
    var orig = window.renderHome;
    if(typeof orig==='function') window.renderHome = function(){ var r = orig.apply(this, arguments); apply(); return r; };
    apply();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
