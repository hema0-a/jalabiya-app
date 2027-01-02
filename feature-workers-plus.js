/* feature-workers-plus.js — صفحة العمال: ملخص، شغل في إيده، إسناد، سلفة/مكافأة/خصم، تصفية، وسجل الحركات.
   كل ده جوه حساب العامل المطوي. */
(function(){
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };
  var money = function(v){ return n(v)+' ج.م'; };
  var KINDS = {pay:'💵 دفعة أجر', advance:'🪙 سلفة', bonus:'🎁 مكافأة', deduct:'➖ خصم'};
  var openParts = {}; // أنهي قسم داخلي مفتوح

  function worker(id){ return db.workers.find(function(w){ return w.id===id; }); }
  function custName(o){ var c = customerById(o.customerId); return c ? c.name : 'عميل محذوف'; }
  function qtyOf(o, wid){
    return window.orderWorkerShares ? window.orderWorkerShares(o).filter(function(x){ return x.workerId===wid; }).reduce(function(s,x){ return s+x.qty; },0) : 0;
  }
  function finished(o){ return o.status==='جاهز للتسليم' || o.status==='تم التسليم'; }
  function refresh(){ saveDB(); renderWorkersPage(); }

  window.saveWorkerMove = function(id){
    var w = worker(id); if(!w) return;
    var amount = Number(document.getElementById('wm_amount_'+id).value)||0;
    var kind = document.getElementById('wm_kind_'+id).value;
    var note = document.getElementById('wm_note_'+id).value.trim();
    if(amount<=0){ toast('أدخل مبلغ صحيح'); return; }
    var item = {id:uid(), workerId:id, amount:amount, date:todayStr(), kind:kind, note:note};
    if(kind==='bonus' || kind==='deduct'){
      if(!db.workerAdjustments) db.workerAdjustments = [];
      db.workerAdjustments.push(item);
    } else db.workerPayments.push(item);
    logActivity(KINDS[kind]+' '+money(amount)+' — '+w.name);
    refresh(); toast('اتسجل ✅');
  };

  window.settleWorker = async function(id){
    var w = worker(id); if(!w) return;
    var left = Math.round(calcWorkerDue(w).remaining*100)/100;
    if(left<=0){ toast('مفيش مستحق'); return; }
    var unfinished = db.orders.filter(function(o){ return !finished(o) && qtyOf(o,id)>0; }).length;
    if(!await appConfirm('تدفع لـ '+w.name+' '+money(left)+'؟'+(unfinished ? ' (المبلغ فيه شغل '+n(unfinished)+' طلب لسه ما خلصش)' : ''), {okText:'أيوه، ادفع', danger:false})) return;
    if(Math.round(calcWorkerDue(w).remaining*100)/100!==left){ toast('الحساب اتغيّر، راجعه تاني'); return; }
    db.workerPayments.push({id:uid(), workerId:id, amount:left, date:todayStr(), kind:'pay', note:'تصفية حساب'});
    logActivity('💰 تصفية حساب '+w.name+': '+money(left));
    refresh(); toast('الحساب اتصفّى ✅');
  };

  window.deleteWorkerMove = async function(listName, moveId){
    var list = db[listName] || [];
    var item = list.find(function(x){ return x.id===moveId; }); if(!item) return;
    if(!await appConfirm('تمسح الحركة دي ('+money(item.amount)+')؟', {okText:'امسح'})) return;
    db[listName] = (db[listName]||[]).filter(function(x){ return x.id!==moveId; });
    refresh();
    setUndo('مسح الحركة', function(){
      if((db[listName]||[]).some(function(x){ return x.id===item.id; })) return;
      item.updatedAt = Date.now(); // علشان المزامنة ما تمسحهاش تاني
      (db[listName] = db[listName] || []).push(item);
      saveDB(); refresh();
    });
    toast('اتمسحت — زر «تراجع» في الرئيسية');
  };

  window.openAssignWork = function(id){
    var w = worker(id); if(!w) return;
    var list = db.orders.filter(function(o){
      return !finished(o) && !o.hold && !o.assignedWorkerId && !(o.workerAssignments||[]).length;
    }).sort(function(a,b){ return (a.dateDelivery||'9999').localeCompare(b.dateDelivery||'9999'); });
    openModal('<h3>➕ أسند شغل لـ '+escapeHtml(w.name)+'</h3><div class="meta">طلبات مفتوحة لسه متسندتش، الأقرب تسليماً الأول.</div>'
      + (list.length ? list.slice(0,30).map(function(o){
          return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);">'
            + '<span><b>'+escapeHtml(custName(o))+'</b><br><span class="meta">'+escapeHtml(orderTypeLabel(o))+(o.dateDelivery?' · '+fmtDate(o.dateDelivery):'')+'</span></span>'
            + '<span style="white-space:nowrap;"><button class="btn sm accent" onclick="assignAll(\''+id+'\',\''+o.id+'\')">كله</button> <button class="btn sm outline" onclick="openWorkerSplitModal(\''+o.id+'\')">جزء</button></span></div>';
        }).join('') : '<p class="meta">كل الطلبات المفتوحة متسندة ✅</p>'));
  };
  window.assignAll = function(workerId, orderId){
    var o = db.orders.find(function(x){ return x.id===orderId; });
    if(!o || o.assignedWorkerId || (o.workerAssignments||[]).length){ toast('الطلب اتسند بالفعل'); return; }
    o.assignedWorkerId = workerId; o.updatedAt = Date.now(); saveDB();
    renderWorkersPage(); window.openAssignWork(workerId); toast('اتسند ✅');
  };

  function part(key, title, body){
    return '<details class="wp-part" data-part="'+key+'"'+(openParts[key]?' open':'')+' style="margin:6px 0;border-top:1px solid var(--border);">'
      + '<summary style="cursor:pointer;font-weight:700;padding:8px 0;">'+title+'</summary>'+body+'</details>';
  }

  function decorate(card){
    var id = card.getAttribute('data-worker'), w = worker(id);
    if(!w || card.querySelector('.wp-part')) return;
    var hand = db.orders.filter(function(o){ return !finished(o) && qtyOf(o,id)>0; })
      .sort(function(a,b){ return (a.dateDelivery||'9999').localeCompare(b.dateDelivery||'9999'); });
    var pieces = hand.reduce(function(s,o){ return s+qtyOf(o,id); },0);
    var handHtml = (hand.map(function(o){
        var late = o.dateDelivery && o.dateDelivery<todayStr();
        return '<div class="row" style="padding:4px 0;"><span class="meta">'+(late?'🔴 ':'')+escapeHtml(custName(o))+' · '+n(qtyOf(o,id))+' قطعة'+(o.cutAt?' ✂️':'')+'</span><span class="meta">'+(o.dateDelivery?fmtDate(o.dateDelivery):'')+'</span></div>';
      }).join('') || '<div class="meta">مفيش شغل مفتوح</div>')
      + '<button class="btn sm secondary" onclick="openAssignWork(\''+id+'\')">➕ أسند شغل</button>';

    var moves = (db.workerPayments||[]).filter(function(p){ return p.workerId===id; }).map(function(p){ return {p:p, list:'workerPayments'}; })
      .concat((db.workerAdjustments||[]).filter(function(p){ return p.workerId===id; }).map(function(p){ return {p:p, list:'workerAdjustments'}; }))
      .sort(function(a,b){ return (b.p.date||'').localeCompare(a.p.date||''); });
    var movesHtml = moves.slice(0,15).map(function(m){
      return '<div class="row" style="padding:4px 0;"><span class="meta">'+fmtDate(m.p.date)+' · '+(KINDS[m.p.kind]||KINDS.pay)+' · <b>'+money(m.p.amount)+'</b>'+(m.p.note?' · '+escapeHtml(m.p.note):'')+'</span>'
        + '<button class="btn sm outline" onclick="deleteWorkerMove(\''+m.list+'\',\''+m.p.id+'\')">🗑️</button></div>';
    }).join('') || '<div class="meta">لا توجد حركات</div>';

    var form = '<div class="field"><label>النوع</label><select id="wm_kind_'+id+'">'
      + Object.keys(KINDS).map(function(k){ return '<option value="'+k+'">'+KINDS[k]+'</option>'; }).join('')+'</select></div>'
      + '<div class="field"><label>المبلغ (ج.م)</label><input id="wm_amount_'+id+'" type="number" min="0" inputmode="decimal"></div>'
      + '<div class="field"><label>ملاحظة (اختياري)</label><input id="wm_note_'+id+'"></div>'
      + '<button class="btn sm accent" onclick="saveWorkerMove(\''+id+'\')">💾 سجّل</button>';

    var box = document.createElement('div');
    box.innerHTML = '<button class="btn" style="margin:6px 0;" onclick="settleWorker(\''+id+'\')">💰 صفّي الحساب</button>'
      + part('hand', '📋 الشغل اللي في إيده ('+n(pieces)+' قطعة)', handHtml)
      + part('move', '➕ دفعة / سلفة / مكافأة / خصم', form)
      + part('log', '🧾 آخر الحركات', movesHtml);
    // الخانة القديمة «تسجيل دفعة» بقت جوه قسم الحركات
    var old = card.querySelector('#wpAmount_'+id);
    if(old) old.closest('.field-row2').style.display = 'none';
    var oldBtn = card.querySelector('[onclick^="recordWorkerPayment"]');
    if(oldBtn) oldBtn.style.display = 'none';
    var rows = card.querySelector('.btn-row');
    card.insertBefore(box, rows);
    Array.prototype.forEach.call(box.querySelectorAll('.wp-part'), function(d){
      d.addEventListener('toggle', function(){ openParts[d.getAttribute('data-part')] = d.open; });
    });
  }

  // ملخص كل العمال (مطوي للخصوصية)
  function summary(){
    var list = document.getElementById('workersList'); if(!list) return;
    var box = document.getElementById('workersSummary');
    if(!box){ box = document.createElement('details'); box.id = 'workersSummary'; box.className = 'card'; box.style.marginTop = '8px'; list.parentElement.insertBefore(box, list); }
    var month = todayStr().slice(0,7);
    var due = (db.workers||[]).reduce(function(s,w){ return s+Math.max(0,calcWorkerDue(w).remaining); },0);
    var paid = (db.workerPayments||[]).filter(function(p){ return (p.date||'').slice(0,7)===month; }).reduce(function(s,p){ return s+Number(p.amount||0); },0);
    var free = db.orders.filter(function(o){ return !finished(o) && !o.hold && !o.assignedWorkerId && !(o.workerAssignments||[]).length; }).length;
    box.innerHTML = '<summary style="cursor:pointer;font-weight:700;">📊 ملخص العمال</summary>'
      + '<div class="row" style="margin-top:8px;"><span>المستحق للعمال</span><b>'+money(due)+'</b></div>'
      + '<div class="row"><span>المدفوع الشهر ده</span><b>'+money(paid)+'</b></div>'
      + '<div class="row"><span>طلبات مفتوحة من غير عامل</span><b>'+n(free)+'</b></div>';
  }

  function apply(){
    if(!document.getElementById('workersList') || !(db.workers||[]).length) return;
    summary();
    Array.prototype.forEach.call(document.querySelectorAll('#workersList details[data-worker]'), decorate);
  }

  function init(){
    var list = document.getElementById('workersList');
    if(!list) return;
    new MutationObserver(apply).observe(list, {childList:true});
    // تتحدث لو التوزيع اتغير وإحنا في صفحة العمال
    var orig = window.renderOrders;
    if(typeof orig==='function') window.renderOrders = function(){
      var r = orig.apply(this, arguments);
      var page = document.getElementById('page-workers');
      if(page && page.classList.contains('active')) renderWorkersPage();
      return r;
    };
    apply();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
