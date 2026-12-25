/* feature-delays.js — طاقتك الحقيقية + موعد داخلي + إنذار مبكر بالتأخير (للعرض، ومفيش تغيير تلقائي) */
(function(){
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };
  var BUFFER = 2; // أيام شغل قبل موعد الزبون

  // متوسط قيمة المسلَّم في يوم الشغل خلال آخر 8 أسابيع
  function actualCapacity(){
    var days = 0, i, d;
    for(i=1;i<=56;i++){ d = new Date(); d.setDate(d.getDate()-i); if(!isDayOff(d)) days++; }
    var from = new Date(); from.setDate(from.getDate()-56); from = localYMD(from);
    var done = db.orders.filter(function(o){ return o.status==='تم التسليم' && o.deliveredDate>=from && o.deliveredDate<todayStr(); });
    var sum = done.reduce(function(s,o){ return s+orderTotal(o); },0);
    return {count:done.length, value: days ? sum/days : 0};
  }

  function internalDate(dateStr){
    var d = parseLocalDate(dateStr), left = BUFFER;
    while(left>0){ d.setDate(d.getDate()-1); if(!isDayOff(d)) left--; }
    return localYMD(d);
  }

  // لو اشتغلنا بترتيب المواعيد، كل طلب هيخلص امتى؟
  function forecast(){
    var cum = 0, plan = capacityPlan(), today = todayStr();
    return db.orders.filter(function(o){ return o.dateDelivery && orderWorkValue(o)>0; })
      .sort(function(a,b){ return a.dateDelivery.localeCompare(b.dateDelivery); })
      .map(function(o){
        cum += orderWorkValue(o);
        var day = plan.days.filter(function(x){ return x.need+x.slack>=cum; })[0];
        var finish = day ? day.key : null;
        var inner = internalDate(o.dateDelivery);
        return {o:o, finish:finish, inner:inner,
          overdue: o.dateDelivery<today,
          risk: !finish || finish>o.dateDelivery,
          tight: !!finish && finish>inner};
      });
  }

  window.useActualCapacity = function(v){
    db.dailyCapacity = v; saveDB(); renderHome();
    toast('اتعدلت الطاقة اليومية — مواعيد الطلبات الحالية زي ما هي');
  };

  window.saveUrgentReserve = function(v){ db.urgentReservePct = Math.min(50, Math.max(0, Number(v)||0)); saveDB(); renderHome(); };

  window.delayContact = function(id){
    var o = db.orders.find(function(x){ return x.id===id; });
    var c = o && customerById(o.customerId);
    if(!c || !c.phone){ toast('لا يوجد رقم هاتف مسجل لهذا العميل'); return; }
    var phone = String(c.phone).replace(/[^0-9]/g,'');
    if(phone.startsWith('0')) phone = '2'+phone;
    openWhatsAppChat(phone, 'أهلاً '+c.name+'، بخصوص طلبك المتفق على تسليمه '+fmtDate(o.dateDelivery)+'، محتاجين نتفق معاك على موعد مناسب. ممكن نتكلم؟');
  };

  function row(r){
    var c = customerById(r.o.customerId);
    var state = r.overdue ? '🔴 متأخر' : r.risk ? '🟠 مش هيلحق' : r.tight ? '🟡 على الحافة' : '🟢';
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 0;">'
      + '<div><b>'+escapeHtml(c?c.name:'عميل محذوف')+'</b> '+state+'<div class="meta">خلّصه '+fmtDate(r.inner)+' · الزبون '+fmtDate(r.o.dateDelivery)
      + (r.risk && r.finish ? ' · المتوقع '+fmtDate(r.finish) : '')+'</div></div>'
      + (r.risk ? '<button class="btn sm outline" onclick="delayContact(\''+r.o.id+'\')">واتساب</button>' : '')+'</div>';
  }

  function render(){
    var container = document.getElementById('homeWidgetsContainer');
    if(!container) return;
    var w = document.getElementById('widget-delays');
    if(!w){ w = document.createElement('div'); w.id = 'widget-delays'; w.className = 'home-widget'; container.appendChild(w); }
    var list = forecast(), bad = list.filter(function(r){ return r.risk; });
    var a = actualCapacity(), set = Number(db.dailyCapacity)||500, v = Math.round(a.value/10)*10;
    var cap = '<div class="meta">الطاقة المسجلة: <b>'+n(set)+' ج.م</b> في اليوم</div>';
    if(a.count<10) cap += '<div class="meta">لسه مفيش تسليمات كفاية لحساب طاقتك الفعلية ('+n(a.count)+' من ١٠).</div>';
    else {
      cap += '<div class="meta">اللي سلّمته فعلاً آخر ٨ أسابيع: <b>'+n(v)+' ج.م</b> في يوم الشغل. لو الشغل كان قليل، فطاقتك الحقيقية أعلى من كده.</div>';
      if(v>0 && Math.abs(v-set)/set>=0.1) cap += '<button class="btn sm secondary" onclick="useActualCapacity('+v+')">استخدم '+n(v)+'</button>';
    }
    cap += '<div class="field" style="margin-top:6px;"><label>حصة محجوزة للمستعجل (%)</label><input type="number" min="0" max="50" value="'+urgentReservePct()+'" onchange="saveUrgentReserve(this.value)"></div>';
    var urgent = list.filter(function(r){ return r.risk || r.tight; });
    w.innerHTML = '<div class="section-title">⏰ متابعة التأخير</div>' + cap
      + (urgent.length ? urgent.slice(0,15).map(row).join('') : '<div class="meta">✅ مفيش طلبات مهددة بالتأخير.</div>');
    w.setAttribute('data-risk', bad.length);
  }

  function init(){
    var orig = window.renderHome;
    if(typeof orig==='function') window.renderHome = function(){ var r = orig.apply(this, arguments); render(); return r; };
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
