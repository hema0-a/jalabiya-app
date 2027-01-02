/* feature-hold.js — طلب موقوف: مستني حاجة من الزبون، فمش بيحجز طاقة ولا يتحسب متأخر */
(function(){
  var REASONS = ['المقاس ناقص','الموديل لسه متحددش','القماش ناقص','العربون مدفعش','طلب الزبون'];
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };
  function find(id){ return db.orders.find(function(o){ return o.id===id; }); }
  function name(o){ var c = customerById(o.customerId); return c ? c.name : 'عميل محذوف'; }
  function finish(o, msg){ o.updatedAt = Date.now(); saveDB(); closeModal(); renderAll(); toast(msg); }

  window.openHoldModal = function(id){
    var o = find(id); if(!o) return;
    openModal('<h3>⏸️ إيقاف طلب '+escapeHtml(name(o))+'</h3><div class="field"><label>السبب</label><select id="h_reason">'
      + REASONS.map(function(r){ return '<option>'+r+'</option>'; }).join('')
      + '</select></div><button class="btn" onclick="holdOrder(\''+o.id+'\')">إيقاف</button>');
  };
  window.holdOrder = function(id){
    var o = find(id); if(!o) return;
    o.hold = {reason:document.getElementById('h_reason').value, since:todayStr()};
    finish(o, 'الطلب اتوقف ⏸️');
  };

  window.openResumeModal = function(id){
    var o = find(id); if(!o || !o.hold) return;
    var held = o.hold; delete o.hold;
    var plan = capacityPlan({excludeId:o.id, size:orderWorkValue(o), capacity:o.urgent ? undefined : normalCapacity()});
    o.hold = held;
    var date = plan.earliest ? (o.urgent ? plan.earliest : addWorkDaysAfter(plan.earliest, safetyWorkDays())) : '';
    openModal('<h3>▶️ استئناف طلب '+escapeHtml(name(o))+'</h3><div class="field"><label>موعد التسليم الجديد (مقترح، وتقدر تغيره)</label>'
      + '<input id="h_date" type="date" value="'+date+'"></div><button class="btn" onclick="resumeOrder(\''+o.id+'\')">استئناف</button>');
  };
  window.resumeOrder = function(id){
    var o = find(id); if(!o) return;
    var date = document.getElementById('h_date').value;
    if(!date || date<todayStr()){ toast('اختار موعد من النهاردة أو بعده'); return; }
    if(date!==o.dateDelivery){
      if(o.dateDelivery && !o.originalDateDelivery) o.originalDateDelivery = o.dateDelivery;
      o.dateDelivery = date;
    }
    if(o.firstBatch && o.firstBatch.date<todayStr()) delete o.firstBatch;
    delete o.hold;
    finish(o, 'الطلب رجع للشغل ▶️');
  };

  window.holdReminder = function(id){
    var o = find(id), c = o && customerById(o.customerId);
    if(!c || !c.phone){ toast('لا يوجد رقم هاتف مسجل لهذا العميل'); return; }
    var phone = String(c.phone).replace(/[^0-9]/g,'');
    if(phone.startsWith('0')) phone = '2'+phone;
    openWhatsAppChat(phone, 'أهلاً '+c.name+'، طلبك متوقف عندنا ('+o.hold.reason+'). مستنيينك علشان نكمل ونحدد موعد التسليم.');
  };

  // كارت الموقوف + كارت الجاهز للتسليم (منفصل عن «مطلوب اليوم»)
  function card(id, title, html){
    var container = document.getElementById('homeWidgetsContainer');
    if(!container) return;
    var w = document.getElementById(id);
    if(!w){ w = document.createElement('div'); w.id = id; w.className = 'home-widget'; container.appendChild(w); }
    w.style.display = html ? '' : 'none';
    w.innerHTML = html ? '<div class="section-title">'+title+'</div>'+html : '';
  }
  function row(o, meta, buttons){
    return '<div style="padding:7px 0;"><b>'+escapeHtml(name(o))+'</b><div class="meta">'+meta+'</div>'+buttons+'</div>';
  }
  function btn(fn, id, label){ return '<button class="btn sm outline" onclick="'+fn+'(\''+id+'\')">'+label+'</button> '; }

  // الطلب اللي خلص (جاهز أو اتسلم) ماعادش موقوف
  function releaseFinished(){
    var changed = false;
    db.orders.forEach(function(o){
      if(o.hold && (o.status==='جاهز للتسليم' || o.status==='تم التسليم')){ delete o.hold; o.updatedAt = Date.now(); changed = true; }
    });
    if(changed) saveDB();
  }

  function render(){
    releaseFinished();
    var held = db.orders.filter(function(o){ return o.hold && o.status!=='تم التسليم'; });
    card('widget-hold', '⏸️ طلبات موقوفة', held.map(function(o){
      var days = Math.round((new Date(todayStr())-new Date(o.hold.since))/86400000);
      return row(o, escapeHtml(o.hold.reason)+' · من '+n(days)+' يوم', btn('openResumeModal',o.id,'▶️ استئناف')+btn('holdReminder',o.id,'واتساب'));
    }).join(''));
    renderReady();
  }

  // ---------- فلوسك في الجاهز ----------
  var showAll = false;
  function daysLate(o){
    return o.dateDelivery ? Math.round((new Date(todayStr())-new Date(o.dateDelivery))/86400000) : 0;
  }
  function renderReady(){
    var ready = db.orders.filter(function(o){ return o.status==='جاهز للتسليم'; })
      .sort(function(a,b){ return (a.dateDelivery||'9999').localeCompare(b.dateDelivery||'9999'); });
    var total = ready.reduce(function(s,o){ return s+Math.max(0,orderRemaining(o)); },0);
    var waiting = ready.filter(function(o){ var c = customerById(o.customerId); return o.readyNotifiedAt!==todayStr() && c && c.phone; });
    var title = '📦 الجاهز ('+n(ready.length)+')'+(total>0 ? ' · '+n(total)+' ج.م' : '');
    var html = '';
    if(ready.length){
      html = (waiting.length ? '<button class="btn sm accent" onclick="sendAllReadyPickupReminders()">📲 إشعار الجاهزية للكل ('+n(waiting.length)+')</button>' : '')
        + (showAll ? ready : ready.slice(0,8)).map(function(o){
          var left = Math.max(0,orderRemaining(o)), late = daysLate(o);
          var meta = (left ? '<b style="color:var(--danger)">باقي '+n(left)+' ج.م</b>' : '✅ مدفوع بالكامل')
            + (late>0 ? ' · فات الموعد من '+n(late)+' يوم' : '')
            + (o.readyNotifiedAt ? ' · آخر رسالة '+fmtDate(o.readyNotifiedAt) : '');
          return row(o, meta, btn('readyRemind',o.id,'📲 تذكير')+(left ? btn('openPaymentModal',o.id,'💵 دفعة') : '')+btn('markOrderDelivered',o.id,'✅ اتسلّم')
            +(left ? btn('payAndDeliver',o.id,'✅ استلم ودفع '+n(left)) : ''));
        }).join('')
        + (ready.length>8 ? '<button class="btn sm secondary" onclick="toggleReadyAll()">'+(showAll ? 'عرض أقل' : 'عرض الكل ('+n(ready.length)+')')+'</button>' : '');
    }
    card('widget-ready', title, html);
  }
  window.toggleReadyAll = function(){ showAll = !showAll; renderHome(); };

  window.readyRemind = function(id){
    var o = find(id), c = o && customerById(o.customerId);
    if(!c || !c.phone){ toast('لا يوجد رقم هاتف مسجل لهذا العميل'); return; }
    var phone = String(c.phone).replace(/[^0-9]/g,'');
    if(phone.startsWith('0')) phone = '2'+phone;
    var left = Math.max(0,orderRemaining(o));
    openWhatsAppChat(phone, (db.workshopName||'ورشة تفصيل الجلابيب')+' 🧵\n'
      + 'أهلاً '+c.name+'، طلبك ('+orderTypeLabel(o)+') جاهز للاستلام ✅'
      + (left ? '\nالمتبقي: '+n(left)+' ج.م' : '')
      + (typeof oldDebtNote==='function' ? oldDebtNote(o) : '')
      + '\nفي انتظارك في أقرب وقت يناسبك 🙏');
    o.readyNotifiedAt = todayStr(); o.updatedAt = Date.now(); saveDB(); renderHome();
  };

  // ---------- خلصت الخياطة: جاهز + إشعار ----------
  window.finishToReady = function(id){
    var o = find(id); if(!o || o.status==='جاهز للتسليم' || o.status==='تم التسليم') return;
    var before = {status:o.status, readyNotifiedAt:o.readyNotifiedAt, workStartedAt:o.workStartedAt, actualMinutes:o.actualMinutes};
    var queue = (db.queueManualOrder||[]).slice();
    finalizeWorkTimeIfRunning(o);
    o.status = 'جاهز للتسليم'; o.readyAt = todayStr(); o.updatedAt = Date.now();
    db.queueManualOrder = queue.filter(function(x){ return x!==id; });
    logActivity('🧵 طلب '+name(o)+' بقى جاهز للتسليم');
    setUndo('تحويل الطلب لجاهز', function(){
      Object.assign(o, before); o.updatedAt = Date.now();
      db.queueManualOrder = queue;
      saveDB(); renderAll();
    });
    saveDB(); renderAll(); toast('بقى جاهز للتسليم ✅');
    var c = customerById(o.customerId);
    if(c && c.phone) window.readyRemind(id);
  };

  // ---------- استلم ودفع الباقي بضغطة واحدة ----------
  // خانة المبلغ فيها الباقي كله، ولو الزبون دفع أقل يتعدّل والفرق يفضل دين. بترجّع null لو اتلغى
  function askPaid(who, left){
    return new Promise(function(resolve){
      var ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:20px;';
      ov.innerHTML = '<div style="background:var(--card,#fff);color:inherit;border-radius:14px;max-width:380px;width:100%;padding:16px;">'
        + '<div style="font-weight:800;margin-bottom:8px;">'+escapeHtml(who)+' — الباقي '+fmtAmount(left)+' ج.م</div>'
        + '<label class="meta">دفع كام دلوقتي؟</label>'
        + '<input id="f_deliverPaid" type="number" inputmode="decimal" value="'+left+'" style="width:100%;font-size:20px;margin:6px 0;">'
        + '<div id="deliverDebt" class="meta" style="min-height:22px;font-weight:700;color:var(--danger);"></div>'
        + '<div style="display:flex;gap:8px;"><button type="button" data-a="no" class="btn outline" style="flex:1;">إلغاء</button>'
        + '<button type="button" data-a="ok" class="btn" style="flex:1;">أيوه، سجّل</button></div></div>';
      document.body.appendChild(ov);
      var input = ov.querySelector('#f_deliverPaid'), note = ov.querySelector('#deliverDebt'), ok = ov.querySelector('[data-a="ok"]');
      input.addEventListener('focus', function(){ input.select(); });
      input.addEventListener('input', function(){
        var v = input.value==='' ? NaN : Number(input.value), bad = !(v>=0 && v<=left);
        ok.disabled = bad;
        note.textContent = bad ? 'اكتب مبلغ من صفر لحد '+fmtAmount(left) : (v<left ? 'هيفضل عليه '+fmtAmount(roundMoney(left-v))+' ج.م' : '');
      });
      ov.addEventListener('click', function(e){
        var a = e.target.getAttribute('data-a');
        if(!a || (a==='ok' && ok.disabled)) return;
        ov.remove();
        resolve(a==='ok' ? roundMoney(Number(input.value)) : null);
      });
    });
  }

  window.payAndDeliver = async function(id){
    var o = find(id); if(!o || o.status==='تم التسليم') return;
    var left = Math.max(0, orderRemaining(o));
    if(!left) return;
    var amount = await askPaid(name(o), left);
    if(amount===null) return;
    o = find(id); // ممكن المزامنة تكون غيّرت الطلب وإحنا مستنيين التأكيد
    if(!o || o.status==='تم التسليم' || Math.max(0, orderRemaining(o))!==left){ toast('الطلب اتغيّر، راجعه تاني'); return; }
    var before = {paid:o.paid, status:o.status, deliveredDate:o.deliveredDate, workStartedAt:o.workStartedAt, actualMinutes:o.actualMinutes};
    var queue = (db.queueManualOrder||[]).slice();
    var payment = {id:uid(), orderId:id, amount:amount, date:todayStr()};
    var debt = roundMoney(left - amount);
    finalizeWorkTimeIfRunning(o);
    o.paid = roundMoney((Number(o.paid)||0) + amount);
    o.status = 'تم التسليم'; o.deliveredDate = todayStr(); o.updatedAt = Date.now();
    if(amount>0) db.payments.push(payment);
    db.queueManualOrder = queue.filter(function(x){ return x!==id; });
    logActivity('✅ تسليم ودفع '+fmtAmount(amount)+' ج.م من '+name(o)+(debt>0?' — باقي عليه '+fmtAmount(debt):''));
    setUndo('التسليم والدفعة', function(){
      Object.assign(o, before); o.updatedAt = Date.now();
      db.payments = db.payments.filter(function(p){ return p.id!==payment.id; });
      db.queueManualOrder = queue;
      saveDB(); renderAll();
    });
    saveDB(); renderAll(); toast(debt>0 ? 'اتسلّم ✅ وباقي على الزبون '+fmtAmount(debt)+' ج.م' : 'اتسلّم واتسجلت الدفعة ✅');
  };

  // ---------- تحويل عدة طلبات إلى «جاهز» ----------
  window.openBulkReadyModal = function(){
    var list = db.orders.filter(function(o){ return !o.hold && o.status!=='جاهز للتسليم' && o.status!=='تم التسليم'; })
      .sort(function(a,b){ return (a.dateDelivery||'9999').localeCompare(b.dateDelivery||'9999'); });
    if(!list.length){ toast('مفيش طلبات مفتوحة'); return; }
    openModal('<h3>✅ حوّل إلى «جاهز للتسليم»</h3><div class="meta">علّم بس على الطلبات اللي خلصت خياطتها فعلاً.</div>'
      + '<button class="btn sm secondary" style="margin:8px 0;" onclick="bulkSelectLate()">حدد كل اللي فات موعده</button>'
      + list.map(function(o){
          var late = o.dateDelivery && o.dateDelivery<todayStr();
          return '<label style="display:flex;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--stitch,#e5e0d5);">'
            + '<input type="checkbox" class="bulk_ok" value="'+o.id+'" data-late="'+(late?1:0)+'" onchange="bulkCount()">'
            + '<span><b>'+escapeHtml(name(o))+'</b><br><span class="meta">'+escapeHtml(orderTypeLabel(o))+' · '+(o.dateDelivery?fmtDate(o.dateDelivery):'بدون موعد')+(late?' 🔴':'')+'</span></span></label>';
        }).join('')
      + '<button id="bulkApply" class="btn" style="position:sticky;bottom:0;" onclick="applyBulkReady()">حوّل (٠)</button>');
  };
  function boxes(){ return Array.prototype.slice.call(document.querySelectorAll('.bulk_ok')); }
  window.bulkCount = function(){
    document.getElementById('bulkApply').textContent = 'حوّل ('+n(boxes().filter(function(b){ return b.checked; }).length)+')';
  };
  window.bulkSelectLate = function(){
    boxes().forEach(function(b){ if(b.getAttribute('data-late')==='1') b.checked = true; });
    window.bulkCount();
  };
  window.applyBulkReady = function(){
    var changed = boxes().filter(function(b){ return b.checked; }).map(function(b){ return find(b.value); }).filter(Boolean);
    if(!changed.length){ toast('علّم على طلب واحد على الأقل'); return; }
    var before = changed.map(function(o){ return {o:o, status:o.status}; });
    changed.forEach(function(o){ o.status = 'جاهز للتسليم'; o.updatedAt = Date.now(); });
    logActivity('✅ تحويل '+n(changed.length)+' طلب إلى جاهز للتسليم');
    setUndo('تحويل الطلبات إلى جاهز', function(){
      before.forEach(function(x){ x.o.status = x.status; x.o.updatedAt = Date.now(); });
      saveDB(); renderAll();
    });
    finish(changed[0], 'اتحول '+n(changed.length)+' طلب إلى جاهز ✅');
  };

  function init(){
    var orig = window.renderHome;
    if(typeof orig==='function') window.renderHome = function(){ var r = orig.apply(this, arguments); render(); return r; };
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
