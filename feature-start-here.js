/* feature-start-here.js — بطاقة «ابدأ بهذا» أعلى الرئيسية بمقاسات العميل، وزر «المقاسات» على كل طلب في خطة اليوم.
   بيستخدم نفس ترتيب «خطة اليوم» (computeTodayQueue). عرض فقط. لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__startHereLoaded) return;
  window.__startHereLoaded = true;

  var FIELDS = [['length','الطول'],['sleeve','طول الكم'],['chest','الصدر'],['waist','الخزنة'],['shoulder','وسع الكم']];

  function measHtml(c){
    if(!c) return '<div class="meta">العميل غير موجود</div>';
    var rows = FIELDS.filter(function(f){ return c[f[0]]; });
    var html = rows.length
      ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;">'+rows.map(function(f){
          return '<div style="flex:1;min-width:30%;text-align:center;border:1px solid var(--stitch,#e5e0d5);border-radius:10px;padding:6px;"><div class="meta">'+f[1]+'</div><b style="font-size:20px;">'+escapeHtml(String(c[f[0]]))+'</b></div>';
        }).join('')+'</div>'
      : '<div class="meta">📏 لا توجد مقاسات محفوظة لهذا العميل</div>';
    if(c.notes) html += '<div class="meta">📝 '+escapeHtml(c.notes)+'</div>';
    return html;
  }

  // أول طلب في دور خطة اليوم، ولو مفيش مستعجل: أقرب ميعاد تسليم
  function firstOrder(){
    var q = computeTodayQueue().queue;
    if(q.length) return q[0];
    return db.orders.filter(function(o){ return !o.hold && o.status!=='تم التسليم' && o.status!=='جاهز للتسليم'; })
      .sort(function(a,b){ return String(a.dateDelivery||'9999').localeCompare(String(b.dateDelivery||'9999')); })[0];
  }
  window.startHereOrder = firstOrder;

  function hero(){
    var page = document.getElementById('page-home'), search = document.getElementById('globalSearch');
    if(!page || !search) return;
    var box = document.getElementById('startHere');
    if(!box){
      box = document.createElement('div'); box.id = 'startHere';
      var anchor = search; while(anchor.parentElement && anchor.parentElement!==page) anchor = anchor.parentElement;
      page.insertBefore(box, anchor);
    }
    var o = firstOrder();
    if(!o){ box.innerHTML = ''; return; }
    var c = customerById(o.customerId), late = o.dateDelivery && o.dateDelivery<todayStr();
    var closed = false;
    try{ closed = localStorage.getItem('startHereClosed')==='1'; }catch(e){}
    box.innerHTML = '<details class="card" style="margin-bottom:10px;border:2px solid var(--accent);"'+(closed?'':' open')+'>'
      + '<summary style="cursor:pointer;"><span class="meta">▶️ ابدأ بهذا الطلب</span> <b>'+escapeHtml(c?c.name:'عميل محذوف')+'</b></summary>'
      + '<div class="meta" style="margin-top:6px;">'+(late?'⏰ متأخر · ':'📅 ')+'التسليم '+fmtDate(o.dateDelivery)+' · 🧵 '+orderPieceCount(o).toLocaleString('ar-EG')+' قطعة</div>'
      + measHtml(c) + '</details>';
    box.firstChild.addEventListener('toggle', function(){
      try{ localStorage.setItem('startHereClosed', this.open ? '0' : '1'); }catch(e){}
    });
  }

  function decorate(){
    var plan = document.getElementById('todayPlan');
    if(!plan) return;
    Array.prototype.forEach.call(plan.querySelectorAll('button[onclick^="finishToReady("]'), function(btn){
      var id = btn.getAttribute('onclick').split("'")[1], card = btn.closest('.card');
      if(!card || card.querySelector('.sh-meas')) return;
      var o = db.orders.filter(function(x){ return x.id===id; })[0];
      if(!o) return;
      var d = document.createElement('details'); d.className = 'sh-meas'; d.style.marginTop = '6px';
      d.innerHTML = '<summary style="cursor:pointer;font-weight:700;padding:6px 0;">📏 المقاسات</summary>'+measHtml(customerById(o.customerId));
      card.insertBefore(d, btn.parentElement);
    });
  }

  /* ---------- زر «مقاس عميل» ---------- */
  var RECENT = 'measRecent';
  function recent(){ try{ var r = JSON.parse(localStorage.getItem(RECENT)); return Array.isArray(r) ? r : []; }catch(e){ return []; } }
  function remember(id){
    try{ localStorage.setItem(RECENT, JSON.stringify([id].concat(recent().filter(function(x){ return x!==id; })).slice(0,5))); }catch(e){}
  }
  // توحيد الحروف العربية والأرقام علشان البحث
  function norm(s){
    return String(s||'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي')
      .replace(/[٠-٩]/g,function(d){ return String(d.charCodeAt(0)-1632); }).trim();
  }
  function find(q){
    q = norm(q);
    if(!q) return recent().map(function(id){ return customerById(id); }).filter(Boolean);
    return db.customers.filter(function(c){
      return norm(c.name).indexOf(q)>=0 || (/^\d+$/.test(q) && norm(c.phone).indexOf(q)>=0);
    }).slice(0,8);
  }
  function results(q){
    var box = document.getElementById('msResults');
    if(!box) return;
    box.textContent = '';
    var list = find(q);
    if(!list.length){ box.innerHTML = '<div class="meta">'+(q ? 'لا يوجد عميل بهذا الاسم أو الرقم' : 'اكتب اسم العميل أو رقمه')+'</div>'; return; }
    list.forEach(function(c){
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn outline';
      b.style.cssText = 'text-align:start;margin-top:6px;';
      b.textContent = c.name + (c.phone ? ' · '+c.phone : '');
      b.addEventListener('click', function(){ show(c.id); });
      box.appendChild(b);
    });
    if(list.length===1 && q) show(list[0].id);
  }
  function show(id){
    var c = customerById(id), box = document.getElementById('msResults');
    if(!c || !box) return;
    remember(id);
    box.innerHTML = '<h3 style="margin-top:8px;">'+escapeHtml(c.name)+'</h3>'+measHtml(c);
  }
  window.openMeasureSearch = function(){
    openModal('<div class="modal-head"><h3>📏 مقاس عميل</h3><button class="modal-close" onclick="closeModal()">✕</button></div>'
      + '<div class="field"><input id="msInput" type="search" autocomplete="off" placeholder="الاسم أو رقم الهاتف"></div><div id="msResults"></div>');
    var input = document.getElementById('msInput');
    input.addEventListener('input', function(){ results(input.value); });
    results('');
    input.focus();
  };

  function button(){
    var page = document.getElementById('page-home'), hero = document.getElementById('startHere'), search = document.getElementById('globalSearch');
    if(!page || !search || document.getElementById('msOpen')) return;
    var anchor = hero;
    if(!anchor){ anchor = search; while(anchor.parentElement && anchor.parentElement!==page) anchor = anchor.parentElement; }
    var b = document.createElement('button'); b.id = 'msOpen'; b.type = 'button'; b.className = 'btn accent';
    b.textContent = '📏 مقاس عميل'; b.style.marginBottom = '10px';
    b.addEventListener('click', window.openMeasureSearch);
    page.insertBefore(b, anchor);
  }

  // زر «المقاسات» على كل طلب في صفحة الطلبات (المحتوى بيتبني عند الفتح، فيبقى أحدث مقاس)
  function decorateOrders(){
    var list = document.getElementById('ordersList');
    if(!list) return;
    Array.prototype.forEach.call(list.querySelectorAll('.card[data-order-id]'), function(card){
      if(card.querySelector('.sh-meas')) return;
      var id = card.getAttribute('data-order-id');
      var d = document.createElement('details'); d.className = 'sh-meas'; d.style.marginTop = '6px';
      d.innerHTML = '<summary style="cursor:pointer;font-weight:700;padding:8px 0;">📏 المقاسات</summary><div></div>';
      d.addEventListener('click', function(e){ e.stopPropagation(); });
      d.addEventListener('toggle', function(){
        var o = db.orders.filter(function(x){ return x.id===id; })[0];
        if(d.open && o) d.lastChild.innerHTML = measHtml(customerById(o.customerId));
      });
      card.appendChild(d);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm outline sh-statement';
      b.textContent = '🧾 كشف الحساب'; b.style.marginTop = '6px';
      b.addEventListener('click', function(e){
        e.stopPropagation();
        var o = db.orders.filter(function(x){ return x.id===id; })[0];
        if(o && customerById(o.customerId)) window.openCustomerHistory(o.customerId);
        else toast('العميل غير موجود');
      });
      card.appendChild(b);
    });
  }

  function init(){
    var ordersList = document.getElementById('ordersList');
    if(ordersList){ new MutationObserver(decorateOrders).observe(ordersList, {childList:true, subtree:true}); if(db) decorateOrders(); }
    var plan = window.renderTodayPlan;
    if(typeof plan!=='function') return;
    window.renderTodayPlan = function(){
      var r = plan.apply(this, arguments);
      try{ hero(); button(); decorate(); }catch(e){ console.warn('[start-here]', e); }
      return r;
    };
    if(db){ try{ window.renderTodayPlan(); }catch(e){ console.warn('[start-here]', e); } }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
