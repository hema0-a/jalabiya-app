/* feature-month-summary.js — «ملخص الشهر» (الشغل + البيت) في صفحة «يومي». عرض فقط.
   لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__monthSummaryLoaded) return;
  window.__monthSummaryLoaded = true;

  function money(n){ return (n<0?'−':'')+Math.round(Math.abs(n)).toLocaleString('ar-EG')+' ج.م'; }
  function sum(list, ym){
    return (list||[]).filter(function(x){ return String(x.date||'').slice(0,7)===ym; }).reduce(function(s,x){ return s+(Number(x.amount)||0); },0);
  }
  // أساس نقدي: اللي اتقبض واتدفع فعلاً في الشهر
  function calc(ym){
    var r = {collected:sum(db.payments,ym), shop:sum(db.expenses,ym), wages:sum(db.workerPayments,ym),
      house:sum(db.houseExpenses,ym), commitments:sum(db.commitmentPayments,ym),
      loans:(db.personalLoans||[]).filter(function(l){ return l.lastPaidMonth===ym; }).reduce(function(s,l){ return s+(Number(l.monthlyPayment)||0); },0),
      jameya:window.jameyaPaidTotal ? window.jameyaPaidTotal(ym) : 0};
    r.net = r.collected - r.shop - r.wages;
    r.left = r.net - r.house - r.commitments - r.loans - r.jameya;
    return r;
  }
  window.monthSummary = calc;

  function row(label, v){ return '<div class="row" style="padding:3px 0;"><span class="meta">'+label+'</span><b>'+money(v)+'</b></div>'; }
  function render(){
    var box = document.getElementById('monthSummaryCard'); if(!box || !db) return;
    var head = '<h3>📊 ملخص الشهر</h3>';
    if(db.financePassword && !window.financeUnlocked){
      box.innerHTML = head+'<button class="btn sm outline" onclick="openFinanceGate(\'finance\')">🔒 افتح بالرقم السري</button>'; return;
    }
    var ym = todayStr().slice(0,7), r = calc(ym), limit = db.houseBudget && Number(db.houseBudget.total)||0;
    var html = head + '<b>🧵 الشغل</b>' + row('المحصّل',r.collected) + row('− مصروفات الورشة',r.shop) + row('− أجور العمال',r.wages) + row('= صافي الشغل',r.net)
      + '<hr class="sep"><b>🏠 البيت</b>' + row('− مصروف البيت',r.house) + (limit?'<div class="meta">من حد '+money(limit)+'</div>':'')
      + row('− التزامات مدفوعة',r.commitments) + row('− أقساط قروض',r.loans) + row('− أقساط جمعيات',r.jameya)
      + '<hr class="sep"><div class="row"><h3>'+(r.left<0?'العجز':'الباقي لك')+'</h3><h3 style="color:'+(r.left<0?'var(--danger)':'var(--ok)')+';">'+money(r.left)+'</h3></div>'
      + '<div class="meta">لا يشمل قبض الجمعية ولا المحوّل للاستثمار.</div>';
    var w = window.analyzeWageEntries && window.analyzeWageEntries(ym);
    if(w && w.dups.length) html += '<div class="meta" style="color:var(--danger);">⚠️ فيه أجور قد تكون مسجلة كمصروف كمان. راجع صفحة المالية.</div>';
    box.innerHTML = html;
  }

  function init(){
    var page = document.getElementById('page-today');
    if(!page || document.getElementById('monthSummaryCard')) return;
    var card = document.createElement('div'); card.className = 'card'; card.id = 'monthSummaryCard'; card.style.marginTop = '10px';
    page.appendChild(card);
    var orig = window.renderAll;
    window.renderAll = function(){ var r = orig.apply(this, arguments); if(currentPage==='today') render(); return r; };
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
