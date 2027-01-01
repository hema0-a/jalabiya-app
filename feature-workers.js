/* ============================================================
   feature-workers.js
   مرحلة 4 من التحديث الشامل — إدارة عمال الورشة:
   1) كل عامل له نظام أجر خاص به: ثابت شهري أو بالقطعة (لكل صنف
      في الطلب المسند له)، حسب اختيارك وقت إضافة العامل.
   2) كل طلب ممكن يتسند لعامل مسئول عنه (حقل جديد في نموذج
      الطلب)، وبيظهر اسمه على كارت الطلب.
   3) صفحة جديدة كاملة "👷 العمال" (بتتحقن في الـ DOM وبتتضاف
      لها زرار في القائمة الجانبية) فيها: إضافة/تعديل عامل،
      حساب المستحق لكل عامل (ثابت + قطعة الشغل من طلباته
      المُسندة)، وتسجيل دفعات أجور.
   ملف مستقل، مش بيلمس core.js ولا patches.js — بيحقن الصفحة
   والحقول بنفسه وبيلف الدوال الموجودة.
   ============================================================ */
(function(){

  function ensureWorkersDefaults(){
    if(!Array.isArray(db.workers)) db.workers = [];
    if(!Array.isArray(db.workerPayments)) db.workerPayments = [];
  }

  /* ---------- 1) حساب المستحق لكل عامل ---------- */
  // شغل العامل طلب بطلب. السعر المثبّت على الطلب (workerRates) له الأولوية على سعر العامل الحالي
  // عدد قطع كل نوع في الطلب
  function typesOf(o){
    const map = {};
    (o.items||[]).forEach(it=>{ map[it.type||'غير محدد'] = (map[it.type||'غير محدد']||0) + (Number(it.qty)||1); });
    if(!Object.keys(map).length) map[o.type||'غير محدد'] = Number(o.qty)||1;
    return map;
  }
  // سعر العامل لنوع معيّن: المثبّت على الطلب الأول، وبعده سعر النوع، وبعده السعر العام
  function rateFor(w, o, type){
    const snap = o.workerTypeRates && o.workerTypeRates[w.id];
    if(snap && snap[type]!==undefined) return Number(snap[type])||0;
    const fixed = o.workerRates && o.workerRates[w.id];
    if(fixed!==undefined) return Number(fixed)||0;
    const own = w.typeRates && w.typeRates[type];
    return Number(own!==undefined ? own : w.pieceRate)||0;
  }
  // أنواع القطع اللي العامل اشتغلها في الطلب
  function workerParts(w, o, qty){
    const types = typesOf(o), names = Object.keys(types);
    const total = names.reduce((s,t)=>s+types[t],0);
    const chosen = o.workerTypeQty && o.workerTypeQty[w.id];
    let byType = null, estimated = false;
    if(chosen && Object.keys(chosen).reduce((s,t)=>s+chosen[t],0)===qty && Object.keys(chosen).every(t=>chosen[t]<=(types[t]||0))) byType = chosen;
    else if(qty>=total) byType = types;
    else if(names.length===1) byType = {[names[0]]: qty};
    else {
      // طلب فيه أكتر من نوع ومتقسم: تقدير بالنسبة لحد ما تحدد الأنواع
      estimated = names.some(t=>rateFor(w,o,t)!==rateFor(w,o,names[0]));
      byType = {}; names.forEach(t=>{ byType[t] = qty*types[t]/total; });
    }
    const parts = Object.keys(byType).filter(t=>byType[t]>0).map(t=>({type:t, qty:byType[t], rate:rateFor(w,o,t)}));
    return {parts, estimated};
  }
  function workerPieceLines(w){
    return (db.orders||[]).map(o=>{
      let qty = 0;
      if(typeof window.orderWorkerShares === 'function'){
        qty = window.orderWorkerShares(o).filter(x=>x.workerId===w.id).reduce((a,x)=>a+x.qty,0);
      } else if(o.assignedWorkerId===w.id){
        qty = Array.isArray(o.items) ? o.items.reduce((a,it)=>a+(Number(it.qty)||1),0) : 1;
      }
      if(qty<=0) return {o, qty:0};
      const p = workerParts(w, o, qty);
      return {o, qty, parts:p.parts, estimated:p.estimated, amount:p.parts.reduce((s,x)=>s+x.qty*x.rate,0)};
    }).filter(x=>x.qty>0);
  }

  function workerPaidTotal(workerId){
    return (db.workerPayments||[]).filter(p=>p.workerId===workerId).reduce((s,p)=>s+Number(p.amount||0),0);
  }

  // الشهور اللي مرتبها استحق: المرتب بينزل آخر يوم في الشهر، من شهر البداية، ومن غير فترات الإيقاف
  function salaryMonths(w){
    const m = /^(\d{4})-(\d{2})$/.exec(w.salaryStart||'');
    if(!m) return null;
    const today = todayStr(), out = [];
    for(let y=+m[1], mo=+m[2]; out.length<600; mo++){
      if(mo>12){ mo=1; y++; }
      const end = localYMD(new Date(y, mo, 0));
      if(end>today) break;
      if(!(w.pauses||[]).some(p=>p.from<=end && (!p.to || end<p.to))) out.push({month:end.slice(0,7), date:end});
    }
    return out;
  }
  // عامل قديم من غير شهر بداية (أو متوقف من قبل التحديث) بيفضل على الحساب القديم لحد ما يتحدد
  function needsSalaryStart(w){ return !w.salaryStart || (w.active===false && !(w.pauses||[]).length); }

  function calcWorkerDue(w){
    ensureWorkersDefaults();
    const lines = workerPieceLines(w);
    const pieces = lines.reduce((s,x)=>s+x.qty,0);
    const pieceDue = w.payType==='piece' || w.payType==='both' ? lines.reduce((s,x)=>s+x.amount,0) : 0;
    const months = needsSalaryStart(w) ? 1 : salaryMonths(w).length;
    const monthlyDue = w.payType==='monthly' || w.payType==='both' ? (Number(w.monthlySalary)||0)*months : 0;
    const adjust = (db.workerAdjustments||[]).filter(a=>a.workerId===w.id)
      .reduce((s,a)=>s+(a.kind==='deduct'?-1:1)*(Number(a.amount)||0),0);
    const totalEarned = pieceDue + monthlyDue + adjust;
    const paid = workerPaidTotal(w.id);
    return {pieces, pieceDue, monthlyDue, totalEarned, paid, remaining: totalEarned-paid};
  }

  window.calcWorkerDue = calcWorkerDue;

  /* ---------- 2) ربط الطلبات بالعمال ---------- */
  function typeNames(w){
    const names = (db.garmentTypes||[]).map(g=>g.name);
    const add = t=>{ if(t && names.indexOf(t)<0) names.push(t); };
    if(w){ Object.keys(w.typeRates||{}).forEach(add); workerPieceLines(w).forEach(x=>Object.keys(typesOf(x.o)).forEach(add)); }
    return names;
  }
  function workersOptionsHtml(selectedId){
    ensureWorkersDefaults();
    const active = db.workers.filter(w=>w.active!==false);
    if(!active.length) return '<option value="">لا يوجد عمال مسجلين</option>';
    return '<option value="">— بدون تحديد —</option>' + active.map(w=>
      `<option value="${w.id}" ${selectedId===w.id?'selected':''}>${escapeHtml(w.name)}</option>`
    ).join('');
  }

  if(typeof openOrderModal === 'function'){
    const origOpenOrderModal = openOrderModal;
    window.openOrderModal = function(id, presetCustomerId){
      const r = origOpenOrderModal.apply(this, arguments);
      setTimeout(function(){
        ensureWorkersDefaults();
        const mcField = document.getElementById('f_materialCost');
        if(mcField && !document.getElementById('f_assignedWorker')){
          const o = id ? (db.orders||[]).find(x=>x.id===id) : null;
          const html = `<div class="field"><label>👷 مسند للعامل</label><select id="f_assignedWorker">${workersOptionsHtml(o?o.assignedWorkerId:'')}</select></div>`;
          mcField.closest('.field').insertAdjacentHTML('afterend', html);
        }
      }, 30);
      return r;
    };
  }

  if(typeof saveOrder === 'function'){
    const origSaveOrder = saveOrder;
    // [إصلاح] نفس مشكلة feature-inventory.js: saveOrder بقت async
    // (نافذة تأكيد قبل حفظ تعديل طلب موجود). من غير await، الكود تحت
    // كان بينفّذ فورًا (قبل ما المستخدم يرد على نافذة التأكيد) ويحفظ
    // العامل المُسند لوحده بـ saveDB() — يعني حتى لو المستخدم ضغط
    // "إلغاء" في نافذة التأكيد، العامل المُسند كان بيتحفظ برضه.
    // الحل: ننتظر (await) النتيجة، ونتأكد كمان إن الحفظ فعلاً حصل
    // (بمقارنة updatedAt) قبل ما نحفظ العامل.
    window.saveOrder = async function(id){
      const sel = document.getElementById('f_assignedWorker');
      const workerId = sel ? sel.value : '';
      const countBefore = (db.orders||[]).length;
      const existingBefore = id ? (db.orders||[]).find(x=>x.id===id) : null;
      const updatedAtBefore = existingBefore ? existingBefore.updatedAt : null;
      const r = await origSaveOrder.apply(this, arguments);
      let targetOrder = null;
      if(id){
        const existingAfter = (db.orders||[]).find(x=>x.id===id);
        // لو التعديل اتلغى (المستخدم ضغط "إلغاء" في نافذة التأكيد) أو
        // فشل التحقق، updatedAt مش هيتغيّر — منسيبش العامل يتحفظ لوحده
        if(existingAfter && existingAfter.updatedAt !== updatedAtBefore){
          targetOrder = existingAfter;
        }
      } else if((db.orders||[]).length===countBefore+1){
        targetOrder = db.orders[db.orders.length-1];
      }
      if(targetOrder){
        targetOrder.assignedWorkerId = workerId || null;
        saveDB();
      }
      return r;
    };
  }

  if(typeof renderOrders === 'function'){
    const origRenderOrders = renderOrders;
    window.renderOrders = function(){
      const r = origRenderOrders.apply(this, arguments);
      ensureWorkersDefaults();
      document.querySelectorAll('#ordersList .card, #page-orders .card[data-status]').forEach(function(card){
        // مفيش id للطلب في الكارت مباشرة، فبنستنتجه من زرار "تعديل"
        const btn = card.querySelector('button[onclick^="openOrderModal("]');
        if(!btn) return;
        const m = btn.getAttribute('onclick').match(/openOrderModal\('([^']+)'\)/);
        if(!m) return;
        const o = db.orders.find(x=>x.id===m[1]);
        if(!o || card.querySelector('.worker-badge-line')) return;
        let label = '';
        if(typeof window.orderWorkersText === 'function'){
          label = window.orderWorkersText(o);        // «أحمد (2) · علي (1) · 🔸 2 بدون عامل» أو اسم العامل بس لو الطلب كامل عنده
        } else if(o.assignedWorkerId){
          const w0 = db.workers.find(x=>x.id===o.assignedWorkerId);
          label = w0 ? w0.name : '';
        }
        if(!label) return;
        const line = document.createElement('div');
        line.className = 'meta worker-badge-line';
        line.textContent = '👷 مسند لـ: ' + label;
        const firstMeta = card.querySelector('.meta');
        if(firstMeta) firstMeta.insertAdjacentElement('afterend', line);
      });
      return r;
    };
  }

  /* ---------- 3) صفحة العمال ---------- */
  window.openWorkerModal = function(id){
    ensureWorkersDefaults();
    const w = id ? db.workers.find(x=>x.id===id) : null;
    const html = `
      <h3>${w?'✏️ تعديل عامل':'➕ إضافة عامل جديد'}</h3>
      <div class="field"><label>الاسم</label><input id="f_workerName" type="text" value="${w?escapeHtml(w.name):''}"></div>
      <div class="field"><label>نظام الأجر</label>
        <select id="f_workerPayType" onchange="onWorkerPayTypeChange()">
          <option value="monthly" ${w&&w.payType==='monthly'?'selected':''}>ثابت شهري</option>
          <option value="piece" ${w&&w.payType==='piece'?'selected':''}>بالقطعة</option>
          <option value="both" ${w&&w.payType==='both'?'selected':''}>الاتنين مع بعض</option>
        </select>
      </div>
      <div class="field" id="workerMonthlyField"><label>الأجر الثابت الشهري (ج.م)</label><input id="f_workerMonthly" type="number" min="0" value="${w?w.monthlySalary||0:0}"></div>
      <div class="field" id="workerPieceField"><label>سعر القطعة (ج.م لكل قطعة يشتغلها)</label><input id="f_workerPiece" type="number" min="0" value="${w?w.pieceRate||0:0}"></div>
      <div class="field" id="workerStartField"><label>المرتب محسوب من شهر (بينزل آخر كل شهر)</label><input id="f_workerStart" type="month" value="${w?(w.salaryStart||''):todayStr().slice(0,7)}"></div>
      <div id="workerTypeRates"><div class="meta" style="margin:4px 0;">سعر القطعة لكل نوع (سيبه فاضي علشان ياخد السعر العام اللي فوق):</div>
      ${typeNames(w).map(t=>`<div style="display:flex;align-items:center;gap:8px;padding:3px 0;"><label style="flex:1;">${escapeHtml(t)}</label><input class="wtr" data-type="${escapeHtml(t)}" type="number" min="0" inputmode="decimal" value="${w&&w.typeRates&&w.typeRates[t]!==undefined?w.typeRates[t]:''}" style="width:100px;"></div>`).join('')}</div>
      <button class="btn" onclick="saveWorker(${w?`'${w.id}'`:'null'})">💾 حفظ</button>
    `;
    openModal(html);
    onWorkerPayTypeChange();
  };

  window.onWorkerPayTypeChange = function(){
    const type = document.getElementById('f_workerPayType').value;
    document.getElementById('workerMonthlyField').style.display = (type==='monthly'||type==='both') ? 'block':'none';
    document.getElementById('workerStartField').style.display = (type==='monthly'||type==='both') ? 'block':'none';
    document.getElementById('workerPieceField').style.display = (type==='piece'||type==='both') ? 'block':'none';
    document.getElementById('workerTypeRates').style.display = (type==='piece'||type==='both') ? 'block':'none';
  };

  window.saveWorker = async function(id){
    ensureWorkersDefaults();
    const name = document.getElementById('f_workerName').value.trim();
    if(!name){ toast('أدخل اسم العامل'); return; }
    const payType = document.getElementById('f_workerPayType').value;
    const monthlySalary = Number(document.getElementById('f_workerMonthly').value)||0;
    const pieceRate = Number(document.getElementById('f_workerPiece').value)||0;
    const salaryStart = document.getElementById('f_workerStart').value.trim();
    const typeRates = {};
    if(payType!=='piece' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(salaryStart)){ toast('اختار شهر بداية المرتب'); return; }
    Array.prototype.forEach.call(document.querySelectorAll('.wtr'), el=>{
      if(el.value.trim()!=='') typeRates[el.getAttribute('data-type')] = Math.max(0, Number(el.value)||0);
    });
    if(id){
      const w = db.workers.find(x=>x.id===id);
      const paysPieces = t => t==='piece' || t==='both';
      const signature = (type, rate, types) => paysPieces(type) ? JSON.stringify([Number(rate)||0, Object.keys(types||{}).sort().map(k=>[k,types[k]])]) : 'none';
      const changed = signature(w.payType, w.pieceRate, w.typeRates) !== signature(payType, pieceRate, typeRates);
      const lines = workerPieceLines(w);
      if(changed && lines.length){
        const keep = await appConfirm('أسعار القطع اتغيّرت. الشغل المسند قبل كده يتحسب بأنهي سعر؟', {okText:'بالسعر القديم', cancelText:'بالجديد (تصحيح)'});
        const wasPaid = paysPieces(w.payType);
        lines.forEach(({o})=>{
          const snaps = Object.assign({}, o.workerTypeRates);
          if(keep){
            const snap = {};
            Object.keys(typesOf(o)).forEach(t=>{ snap[t] = wasPaid ? rateFor(w,o,t) : 0; });
            snaps[w.id] = snap;
          } else {
            delete snaps[w.id];
            const fixed = Object.assign({}, o.workerRates); delete fixed[w.id]; o.workerRates = fixed;
          }
          o.workerTypeRates = snaps; o.updatedAt = Date.now();
        });
      }
      Object.assign(w, {name, payType, monthlySalary, pieceRate, typeRates, salaryStart});
    } else {
      db.workers.push({id:uid(), name, payType, monthlySalary, pieceRate, typeRates, salaryStart, active:true});
    }
    saveDB();
    closeModal();
    toast('✅ اتحفظ العامل');
    renderWorkersPage();
  };

  window.deactivateWorker = async function(id){
    if(!await appConfirm('إيقاف هذا العامل؟ (مش هيتحذف، بس هيتشال من قايمة الإسناد للطلبات الجديدة)')) return;
    const w = db.workers.find(x=>x.id===id);
    if(w){ w.active = false; w.pauses = (w.pauses||[]).concat({from:todayStr()}); }
    saveDB();
    toast('تم الإيقاف');
    renderWorkersPage();
  };

  window.reactivateWorker = function(id){
    const w = db.workers.find(x=>x.id===id);
    if(w){ w.active = true; (w.pauses||[]).forEach(p=>{ if(!p.to) p.to = todayStr(); }); }
    saveDB();
    renderWorkersPage();
  };

  window.recordWorkerPayment = function(workerId){
    const amountStr = document.getElementById('wpAmount_'+workerId);
    const amount = amountStr ? Number(amountStr.value)||0 : 0;
    if(amount<=0){ toast('أدخل مبلغ صحيح'); return; }
    db.workerPayments.push({id:uid(), workerId, amount, date:todayStr()});
    saveDB();
    toast('✅ اتسجلت دفعة الأجر');
    renderWorkersPage();
  };

  /* ---------- سجل الدفعات وكشف الحساب ---------- */
  const money = n => Math.round(n).toLocaleString('ar-EG')+' ج.م';
  const qtyText = q => (Math.round(q*10)/10).toLocaleString('ar-EG');

  // ملخص الشغل بالنوع، وما لم ينتهِ منه، والطلبات اللي محتاجة تحديد أنواع
  function workBreakdown(w){
    if(w.payType==='monthly') return '';
    const byKey = {}, estimated = [];
    let unfinished = 0;
    workerPieceLines(w).forEach(x=>{
      if(x.o.status!=='جاهز للتسليم' && x.o.status!=='تم التسليم') unfinished += x.amount;
      if(x.estimated) estimated.push(x);
      x.parts.forEach(p=>{
        const k = p.type+'|'+p.rate;
        if(!byKey[k]) byKey[k] = {type:p.type, rate:p.rate, qty:0};
        byKey[k].qty += p.qty;
      });
    });
    const rows = Object.keys(byKey).map(k=>byKey[k]);
    if(!rows.length) return '';
    return '<details style="margin:6px 0;"><summary style="cursor:pointer;font-weight:700;">🧵 الشغل حسب النوع</summary>'
      + rows.map(r=>`<div class="row" style="padding:3px 0;"><span class="meta">${escapeHtml(r.type)}: ${qtyText(r.qty)} × ${money(r.rate)}</span><b>${money(r.qty*r.rate)}</b></div>`).join('')
      + '</details>'
      + (rows.some(r=>!r.rate) ? '<div class="meta" style="color:var(--danger);">⚠️ فيه نوع سعره صفر — ضيف سعره من «تعديل»</div>' : '')
      + (unfinished ? `<div class="meta">منها ${money(unfinished)} على شغل لسه ما خلصش</div>` : '')
      + estimated.slice(0,5).map(x=>{ const c = customerById(x.o.customerId); return `<button class="btn sm outline" style="margin-top:4px;" onclick="openWorkerTypes('${w.id}','${x.o.id}')">⚠️ حدد أنواع قطع ${escapeHtml(c?c.name:'طلب')} (الحساب تقديري)</button>`; }).join(' ');
  }

  window.openWorkerTypes = function(workerId, orderId){
    const w = db.workers.find(x=>x.id===workerId);
    const line = w && workerPieceLines(w).find(x=>x.o.id===orderId);
    if(!line) return;
    const types = typesOf(line.o);
    openModal(`<h3>🧵 ${escapeHtml(w.name)} اشتغل إيه؟</h3><div class="meta">المطلوب توزيع ${qtyText(line.qty)} قطعة على الأنواع.</div>`
      + Object.keys(types).map(t=>`<div class="field"><label>${escapeHtml(t)} (في الطلب ${qtyText(types[t])})</label><input class="wtq" data-type="${escapeHtml(t)}" type="number" min="0" max="${types[t]}" value="0"></div>`).join('')
      + `<button class="btn" onclick="saveWorkerTypes('${workerId}','${orderId}',${line.qty})">💾 حفظ</button>`);
  };
  window.saveWorkerTypes = function(workerId, orderId, qty){
    const o = db.orders.find(x=>x.id===orderId); if(!o) return;
    const types = typesOf(o), chosen = {};
    let sum = 0, bad = false;
    Array.prototype.forEach.call(document.querySelectorAll('.wtq'), el=>{
      const t = el.getAttribute('data-type'), v = Number(el.value)||0;
      if(v<0 || v>types[t] || Math.floor(v)!==v) bad = true;
      if(v>0) chosen[t] = v;
      sum += v;
    });
    if(bad || sum!==qty){ toast('المجموع لازم يكون '+qtyText(qty)+' قطعة، ومن غير ما يزيد عن عدد كل نوع'); return; }
    o.workerTypeQty = Object.assign({}, o.workerTypeQty, {[workerId]:chosen});
    o.updatedAt = Date.now(); saveDB(); closeModal(); renderWorkersPage(); toast('اتحفظ ✅');
  };

  function periodStart(period){
    const d = new Date();
    if(period==='week') return localYMD(new Date(d.getFullYear(), d.getMonth(), d.getDate()-6));
    if(period==='month') return localYMD(new Date(d.getFullYear(), d.getMonth(), 1));
    if(period==='prev') return localYMD(new Date(d.getFullYear(), d.getMonth()-1, 1));
    return '';
  }
  // آخر يوم في الفترة (للشهر السابق بس)
  function periodEnd(period){
    const d = new Date();
    return period==='prev' ? localYMD(new Date(d.getFullYear(), d.getMonth(), 0)) : '';
  }
  function statementText(w, period){
    const from = periodStart(period), to = periodEnd(period), inRange = d => (!from || (d||'')>=from) && (!to || (d||'')<=to);
    const due = calcWorkerDue(w);
    const paysPieces = w.payType==='piece' || w.payType==='both';
    const lines = workerPieceLines(w).filter(x=>inRange(x.o.dateReceived));
    const pays = db.workerPayments.filter(p=>p.workerId===w.id && inRange(p.date));
    const out = ['كشف حساب: '+w.name, {week:'آخر 7 أيام', month:'الشهر الحالي', prev:'الشهر السابق', all:'من البداية'}[period]];
    if(paysPieces){
      out.push('', 'الشغل (حسب تاريخ استلام الطلب):');
      lines.forEach(x=>{ const c = customerById(x.o.customerId); out.push(fmtDate(x.o.dateReceived)+' — '+(c?c.name:'عميل محذوف')+':'+(x.estimated?' (تقديري)':'')); x.parts.forEach(p=>out.push('   '+p.type+': '+qtyText(p.qty)+' × '+money(p.rate)+' = '+money(p.qty*p.rate))); });
      out.push('مجموع الشغل: '+money(lines.reduce((s,x)=>s+x.amount,0)));
    }
    if(w.payType!=='piece' && !needsSalaryStart(w)){
      const sal = salaryMonths(w).filter(x=>inRange(x.date));
      if(sal.length){ out.push('', 'المرتبات المستحقة:'); sal.forEach(x=>out.push(x.month+' — '+money(w.monthlySalary))); }
    }
    out.push('', 'الدفعات:');
    pays.forEach(p=>out.push(fmtDate(p.date)+' — '+money(p.amount)+(p.kind==='advance'?' (سلفة)':'')+(p.note?' — '+p.note:'')));
    const adj = (db.workerAdjustments||[]).filter(a=>a.workerId===w.id && inRange(a.date));
    if(adj.length){
      out.push('', 'المكافآت والخصومات:');
      adj.forEach(a=>out.push(fmtDate(a.date)+' — '+(a.kind==='deduct'?'خصم ':'مكافأة ')+money(a.amount)+(a.note?' — '+a.note:'')));
    }
    out.push('مجموع المدفوع: '+money(pays.reduce((s,p)=>s+Number(p.amount||0),0)), '', 'المتبقي الكلي حتى الآن: '+money(due.remaining));
    return out.join('\n');
  }
  window.openWorkerStatement = function(workerId, period){
    ensureWorkersDefaults();
    const w = db.workers.find(x=>x.id===workerId); if(!w) return;
    period = period || 'week';
    const tab = (k,t)=>`<button class="btn sm ${k===period?'':'outline'}" onclick="openWorkerStatement('${w.id}','${k}')">${t}</button>`;
    const pays = db.workerPayments.filter(p=>p.workerId===w.id).slice().sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    window.__statementText = statementText(w, period);
    openModal(`<h3>📄 كشف ${escapeHtml(w.name)}</h3>
      <div class="btn-row">${tab('week','أسبوع')}${tab('month','الشهر')}${tab('prev','الشهر السابق')}${tab('all','الكل')}</div>
      <div id="workerStatementText" style="white-space:pre-wrap;margin:10px 0;">${escapeHtml(window.__statementText)}</div>
      <button class="btn" onclick="window.open('https://wa.me/?text='+encodeURIComponent(window.__statementText))">📲 إرسال واتساب</button>
      <button class="btn secondary" onclick="printWorkerStatement('${w.id}')">🖨️ طباعة الكشف</button>
      <h3 style="margin-top:14px;">سجل الدفعات</h3>
      ${pays.map(p=>`<div class="row" style="margin-bottom:6px;"><span>${fmtDate(p.date)} — ${money(p.amount)}</span><button class="btn sm danger" onclick="deleteWorkerPayment('${p.id}','${period}')">حذف</button></div>`).join('') || '<div class="meta">لا توجد دفعات</div>'}`);
  };
  window.printWorkerStatement = function(workerId){
    const w = db.workers.find(x=>x.id===workerId); if(!w) return;
    openPrintWindow('<html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>كشف حساب</title></head>'
      + '<body style="font-family:sans-serif;padding:16px;"><div style="white-space:pre-wrap;line-height:1.8;">'
      + escapeHtml(window.__statementText) + '</div></body></html>', 'كشف_عامل_'+w.name);
  };
  window.deleteWorkerPayment = async function(paymentId, period){
    const p = db.workerPayments.find(x=>x.id===paymentId); if(!p) return;
    if(!await appConfirm('حذف دفعة '+money(p.amount)+' بتاريخ '+fmtDate(p.date)+'؟')) return;
    db.workerPayments = db.workerPayments.filter(x=>x.id!==paymentId);
    setUndo('حذف دفعة أجر', ()=>{
      if(!db.workerPayments.some(x=>x.id===p.id)) db.workerPayments.push(p);
      saveDB(); renderWorkersPage();
    });
    saveDB(); renderWorkersPage(); openWorkerStatement(p.workerId, period);
  };

  // ---------- الخصوصية: كل عامل مطوي، ومفيش أي مبلغ ظاهر غير لما تفتحه ---------- 
  let openWorkerId = null;
  function foldWorkerCards(box, sorted){
    Array.prototype.slice.call(box.children).forEach((card, i)=>{
      const w = sorted[i]; if(!w) return;
      const d = document.createElement('details');
      d.className = card.className; d.style.cssText = card.style.cssText;
      d.setAttribute('data-worker', w.id);
      const head = document.createElement('summary');
      head.style.cssText = 'cursor:pointer;font-weight:800;font-size:16px;padding:4px 0;';
      head.textContent = '👷 ' + w.name + (w.active===false ? ' (متوقف)' : '');
      d.appendChild(head);
      while(card.firstChild) d.appendChild(card.firstChild);
      const title = d.querySelector('.row h3'); if(title) title.remove();
      d.open = openWorkerId===w.id;
      d.addEventListener('toggle', ()=>{
        if(d.open){
          openWorkerId = w.id;
          // عامل واحد بس مفتوح في المرة
          box.querySelectorAll('details[data-worker]').forEach(x=>{ if(x!==d) x.open = false; });
        } else if(openWorkerId===w.id) openWorkerId = null;
      });
      card.replaceWith(d);
    });
  }
  function closeAllWorkers(){
    openWorkerId = null;
    document.querySelectorAll('#workersList details[data-worker]').forEach(x=>{ x.open = false; });
  }
  // تتقفل لما تسيب الصفحة أو التطبيق
  document.addEventListener('click', e=>{ if(e.target.closest && e.target.closest('.navbtn')) closeAllWorkers(); }, true);
  document.addEventListener('visibilitychange', ()=>{ if(document.hidden) closeAllWorkers(); });

  window.renderWorkersPage = function(){
    ensureWorkersDefaults();
    const box = document.getElementById('workersList');
    if(!box) return;
    if(!db.workers.length){
      box.innerHTML = '<div class="empty-msg">لا يوجد عمال مسجلين — ضيف أول عامل بالزرار +</div>';
      return;
    }
    const sorted = db.workers.slice().sort((a,b)=>(a.active===false?1:0)-(b.active===false?1:0));
    box.innerHTML = sorted.map(w=>{
      const d = calcWorkerDue(w);
      const payLabel = w.payType==='monthly'?'ثابت شهري':(w.payType==='piece'?'بالقطعة':'ثابت + قطعة');
      return `<div class="card" style="${w.active===false?'opacity:.6;':''}">
        <div class="row"><h3>👷 ${escapeHtml(w.name)}${w.active===false?' <span class="meta">(متوقف)</span>':''}</h3><b style="color:${d.remaining>0?'var(--danger)':'var(--primary)'};">${Math.round(d.remaining).toLocaleString('ar-EG')} ج.م</b></div>
        <div class="meta">💼 ${payLabel}${w.payType!=='monthly'?` — ${d.pieces} قطعة = ${Math.round(d.pieceDue).toLocaleString('ar-EG')} ج.م`:''}${w.payType!=='piece'?` ${w.payType==='both'?'+ ':''}الثابت الشهري ${Number(w.monthlySalary).toLocaleString('ar-EG')} ج.م${needsSalaryStart(w)?'':` × ${salaryMonths(w).length.toLocaleString('ar-EG')} شهر`}`:''}</div>
        ${w.payType!=='piece' && needsSalaryStart(w) ? '<div class="meta" style="color:var(--danger);">⚠️ المرتب محسوب مرة واحدة بس — حدد شهر البداية من «تعديل»</div>' : ''}
        <div class="meta">📊 إجمالي المستحق: ${Math.round(d.totalEarned).toLocaleString('ar-EG')} ج.م — المدفوع: ${Math.round(d.paid).toLocaleString('ar-EG')} ج.م</div>
        ${workBreakdown(w)}
        <div class="field-row2" style="margin-top:6px;">
          <div class="field"><label>تسجيل دفعة أجر (ج.م)</label><input id="wpAmount_${w.id}" type="number" min="0"></div>
        </div>
        <div class="btn-row">
          <button class="btn sm outline" onclick="recordWorkerPayment('${w.id}')">💵 تسجيل دفعة</button>
          <button class="btn sm secondary" onclick="openWorkerStatement('${w.id}')">📄 كشف الحساب</button>
          <button class="btn sm secondary" onclick="openWorkerModal('${w.id}')">✏️ تعديل</button>
          ${w.active===false
            ? `<button class="btn sm outline" onclick="reactivateWorker('${w.id}')">▶️ إعادة تفعيل</button>`
            : `<button class="btn sm danger" onclick="deactivateWorker('${w.id}')">⏸️ إيقاف</button>`}
        </div>
      </div>`;
    }).join('');
    foldWorkerCards(box, sorted);
  };

  /* ---------- حقن الصفحة + رابط القائمة الجانبية ---------- */
  function injectWorkersPage(){
    if(document.getElementById('page-workers')) return;
    const financePage = document.getElementById('page-finance');
    if(!financePage) return;
    const section = document.createElement('section');
    section.className = 'page';
    section.id = 'page-workers';
    section.innerHTML = `
      <div class="section-title">👷 عمال الورشة</div>
      <button class="btn outline" onclick="openWorkerModal()">➕ إضافة عامل</button>
      <div id="workersList" style="margin-top:8px;"></div>
    `;
    financePage.insertAdjacentElement('afterend', section);

    const sidenav = document.getElementById('sideNav');
    if(sidenav && !sidenav.querySelector('[data-page="workers"]')){
      const btn = document.createElement('button');
      btn.className = 'navbtn';
      btn.setAttribute('data-page','workers');
      btn.setAttribute('onclick',"showPage('workers');closeSideNav()");
      btn.innerHTML = '<span class="ic">👷</span>العمال';
      const financeBtn = sidenav.querySelector('[data-page="finance"]');
      if(financeBtn) financeBtn.insertAdjacentElement('afterend', btn);
      else sidenav.appendChild(btn);
    }

    if(typeof pageTitles==='object') pageTitles.workers = '👷 العمال';
    if(typeof fabPages==='object') fabPages.workers = false;
  }

  if(typeof renderAll === 'function'){
    const origRenderAll = renderAll;
    window.renderAll = function(){
      const r = origRenderAll.apply(this, arguments);
      // [أداء] نرسم الصفحة دي بس لما تكون هي الظاهرة (showPage بيضبط currentPage وبينادي renderAll). لو currentPage مش معرّف نرجع للسلوك القديم.
      if(document.getElementById('page-workers') && (typeof currentPage==='undefined' || currentPage==='workers')) renderWorkersPage();
      return r;
    };
  }

  document.addEventListener('DOMContentLoaded', function(){
    ensureWorkersDefaults();
    injectWorkersPage();
  });
})();
