/* feature-pages-tidy.js — ترتيب صفحة المالية وبحث في الإعدادات. لإلغائه: شيله من boot-loader.js */
(function(){
  var css = document.createElement('style');
  css.textContent = '#page-finance .fin-t{cursor:pointer}#page-finance .fin-t::after{content:" ▾"}'
    + '#page-finance .fin-t.closed::after{content:" ◂"}.fin-hide,.set-hide{display:none!important}';
  document.head.appendChild(css);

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

  function init(){ finance(); settings(); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
