/* feature-home-simple.js — تبسيط الرئيسية (ترتيب وإخفاء تكرار بس). لإلغائه: شيله من boot-loader.js */
(function(){
  var css = document.createElement('style');
  css.textContent = '#homeActions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}'
    + '#homeActions>.btn{width:100%!important;margin:0!important;min-height:52px}'
    + '#homeTools{margin-bottom:12px}#homeTools>summary{cursor:pointer;padding:9px 0;font-weight:700}'
    + '#homeTools>div{display:flex;flex-direction:column;gap:8px}#homeTools .btn{width:100%!important;margin:0!important}'
    + '#homeDashboardCard .dash-tip{display:none!important}#homeDashboardCard .dash-wide{grid-column:1/-1}'
    // المديونيات مكررة مع «التحصيل»، والقائمة الكاملة في صفحة المالية
    + '#homeWidgetsContainer>#widget-today-focus{display:none!important}';
  document.head.appendChild(css);

  function find(sel){ return document.querySelector('#homeQuickActionsWrap '+sel); }

  function actions(){
    var wrap = document.getElementById('homeQuickActionsWrap');
    if(!wrap) return;
    var grid = document.getElementById('homeActions'), tools = document.getElementById('homeTools');
    if(!grid){
      grid = document.createElement('div'); grid.id = 'homeActions';
      tools = document.createElement('details'); tools.id = 'homeTools';
      tools.innerHTML = '<summary>🧰 أدوات</summary><div></div>';
      var widgets = document.getElementById('homeWidgetsContainer');
      widgets.parentNode.insertBefore(grid, widgets);
      widgets.parentNode.insertBefore(tools, widgets);
    }
    [document.getElementById('quickOrderBtn'), find('[onclick="openOrderModal(null)"]'),
     find('[onclick="openCustomerModal(null)"]'), document.getElementById('dayCloseBtn')]
      .forEach(function(b){ if(b && b.parentNode!==grid) grid.appendChild(b); });
    var box = tools.lastElementChild;
    Array.prototype.forEach.call(wrap.querySelectorAll('button'), function(b){
      if(b.closest('#homeActions,#homeTools,#homeWidgetsContainer,#undoBarWrap')) return;
      var click = b.getAttribute('onclick')||'';
      if(/showWeeklySummary|openPricingCalculatorModal/.test(click) || b.textContent.indexOf('استهلاك القماش')>=0) box.appendChild(b);
    });
  }

  function dashboard(){
    var card = document.getElementById('homeDashboardCard');
    if(!card) return;
    Array.prototype.forEach.call(card.querySelectorAll('.dash-cell'), function(cell){
      var label = (cell.querySelector('.dash-lbl')||{}).textContent || '';
      if(label.indexOf('نصيحة')>=0) cell.classList.add('dash-tip');
      if(label.indexOf('تنبيه')>=0) cell.classList.add('dash-wide');
    });
  }

  function arrange(){ actions(); dashboard(); }
  function init(){
    var orig = window.renderHome;
    if(typeof orig==='function') window.renderHome = function(){ var r = orig.apply(this, arguments); arrange(); return r; };
    var card = document.getElementById('homeDashboardCard');
    if(card) new MutationObserver(dashboard).observe(card, {childList:true, subtree:true});
    var wrap = document.getElementById('homeQuickActionsWrap');
    if(wrap) new MutationObserver(function(){ actions(); }).observe(wrap, {childList:true, subtree:true});
    arrange();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
