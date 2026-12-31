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
    box.innerHTML = '<div class="card" style="margin-bottom:10px;border:2px solid var(--accent);">'
      + '<div class="meta">▶️ ابدأ بهذا الطلب</div><h3>'+escapeHtml(c?c.name:'عميل محذوف')+'</h3>'
      + '<div class="meta">'+(late?'⏰ متأخر · ':'📅 ')+'التسليم '+fmtDate(o.dateDelivery)+' · 🧵 '+orderPieceCount(o).toLocaleString('ar-EG')+' قطعة</div>'
      + measHtml(c) + '</div>';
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

  function init(){
    var plan = window.renderTodayPlan;
    if(typeof plan!=='function') return;
    window.renderTodayPlan = function(){
      var r = plan.apply(this, arguments);
      try{ hero(); decorate(); }catch(e){ console.warn('[start-here]', e); }
      return r;
    };
    if(db){ try{ window.renderTodayPlan(); }catch(e){ console.warn('[start-here]', e); } }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
