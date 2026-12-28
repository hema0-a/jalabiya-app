/* feature-pages-tidy.js — ترتيب صفحة المالية وبحث في الإعدادات. لإلغائه: شيله من boot-loader.js */
(function(){
  var css = document.createElement('style');
  css.textContent = '#page-finance .fin-t{cursor:pointer}#page-finance .fin-t::after{content:" ▾"}'
    + '#page-finance .fin-t.closed::after{content:" ◂"}.fin-hide,.set-hide{display:none!important}';
  document.head.appendChild(css);

  // على الموبايل كروت الأرقام اتنين في الصف حتى في «الوضع العريض»، علشان الاسم والمبلغ يبانوا
  css.textContent += '@media (max-width:700px){'
    + 'html .grid-cards,html.wide-mode .grid-cards{grid-template-columns:repeat(2,minmax(0,1fr))!important}'
    + 'html .grid-cards .stat-card{flex-direction:column!important;align-items:flex-start!important;gap:6px!important;min-width:0!important}'
    + 'html .grid-cards .stat-card>div{min-width:0;max-width:100%}'
    + 'html .grid-cards .stat-card .num{font-size:19px!important;overflow-wrap:anywhere}'
    + 'html .grid-cards .stat-card .lbl{white-space:normal!important}}';

  function finance(){
    var page = document.getElementById('page-finance');
    var stats = document.getElementById('financeStats');
    if(!page || !stats) return;
    // كل قسم = عنوانه + المحتوى اللي بعده
    var sections = {};
    Array.prototype.forEach.call(page.querySelectorAll(':scope > .section-title'), function(t){
      var body = t.nextElementSibling;
      if(!body) return;
      var key = body.id || (body.querySelector('[id]')||{}).id || t.textContent.trim();
      sections[key] = {title:t, body:body};
    });
    // المديونيات وآخر الدفعات بعد الأرقام مباشرة
    var after = stats;
    ['debtsList','lastPayments'].forEach(function(k){
      var s = sections[k];
      if(!s) return;
      page.insertBefore(s.title, after.nextSibling);
      page.insertBefore(s.body, s.title.nextSibling);
      after = s.body;
    });
    Object.keys(sections).forEach(function(k){
      var s = sections[k];
      var open = k==='debtsList' || k==='lastPayments';
      s.title.classList.add('fin-t');
      function set(v){ s.title.classList.toggle('closed', !v); s.body.classList.toggle('fin-hide', !v); }
      set(open);
      s.title.addEventListener('click', function(e){
        if(e.target.closest('button,a,input,select')) return;
        set(s.title.classList.contains('closed'));
        // الرسوم البيانية بتحتاج تترسم تاني لما تبقى ظاهرة
        if(!s.title.classList.contains('closed') && typeof renderFinance==='function') renderFinance();
      });
    });
  }

  function settings(){
    var page = document.getElementById('page-settings');
    var tabs = document.getElementById('settingsTabs');
    if(!page || !tabs || document.getElementById('settingsSearch')) return;
    var box = document.createElement('div');
    box.className = 'search-box';
    box.innerHTML = '<input id="settingsSearch" type="search" placeholder="🔍 ابحث في الإعدادات (مثلاً: إجازة، نسخة، أسعار)">';
    page.insertBefore(box, tabs);
    var norm = function(t){ return t.replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').toLowerCase(); };
    var searching = false;
    box.firstChild.addEventListener('input', function(){
      var q = norm(this.value.trim());
      if(q && !searching){ var all = tabs.querySelector('button, [data-tab]'); if(all) all.click(); }
      searching = !!q;
      Array.prototype.forEach.call(page.querySelectorAll(':scope > .card'), function(card){
        card.classList.toggle('set-hide', !!q && norm(card.textContent).indexOf(q)<0);
      });
    });
  }

  // يلف عنصر جوه قسم مطوي، ويفتكر لو سبته مفتوح
  function fold(id, title){
    var el = document.getElementById(id);
    if(!el || el.parentElement.classList.contains('page-fold')) return;
    var key = 'jalabiya_fold_'+id;
    var d = document.createElement('details');
    d.className = 'page-fold'; d.style.marginBottom = '10px';
    d.innerHTML = '<summary style="cursor:pointer;padding:11px 0;font-weight:700;">'+title+'</summary>';
    try{ d.open = localStorage.getItem(key)==='1'; }catch(e){}
    el.parentElement.insertBefore(d, el);
    d.appendChild(el);
    d.addEventListener('toggle', function(){ try{ localStorage.setItem(key, d.open?'1':'0'); }catch(e){} });
  }

  // صفحة الطلبات: الفلاتر الإضافية والتاريخ في قسم مطوي، وأزرار الحالة أقصر
  function orders(){
    var extra = document.getElementById('orderExtraFilters');
    var bar = document.getElementById('bulkStatusBar');
    if(!extra || document.getElementById('orderMoreFilters')) return;
    css.textContent += '#orderStatusFilters{align-items:center}#orderStatusFilters>*{height:auto!important;min-height:0!important;padding-top:8px!important;padding-bottom:8px!important;flex:0 0 auto}';
    var dates = extra.nextElementSibling;
    var d = document.createElement('details');
    d.id = 'orderMoreFilters'; d.style.margin = '4px 0 10px';
    d.innerHTML = '<summary style="cursor:pointer;padding:9px 0;font-weight:700;">🔎 فلترة وترتيب <span class="meta"></span></summary>';
    extra.parentElement.insertBefore(d, extra);
    d.appendChild(extra);
    if(dates && dates!==bar) d.appendChild(dates);
    // لو فيه فلتر شغال لازم يبان، علشان ماتفتكرش إن طلبات ناقصة
    function mark(){
      var clear = document.getElementById('ofx-clear');
      var on = (!!clear && clear.style.display!=='none') || Array.prototype.some.call(d.querySelectorAll('input[type=date]'), function(i){ return i.value; });
      d.querySelector('summary .meta').textContent = on ? '(فيه فلتر شغال)' : '';
      if(on) d.open = true;
    }
    d.addEventListener('change', mark);
    new MutationObserver(mark).observe(extra, {subtree:true, childList:true, attributes:true, attributeFilter:['style']});
    mark();
  }

  function init(){
    orders();
    finance(); settings();
    fold('deliveriesCalendar', '🗓️ تقويم المواعيد');
    fold('dailyTipCard', '💡 نصيحة اليوم');
    fold('whatifSimulatorCard', '🔮 محاكي «ماذا لو»');
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
