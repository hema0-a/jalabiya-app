/* feature-old-debt.js — المديونية القديمة تظهر مع الطلب الجديد وفاتورته.
   كل طلب بيفضل بقيمته (مفيش ترحيل)، علشان المديونية ماتتحسبش مرتين ولا تظهر كإيراد جديد. */
(function(){
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };

  // طلبات سابقة خلصت (جاهزة أو اتسلمت) ولسه عليها فلوس، الأقدم الأول
  function oldOrders(customerId, current){
    return db.orders.filter(function(o){
      return o.customerId===customerId && (!current || (o.id!==current.id && (o.dateReceived||'')<=(current.dateReceived||'9999')))
        && (o.status==='تم التسليم' || o.status==='جاهز للتسليم') && orderRemaining(o)>0.5;
    }).sort(function(a,b){ return (a.dateReceived||'').localeCompare(b.dateReceived||''); });
  }
  function sum(list){ return list.reduce(function(s,o){ return s+orderRemaining(o); },0); }

  window.oldDebtOf = function(customerId, current){ return sum(oldOrders(customerId, current)); };
  window.oldDebtNote = function(o){
    var debt = window.oldDebtOf(o.customerId, o);
    return debt ? '\nمديونية سابقة: '+n(debt)+' ج.م\nالإجمالي المطلوب: '+n(debt+Math.max(0,orderRemaining(o)))+' ج.م' : '';
  };
  window.oldDebtRows = function(o){
    var debt = window.oldDebtOf(o.customerId, o);
    return debt ? '<tr><td class="lbl">مديونية سابقة</td><td class="val remaining-due">'+n(debt)+' ج.م</td></tr>'
      + '<tr class="total-row"><td class="lbl">الإجمالي المطلوب</td><td class="val">'+n(debt+Math.max(0,orderRemaining(o)))+' ج.م</td></tr>' : '';
  };

  // تحصيل من القديم: بيتوزع على الطلبات القديمة، الأقدم الأول
  window.collectOldDebt = async function(customerId, amount){
    var debt = window.oldDebtOf(customerId, editing());
    amount = Number(amount)||0;
    if(amount<=0 || amount>debt+0.5){ toast('اكتب مبلغ من ١ لحد '+n(debt)); return; }
    var c = customerById(customerId);
    if(!await appConfirm('تسجيل '+n(amount)+' ج.م من المديونية القديمة لـ '+(c?c.name:'العميل')+'؟', {okText:'سجّل', danger:false})) return;
    var left = amount, records = [], before = [];
    oldOrders(customerId, editing()).forEach(function(o){
      if(left<=0) return;
      var part = Math.min(left, orderRemaining(o));
      before.push({o:o, paid:o.paid});
      o.paid = (Number(o.paid)||0)+part; o.updatedAt = Date.now();
      var p = {id:uid(), orderId:o.id, amount:part, date:todayStr()};
      db.payments.push(p); records.push(p.id); left -= part;
    });
    logActivity('💵 تحصيل مديونية قديمة '+n(amount)+' ج.م من '+(c?c.name:''));
    setUndo('تحصيل المديونية', function(){
      before.forEach(function(x){ x.o.paid = x.paid; x.o.updatedAt = Date.now(); });
      db.payments = db.payments.filter(function(p){ return records.indexOf(p.id)<0; });
      saveDB(); renderAll();
    });
    saveDB(); renderAll(); toast('اتسجل ✅'); show();
  };

  function editing(){ return db.orders.find(function(o){ return o.id===currentEditingOrderId; }) || null; }

  // تنبيه داخل نموذج الطلب
  function show(){
    var select = document.getElementById('f_customer');
    if(!select) return;
    var box = document.getElementById('oldDebtBox');
    if(!box){
      box = document.createElement('div'); box.id = 'oldDebtBox';
      select.closest('.field').insertAdjacentElement('afterend', box);
    }
    var debt = select.value ? window.oldDebtOf(select.value, editing()) : 0;
    box.innerHTML = debt ? '<div class="alert-banner danger" style="display:block;margin-bottom:10px;">⚠️ عليه مديونية سابقة <b>'+n(debt)+' ج.م</b>. هتظهر في فاتورة الطلب ضمن المطلوب.'
      + '<div style="display:flex;gap:6px;margin-top:8px;"><input id="od_amount" type="number" min="1" inputmode="numeric" value="'+Math.round(debt)+'" style="flex:1;">'
      + '<button type="button" class="btn sm accent" id="od_pay">💵 دفع من القديم</button></div></div>' : '';
    if(debt) document.getElementById('od_pay').addEventListener('click', function(){
      window.collectOldDebt(select.value, document.getElementById('od_amount').value);
    });
  }

  // حد المديونية: فوقه لازم تأكيد قبل حفظ طلب جديد (صفر = من غير تأكيد)
  function limit(){ return db.debtLimit===undefined ? 500 : Math.max(0, Number(db.debtLimit)||0); }
  window.saveDebtLimit = function(v){
    db.debtLimit = Math.max(0, Number(v)||0); saveDB();
    toast(db.debtLimit ? 'اتحفظ الحد: '+n(db.debtLimit)+' ج.م' : 'اتلغى تأكيد المديونية');
  };

  function guardSave(){
    var orig = window.saveOrder;
    if(typeof orig!=='function') return;
    var asking = false;
    window.saveOrder = function(id){
      var self = this, args = arguments;
      var select = document.getElementById('f_customer');
      var debt = !id && select && select.value ? window.oldDebtOf(select.value) : 0;
      if(!limit() || debt<=limit()) return orig.apply(self, args);
      if(asking) return;
      asking = true;
      var c = customerById(select.value);
      return appConfirm((c?c.name:'العميل')+' عليه مديونية '+n(debt)+' ج.م، أكبر من الحد '+n(limit())+'. يفضّل تحصّل جزء منها أو تاخد عربون. تحفظ الطلب برضه؟',
          {okText:'أيوه، احفظ', danger:false})
        .then(function(ok){ asking = false; if(ok) return orig.apply(self, args); },
              function(err){ asking = false; throw err; });
    };
  }

  function limitField(){
    var debts = document.getElementById('debtsList');
    if(!debts || document.getElementById('debtLimitField')) return;
    debts.insertAdjacentHTML('afterend', '<div id="debtLimitField" class="field" style="margin-top:8px;"><label>حد المديونية: أطلب تأكيد قبل طلب جديد لو أكبر من (ج.م، صفر = إلغاء)</label>'
      + '<input type="number" min="0" inputmode="numeric" value="'+limit()+'" onchange="saveDebtLimit(this.value)"></div>');
    var field = document.getElementById('debtLimitField');
    var title = Array.prototype.find.call(document.querySelectorAll('#page-finance .section-title'), function(t){ return t.nextElementSibling===debts; });
    // يتطوي مع قسم المديونيات
    if(title) title.addEventListener('click', function(){ field.style.display = debts.classList.contains('fin-hide') ? 'none' : ''; });
  }

  function init(){
    guardSave();
    limitField();
    var orig = window.openOrderModal;
    if(typeof orig==='function') window.openOrderModal = function(){
      var r = orig.apply(this, arguments);
      show();
      var select = document.getElementById('f_customer');
      if(select) select.addEventListener('change', show);
      return r;
    };
    // في «طلب سريع»: سطر تنبيه تحت اسم العميل
    var quick = window.openQuickOrder;
    if(typeof quick==='function') document.addEventListener('change', function(e){
      if(!e.target || (e.target.id!=='q_name' && e.target.id!=='q_phone')) return;
      var name = document.getElementById('q_name').value.trim(), phone = document.getElementById('q_phone').value.trim();
      var c = db.customers.find(function(x){ return (phone && x.phone===phone) || (name && x.name===name); });
      var debt = c ? window.oldDebtOf(c.id) : 0;
      var known = document.getElementById('q_known');
      if(debt && known) known.textContent += ' ⚠️ عليه مديونية سابقة '+n(debt)+' ج.م';
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
