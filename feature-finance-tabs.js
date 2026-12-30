/* feature-finance-tabs.js — صفحة المالية في ٤ تبويبات (إخفاء وإظهار بس، مفيش نقل ولا حذف). لإلغائه: شيله من boot-loader.js */
(function(){
  var TABS = [['summary','📊 الملخص'],['debts','🧾 المديونيات'],['payments','💵 الدفعات'],['more','📈 تحليلات']];
  var current = 'summary', allCards = false;
  var BY_ID = {financeStats:'summary', expectedCashflowBox:'summary', monthlyGoalBox:'summary', wageCheckBox:'summary',
    finDebtSplit:'debts', debtTrackerCard:'debts', debtsList:'debts', debtLimitField:'debts', lastPayments:'payments'};

  var css = document.createElement('style');
  css.textContent = '#finTabs{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:12px}'
    + '#finTabs>button{margin:0!important;padding:9px 2px!important;min-width:0!important;min-height:0!important;width:100%!important;font-size:12px!important;white-space:normal!important}'
    + '.fin-tab-hide{display:none!important}'
    // في الملخص أهم ٤ أرقام: إيراد اليوم، آخر ٧ أيام، المتبقي، صافي الشهر
    + '#financeStats:not(.all-cards)>.stat-card:not(:nth-child(1)):not(:nth-child(2)):not(:nth-child(5)):not(:nth-child(6)){display:none!important}'
    + '#finAllCards{width:100%;margin:0 0 14px}';
  document.head.appendChild(css);

  function groupOf(el){
    if(BY_ID[el.id]) return BY_ID[el.id];
    if(el.id==='finAllCards') return 'summary';
    if(el.classList.contains('section-title')){
      var t = el.textContent;
      return t.indexOf('المديونيات')>=0 ? 'debts' : t.indexOf('آخر الدفعات')>=0 ? 'payments' : 'more';
    }
    return 'more';
  }

  function apply(){
    var page = document.getElementById('page-finance');
    if(!page) return;
    // الأقسام بتتضاف متأخر تحت الأرقام، فنرجّع الزر لمكانه
    var st = document.getElementById('financeStats'), btn = document.getElementById('finAllCards');
    if(st && btn && st.nextElementSibling!==btn) st.insertAdjacentElement('afterend', btn);
    Array.prototype.forEach.call(page.children, function(el){
      if(el.id==='finTabs' || el.tagName==='STYLE') return;
      el.classList.toggle('fin-tab-hide', groupOf(el)!==current);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#finTabs>button'), function(b){
      var on = b.getAttribute('data-tab')===current;
      b.className = 'btn sm ' + (on ? 'accent' : 'outline');
      b.setAttribute('aria-selected', on);
    });
    var stats = document.getElementById('financeStats');
    if(stats) stats.classList.toggle('all-cards', allCards);
    var more = document.getElementById('finAllCards');
    if(more) more.textContent = allCards ? '▴ أهم الأرقام بس' : '▾ كل الأرقام';
  }

  function init(){
    var page = document.getElementById('page-finance');
    var stats = document.getElementById('financeStats');
    if(!page || !stats || document.getElementById('finTabs')) return;
    var bar = document.createElement('div'); bar.id = 'finTabs';
    TABS.forEach(function(t){
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('data-tab', t[0]); b.textContent = t[1];
      b.addEventListener('click', function(){
        current = t[0]; apply();
        if(current==='more' && typeof renderFinance==='function'){ renderFinance(); apply(); } // الرسم البياني يترسم وهو ظاهر
      });
      bar.appendChild(b);
    });
    page.insertBefore(bar, page.firstChild);
    var more = document.createElement('button');
    more.type = 'button'; more.id = 'finAllCards'; more.className = 'btn sm secondary';
    more.addEventListener('click', function(){ allCards = !allCards; apply(); });
    stats.insertAdjacentElement('afterend', more);
    new MutationObserver(apply).observe(page, {childList:true});
    apply();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
