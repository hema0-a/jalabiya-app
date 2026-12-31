/* feature-pay-receipt.js — بعد أي دفعة جديدة: شريط «أرسل للعميل» برسالة واتساب جاهزة (ما بتتبعتش إلا بضغطتك).
   لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__payReceiptLoaded) return;
  window.__payReceiptLoaded = true;

  var known = null;
  function money(n){ return Math.round(n).toLocaleString('ar-EG')+' ج.م'; }
  function snapshot(){ known = {}; (db.payments||[]).forEach(function(p){ known[p.id] = 1; }); }

  function message(customerId, ids){
    var pays = db.payments.filter(function(p){ return ids.indexOf(p.id)>=0; });
    var c = customerById(customerId);
    if(!c || !pays.length) return '';
    var mine = db.orders.filter(function(o){ return o.customerId===customerId; });
    var sum = function(list, f){ return list.reduce(function(s,x){ return s+f(x); },0); };
    var paidNow = sum(pays, function(p){ return Number(p.amount)||0; });
    var touched = mine.filter(function(o){ return pays.some(function(p){ return p.orderId===o.id; }); });
    var rest = function(o){ return Math.max(0, orderRemaining(o)); };
    var lines = [db.workshopName || 'ورشة تفصيل الجلابيب',
      'أهلاً '+c.name+'،',
      'استلمنا منك '+money(paidNow)+' بتاريخ '+fmtDate(pays[0].date)+'.',
      'إجمالي الطلب: '+money(sum(touched, orderTotal)),
      'المدفوع منه: '+money(sum(touched, function(o){ return Number(o.paid)||0; })),
      'الباقي: '+money(sum(touched, rest))];
    var all = sum(mine, rest);
    if(all - sum(touched, rest) > 0.5) lines.push('إجمالي الباقي على كل طلباتك: '+money(all));
    return lines.join('\n');
  }
  window.paymentReceiptText = message;

  function bar(customerId, ids){
    var old = document.getElementById('payReceiptBar'); if(old) old.remove();
    var c = customerById(customerId);
    if(!c || !c.phone) return;
    var el = document.createElement('div'); el.id = 'payReceiptBar';
    el.style.cssText = 'position:fixed;left:8px;right:8px;bottom:calc(140px + env(safe-area-inset-bottom,0px));z-index:9998;background:var(--card,#fff);border:2px solid var(--accent,#b8863b);border-radius:12px;padding:10px;display:flex;gap:6px;align-items:center;box-shadow:0 6px 18px rgba(0,0,0,.2);';
    var t = document.createElement('span'); t.style.flex = '1'; t.textContent = 'إيصال دفعة '+c.name;
    var send = document.createElement('button'); send.type = 'button'; send.className = 'btn sm accent'; send.style.cssText = 'width:auto;margin:0;'; send.textContent = '📲 أرسل للعميل';
    var skip = document.createElement('button'); skip.type = 'button'; skip.className = 'btn sm outline'; skip.style.cssText = 'width:auto;margin:0;'; skip.textContent = 'تخطي';
    send.addEventListener('click', function(){
      var text = message(customerId, ids);   // بيتحسب وقت الإرسال، فلو عملت «تراجع» ما يتبعتش
      el.remove();
      if(!text){ toast('الدفعة اتلغت'); return; }
      var phone = String(c.phone).replace(/[^0-9]/g,''); if(phone.charAt(0)==='0') phone = '2'+phone;
      openWhatsAppChat(phone, text);
    });
    skip.addEventListener('click', function(){ el.remove(); });
    el.appendChild(t); el.appendChild(send); el.appendChild(skip);
    document.body.appendChild(el);
  }

  // الدفعة الجديدة المحلية لسه ما عندهاش updatedAt (اللي جاية من المزامنة أو نسخة قديمة عندها)
  function check(){
    if(!known || !db) return;
    var fresh = (db.payments||[]).filter(function(p){ return !known[p.id] && !p.updatedAt && Number(p.amount)>0; });
    snapshot();
    if(!fresh.length) return;
    var order = db.orders.filter(function(o){ return o.id===fresh[fresh.length-1].orderId; })[0];
    if(!order) return;
    var ids = fresh.filter(function(p){
      return db.orders.some(function(o){ return o.id===p.orderId && o.customerId===order.customerId; });
    }).map(function(p){ return p.id; });
    bar(order.customerId, ids);
  }

  function init(){
    var save = window.saveDB;
    if(typeof save!=='function') return;
    window.saveDB = function(){
      try{ check(); }catch(e){ console.warn('[pay-receipt]', e); }
      return save.apply(this, arguments);
    };
    if(db) snapshot();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
