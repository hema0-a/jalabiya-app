/* feature-deliveries-tidy.js — صفحة المواعيد: مجموعات حسب الموعد، والجاهز لوحده. لإلغائه: شيله من boot-loader.js */
(function(){
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };
  var opened = {later:false, ready:false, hold:false, late:true, today:true, tomorrow:true, week:true};

  function dayPlus(k){ var d = new Date(); d.setDate(d.getDate()+k); return localYMD(d); }
  function pieces(list){ return list.reduce(function(s,o){ return s+(o.items||[]).reduce(function(t,i){ return t+(Number(i.qty)||0); },0); },0); }

  function card(o){
    var c = customerById(o.customerId);
    var date = nextDueDate(o);
    var diff = date ? Math.round((new Date(date)-new Date(todayStr()))/86400000) : null;
    var ready = o.status==='جاهز للتسليم';
    var when = !date ? 'بدون موعد' : fmtDate(date) + (ready ? '' : diff<0 ? ' — <span class="tag-late-text">متأخر '+n(-diff)+' يوم</span>' : diff>1 ? ' — باقي '+n(diff)+' يوم' : '');
    var step = window.orderNextStep(o);
    var remind = ready ? 'readyRemind' : 'sendReminder';
    return '<div class="card" style="margin-bottom:8px;"><div class="row"><h3 class="name-row">'+avatarChip(c?c.name:'؟')+escapeHtml(c?c.name:'عميل محذوف')+'</h3></div>'
      + '<div class="meta">👗 '+escapeHtml(orderTypeLabel(o))+(o.urgent?' 🔥':'')+cutNote(o)+firstBatchNote(o)+'</div>'
      + '<div class="meta">📅 '+when+'</div>'
      + (date && !ready && isDayOff(date) ? '<div class="meta" style="color:var(--danger);">⚠️ الموعد يصادف '+escapeHtml(dayOffLabel(date))+'</div>' : '')
      + '<div style="display:flex;gap:6px;margin-top:8px;">'
      + (step ? '<button class="btn sm accent" style="flex:2;" onclick="'+step[0]+'(\''+o.id+'\')">'+step[1]+'</button>' : '')
      + '<button class="btn sm outline" style="flex:1;" onclick="'+remind+'(\''+o.id+'\')">🔔 واتساب</button></div></div>';
  }

  window.toggleDeliveryGroup = function(key){ opened[key] = !opened[key]; window.renderDeliveriesList(); };

  function render(){
    var box = document.getElementById('deliveriesList');
    if(!box) return;
    var list = db.orders.filter(function(o){ return o.status!=='تم التسليم'; })
      .sort(function(a,b){ return (nextDueDate(a)||'9999').localeCompare(nextDueDate(b)||'9999'); });
    if(calendarSelectedDay){
      var day = list.filter(function(o){ return o.dateDelivery===calendarSelectedDay || nextDueDate(o)===calendarSelectedDay; });
      box.innerHTML = day.length ? '<div class="meta" style="margin:6px 0;">'+n(day.length)+' طلب · '+n(pieces(day))+' قطعة</div>'+day.map(card).join('')
        : '<div class="empty-msg">لا توجد مواعيد تسليم في هذا اليوم</div>';
      return;
    }
    var today = todayStr(), tomorrow = dayPlus(1), week = dayPlus(7);
    var groups = {late:[], today:[], tomorrow:[], week:[], later:[], ready:[], hold:[]};
    list.forEach(function(o){
      var d = nextDueDate(o);
      var key = o.status==='جاهز للتسليم' ? 'ready' : o.hold ? 'hold' : !d ? 'later'
        : d<today ? 'late' : d===today ? 'today' : d===tomorrow ? 'tomorrow' : d<=week ? 'week' : 'later';
      groups[key].push(o);
    });
    var titles = {late:'🔴 متأخر', today:'📌 النهاردة', tomorrow:'🌅 بكرة', week:'📆 خلال الأسبوع', later:'🗓️ بعد كده', ready:'📦 جاهز ومستني الاستلام', hold:'⏸️ موقوف'};
    box.innerHTML = Object.keys(titles).map(function(k){
      var g = groups[k];
      if(!g.length) return '';
      return '<div class="section-title" style="cursor:pointer;" onclick="toggleDeliveryGroup(\''+k+'\')">'+titles[k]+' ('+n(g.length)+' · '+n(pieces(g))+' قطعة) '+(opened[k]?'▾':'◂')+'</div>'
        + (opened[k] ? g.map(card).join('') : '');
    }).join('') || '<div class="empty-msg">لا توجد مواعيد تسليم قادمة</div>';
  }

  function init(){
    window.renderDeliveriesList = render;
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
