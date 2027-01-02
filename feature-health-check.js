/* feature-health-check.js — فحص سلامة التركيب: ملفات ما اتحمّلتش أو قديمة، ورقم الإصدار، وتنبيه لو الجهاز التاني أحدث.
   مهم: مع كل تحديث جديد زوّد VERSION هنا زي رقم CACHE_NAME في sw.js */
(function(){
  if (window.__healthLoaded) return;
  window.__healthLoaded = true;
  var VERSION = 140;
  window.APP_VERSION = VERSION;

  var FLAGS = {
    'feature-wage-check.js':'__wageCheckLoaded', 'feature-personal-tidy.js':'__personalTidyLoaded',
    'feature-today-page.js':'__todayPageLoaded', 'feature-shopping.js':'__shoppingLoaded',
    'feature-house-budget.js':'__houseBudgetLoaded', 'feature-jameya.js':'__jameyaLoaded',
    'feature-month-summary.js':'__monthSummaryLoaded', 'feature-lending.js':'__lendingLoaded',
    'feature-today-tidy.js':'__todayTidyLoaded', 'feature-update-bar.js':'__updateBarLoaded', 'feature-nav-order.js':'__navOrderLoaded', 'feature-start-here.js':'__startHereLoaded', 'feature-pay-receipt.js':'__payReceiptLoaded'
  };

  function problems(){
    var out = [];
    Object.keys(FLAGS).forEach(function(f){ if(!window[FLAGS[f]]) out.push('لم يعمل الملف: '+f); });
    (window.__bootFailed||[]).forEach(function(f){ out.push('لم يُحمَّل الملف: '+f); });
    var cols = (window.JalabaStore && JalabaStore.COLLECTIONS) || [];
    if(['tasks','shopping','jameyas','lending'].some(function(c){ return cols.indexOf(c)<0; })) out.push('الملف store-idb.js قديم. لا تُدخل بيانات جديدة قبل استبداله.');
    if(db && Number(db.appVersion)>VERSION) out.push('جهاز آخر يعمل بإصدار أحدث ('+db.appVersion+'). أغلق التطبيق وافتحه وأنت متصل بالإنترنت.');
    return out;
  }
  window.healthProblems = problems;

  function render(){
    if(!db) return;
    var issues = problems();
    [['page-home','healthAlert'],['page-settings','healthInfo']].forEach(function(t){
      var page = document.getElementById(t[0]); if(!page) return;
      var box = document.getElementById(t[1]);
      if(!box){ box = document.createElement('div'); box.id = t[1]; page.insertBefore(box, page.firstChild); }
      var info = t[0]==='page-settings';
      box.innerHTML = (issues.length || info) ? '<div class="card" style="margin-bottom:10px;">'
        + (info ? '<b>🧩 إصدار التطبيق: '+VERSION+'</b>' : '<b style="color:var(--danger)">⚠️ التركيب غير مكتمل</b>')
        + (issues.length ? issues.map(function(i){ return '<div class="meta">• '+escapeHtml(i)+'</div>'; }).join('') : '<div class="meta">✅ ملفات الإضافات تعمل.</div>')
        + '</div>' : '';
    });
  }

  function init(){
    // رقم الإصدار بيتكتب مع أول حفظ من المستخدم (من غير حفظ تلقائي يغطي على تعديلات الجهاز التاني)
    var save = window.saveDB;
    if(typeof save==='function') window.saveDB = function(){
      if(db && !(Number(db.appVersion)>=VERSION)) db.appVersion = VERSION;
      return save.apply(this, arguments);
    };
    var all = window.renderAll;
    if(typeof all==='function') window.renderAll = function(){ var r = all.apply(this, arguments); render(); return r; };
    setTimeout(render, 2500);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
