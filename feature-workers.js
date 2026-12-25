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
  function workerPieceLines(w){
    return (db.orders||[]).map(o=>{
      let qty = 0;
      if(typeof window.orderWorkerShares === 'function'){
        qty = window.orderWorkerShares(o).filter(x=>x.workerId===w.id).reduce((a,x)=>a+x.qty,0);
      } else if(o.assignedWorkerId===w.id){
        qty = Array.isArray(o.items) ? o.items.reduce((a,it)=>a+(Number(it.qty)||1),0) : 1;
      }
      const fixed = o.workerRates && o.workerRates[w.id];
      return {o, qty, rate: Number(fixed!==undefined ? fixed : w.pieceRate)||0};
    }).filter(x=>x.qty>0);
  }

  function workerPaidTotal(workerId){
    return (db.workerPayments||[]).filter(p=>p.workerId===workerId).reduce((s,p)=>s+Number(p.amount||0),0);
  }

  function calcWorkerDue(w){
    ensureWorkersDefaults();
    const lines = workerPieceLines(w);
    const pieces = lines.reduce((s,x)=>s+x.qty,0);
    const pieceDue = w.payType==='piece' || w.payType==='both' ? lines.reduce((s,x)=>s+x.qty*x.rate,0) : 0;
    const monthlyDue = w.payType==='monthly' || w.payType==='both' ? (Number(w.monthlySalary)||0) : 0;
    const totalEarned = pieceDue + monthlyDue;
    const paid = workerPaidTotal(w.id);
    return {pieces, pieceDue, monthlyDue, totalEarned, paid, remaining: totalEarned-paid};
  }

  /* ---------- 2) ربط الطلبات بالعمال ---------- */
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
      <button class="btn" onclick="saveWorker(${w?`'${w.id}'`:'null'})">💾 حفظ</button>
    `;
    openModal(html);
    onWorkerPayTypeChange();
  };

  window.onWorkerPayTypeChange = function(){
    const type = document.getElementById('f_workerPayType').value;
    document.getElementById('workerMonthlyField').style.display = (type==='monthly'||type==='both') ? 'block':'none';
    document.getElementById('workerPieceField').style.display = (type==='piece'||type==='both') ? 'block':'none';
  };

  window.saveWorker = async function(id){
    ensureWorkersDefaults();
    const name = document.getElementById('f_workerName').value.trim();
    if(!name){ toast('أدخل اسم العامل'); return; }
    const payType = document.getElementById('f_workerPayType').value;
    const monthlySalary = Number(document.getElementById('f_workerMonthly').value)||0;
    const pieceRate = Number(document.getElementById('f_workerPiece').value)||0;
    if(id){
      const w = db.workers.find(x=>x.id===id);
      const paysPieces = t => t==='piece' || t==='both';
      const oldRate = paysPieces(w.payType) ? Number(w.pieceRate)||0 : 0;
      const newRate = paysPieces(payType) ? pieceRate : 0;
      const lines = workerPieceLines(w);
      if(oldRate!==newRate && lines.length){
        const keep = await appConfirm('سعر القطعة اتغيّر. الشغل المسند قبل كده يتحسب بأنهي سعر؟', {okText:'بالسعر القديم', cancelText:'بالجديد (تصحيح)'});
        lines.forEach(({o})=>{
          const rates = Object.assign({}, o.workerRates);
          if(!keep) delete rates[w.id];
          else if(rates[w.id]===undefined) rates[w.id] = oldRate;
          o.workerRates = rates; o.updatedAt = Date.now();
        });
      }
      Object.assign(w, {name, payType, monthlySalary, pieceRate});
    } else {
      db.workers.push({id:uid(), name, payType, monthlySalary, pieceRate, active:true});
    }
    saveDB();
    closeModal();
    toast('✅ اتحفظ العامل');
    renderWorkersPage();
  };

  window.deactivateWorker = async function(id){
    if(!await appConfirm('إيقاف هذا العامل؟ (مش هيتحذف، بس هيتشال من قايمة الإسناد للطلبات الجديدة)')) return;
    const w = db.workers.find(x=>x.id===id);
    if(w) w.active = false;
    saveDB();
    toast('تم الإيقاف');
    renderWorkersPage();
  };

  window.reactivateWorker = function(id){
    const w = db.workers.find(x=>x.id===id);
    if(w) w.active = true;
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
  function periodStart(period){
    const d = new Date();
    if(period==='week') return localYMD(new Date(d.getFullYear(), d.getMonth(), d.getDate()-6));
    if(period==='month') return localYMD(new Date(d.getFullYear(), d.getMonth(), 1));
    return '';
  }
  function statementText(w, period){
    const from = periodStart(period), inRange = d => !from || (d||'')>=from;
    const due = calcWorkerDue(w);
    const paysPieces = w.payType==='piece' || w.payType==='both';
    const lines = workerPieceLines(w).filter(x=>inRange(x.o.dateReceived));
    const pays = db.workerPayments.filter(p=>p.workerId===w.id && inRange(p.date));
    const out = ['كشف حساب: '+w.name, {week:'آخر 7 أيام', month:'الشهر الحالي', all:'من البداية'}[period]];
    if(paysPieces){
      out.push('', 'الشغل (حسب تاريخ استلام الطلب):');
      lines.forEach(x=>{ const c = customerById(x.o.customerId); out.push(fmtDate(x.o.dateReceived)+' — '+(c?c.name:'عميل محذوف')+': '+x.qty+' × '+money(x.rate)+' = '+money(x.qty*x.rate)); });
      out.push('مجموع الشغل: '+money(lines.reduce((s,x)=>s+x.qty*x.rate,0)));
    }
    out.push('', 'الدفعات:');
    pays.forEach(p=>out.push(fmtDate(p.date)+' — '+money(p.amount)));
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
      <div class="btn-row">${tab('week','أسبوع')}${tab('month','الشهر')}${tab('all','الكل')}</div>
      <div id="workerStatementText" style="white-space:pre-wrap;margin:10px 0;">${escapeHtml(window.__statementText)}</div>
      <button class="btn" onclick="window.open('https://wa.me/?text='+encodeURIComponent(window.__statementText))">📲 إرسال واتساب</button>
      <h3 style="margin-top:14px;">سجل الدفعات</h3>
      ${pays.map(p=>`<div class="row" style="margin-bottom:6px;"><span>${fmtDate(p.date)} — ${money(p.amount)}</span><button class="btn sm danger" onclick="deleteWorkerPayment('${p.id}','${period}')">حذف</button></div>`).join('') || '<div class="meta">لا توجد دفعات</div>'}`);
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
        <div class="meta">💼 ${payLabel}${w.payType!=='monthly'?` — سعر القطعة ${Number(w.pieceRate).toLocaleString('ar-EG')} ج.م × ${d.pieces} قطعة = ${Math.round(d.pieceDue).toLocaleString('ar-EG')} ج.م`:''}${w.payType!=='piece'?` ${w.payType==='both'?'+ ':''}الثابت الشهري ${Number(w.monthlySalary).toLocaleString('ar-EG')} ج.م`:''}</div>
        <div class="meta">📊 إجمالي المستحق: ${Math.round(d.totalEarned).toLocaleString('ar-EG')} ج.م — المدفوع: ${Math.round(d.paid).toLocaleString('ar-EG')} ج.م</div>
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
