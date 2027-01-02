/* feature-season.js — خطة موسم العيد + إرسال قائمة أسعار التفصيل */
(function(){
  var DEFAULT_EID = '2027-03-10';
  var num = function(n){ return Math.round(n).toLocaleString('ar-EG'); };

  function seasonPlan(){
    var eid = db.seasonDate || DEFAULT_EID;
    var d = parseLocalDate(eid); d.setDate(d.getDate()-1);
    var deadline = localYMD(d), today = todayStr();
    if(deadline <= today) return {eid:eid, ended:true};
    var p = capacityPlan({size:0, until:deadline, capacity:normalCapacity()});
    var free = Math.max(0, Math.min.apply(null, p.days.filter(function(x){ return x.key>=deadline; }).map(function(x){ return x.slack; })));
    var values = db.orders.map(orderWeightedTotal).filter(function(v){ return v>0; });
    var typical = values.length ? values.reduce(function(a,b){ return a+b; },0)/values.length : 0;
    // آخر يوم استلام: نرجع من آخر تسليم بعدد أيام الشغل لطلب متوسط + أيام الاحتياط
    var need = safetyWorkDays() + Math.max(1, Math.ceil(typical/p.capacity));
    var last = parseLocalDate(deadline);
    while(need>0){ last.setDate(last.getDate()-1); if(!isDayOff(last)) need--; }
    var workDays = p.days.filter(function(x){ return !x.off && x.key<=deadline; }).length;
    return {eid:eid, free:free, typical:typical, count: typical ? Math.floor(free/typical) : null, last:localYMD(last), workDays:workDays};
  }

  window.seasonPlan = seasonPlan;

  window.saveSeasonDate = function(v){
    if(!v) return;
    db.seasonDate = v; saveDB(); render();
  };

  window.sharePriceList = function(){
    var list = (db.garmentTypes||[]).slice().sort(function(a,b){ return a.name.localeCompare(b.name,'ar'); });
    if(!list.length){ toast('ضيف أنواع التفصيل وأسعارها الأول'); return; }
    var text = '🧵 أسعار التفصيل:\n' + list.map(function(g){ return '• '+g.name+': '+num(g.price)+' ج.م'; }).join('\n');
    window.open('https://wa.me/?text='+encodeURIComponent(text), '_blank');
  };

  function html(){
    var s = seasonPlan();
    var out = '<div class="field"><label>تاريخ العيد (عدّله حسب الرؤية)</label><input type="date" value="'+escapeHtml(s.eid)+'" onchange="saveSeasonDate(this.value)"></div>';
    if(s.ended) return out + '<div class="meta">الموسم انتهى — حدد تاريخ العيد القادم.</div>';
    out += '<div class="meta">أيام الشغل الباقية: <b>'+num(s.workDays)+'</b> · طاقة فاضية: <b>'+num(s.free)+' ج.م</b></div>';
    if(s.count===0) out += '<div class="alert-banner danger"><span class="ic">⛔</span><div>الموسم اكتمل — لا تَعِد بتسليم طلب جديد قبل العيد.</div></div>';
    else if(s.last < todayStr()) out += '<div class="alert-banner danger"><span class="ic">⛔</span><div>فات آخر موعد لاستلام قماش العيد.</div></div>';
    else {
      if(s.count!==null) out += '<div class="meta">تقدر تقبل حوالي <b>'+num(s.count)+'</b> طلب متوسط.</div>';
      out += '<div class="meta">📌 آخر موعد لاستلام قماش العيد: <b>'+fmtDate(s.last)+'</b></div>';
    }
    return out;
  }

  function render(){
    var container = document.getElementById('homeWidgetsContainer');
    if(!container) return;
    var wrap = document.getElementById('widget-season');
    if(!wrap){
      wrap = document.createElement('div');
      wrap.id = 'widget-season'; wrap.className = 'home-widget';
      wrap.innerHTML = '<div class="section-title">🌙 خطة موسم العيد</div><div id="seasonBox"></div>';
      var cap = document.getElementById('widget-capacity');
      container.insertBefore(wrap, cap && cap.parentNode===container ? cap.nextSibling : null);
    }
    document.getElementById('seasonBox').innerHTML = html();
  }

  // تنبيه للطلب الجديد اللي ميعاده قبل العيد: المكان خلص، أو فات آخر موعد للقماش
  function seasonWarning(date, work){
    if(!date || !(work>0)) return '';
    var s = seasonPlan();
    if(s.ended || date>=s.eid) return '';
    if(work > s.free) return '⛔ مفيش مكان كفاية قبل العيد (الفاضي '+num(s.free)+' ج.م)';
    if(s.last < todayStr()) return '⛔ فات آخر موعد لاستلام قماش العيد';
    return '';
  }
  window.seasonWarning = seasonWarning;

  function showInOrder(){
    var box = document.getElementById('orderTotalsBox'), date = document.getElementById('f_dateDelivery'), paid = document.getElementById('f_paid');
    if(!box || !date || !paid || paid.disabled) return;
    var line = document.getElementById('seasonWarn');
    if(!line){
      line = document.createElement('div'); line.id = 'seasonWarn';
      line.style.cssText = 'color:var(--danger);font-weight:700;margin-top:6px;';
      box.appendChild(line);
    }
    var text = seasonWarning(date.value, formWorkValue());
    if(line.textContent!==text) line.textContent = text;
  }
  var timer = null;
  function later(){
    clearTimeout(timer);
    timer = setTimeout(function(){ try{ showInOrder(); }catch(e){ console.warn('[season]', e); } }, 60);
  }
  ['input','change','click'].forEach(function(t){ document.addEventListener(t, later, true); });

  function init(){
    var list = document.getElementById('garmentTypesList');
    if(list && !document.getElementById('sharePricesBtn')){
      list.insertAdjacentHTML('afterend', '<button id="sharePricesBtn" class="btn sm outline" style="margin:0 0 8px;" onclick="sharePriceList()">📤 إرسال قائمة الأسعار واتساب</button>');
    }
    var orig = window.renderHome;
    if(typeof orig==='function'){
      window.renderHome = function(){ var r = orig.apply(this, arguments); render(); return r; };
    }
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
