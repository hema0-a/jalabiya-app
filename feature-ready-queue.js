/* feature-ready-queue.js — إشعار الجاهزية بالدور: رسالة واحدة لكل زبون، ومفيش تعليم إلا بعد «أرسل» */
(function(){
  var queue = [], index = 0, sent = 0;
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };

  function phoneOf(c){
    var p = String(c.phone).replace(/[^0-9]/g,'');
    return p.startsWith('0') ? '2'+p : p;
  }
  function ordersOf(id){
    return db.orders.filter(function(o){ return o.customerId===id && o.status==='جاهز للتسليم'; });
  }
  function build(){
    var seen = {};
    return db.orders.filter(function(o){ return o.status==='جاهز للتسليم' && o.readyNotifiedAt!==todayStr(); })
      .sort(function(a,b){ return (a.dateDelivery||'9999').localeCompare(b.dateDelivery||'9999'); })
      .filter(function(o){
        var c = customerById(o.customerId);
        if(!c || !c.phone || seen[c.id]) return false;
        return (seen[c.id] = true);
      }).map(function(o){ return o.customerId; });
  }
  function message(c, orders){
    var left = orders.reduce(function(s,o){ return s+Math.max(0,orderRemaining(o)); },0);
    var old = db.orders.filter(function(o){ return o.customerId===c.id && o.status==='تم التسليم'; })
      .reduce(function(s,o){ return s+Math.max(0,orderRemaining(o)); },0);
    return (db.workshopName||'ورشة تفصيل الجلابيب')+' 🧵\n'
      + 'أهلاً '+c.name+'، '+(orders.length>1 ? 'طلباتك ('+n(orders.length)+') جاهزة' : 'طلبك ('+orderTypeLabel(orders[0])+') جاهز')+' للاستلام ✅'
      + (left ? '\nالمتبقي: '+n(left)+' ج.م' : '')
      + (old ? '\nمديونية سابقة: '+n(old)+' ج.م\nالإجمالي المطلوب: '+n(left+old)+' ج.م' : '')
      + '\nفي انتظارك في أقرب وقت يناسبك 🙏';
  }

  function step(){
    // لو طلبات الزبون اتسلمت أو اتمسحت في النص، نعديه
    while(index<queue.length && !(customerById(queue[index]) && ordersOf(queue[index]).length)) index++;
    if(index>=queue.length){
      openModal('<h3>✅ خلصت القائمة</h3><div class="meta">فتحت '+n(sent)+' رسالة من '+n(queue.length)+'.</div><button class="btn" onclick="closeModal()">تمام</button>');
      renderHome(); return;
    }
    var c = customerById(queue[index]);
    openModal('<h3>📲 '+n(index+1)+' من '+n(queue.length)+'</h3><b>'+escapeHtml(c.name)+'</b>'
      + '<div class="meta" style="white-space:pre-line;margin:10px 0;">'+escapeHtml(message(c, ordersOf(c.id)))+'</div>'
      + '<button class="btn accent" onclick="readyQueueSend()">📲 أرسل</button> <button class="btn sm outline" onclick="readyQueueSkip()">تخطَّ ⏭️</button>');
  }

  window.readyQueueSend = function(){
    var c = customerById(queue[index]);
    var orders = c ? ordersOf(c.id) : [];
    if(!orders.length){ index++; step(); return; }
    openWhatsAppChat(phoneOf(c), message(c, orders));
    orders.forEach(function(o){ o.readyNotifiedAt = todayStr(); o.updatedAt = Date.now(); });
    saveDB(); sent++; index++; step();
  };
  window.readyQueueSkip = function(){ index++; step(); };

  function init(){
    // بيحل محل الإرسال الجماعي القديم
    window.sendAllReadyPickupReminders = function(){
      queue = build(); index = 0; sent = 0;
      if(!queue.length){ toast('مفيش طلبات جاهزة محتاجة إشعار دلوقتي'); return; }
      step();
    };
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
