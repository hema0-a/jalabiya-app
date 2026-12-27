/* feature-day-close.js — تقفيل اليوم: ملخص للعرض فقط، مش بيغيّر أي بيانات */
(function(){
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };
  function who(o){ var c = o && customerById(o.customerId); return c ? c.name : 'عميل محذوف'; }
  function list(title, items){
    return '<div style="margin:12px 0 4px;font-weight:700;">'+title+'</div>'
      + (items.length ? items.map(function(t){ return '<div class="meta" style="padding:3px 0;">• '+escapeHtml(t)+'</div>'; }).join('') : '<div class="meta">لا يوجد</div>');
  }

  window.openDayClose = function(){
    var today = todayStr();
    var pays = db.payments.filter(function(p){ return p.date===today; });
    var total = pays.reduce(function(s,p){ return s+(Number(p.amount)||0); }, 0);
    var delivered = db.orders.filter(function(o){ return o.status==='تم التسليم' && o.deliveredDate===today; });
    var ready = db.orders.filter(function(o){ return o.status==='جاهز للتسليم' && o.readyAt===today; });
    var open = db.orders.filter(function(o){ return !o.hold && o.status!=='تم التسليم' && o.status!=='جاهز للتسليم' && nextDueDate(o); })
      .sort(function(a,b){ return nextDueDate(a).localeCompare(nextDueDate(b)); });
    var missed = open.filter(function(o){ return nextDueDate(o)<=today; });
    var days = db.lastBackupDate ? Math.round((new Date(today)-new Date(db.lastBackupDate))/86400000) : null;
    var line = function(o){ return who(o)+' — '+orderTypeLabel(o); };

    openModal('<h3>🌙 تقفيل اليوم</h3><div class="meta">'+fmtDate(today)+'</div>'
      + '<div style="font-size:18px;font-weight:800;margin:10px 0;">💵 قبضت: '+n(total)+' ج.م</div>'
      + list('الدفعات', pays.map(function(p){ return who(db.orders.find(function(o){ return o.id===p.orderId; }))+': '+n(p.amount)+' ج.م'; }))
      + list('🧵 خلص وجاهز ('+n(ready.length)+')', ready.map(line))
      + list('✅ اتسلّم ('+n(delivered.length)+')', delivered.map(line))
      + list('⏰ كان مطلوب ولسه ('+n(missed.length)+')', missed.slice(0,10).map(function(o){ return who(o)+' — '+fmtDate(nextDueDate(o)); }))
      + list('🤝 المفروض يدفع', (typeof duePromises==='function' ? duePromises() : []).map(function(x){ return x.c.name+': '+n(x.debt)+' ج.م'; }))
      + list('🌅 ابدأ بكرة بـ', open.slice(0,3).map(line))
      + (days===null || days>=7 ? '<div class="alert-banner danger" style="margin-top:12px;"><span class="ic">💾</span><div>'+(days===null ? 'لسه ما أخدتش نسخة احتياطية.' : 'آخر نسخة احتياطية من '+n(days)+' يوم.')+'</div></div>' : ''));
  };

  function init(){
    var anchor = document.getElementById('quickOrderBtn');
    if(anchor && !document.getElementById('dayCloseBtn')){
      anchor.insertAdjacentHTML('afterend', '<button type="button" id="dayCloseBtn" class="btn outline" style="width:100%;margin:0 0 8px;" onclick="openDayClose()">🌙 تقفيل اليوم</button>');
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
