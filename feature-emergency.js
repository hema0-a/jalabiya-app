/* feature-emergency.js — وضع الظروف الطارئة: أيام غياب، الطلبات المتأثرة، ومواعيد جديدة يعتمدها المستخدم */
(function(){
  var state = null;
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };

  function rangeDays(from, to){
    var out = [], d = parseLocalDate(from);
    while(localYMD(d)<=to && out.length<60){ out.push(localYMD(d)); d.setDate(d.getDate()+1); }
    return out;
  }

  // يشغّل حساب كأن أيام الغياب إجازة، من غير ما يحفظ حاجة
  function withBlocked(days, fn){
    var original = window.isDayOff;
    window.isDayOff = function(x){ return days.indexOf(localYMD(parseLocalDate(x)))>=0 || original(x); };
    try{ return fn(); } finally { window.isDayOff = original; }
  }

  function affected(days){
    return withBlocked(days, function(){
      var parts = db.orders.reduce(function(a,o){ return a.concat(orderParts(o)); }, [])
        .filter(function(p){ return p.date; })
        .sort(function(a,b){ return a.date.localeCompare(b.date); });
      var total = parts.reduce(function(s,p){ return s+p.value; }, 0);
      var plan = capacityPlan({size:total});
      var cum = 0, out = [];
      parts.forEach(function(p){
        cum += p.value;
        var day = plan.days.filter(function(x){ return x.need+x.slack>=cum; })[0];
        if(day && day.key>p.date) out.push({id:p.o.id, first:!!p.first, old:p.date, next:addWorkDaysAfter(day.key, 2)});
      });
      return out;
    });
  }

  function custOf(id){
    var o = db.orders.find(function(x){ return x.id===id; });
    return {o:o, c:o && customerById(o.customerId)};
  }

  window.openEmergencyModal = function(){
    state = null;
    openModal('<h3>🚨 ظرف طارئ</h3><div class="field"><label>مش هشتغل من</label><input id="em_from" type="date" value="'+todayStr()+'"></div>'
      + '<div class="field"><label>لحد (آخر يوم غياب)</label><input id="em_to" type="date" value="'+todayStr()+'"></div>'
      + '<button class="btn" onclick="previewEmergency()">اعرض الطلبات المتأثرة</button><div id="em_result"></div>');
  };

  window.previewEmergency = function(){
    var from = document.getElementById('em_from').value, to = document.getElementById('em_to').value;
    if(!from || !to || to<from || from<todayStr()){ toast('راجع تاريخ البداية والنهاية'); return; }
    if(rangeDays(from,to).length>=60){ toast('أقصى مدة ٦٠ يوم'); return; }
    var days = rangeDays(from, to);
    state = {days:days, list:affected(days)};
    var rows = state.list.map(function(r,i){
      var x = custOf(r.id);
      return '<div style="padding:8px 0;border-bottom:1px solid var(--stitch,#e5e0d5);">'
        + '<label style="display:flex;gap:8px;"><input type="checkbox" class="em_ok" value="'+i+'">'
        + '<span><b>'+escapeHtml(x.c?x.c.name:'عميل محذوف')+'</b>'+(r.first?' (الدفعة الأولى)':'')+'<br><span class="meta">'+fmtDate(r.old)+' ← '+fmtDate(r.next)+'</span></span></label>'
        + '<button class="btn sm outline" onclick="emergencyMessage('+i+')">واتساب</button></div>';
    }).join('');
    document.getElementById('em_result').innerHTML =
      '<div class="meta" style="margin-top:10px;">'+(rows ? n(state.list.length)+' موعد هيتأثر. علّم بس على اللي الزبون وافق عليه.' : '✅ مفيش مواعيد هتتأثر.')+'</div>'
      + rows + '<button class="btn" style="margin-top:10px;" onclick="applyEmergency()">💾 سجّل أيام الغياب واعتمد المحدد</button>';
  };

  window.emergencyMessage = function(i){
    var r = state.list[i], x = custOf(r.id);
    if(!x.c || !x.c.phone){ toast('لا يوجد رقم هاتف مسجل لهذا العميل'); return; }
    var phone = String(x.c.phone).replace(/[^0-9]/g,'');
    if(phone.startsWith('0')) phone = '2'+phone;
    openWhatsAppChat(phone, 'أهلاً '+x.c.name+'، حصل عندي ظرف وبعتذر لك. ميعاد '+(r.first?'الدفعة الأولى':'تسليم طلبك')+' '+fmtDate(r.old)+'، وأقدر أسلمه '+fmtDate(r.next)+'. يناسبك؟');
  };

  window.applyEmergency = function(){
    if(!state) return;
    if(!db.holidays) db.holidays = [];
    state.days.forEach(function(d){
      if(!db.holidays.some(function(h){ return h.date===d; })) db.holidays.push({id:uid(), date:d, name:'ظرف طارئ'});
    });
    var count = 0;
    Array.prototype.forEach.call(document.querySelectorAll('.em_ok:checked'), function(box){
      var r = state.list[Number(box.value)], o = custOf(r.id).o;
      if(!o) return;
      if(r.first) o.firstBatch.date = r.next;
      else {
        if(!o.originalDateDelivery) o.originalDateDelivery = o.dateDelivery;
        o.dateDelivery = r.next;
      }
      o.updatedAt = Date.now(); count++;
    });
    saveDB(); closeModal(); renderAll();
    toast('اتسجلت أيام الغياب، واتعدل '+n(count)+' موعد');
  };
})();
