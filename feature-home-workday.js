/* feature-home-workday.js — ترتيب شغل النهاردة: النهاردة ← القادم ← المديونيات (ترتيب وعناوين بس) */
(function(){
  function setTitle(id, text){
    var t = document.querySelector('#'+id+' > .section-title');
    if(!t) return;
    // نغيّر النص بس، ونسيب أي شارة أو زر جوه العنوان
    var node = Array.prototype.find.call(t.childNodes, function(x){ return x.nodeType===3 && x.textContent.trim(); });
    if(!node) t.insertBefore(document.createTextNode(text), t.firstChild);
    else if(node.textContent!==text) node.textContent = text;
  }

  function arrange(){
    var container = document.getElementById('homeWidgetsContainer');
    var today = document.getElementById('widget-today');
    if(!container || !today || today.parentNode!==container) return;
    setTitle('widget-today', '🧵 شغل النهاردة ');
    setTitle('widget-daily-workplan', '📅 الشغل القادم ');
    var after = today;
    ['widget-daily-workplan','widget-today-focus'].forEach(function(id){
      var w = document.getElementById(id);
      if(w && w.parentNode===container){ container.insertBefore(w, after.nextSibling); after = w; }
    });
  }

  function wrap(name){
    var orig = window[name];
    if(typeof orig!=='function') return;
    window[name] = function(){ var r = orig.apply(this, arguments); arrange(); return r; };
  }
  function init(){ wrap('renderHome'); wrap('applyHomeWidgetsLayout'); arrange(); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
