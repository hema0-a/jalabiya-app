/* feature-pay-promise.js — وعد السداد: الزبون قال هيدفع امتى، ومين أخلف */
(function(){
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };

  // دفع أي حاجة من يوم ما وعد؟
  function paidSince(c){
    var ids = db.orders.filter(function(o){ return o.customerId===c.id; }).map(function(o){ return o.id; });
    return db.payments.some(function(p){ return ids.indexOf(p.orderId)>=0 && p.date>=c.payPromise.at; });
  }
  function isBroken(c){ return !!c.payPromise && c.payPromise.date<todayStr() && !paidSince(c); }
  function broken(c){ return (Number(c.brokenPromises)||0) + (isBroken(c) ? 1 : 0); }

  function debtors(){
    return db.customers.map(function(c){ return {c:c, debt:oldDebtOf(c.id)}; })
      .filter(function(x){ return x.debt>0; })
      // اللي ميعاده جه الأول، وبعده الأكبر مديونية
      .sort(function(a,b){ return (due(b.c)?1:0)-(due(a.c)?1:0) || b.debt-a.debt; });
  }
  // وعده النهاردة أو فات ولسه مادفعش
  function due(c){ return !!c.payPromise && c.payPromise.date<=todayStr() && !paidSince(c); }
  window.duePromises = function(){ return debtors().filter(function(x){ return due(x.c); }); };

  window.openPromiseModal = function(id){
    var c = customerById(id); if(!c) return;
    openModal('<h3>🤝 وعد سداد — '+escapeHtml(c.name)+'</h3><div class="meta">هيدفع امتى؟</div>'
      + '<div style="display:flex;gap:8px;margin:10px 0;"><button class="btn sm outline" onclick="savePromise(\''+id+'\',1)">بكرة</button>'
      + '<button class="btn sm outline" onclick="savePromise(\''+id+'\',7)">بعد أسبوع</button></div>'
      + '<div class="field"><label>أو تاريخ محدد</label><input id="pr_date" type="date"></div>'
      + '<button class="btn" onclick="savePromise(\''+id+'\')">💾 حفظ</button>');
  };
  window.savePromise = function(id, days){
    var c = customerById(id); if(!c) return;
    var date;
    if(days){ var d = new Date(); d.setDate(d.getDate()+days); date = localYMD(d); }
    else date = document.getElementById('pr_date').value;
    if(!date || date<todayStr()){ toast('اختار تاريخ من النهاردة أو بعده'); return; }
    if(isBroken(c)) c.brokenPromises = (Number(c.brokenPromises)||0)+1;
    c.payPromise = {date:date, at:todayStr()}; c.updatedAt = Date.now();
    saveDB(); closeModal(); renderHome(); toast('اتسجل الوعد ✅');
  };

  window.promiseRemind = function(id){
    var c = customerById(id);
    if(!c || !c.phone){ toast('لا يوجد رقم هاتف مسجل لهذا العميل'); return; }
    var phone = String(c.phone).replace(/[^0-9]/g,'');
    if(phone.startsWith('0')) phone = '2'+phone;
    openWhatsAppChat(phone, (db.workshopName||'ورشة تفصيل الجلابيب')+' 🧵\nأهلاً '+c.name+'، تذكير لطيف بالمتبقي على حسابك: '+n(oldDebtOf(c.id))+' ج.م.\nشكراً لتعاونك 🙏');
  };

  function render(){
    var container = document.getElementById('homeWidgetsContainer');
    if(!container) return;
    var w = document.getElementById('widget-promises');
    if(!w){ w = document.createElement('div'); w.id = 'widget-promises'; w.className = 'home-widget'; container.appendChild(w); }
    var list = debtors(), today = list.filter(function(x){ return due(x.c); });
    w.style.display = list.length ? '' : 'none';
    w.innerHTML = '<div class="section-title">🤝 التحصيل'+(today.length ? ' · '+n(today.length)+' مستحق' : '')+'</div>'
      + list.slice(0,15).map(function(x){
          var c = x.c, p = c.payPromise, times = broken(c);
          var state = !p ? 'مفيش وعد' : paidSince(c) ? 'دفع بعد وعده' : p.date<todayStr() ? '🔴 أخلف وعد '+fmtDate(p.date) : p.date===todayStr() ? '🟠 المفروض يدفع النهاردة' : 'وعد يدفع '+fmtDate(p.date);
          return '<div style="padding:7px 0;"><b>'+escapeHtml(c.name)+'</b> — '+n(x.debt)+' ج.م<div class="meta">'+state+(times ? ' · أخلف '+n(times)+' مرة' : '')+'</div>'
            + '<button class="btn sm outline" onclick="openPromiseModal(\''+c.id+'\')">🤝 وعد</button> '
            + '<button class="btn sm outline" onclick="promiseRemind(\''+c.id+'\')">واتساب</button></div>';
        }).join('');
  }

  function init(){
    var orig = window.renderHome;
    if(typeof orig==='function') window.renderHome = function(){ var r = orig.apply(this, arguments); render(); return r; };
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
