/* تقديم مواعيد التسليم لما السعة اليومية تفضى — اقتراح فقط، ومفيش موعد بيتغير من غير موافقتك */
(function(){
  if(window.__rescheduleLoaded) return;
  window.__rescheduleLoaded = true;

  const isOpen = o => o.status!=='تم التسليم' && o.status!=='جاهز للتسليم' && o.dateDelivery;

  // بنقدّم بس، وعمرنا ما بنأخّر. الأقرب موعداً له الأولوية، ويوم الإجازة بيتعدّى
  function proposals(){
    const capacity = Number(db.dailyCapacity)||500;
    const load = {};
    db.orders.filter(isOpen).forEach(o=>{ load[o.dateDelivery] = (load[o.dateDelivery]||0) + orderTotal(o); });
    const now = new Date();
    const days = [];
    for(let i=1;i<=60;i++){
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate()+i);
      if(!isDayOff(d)) days.push(localYMD(d));
    }
    const out = [];
    db.orders.filter(o=>isOpen(o) && o.dateDelivery>todayStr())
      .sort((a,b)=>a.dateDelivery.localeCompare(b.dateDelivery))
      .forEach(o=>{
        const value = orderTotal(o);
        const day = days.find(d=>d<o.dateDelivery && (load[d]||0)+value<=capacity);
        if(!day || value<=0) return;
        load[day] = (load[day]||0) + value;   // اليوم القديم ما بنعتبرهوش فاضي، عشان تقدر تختار أي جزء من الاقتراحات
        out.push({o, from:o.dateDelivery, to:day});
      });
    return out;
  }

  const custName = o => { const c = customerById(o.customerId); return c ? c.name : 'عميل محذوف'; };

  window.openRescheduleModal = function(){
    const list = proposals();
    if(!list.length){ toast('لا توجد مواعيد يمكن تقديمها'); return; }
    openModal(`<h3>📅 تقديم المواعيد</h3>
      <div class="meta">علّم على الطلبات التي تريد تقديمها</div>
      ${list.map(p=>`<label style="display:flex;gap:8px;align-items:center;margin:10px 0;">
        <input type="checkbox" class="rs-pick" data-id="${p.o.id}" data-to="${p.to}" checked style="width:auto;">
        <span>${escapeHtml(custName(p.o))}<br><span class="meta">${fmtDate(p.from)} ← ${fmtDate(p.to)}</span></span></label>`).join('')}
      <button class="btn" onclick="applyReschedule()">✅ تقديم المحدد</button>`);
  };

  window.applyReschedule = function(){
    const picks = Array.from(document.querySelectorAll('#modalBox .rs-pick')).filter(x=>x.checked);
    const changed = [];
    picks.forEach(x=>{
      const o = db.orders.find(v=>v.id===x.dataset.id);
      if(!o || !isOpen(o) || x.dataset.to>=o.dateDelivery) return;
      changed.push({o, old:o.dateDelivery});
      if(!o.originalDateDelivery) o.originalDateDelivery = o.dateDelivery;
      o.dateDelivery = x.dataset.to; o.updatedAt = Date.now();
    });
    if(!changed.length){ closeModal(); return; }
    logActivity('📅 تقديم موعد '+changed.length+' طلب');
    setUndo('تقديم المواعيد', ()=>{
      changed.forEach(c=>{ c.o.dateDelivery = c.old; c.o.updatedAt = Date.now(); });
      saveDB(); renderHome(); renderOrders();
    });
    saveDB(); renderHome(); renderOrders();
    openModal(`<h3>✅ تم تقديم المواعيد</h3><div class="meta">أبلغ العملاء بالموعد الجديد:</div>
      ${changed.map(c=>`<div class="row" style="margin:8px 0;"><span>${escapeHtml(custName(c.o))} — ${fmtDate(c.o.dateDelivery)}</span><button class="btn sm" onclick="notifyReschedule('${c.o.id}')">📲 واتساب</button></div>`).join('')}`);
  };

  window.notifyReschedule = function(orderId){
    const o = db.orders.find(x=>x.id===orderId); if(!o) return;
    const c = customerById(o.customerId);
    if(!c || !c.phone){ toast('لا يوجد رقم هاتف مسجل لهذا العميل'); return; }
    let phone = c.phone.replace(/[^0-9]/g,'');
    if(phone.indexOf('0')===0) phone = '2'+phone;
    openWhatsAppChat(phone, 'أهلاً '+c.name+'، طلبك ممكن يكون جاهز أبكر: الموعد الجديد '+fmtDate(o.dateDelivery)+' 🌿');
  };

  function renderBanner(){
    const container = document.getElementById('homeWidgetsContainer');
    if(!container) return;
    let box = document.getElementById('widget-reschedule');
    const n = proposals().length;
    if(!n){ if(box) box.remove(); return; }
    if(!box){
      box = document.createElement('div');
      box.id = 'widget-reschedule'; box.className = 'home-widget';
      container.insertBefore(box, container.firstChild);
    }
    box.innerHTML = `<div class="alert-banner warn"><span class="ic">📅</span><div><b>فيه سعة فاضية</b> ممكن تقديم موعد ${n.toLocaleString('ar-EG')} طلب.
      <div><button class="btn sm" onclick="openRescheduleModal()">مراجعة المواعيد</button></div></div></div>`;
  }

  const orig = window.renderHome;
  window.renderHome = function(){
    const r = orig.apply(this, arguments);
    renderBanner();
    return r;
  };
  renderBanner();
})();
