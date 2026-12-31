/* feature-today-tidy.js — ترتيب صفحة «يومي»: ملخص، ثم زر الإضافة (مطوي)، ثم المهام، ثم المشتريات وملخص الشهر (مطويين).
   نقل وإخفاء فقط. لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__todayTidyLoaded) return;
  window.__todayTidyLoaded = true;

  function $(id){ return document.getElementById(id); }

  function fold(el, id, title){
    var d = document.createElement('details'); d.id = id; d.style.margin = '10px 0';
    var s = document.createElement('summary'); s.textContent = title;
    s.style.cssText = 'cursor:pointer;font-weight:700;padding:11px 0;';
    d.appendChild(s); el.parentElement.insertBefore(d, el); d.appendChild(el);
    return d;
  }

  function summary(){
    var box = $('todaySummary'); if(!box || !db) return;
    var today = todayStr(), open = (db.tasks||[]).filter(function(t){ return !t.done; });
    var late = open.filter(function(t){ return t.date<today; }).length;
    var now = open.filter(function(t){ return t.date===today; }).length;
    box.textContent = late||now
      ? '⏰ متأخرة: '+late.toLocaleString('ar-EG')+'  ·  📌 النهارده: '+now.toLocaleString('ar-EG')
      : '✅ لا توجد مهام مستحقة اليوم';
  }

  function init(){
    var page = $('page-today'), body = $('todayBody'), title = $('tk_title');
    if(!page || !body || !title || $('todaySummary')) return;
    var line = document.createElement('div'); line.id = 'todaySummary'; line.className = 'card';
    line.style.cssText = 'font-weight:700;margin-bottom:8px;';
    page.insertBefore(line, page.firstChild);

    var form = fold(title.closest('.card'), 'todayAddFold', '➕ إضافة مهمة أو موعد');
    if($('shopCard')) fold($('shopCard'), 'todayShopFold', '🛒 قائمة المشتريات');
    if($('monthSummaryCard')) fold($('monthSummaryCard'), 'todayMonthFold', '📊 ملخص الشهر');

    var edit = window.todayPage.edit;
    window.todayPage.edit = function(id){
      form.open = true; edit.call(this, id);
      if(form.scrollIntoView) form.scrollIntoView({block:'start'});
    };
    var cancel = window.todayPage.cancel;
    window.todayPage.cancel = function(){ cancel.apply(this, arguments); form.open = false; };

    new MutationObserver(summary).observe(body, {childList:true});
    summary();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
