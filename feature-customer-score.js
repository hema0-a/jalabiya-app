/* feature-customer-score.js — مؤشر التزام الزبون على كارت العميل (للعرض فقط، ومش بيظهر للزبون) */
(function(){
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };
  function daysSince(date){ return Math.round((new Date(todayStr())-new Date(date))/86400000); }

  // {icon, label, reasons} أو null لزبون جديد مفيش عنه بيانات
  function score(c){
    var orders = db.orders.filter(function(o){ return o.customerId===c.id; });
    var red = [], yellow = [];
    var debt = oldDebtOf(c.id);
    var limit = db.debtLimit===undefined ? 500 : Number(db.debtLimit)||0;

    var p = c.payPromise, broken = Number(c.brokenPromises)||0;
    if(p && p.date<todayStr()){
      var ids = orders.map(function(o){ return o.id; });
      var paid = db.payments.some(function(x){ return ids.indexOf(x.orderId)>=0 && x.date>=p.at; });
      if(!paid) broken++;
    }
    if(broken) red.push('أخلف وعد سداد '+n(broken)+' مرة');
    if(limit && debt>limit) red.push('مديونيته '+n(debt)+' ج.م، فوق الحد ('+n(limit)+')');
    else if(debt>0) yellow.push('عليه مبلغ قديم '+n(debt)+' ج.م');

    var late = orders.filter(function(o){
      if(o.status!=='جاهز للتسليم') return false;
      return o.readyAt ? daysSince(o.readyAt)>14 : !!o.dateDelivery && daysSince(o.dateDelivery)>30;
    }).length;
    if(late) yellow.push('متأخر في استلام '+n(late)+' طلب جاهز');

    if(red.length) return {icon:'🔴', label:'اطلب عربون أكبر', reasons:red.concat(yellow)};
    if(yellow.length) return {icon:'🟡', label:'خد بالك', reasons:yellow};
    var finished = orders.some(function(o){ return o.status==='تم التسليم'; });
    return finished ? {icon:'🟢', label:'ملتزم', reasons:['مفيش عليه فلوس ولا طلبات متأخر في استلامها']} : null;
  }

  window.showCustomerScore = function(id){
    var c = customerById(id); if(!c) return;
    var s = score(c); if(!s) return;
    openModal('<h3>'+s.icon+' '+escapeHtml(c.name)+'</h3><p style="font-weight:700;">'+s.label+'</p>'
      + s.reasons.map(function(r){ return '<p class="meta">• '+escapeHtml(r)+'</p>'; }).join('')
      + '<p class="meta" style="margin-top:10px;">محسوب من اللي مسجل في التطبيق، ومش بيظهر للزبون.</p><button class="btn" onclick="closeModal()">تمام</button>');
  };

  function mark(list){
    Array.prototype.forEach.call(list.querySelectorAll('.card'), function(card){
      if(card.querySelector('.cust-score')) return;
      var ref = card.querySelector('[onclick*="openCustomerModal(\'"]');
      var title = card.querySelector('.name-row');
      var match = ref && ref.getAttribute('onclick').match(/openCustomerModal\('([^']+)'/);
      var c = match && customerById(match[1]);
      var s = c && title && score(c);
      if(!s) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'cust-score';
      b.textContent = s.icon;
      b.setAttribute('aria-label', s.label);
      b.style.cssText = 'background:none;border:0;padding:0 6px;font-size:15px;cursor:pointer;';
      b.addEventListener('click', function(e){ e.stopPropagation(); window.showCustomerScore(c.id); });
      title.appendChild(b);
    });
  }

  function init(){
    var list = document.getElementById('customersList');
    if(!list) return;
    new MutationObserver(function(){ mark(list); }).observe(list, {childList:true});
    mark(list);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
