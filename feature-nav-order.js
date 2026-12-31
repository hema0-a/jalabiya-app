/* feature-nav-order.js — ترتيب وإخفاء صفحات القائمة الجانبية (لكل جهاز لوحده، في localStorage).
   لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__navOrderLoaded) return;
  window.__navOrderLoaded = true;

  var KEY = 'navOrderPrefs', FIXED = ['home','settings'];  // ما ينفعش تتخفي
  var box, observer, holder;

  function read(){
    try{ var p = JSON.parse(localStorage.getItem(KEY)); if(p && Array.isArray(p.order) && Array.isArray(p.hidden)) return p; }catch(e){}
    return {order:[], hidden:[]};
  }
  function write(p){ try{ localStorage.setItem(KEY, JSON.stringify(p)); }catch(e){ toast('تعذر حفظ الترتيب'); } }
  function buttons(){ return Array.prototype.slice.call(holder.querySelectorAll(':scope > .navbtn[data-page]')); }
  function id(b){ return b.getAttribute('data-page'); }

  function apply(){
    var p = read(), list = buttons();
    observer.disconnect();
    if(p.order.length){
      var rank = function(b){ var i = p.order.indexOf(id(b)); return i<0 ? 999 : i; };
      var sorted = list.slice().sort(function(a,b){ return rank(a)-rank(b); });
      if(sorted.some(function(b,i){ return b!==list[i]; })) sorted.forEach(function(b){ holder.appendChild(b); });
    }
    buttons().forEach(function(b){ b.classList.toggle('nav-hide', p.hidden.indexOf(id(b))>=0); });
    observer.observe(holder, {childList:true});
    renderCard();
  }
  function label(b){ var c = b.cloneNode(true), badge = c.querySelector('#todayBadge'); if(badge) badge.remove(); return c.textContent.trim(); }

  function renderCard(){
    if(!box) return;
    var p = read(), list = buttons();
    box.textContent = '';
    list.forEach(function(b, i){
      var name = id(b), hidden = p.hidden.indexOf(name)>=0;
      var row = document.createElement('div'); row.style.cssText = 'display:flex;gap:6px;align-items:center;padding:4px 0;';
      var t = document.createElement('span'); t.style.cssText = 'flex:1;'+(hidden?'opacity:.5;':''); t.textContent = label(b);
      row.appendChild(t);
      function btn(icon, title, off, fn){
        var x = document.createElement('button'); x.type = 'button'; x.className = 'btn sm outline';
        x.style.cssText = 'width:auto;margin:0;min-width:44px;min-height:40px;'; x.textContent = icon; x.setAttribute('aria-label', title+' '+t.textContent);
        x.disabled = off; if(off) x.style.opacity = '.3';
        x.addEventListener('click', fn); row.appendChild(x);
      }
      function move(step){
        var order = buttons().map(id); order.splice(i,1); order.splice(i+step,0,name);
        var q = read(); q.order = order; write(q); apply();
      }
      btn('⬆️','فوق', i===0, function(){ move(-1); });
      btn('⬇️','تحت', i===list.length-1, function(){ move(1); });
      btn(hidden?'🚫':'👁️', hidden?'إظهار':'إخفاء', FIXED.indexOf(name)>=0, function(){
        var q = read(), k = q.hidden.indexOf(name);
        if(k>=0) q.hidden.splice(k,1); else q.hidden.push(name);
        write(q); apply();
      });
      box.appendChild(row);
    });
  }

  function init(){
    var first = document.querySelector('.navbtn[data-page="home"]'), page = document.getElementById('page-settings');
    if(!first || !page || document.getElementById('navOrderCard')) return;
    holder = first.parentElement;
    var css = document.createElement('style'); css.textContent = '.navbtn.nav-hide{display:none!important}'; document.head.appendChild(css);
    var card = document.createElement('details'); card.id = 'navOrderCard'; card.className = 'card'; card.style.marginBottom = '10px';
    card.innerHTML = '<summary style="cursor:pointer;font-weight:700;">📑 ترتيب القائمة الجانبية</summary>'
      + '<div class="meta">الأسهم للترتيب، والعين للإخفاء. على هذا الجهاز فقط.</div><div></div>'
      + '<button type="button" class="btn outline">↩️ الترتيب الأصلي</button>';
    box = card.querySelector('div:not(.meta)');
    card.querySelector('button').addEventListener('click', function(){
      try{ localStorage.removeItem(KEY); }catch(e){}
      location.reload();
    });
    page.appendChild(card);
    observer = new MutationObserver(apply);
    observer.observe(holder, {childList:true});
    apply();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
