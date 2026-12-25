/* تقديم مواعيد التسليم لما السعة اليومية تفضى — اقتراح فقط، ومفيش موعد بيتغير من غير موافقتك */
(function(){
  if(window.__rescheduleLoaded) return;
  window.__rescheduleLoaded = true;

  const isOpen = o => o.status!=='تم التسليم' && o.status!=='جاهز للتسليم' && o.dateDelivery;

  // بنقدّم بس، وعمرنا ما بنأخّر. الأقرب موعداً له الأولوية، ويوم الإجازة بيتعدّى
  function proposals(){
    const days = capacityPlan({capacity:normalCapacity()}).days; // من غير حصة المستعجل
    const slack = days.map(d=>d.slack);
    const out = [];
    db.orders.filter(o=>isOpen(o) && o.dateDelivery>todayStr())
      .sort((a,b)=>a.dateDelivery.localeCompare(b.dateDelivery))
      .forEach(o=>{
        const value = orderWorkValue(o);
        const end = days.findIndex(d=>d.key===o.dateDelivery);
        if(end<0 || value<=0 || orderParts(o).length>1) return; // طلب الدفعات مواعيده متفق عليها
        // التقديم ممكن لو كل الأيام من الموعد الجديد للقديم فيها فراغ يكفي الطلب
        let start = end;
        while(start>1 && slack[start-1]>=value) start--;
        while(start<end && days[start].off) start++;
        if(start>=end) return;
        for(let i=start;i<end;i++) slack[i]-=value;
        out.push({o, from:o.dateDelivery, to:days[start].key});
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
