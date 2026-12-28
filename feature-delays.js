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
    var sum = done.reduce(function(s,o){ return s+orderWeightedTotal(o); },0);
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
    return db.orders.reduce(function(all,o){ return all.concat(orderParts(o)); }, [])
      .filter(function(p){ return p.date; })
      .sort(function(a,b){ return a.date.localeCompare(b.date); })
      .map(function(p){
        var o = p.o;
        cum += p.value;
        var day = plan.days.filter(function(x){ return x.need+x.slack>=cum; })[0];
        var finish = day ? day.key : null;
        var inner = internalDate(p.date);
        return {o:o, date:p.date, first:p.first, finish:finish, inner:inner,
          overdue: p.date<today,
          risk: !finish || finish>p.date,
          tight: !!finish && finish>inner};
      });
  }

  window.useActualCapacity = function(v){
    db.dailyCapacity = v; saveDB(); renderHome();
    toast('اتعدلت الطاقة اليومية — مواعيد الطلبات الحالية زي ما هي');
  };

  window.saveUrgentReserve = function(v){ db.urgentReservePct = Math.min(50, Math.max(0, Number(v)||0)); saveDB(); renderHome(); };

  window.delayContact = function(id, date){
    var o = db.orders.find(function(x){ return x.id===id; });
    var c = o && customerById(o.customerId);
    if(!c || !c.phone){ toast('لا يوجد رقم هاتف مسجل لهذا العميل'); return; }
    var phone = String(c.phone).replace(/[^0-9]/g,'');
    if(phone.startsWith('0')) phone = '2'+phone;
    openWhatsAppChat(phone, 'أهلاً '+c.name+'، بخصوص طلبك المتفق على تسليمه '+fmtDate(date||o.dateDelivery)+'، محتاجين نتفق معاك على موعد مناسب. ممكن نتكلم؟');
  };

  // ---------- التسليم على دفعات ----------
  window.openBatchModal = function(){
    var list = db.orders.filter(function(o){ return orderWorkValue(o)>0 && orderQtyInfo(o).left>1; });
    if(!list.length){ toast('مفيش طلبات مفتوحة فيها أكتر من قطعة'); return; }
    var options = list.map(function(o){
      var c = customerById(o.customerId);
      return '<option value="'+o.id+'">'+escapeHtml(c?c.name:'عميل محذوف')+' — '+n(orderQtyInfo(o).left)+' قطع — '+(o.dateDelivery?fmtDate(o.dateDelivery):'بدون موعد')+(o.firstBatch?' (له دفعة)':'')+'</option>';
    }).join('');
    openModal('<h3>📦 تسليم على دفعات</h3><div class="field"><label>الطلب</label><select id="b_order">'+options+'</select></div>'
      + '<div class="field"><label>قطع الدفعة الأولى</label><input id="b_qty" type="number" min="1" step="1" value="1"></div>'
      + '<div class="field"><label>موعدها</label><input id="b_date" type="date"></div>'
      + '<button class="btn" onclick="saveBatch()">💾 حفظ</button> <button class="btn sm outline" onclick="saveBatch(true)">إلغاء دفعة الطلب</button>');
  };

  window.saveBatch = function(remove){
    var o = db.orders.find(function(x){ return x.id===document.getElementById('b_order').value; });
    if(!o) return;
    if(remove){ delete o.firstBatch; }
    else {
      var q = orderQtyInfo(o), qty = Math.floor(Number(document.getElementById('b_qty').value)||0), date = document.getElementById('b_date').value;
      if(qty<1 || qty>=q.left){ toast('عدد الدفعة لازم يكون من ١ لأقل من '+n(q.left)); return; }
      if(!date || date<todayStr() || (o.dateDelivery && date>=o.dateDelivery)){ toast('موعد الدفعة لازم يكون من النهاردة وقبل موعد التسليم النهائي'); return; }
      o.firstBatch = {qty:q.done+qty, date:date};
    }
    o.updatedAt = Date.now(); saveDB(); closeModal(); renderHome(); toast('تم الحفظ ✅');
  };

  function row(r){
    var c = customerById(r.o.customerId);
    var state = r.overdue ? '🔴 متأخر' : r.risk ? '🟠 مش هيلحق' : r.tight ? '🟡 على الحافة' : '🟢';
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 0;">'
      + '<div><b>'+escapeHtml(c?c.name:'عميل محذوف')+'</b> '+state+'<div class="meta">خلّصه '+fmtDate(r.inner)+' · '+(r.first?'الدفعة الأولى ':'الزبون ')+fmtDate(r.date)
      + (r.risk && r.finish ? ' · المتوقع '+fmtDate(r.finish) : '')+'</div></div>'
      + (r.risk ? '<button class="btn sm outline" onclick="delayContact(\''+r.o.id+'\',\''+r.date+'\')">واتساب</button>' : '')+'</div>';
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
    cap += '<button class="btn sm secondary" onclick="openBatchModal()">📦 تسليم على دفعات</button>';
    cap += ' <button class="btn sm outline" onclick="openEmergencyModal()">🚨 ظرف طارئ</button>';
    cap += ' <button class="btn sm outline" onclick="openTypeWeightsModal()">⚖️ وزن الأنواع</button>';
    cap += ' <button class="btn sm outline" onclick="openBulkReadyModal()">✅ حوّل عدة طلبات لجاهز</button>';
    // لازم تتقص: مواعيدها خلال ٣ أيام أو فاتت ولسه ما اتقصتش
    var soon = new Date(); soon.setDate(soon.getDate()+3); soon = localYMD(soon);
    var toCut = list.filter(function(r){ return !r.o.cutAt && r.date<=soon; });
    var cutHtml = toCut.length ? '<div style="margin:10px 0 4px;font-weight:700;">✂️ لازم تتقص ('+n(toCut.length)+')</div>'
      + toCut.slice(0,10).map(function(r){
          var c = customerById(r.o.customerId);
          return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;"><span><b>'+escapeHtml(c?c.name:'عميل محذوف')+'</b> <span class="meta">'+fmtDate(r.date)+'</span></span>'
            + '<button class="btn sm outline" onclick="toggleCut(\''+r.o.id+'\')">✂️ اتقص</button></div>';
        }).join('') : '';
    var urgent = list.filter(function(r){ return r.risk || r.tight; });
    w.innerHTML = '<div class="section-title">⏰ متابعة التأخير</div>' + cap + cutHtml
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
