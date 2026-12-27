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
    var title = '📦 جاهز للتسليم ('+n(ready.length)+')'+(total>0 ? ' · باقي '+n(total)+' ج.م' : '');
    var html = '';
    if(ready.length){
      html = (waiting.length ? '<button class="btn sm accent" onclick="sendAllReadyPickupReminders()">📲 إشعار الجاهزية للكل ('+n(waiting.length)+')</button>' : '')
        + (showAll ? ready : ready.slice(0,8)).map(function(o){
          var left = Math.max(0,orderRemaining(o)), late = daysLate(o);
          var meta = (left ? '<b style="color:var(--danger)">باقي '+n(left)+' ج.م</b>' : '✅ مدفوع بالكامل')
            + (late>0 ? ' · فات الموعد من '+n(late)+' يوم' : '')
            + (o.readyNotifiedAt ? ' · آخر رسالة '+fmtDate(o.readyNotifiedAt) : '');
          return row(o, meta, btn('readyRemind',o.id,'📲 تذكير')+(left ? btn('openPaymentModal',o.id,'💵 دفعة') : '')+btn('markOrderDelivered',o.id,'✅ اتسلّم'));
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
      + '\nفي انتظارك في أقرب وقت يناسبك 🙏');
    o.readyNotifiedAt = todayStr(); o.updatedAt = Date.now(); saveDB(); renderHome();
  };

  function init(){
    var orig = window.renderHome;
    if(typeof orig==='function') window.renderHome = function(){ var r = orig.apply(this, arguments); render(); return r; };
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
