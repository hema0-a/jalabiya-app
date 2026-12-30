/* ============================================================
   feature-investment-plan.js  (نسخة v2)
   نفس الصفحة الأساسية + 5 تطويرات:
   1) 🧮 اقتراح تلقائي لمبلغ الفائض (دخل الشهر − الالتزامات −
      مصروف البيت) بدل ما تكتبه يدوي كل مرة.
   2) ➖ سحب من جيب: تسجيل تنفيذ فعلي (فتحت شهادة، اشتريت ذهب...)
      بتاريخ وسبب، بدل رصيد نظري بس متراكم.
   3) 📈 سجل نمو شهري لكل جيب + Sparkline بسيط جنب كل جيب.
   4) 🔗 ربط أي جيب بالمخزون: أي سحب منه يترحّل تلقائي لرصيد
      المخزون (feature-inventory.js) بدل ما تدخله مرتين.
   5) ⏰ تنبيه لو فائض الشهر اللي فات ما اتوزّعش (أو اتوزّع جزء
      بسيط منه) — بيظهر في أعلى صفحة الاستثمار.
   + لون ثابت مميز لكل جيب يفضل معاه في كل مكان.
   ============================================================ */
(function(){

  const BUCKET_COLORS = ['#B8863B','#1F6D57','#5A7EBB','#B65A6C','#8A6FBF','#4C9A8E','#C48A3A'];

  function ensureInvestmentDefaults(){
    if(!Array.isArray(db.investmentBuckets)) db.investmentBuckets = [];
    if(!Array.isArray(db.investmentLog)) db.investmentLog = [];
    if(!Array.isArray(db.investmentWithdrawals)) db.investmentWithdrawals = [];
    db.investmentBuckets.forEach((b,idx)=>{
      if(!b.color) b.color = BUCKET_COLORS[idx % BUCKET_COLORS.length];
      if(!Array.isArray(b.history)) b.history = [];
      if(typeof b.linkInventory !== 'boolean') b.linkInventory = false;
    });
  }

  function totalPct(){ return (db.investmentBuckets||[]).reduce((s,b)=>s+(Number(b.targetPct)||0),0); }

  function upsertBucketHistory(b){
    const ym = currentYM();
    const entry = b.history.find(h=>h.ym===ym);
    if(entry) entry.balance = b.balance;
    else b.history.push({ym, balance:b.balance});
    if(b.history.length>24) b.history = b.history.slice(-24);
  }

  /* ---------- 1) اقتراح الفائض تلقائي ---------- */
  function houseExpensesTotalForYM(ym){
    return (db.houseExpenses||[]).filter(e=>e.date.slice(0,7)===ym).reduce((s,e)=>s+Number(e.amount||0),0);
  }
  function monthRevenueLocal(ym){
    return (db.payments||[]).filter(p=>p.date && p.date.slice(0,7)===ym).reduce((s,p)=>s+(Number(p.amount)||0),0);
  }
  function requiredMonthlyLocal(){
    try{ const prog = monthlyCommitmentProgress(); return prog ? prog.requiredMonthly : 0; }catch(e){ return 0; }
  }
  // الفائض = اللي اتقبض فعلاً − كل اللي خرج في نفس الشهر
  function surplusParts(ym){
    const sumOf = list => (list||[]).filter(e=>String(e.date||'').slice(0,7)===ym).reduce((t,e)=>t+Number(e.amount||0),0);
    const income = monthRevenueLocal(ym);
    // «المطلوب شهرياً» فيه متوسط مصروف البيت، فنشيله منه علشان البيت ما يتخصمش مرتين،
    // ونخصم الأكبر من: المصروف الفعلي للشهر أو متوسط آخر ٣٠ يوم (أول الشهر الفعلي بيكون قليل)
    let houseAvg = 0;
    try{ houseAvg = calcRequiredDailyCapacity().housePerDay*30 || 0; }catch(e){}
    const required = Math.max(0, requiredMonthlyLocal() - houseAvg);
    const house = Math.max(houseExpensesTotalForYM(ym), houseAvg);
    const shop = sumOf(db.expenses);
    const wages = sumOf(db.workerPayments);
    return {income, required, house, shop, wages, net: income-required-house-shop-wages};
  }
  function suggestedSurplusFor(ym){ return Math.max(0, surplusParts(ym).net); }
  function distributedIn(ym){
    return (db.investmentLog||[]).filter(l=>String(l.date||'').slice(0,7)===ym).reduce((t,l)=>t+Number(l.amount||0),0);
  }
  function surplusBreakdown(){
    const ym = currentYM(), p = surplusParts(ym), done = distributedIn(ym);
    const money = v => Math.round(v).toLocaleString('ar-EG')+' ج.م';
    const row = (label, v) => `<div class="row" style="padding:3px 0;"><span class="meta">${label}</span><b>${money(v)}</b></div>`;
    return `<details class="card" style="margin-bottom:8px;"><summary style="cursor:pointer;font-weight:700;">🧮 فائض الشهر ده: ${money(Math.max(0,p.net-done))}</summary>
      ${row('اتقبض', p.income)}${row('− مصروفات الورشة', p.shop)}${row('− أجور العمال المدفوعة', p.wages)}${row('− الالتزامات الشهرية', p.required)}${row('− مصروف البيت (الفعلي أو المتوسط، الأكبر)', p.house)}${done?row('− اتوزّع قبل كده', done):''}
      ${p.net<0?'<div class="meta" style="color:var(--danger);">⚠️ اللي خرج الشهر ده أكبر من اللي دخل</div>':''}
      <div class="meta">لو بتسجل أجر العامل كمصروف ورشة كمان، هيتخصم مرتين.</div></details>`;
  }

  window.applySuggestedSurplus = function(){
    const ym = currentYM();
    const rest = Math.floor(Math.max(0, surplusParts(ym).net - distributedIn(ym)));
    const el = document.getElementById('investmentSurplusAmount');
    if(el) el.value = rest || '';
    toast(rest ? 'ده الفائض اللي لسه ما اتوزّعش الشهر ده' : 'مفيش فائض متاح للتوزيع الشهر ده');
  };

  /* ---------- إدارة الجيوب ---------- */
  window.openInvestmentBucketModal = function(id){
    ensureInvestmentDefaults();
    const b = id ? db.investmentBuckets.find(x=>x.id===id) : null;
    const html = `
      <h3>${b?'✏️ تعديل جيب':'➕ إضافة جيب استثمار جديد'}</h3>
      <div class="field"><label>اسم الجيب</label><input id="f_bucketName" type="text" placeholder="مثال: إعادة استثمار في الورشة" value="${b?escapeHtml(b.name):''}"></div>
      <div class="field"><label>نسبة الفائض المخصصة له (%)</label><input id="f_bucketPct" type="number" min="1" max="100" value="${b?b.targetPct:''}"></div>
      <div class="field"><label>هدف مبلغ (اختياري)</label><input id="f_bucketTarget" type="number" min="0" placeholder="مثال: 20000" value="${b&&b.targetAmount?b.targetAmount:''}"></div>
      <div class="field"><label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input type="checkbox" id="f_bucketLinkInv" style="width:18px;height:18px;" ${b&&b.linkInventory?'checked':''}> 🔗 اربط الجيب ده بالمخزون (أي سحب منه يترحّل تلقائي لرصيد المخزون)
      </label></div>
      <button class="btn" onclick="saveInvestmentBucket(${b?`'${b.id}'`:'null'})">💾 حفظ</button>
    `;
    openModal(html);
  };

  window.saveInvestmentBucket = function(id){
    ensureInvestmentDefaults();
    const name = document.getElementById('f_bucketName').value.trim();
    const pct = Number(document.getElementById('f_bucketPct').value)||0;
    const targetAmount = Number(document.getElementById('f_bucketTarget').value)||0;
    const linkInventory = document.getElementById('f_bucketLinkInv').checked;
    if(!name){ toast('أدخل اسم الجيب'); return; }
    if(pct<=0 || pct>100){ toast('أدخل نسبة صحيحة بين 1 و100'); return; }
    const otherTotal = totalPct() - (id ? (db.investmentBuckets.find(x=>x.id===id)?.targetPct||0) : 0);
    if(otherTotal + pct > 100){ toast(`مجموع النسب هيبقى أكتر من 100% (باقي متاح: ${100-otherTotal}%)`); return; }
    if(id){
      const b = db.investmentBuckets.find(x=>x.id===id);
      Object.assign(b, {name, targetPct:pct, targetAmount, linkInventory});
    } else {
      db.investmentBuckets.push({id:uid(), name, targetPct:pct, targetAmount, balance:0, linkInventory, color: BUCKET_COLORS[db.investmentBuckets.length % BUCKET_COLORS.length], history:[]});
    }
    saveDB();
    closeModal();
    toast('✅ اتحفظ الجيب');
    renderInvestmentPage();
  };

  window.deleteInvestmentBucket = async function(id){
    if(!await appConfirm('حذف الجيب ده؟ الرصيد المتجمع فيه هيتحذف من السجل (مش بيرجع فلوس حقيقية، ده بس تنظيم داخلي)')) return;
    db.investmentBuckets = db.investmentBuckets.filter(x=>x.id!==id);
    saveDB();
    renderInvestmentPage();
  };

  /* ---------- توزيع فائض جديد ---------- */
  window.distributeInvestmentSurplus = async function(){
    ensureInvestmentDefaults();
    const amountEl = document.getElementById('investmentSurplusAmount');
    const amount = Number(amountEl && amountEl.value)||0;
    if(amount<=0){ toast('أدخل مبلغ صحيح'); return; }
    if(!db.investmentBuckets.length){ toast('أضف جيب استثمار واحد على الأقل الأول'); return; }
    const tPct = totalPct();
    if(tPct<=0){ toast('حدد نسب الجيوب الأول'); return; }
    const available = Math.max(0, surplusParts(currentYM()).net - distributedIn(currentYM()));
    if(amount>available+0.5 && !await appConfirm('المبلغ ('+Math.round(amount).toLocaleString('ar-EG')+' ج.م) أكبر من فائض الشهر المتاح ('+Math.round(available).toLocaleString('ar-EG')+' ج.م). توزّعه برضه؟', {okText:'أيوه، وزّع', danger:false})) return;
    const before = db.investmentBuckets.map(b=>({id:b.id, balance:b.balance, history:JSON.parse(JSON.stringify(b.history||[]))}));
    const entry = {id:uid(), amount, date:todayStr()};
    db.investmentBuckets.forEach(b=>{
      const share = amount * (Number(b.targetPct)||0) / tPct;
      b.balance = (Number(b.balance)||0) + share;
      upsertBucketHistory(b);
    });
    db.investmentLog.unshift(entry);
    setUndo('توزيع الفائض', ()=>{
      before.forEach(x=>{ const b = db.investmentBuckets.find(y=>y.id===x.id); if(b){ b.balance = x.balance; b.history = x.history; } });
      db.investmentLog = db.investmentLog.filter(l=>l.id!==entry.id);
      saveDB(); renderInvestmentPage();
    });
    if(db.investmentLog.length>50) db.investmentLog = db.investmentLog.slice(0,50);
    saveDB();
    if(amountEl) amountEl.value='';
    toast('✅ اتوزّع الفائض على الجيوب');
    renderInvestmentPage();
  };

  /* ---------- 2) سحب من جيب ---------- */
  window.openWithdrawModal = function(bucketId){
    const b = db.investmentBuckets.find(x=>x.id===bucketId);
    if(!b) return;
    const html = `
      <h3>➖ سحب من "${escapeHtml(b.name)}"</h3>
      <div class="meta">الرصيد الحالي: ${Math.round(b.balance).toLocaleString('ar-EG')} ج.م</div>
      <div class="field"><label>المبلغ</label><input id="f_withdrawAmount" type="number" min="0" max="${Math.round(b.balance)}"></div>
      <div class="field"><label>السبب (مثال: فتحت شهادة ادخار، اشتريت ذهب...)</label><input id="f_withdrawNote" type="text"></div>
      ${b.linkInventory ? `<div class="meta">🔗 هذا الجيب مربوط بالمخزون — المبلغ هيترحّل تلقائي لرصيد المخزون</div>` : ''}
      <button class="btn" onclick="confirmWithdraw('${b.id}')">✅ تأكيد السحب</button>
    `;
    openModal(html);
  };

  window.confirmWithdraw = function(bucketId){
    const b = db.investmentBuckets.find(x=>x.id===bucketId);
    if(!b) return;
    const amount = Number(document.getElementById('f_withdrawAmount').value)||0;
    const note = document.getElementById('f_withdrawNote').value.trim();
    if(amount<=0 || amount>b.balance){ toast('أدخل مبلغ صحيح لا يتعدى الرصيد'); return; }
    b.balance -= amount;
    upsertBucketHistory(b);
    const wd = {id:uid(), bucketId, amount, note, date:todayStr()}, invId = b.linkInventory ? uid() : null;
    db.investmentWithdrawals.unshift(wd);
    if(db.investmentWithdrawals.length>80) db.investmentWithdrawals = db.investmentWithdrawals.slice(0,80);
    if(b.linkInventory){
      if(typeof db.inventoryValue !== 'number') db.inventoryValue = 0;
      if(!Array.isArray(db.inventoryLog)) db.inventoryLog = [];
      db.inventoryValue += amount;
      db.inventoryLog.unshift({id:invId, type:'in', amount, note:`ترحيل من جيب استثمار: ${b.name}`, date:todayStr(), ts:Date.now()});
    }
    setUndo('سحب من جيب', ()=>{
      const x = db.investmentBuckets.find(y=>y.id===bucketId);
      if(!x || !db.investmentWithdrawals.some(y=>y.id===wd.id)) return;
      x.balance = (Number(x.balance)||0) + amount;
      upsertBucketHistory(x);
      db.investmentWithdrawals = db.investmentWithdrawals.filter(y=>y.id!==wd.id);
      if(invId){
        db.inventoryValue -= amount;
        db.inventoryLog = db.inventoryLog.filter(y=>y.id!==invId);
      }
      saveDB(); renderInvestmentPage();
      if(typeof renderInventoryCard==='function') renderInventoryCard();
    });
    saveDB();
    closeModal();
    toast('✅ اتسجل السحب');
    renderInvestmentPage();
    if(typeof renderInventoryCard==='function') renderInventoryCard();
  };

  /* ---------- سجل السحب ---------- */
  function withdrawalsHtml(bucketId){
    const list = (db.investmentWithdrawals||[]).filter(x=>x.bucketId===bucketId);
    if(!list.length) return '';
    const money = v => Math.round(v).toLocaleString('ar-EG')+' ج.م';
    return `<details style="margin-top:6px;"><summary style="cursor:pointer;font-weight:700;">📜 سجل السحب (${list.length.toLocaleString('ar-EG')})</summary>`
      + list.slice(0,10).map(x=>`<div class="row" style="padding:3px 0;"><span class="meta">${fmtDate(x.date)}${x.note?' — '+escapeHtml(x.note):''}</span><b>${money(x.amount)}</b></div>`).join('')
      + (list.length>10?'<div class="meta">يظهر آخر 10 عمليات</div>':'')
      + '</details>';
  }

  /* ---------- 3) Sparkline بسيط ---------- */
  function sparklineSvg(history, color){
    if(!history || history.length<2) return '';
    const vals = history.map(h=>h.balance);
    const min = Math.min(...vals), max = Math.max(...vals);
    const range = (max-min) || 1;
    const w = 120, h = 30, step = w/(vals.length-1);
    const points = vals.map((v,i)=> `${(i*step).toFixed(1)},${(h - ((v-min)/range)*h).toFixed(1)}`).join(' ');
    return `<svg width="${w}" height="${h}" style="display:block;margin-top:4px;"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2"/></svg>`;
  }

  /* ---------- 5) تنبيه فائض غير موزّع ---------- */
  function unallocatedLastMonthBanner(){
    const lastYM = addMonthsYM(currentYM(), -1);
    const suggested = suggestedSurplusFor(lastYM);
    if(suggested<=0) return '';
    const distributed = (db.investmentLog||[]).filter(l=>l.date.slice(0,7)===lastYM).reduce((s,l)=>s+Number(l.amount||0),0);
    if(distributed >= suggested*0.8) return '';
    const remaining = Math.round(suggested - distributed);
    return `
      <div class="alert-banner warn" style="margin-bottom:8px;">
        <span class="ic">⏰</span>
        <div>عندك حوالي <b>${remaining.toLocaleString('ar-EG')} ج.م</b> فائض من الشهر اللي فات لسه ما اتوزّعش على الجيوب. حب توزّعه دلوقتي؟</div>
      </div>
    `;
  }

  /* ---------- العرض ---------- */
  window.renderInvestmentPage = function(){
    ensureInvestmentDefaults();
    const box = document.getElementById('investmentBucketsList');
    if(!box) return;
    const tPct = totalPct();
    box.innerHTML = unallocatedLastMonthBanner() + surplusBreakdown() + `
      <div class="card">
        <div class="field"><label>💵 فائض جديد لتوزيعه (ج.م)</label><input id="investmentSurplusAmount" type="number" min="0"></div>
        <div class="btn-row">
          <button class="btn sm outline" onclick="distributeInvestmentSurplus()">➗ وزّع على الجيوب</button>
          <button class="btn sm secondary" onclick="applySuggestedSurplus()">🧮 اقترح المبلغ تلقائي</button>
        </div>
        <div class="meta" style="margin-top:6px;">مجموع النسب الحالي: <b style="color:${tPct>100?'var(--danger)':'var(--text)'};">${tPct}%</b>${tPct!==100&&tPct>0?' — المبلغ كله بيتوزّع على الجيوب بنفس نسبتها لبعض':''}</div>
      </div>
    ` + (db.investmentBuckets.length ? db.investmentBuckets.map(b=>{
      const progress = b.targetAmount>0 ? Math.min(100, Math.round((b.balance/b.targetAmount)*100)) : null;
      return `
        <div class="card" style="margin-top:8px;border-inline-start:4px solid ${b.color};">
          <div class="row"><h3>🌱 ${escapeHtml(b.name)}</h3><b>${Math.round(b.balance).toLocaleString('ar-EG')} ج.م</b></div>
          <div class="meta">${b.targetPct}% من كل فائض يُوزّع${b.targetAmount>0?` — الهدف ${Math.round(b.targetAmount).toLocaleString('ar-EG')} ج.م`:''}${b.linkInventory?' — 🔗 مربوط بالمخزون':''}</div>
          ${progress!=null ? `
            <div style="position:relative;height:8px;border-radius:99px;background:var(--card-alt);overflow:hidden;margin-top:6px;">
              <div style="position:absolute;inset-inline-start:0;top:0;bottom:0;width:${progress}%;background:${b.color};border-radius:99px;"></div>
            </div>` : ''}
          ${b.targetAmount>0 ? `<div class="meta">${b.balance>=b.targetAmount?'🎯 وصلت للهدف':`باقي للهدف: ${Math.round(b.targetAmount-b.balance).toLocaleString('ar-EG')} ج.م`}</div>` : ''}
          ${sparklineSvg(b.history, b.color)}
          ${withdrawalsHtml(b.id)}
          <div class="btn-row" style="margin-top:6px;">
            <button class="btn sm outline" onclick="openWithdrawModal('${b.id}')">➖ سحب</button>
            <button class="btn sm secondary" onclick="openInvestmentBucketModal('${b.id}')">✏️ تعديل</button>
            <button class="btn sm danger" onclick="deleteInvestmentBucket('${b.id}')">🗑️ حذف</button>
          </div>
        </div>
      `;
    }).join('') : `<div class="empty-msg">لسه معندكش جيوب استثمار — ضيف أول واحد بالزرار +</div>`);
  };

  /* ---------- حقن الصفحة + رابط القائمة الجانبية ---------- */
  function injectInvestmentPage(){
    if(document.getElementById('page-investment')) return;
    const afterPage = document.getElementById('page-workers') || document.getElementById('page-finance');
    if(!afterPage) return;
    const section = document.createElement('section');
    section.className = 'page';
    section.id = 'page-investment';
    section.innerHTML = `
      <div class="section-title">🌱 تخطيط الاستثمار</div>
      <div class="alert-banner" style="margin-bottom:8px;">
        <span class="ic">ℹ️</span>
        <div>أداة تنظيم داخلي بس — بتوزّع الأرقام اللي إنت بتدخلها حسب نسب إنت حددتها، ومش بتحرّك فلوس حقيقية ولا بتدي نصيحة استثمار. القرار وتنفيذه (فتح شهادة، شراء ذهب...) برّه التطبيق تمامًا.</div>
      </div>
      <button class="btn outline" onclick="openInvestmentBucketModal()">➕ إضافة جيب استثمار</button>
      <div id="investmentBucketsList" style="margin-top:8px;"></div>
    `;
    afterPage.insertAdjacentElement('afterend', section);

    const sidenav = document.getElementById('sideNav');
    if(sidenav && !sidenav.querySelector('[data-page="investment"]')){
      const btn = document.createElement('button');
      btn.className = 'navbtn';
      btn.setAttribute('data-page','investment');
      btn.setAttribute('onclick',"showPage('investment');closeSideNav()");
      btn.innerHTML = '<span class="ic">🌱</span>الاستثمار';
      const workersBtn = sidenav.querySelector('[data-page="workers"]');
      if(workersBtn) workersBtn.insertAdjacentElement('afterend', btn);
      else sidenav.appendChild(btn);
    }

    if(typeof pageTitles==='object') pageTitles.investment = '🌱 الاستثمار';
    if(typeof fabPages==='object') fabPages.investment = false;
  }

  if(typeof renderAll === 'function'){
    const origRenderAll = renderAll;
    window.renderAll = function(){
      const r = origRenderAll.apply(this, arguments);
      // [أداء] نرسم الصفحة دي بس لما تكون هي الظاهرة (showPage بيضبط currentPage وبينادي renderAll). لو currentPage مش معرّف نرجع للسلوك القديم.
      if(document.getElementById('page-investment') && (typeof currentPage==='undefined' || currentPage==='investment')) renderInvestmentPage();
      return r;
    };
  }

  document.addEventListener('DOMContentLoaded', function(){
    ensureInvestmentDefaults();
    injectInvestmentPage();
  });
})();
