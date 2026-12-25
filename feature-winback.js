/* feature-winback.js — رجّع زبائنك: الزبائن اللي فصّلوا قبل كده ومطلبوش من فترة */
(function(){
  var months = 6;
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };

  function byCustomer(){
    var map = {};
    db.orders.forEach(function(o){
      var x = map[o.customerId] || (map[o.customerId] = {last:'', count:0, paid:0, open:false, dates:[]});
      var d = o.dateReceived || '';
      if(d > x.last) x.last = d;
      x.dates.push(d); x.count++; x.paid += Number(o.paid)||0;
      if(o.status!=='تم التسليم') x.open = true;
    });
    return map;
  }

  function dormant(){
    var now = new Date();
    var limit = localYMD(new Date(now.getFullYear(), now.getMonth()-months, now.getDate()));
    var map = byCustomer();
    return db.customers
      .filter(function(c){ var x = map[c.id]; return x && !x.open && x.last && x.last < limit && c.phone; })
      .map(function(c){ return {c:c, x:map[c.id]}; })
      .sort(function(a,b){ return b.x.paid-a.x.paid || b.x.count-a.x.count; });
  }

  function returnedCount(){
    var map = byCustomer();
    return db.customers.filter(function(c){
      return c.winbackAt && map[c.id] && map[c.id].dates.some(function(d){ return d>=c.winbackAt; });
    }).length;
  }

  function season(){
    var s = window.seasonPlan ? window.seasonPlan() : null;
    var open = s && !s.ended && s.count!==0 && s.last>=todayStr();
    return {plan:s, open:!!open};
  }

  window.winbackSend = function(id){
    var c = customerById(id);
    if(!c || !c.phone) return;
    var phone = String(c.phone).replace(/[^0-9]/g,'');
    if(phone.startsWith('0')) phone = '2'+phone;
    var s = season();
    var text = 'أهلاً '+c.name+' 👋 وحشتنا في الورشة.'
      + (s.open ? ' العيد قرّب، وآخر موعد لاستلام قماش العيد '+fmtDate(s.plan.last)+'.' : ' لو محتاج تفصيل جديد إحنا في الخدمة.');
    c.winbackAt = todayStr(); c.updatedAt = Date.now(); saveDB();
    openWhatsAppChat(phone, text);
    window.openWinbackModal(months);
  };

  window.openWinbackModal = function(m){
    months = Number(m)||6;
    var list = dormant();
    var s = season();
    var head = '<h3>📣 رجّع زبائنك</h3><div class="field"><label>لم يطلب منذ</label><select onchange="openWinbackModal(this.value)">'
      + [3,6,12].map(function(v){ return '<option value="'+v+'"'+(v===months?' selected':'')+'>'+n(v)+' شهور</option>'; }).join('')+'</select></div>';
    if(s.plan && !s.plan.ended){
      head += s.open
        ? (s.plan.count!==null ? '<div class="meta">تقدر تقبل قبل العيد حوالي <b>'+n(s.plan.count)+'</b> طلب متوسط.</div>' : '')
        : '<div class="alert-banner danger"><span class="ic">⛔</span><div>مفيش مكان لطلبات العيد، فالرسالة هتتبعت من غير ذكر العيد.</div></div>';
    }
    head += '<div class="meta">زبائن: '+n(list.length)+' · رجعوا بعد الرسالة: '+n(returnedCount())+'</div>';
    var rows = list.slice(0,50).map(function(r){
      return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--stitch,#e5e0d5);">'
        + '<div><b>'+escapeHtml(r.c.name)+'</b><div class="meta">آخر طلب '+fmtDate(r.x.last)+' · دفع '+n(r.x.paid)+' ج.م'
        + (r.c.winbackAt ? ' · ✅ راسلته '+fmtDate(r.c.winbackAt) : '')+'</div></div>'
        + '<button class="btn sm outline" onclick="winbackSend(\''+r.c.id+'\')">واتساب</button></div>';
    }).join('');
    openModal(head + (rows || '<div class="meta">مفيش زبائن في المدة دي.</div>'));
  };

  function render(){
    var container = document.getElementById('homeWidgetsContainer');
    if(!container) return;
    var wrap = document.getElementById('widget-winback');
    if(!wrap){
      wrap = document.createElement('div');
      wrap.id = 'widget-winback'; wrap.className = 'home-widget';
      var after = document.getElementById('widget-season');
      container.insertBefore(wrap, after && after.parentNode===container ? after.nextSibling : null);
    }
    var count = dormant().length;
    wrap.innerHTML = '<div class="section-title">📣 رجّع زبائنك</div><div class="meta">'+n(count)+' زبون لم يطلب منذ '+n(months)+' شهور.</div>'
      + '<button class="btn sm secondary" onclick="openWinbackModal('+months+')">عرض القائمة</button>';
  }

  function init(){
    var orig = window.renderHome;
    if(typeof orig==='function') window.renderHome = function(){ var r = orig.apply(this, arguments); render(); return r; };
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
