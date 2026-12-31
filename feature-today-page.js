/* feature-today-page.js — صفحة «يومي»: مهام ومواعيد شخصية + تسليمات الورشة + الأقساط القريبة.
   المهام بتتحفظ في db.tasks (مع بيانات التطبيق والنسخ الاحتياطية). لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__todayPageLoaded) return;
  window.__todayPageLoaded = true;

  var CATS = ['شغل','بيت','عائلة','صحة','أخرى'];
  var REPEATS = {none:'مرة واحدة', day:'يومياً', week:'أسبوعياً', month:'شهرياً'};
  var showDone = false, editId = null;

  function $(id){ return document.getElementById(id); }
  function tasks(){ if(!Array.isArray(db.tasks)) db.tasks = []; return db.tasks; }
  function find(id){ return tasks().filter(function(t){ return t.id===id; })[0]; }
  function plusDays(s,n){ var d = new Date(s+'T12:00:00'); d.setDate(d.getDate()+n); return localYMD(d); }

  // الميعاد الجاي للمهمة المتكررة: أول ميعاد بعد النهارده
  function nextDate(t){
    var d = t.date, today = todayStr(), i = 0;
    do {
      if(t.repeat==='month'){
        var p = d.split('-').map(Number), m = new Date(p[0], p[1], 1, 12);
        var last = new Date(m.getFullYear(), m.getMonth()+1, 0).getDate();
        m.setDate(Math.min(t.day || p[2], last)); d = localYMD(m);
      } else d = plusDays(d, t.repeat==='week' ? 7 : 1);
    } while(d<=today && ++i<5000);
    return d;
  }

  window.todayPage = {
    add: function(){
      var title = $('tk_title').value.trim(), date = $('tk_date').value || todayStr();
      if(!title){ toast('اكتب المهمة'); return; }
      var data = {title:title, cat:$('tk_cat').value, date:date, time:$('tk_time').value, repeat:$('tk_repeat').value};
      var t = editId && find(editId);
      if(t){
        // يوم التكرار الشهري يتغير بس لو التاريخ نفسه اتغير
        if(t.date!==date) t.day = Number(date.slice(8));
        Object.assign(t, data);
      } else tasks().push(Object.assign({id:uid(), day:Number(date.slice(8)), done:false}, data));
      resetForm();
      saveDB(); render();
    },
    edit: function(id){
      var t = find(id); if(!t) return;
      editId = id;
      $('tk_title').value = t.title; $('tk_date').value = t.date; $('tk_time').value = t.time || '';
      $('tk_cat').value = t.cat; $('tk_repeat').value = t.repeat || 'none';
      $('tk_save').textContent = '💾 حفظ التعديل'; $('tk_cancel').style.display = '';
      $('tk_title').focus();
    },
    cancel: function(){ resetForm(); },
    postpone: function(id){
      var t = find(id); if(!t) return;
      var before = t.date, tomorrow = plusDays(todayStr(),1);
      t.date = t.date<tomorrow ? tomorrow : plusDays(t.date,1);
      setUndo('تأجيل مهمة', function(){ var x = find(id); if(x){ x.date = before; saveDB(); render(); } });
      saveDB(); render();
    },
    done: function(id){
      var t = find(id); if(!t) return;
      var before = {date:t.date, done:t.done};
      if(t.repeat && t.repeat!=='none') t.date = nextDate(t); else t.done = !t.done;
      setUndo('إنجاز مهمة', function(){ var x = find(id); if(x){ x.date = before.date; x.done = before.done; saveDB(); render(); } });
      saveDB(); render();
    },
    remove: function(id){
      var t = find(id); if(!t) return;
      db.tasks = tasks().filter(function(x){ return x.id!==id; });
      setUndo('حذف مهمة', function(){ if(!find(id)){ tasks().push(t); saveDB(); render(); } });
      saveDB(); render();
    },
    calendar: function(id){
      var t = find(id); if(!t) return;
      var url = URL.createObjectURL(new Blob([ics(t)], {type:'text/calendar;charset=utf-8'}));
      var a = document.createElement('a'); a.href = url; a.download = 'موعد.ics';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function(){ URL.revokeObjectURL(url); }, 30000);
      toast('افتح الملف المنزّل لإضافته للتقويم');
    },
    ics: function(id){ return ics(find(id)); },
    toggleDone: function(){ showDone = !showDone; render(); },
    render: render
  };

  // ملف تقويم قياسي: من غير وقت = يوم كامل بتنبيه ٩ الصبح، وبوقت = تنبيه قبله بنص ساعة
  function ics(t){
    var day = t.date.replace(/-/g,'');
    var text = String(t.title).replace(/\\/g,'\\\\').replace(/[,;]/g,'\\$&').replace(/\r?\n/g,'\\n');
    var rule = {day:'FREQ=DAILY', week:'FREQ=WEEKLY', month:'FREQ=MONTHLY'}[t.repeat];
    var d = t.day || Number(t.date.slice(8));
    if(t.repeat==='month' && d>28){ // الشهور القصيرة: آخر يوم متاح
      var days = []; for(var i=28;i<=d;i++) days.push(i);
      rule += ';BYMONTHDAY='+days.join(',')+';BYSETPOS=-1';
    }
    return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//jalabiya-app//today//AR','BEGIN:VEVENT',
      'UID:'+t.id+'@jalabiya-app', 'DTSTAMP:'+new Date().toISOString().replace(/[-:]|\.\d+/g,''),
      t.time ? 'DTSTART:'+day+'T'+t.time.replace(':','')+'00' : 'DTSTART;VALUE=DATE:'+day,
      t.time ? 'DURATION:PT1H' : '', rule ? 'RRULE:'+rule : '', 'SUMMARY:'+text,
      'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+text, t.time ? 'TRIGGER:-PT30M' : 'TRIGGER:PT9H',
      'END:VALARM','END:VEVENT','END:VCALENDAR'].filter(Boolean).join('\r\n');
  }

  function resetForm(){
    editId = null;
    $('tk_title').value = ''; $('tk_time').value = ''; $('tk_date').value = todayStr();
    $('tk_cat').selectedIndex = 0; $('tk_repeat').value = 'none';
    $('tk_save').textContent = '➕ إضافة'; $('tk_cancel').style.display = 'none';
  }

  function taskRow(t){
    var id = "'"+escapeHtml(t.id)+"'";
    return '<div class="row" style="padding:7px 0;gap:8px;flex-wrap:wrap;justify-content:flex-end;">'
      + '<button class="btn sm outline" style="width:auto;margin:0;" aria-label="تم" onclick="todayPage.done('+id+')">'+(t.done?'↩️':'✅')+'</button>'
      + '<div style="flex:1;min-width:60%;'+(t.done?'text-decoration:line-through;':'')+'"><b>'+escapeHtml(t.title)+'</b><div class="meta">'+escapeHtml(t.cat)+' · '+fmtDate(t.date)+(t.time ? ' · 🕒 '+escapeHtml(t.time) : '')
      + (t.repeat && t.repeat!=='none' ? ' · 🔁 '+REPEATS[t.repeat] : '')+'</div></div>'
      + (t.done ? '' : '<button class="btn sm outline" style="width:auto;margin:0;" aria-label="تعديل" onclick="todayPage.edit('+id+')">✏️</button>'
        + '<button class="btn sm outline" style="width:auto;margin:0;" aria-label="تأجيل للغد" onclick="todayPage.postpone('+id+')">⏭️</button>')
      + (t.done ? '' : '<button class="btn sm outline" style="width:auto;margin:0;" aria-label="أضف لتقويم الهاتف" onclick="todayPage.calendar('+id+')">📆</button>')
      + '<button class="btn sm outline" style="width:auto;margin:0;" aria-label="حذف" onclick="todayPage.remove('+id+')">🗑️</button></div>';
  }
  function card(title, body){ return body ? '<div class="card" style="margin-bottom:10px;"><h3>'+title+'</h3>'+body+'</div>' : ''; }

  function orderRows(){
    var today = todayStr();
    var list = db.orders.filter(function(o){ return !o.hold && o.status!=='تم التسليم' && o.status!=='جاهز للتسليم' && o.dateDelivery && o.dateDelivery<=today; })
      .sort(function(a,b){ return a.dateDelivery.localeCompare(b.dateDelivery); });
    if(!list.length) return '';
    return list.slice(0,10).map(function(o){
      var c = customerById(o.customerId);
      return '<div class="row" style="padding:5px 0;"><span>'+escapeHtml(c?c.name:'عميل محذوف')+'</span><span class="meta">'+(o.dateDelivery<today?'⏰ متأخر · ':'')+fmtDate(o.dateDelivery)+'</span></div>';
    }).join('') + '<button class="btn sm outline" onclick="showPage(\'orders\')">كل الطلبات ('+list.length.toLocaleString('ar-EG')+' مستحق)</button>';
  }

  // التزامات وقروض لم تُدفع هذا الشهر ومستحقة خلال ٧ أيام (أو متأخرة)
  function dueItems(){
    var ym = currentYM(), today = todayStr(), limit = plusDays(today,7), out = [];
    (db.commitments||[]).forEach(function(c){
      if(c.active===false || !c.dueDay || c.lastPaidMonth===ym || !isCommitmentCycleMonth(c, ym)) return;
      out.push({name:c.desc, amount:Number(c.amount)||0, date:commitmentDueDateStr(c)});
    });
    var p = today.split('-').map(Number), lastDay = new Date(p[0], p[1], 0).getDate();
    (db.personalLoans||[]).forEach(function(l){
      if(l.active===false || !l.dueDay || l.lastPaidMonth===ym) return;
      var day = Math.min(Number(l.dueDay), lastDay);
      out.push({name:l.name||l.desc||'قسط قرض', amount:Number(l.monthlyPayment||l.installment||l.amount)||0, date:ym+'-'+String(day).padStart(2,'0')});
    });
    var jm = window.jameyaDue ? window.jameyaDue(limit) : [];
    return out.filter(function(x){ return x.date<=limit; }).concat(jm, window.lendingDue ? window.lendingDue(limit) : []).sort(function(a,b){ return a.date.localeCompare(b.date); });
  }
  function dueRows(){
    if(db.financePassword && !window.financeUnlocked)
      return '<button class="btn sm outline" onclick="openFinanceGate(\'personal\')">🔒 افتح التزاماتي بالرقم السري</button>';
    var list = dueItems();
    if(!list.length) return '';
    return list.map(function(x){
      return '<div class="row" style="padding:5px 0;"><span>'+escapeHtml(x.name)+'<div class="meta">'+(x.date<todayStr()?'⏰ متأخر · ':'')+fmtDate(x.date)+'</div></span><b>'+Math.round(x.amount).toLocaleString('ar-EG')+' ج.م</b></div>';
    }).join('') + '<button class="btn sm outline" onclick="showPage(\'personal\')">فتح التزاماتي</button>';
  }

  // عدد المهام المتأخرة ومهام النهارده بجانب «يومي» في القائمة
  function badge(){
    var el = $('todayBadge'); if(!el || typeof db==='undefined' || !db) return;
    var today = todayStr();
    var n = (db.tasks||[]).filter(function(t){ return !t.done && t.date<=today; }).length;
    el.textContent = n ? n.toLocaleString('ar-EG') : '';
    el.style.display = n ? 'inline-block' : 'none';
  }

  function render(){
    badge();
    var box = $('todayBody'); if(!box) return;
    var today = todayStr();
    var all = tasks().slice().sort(function(a,b){ return (a.date+' '+(a.time||'')).localeCompare(b.date+' '+(b.time||'')); });
    var open = all.filter(function(t){ return !t.done; }), done = all.filter(function(t){ return t.done; });
    var rows = function(f){ return open.filter(f).map(taskRow).join(''); };
    var html = card('⏰ مهام متأخرة', rows(function(t){ return t.date<today; }))
      + card('📌 مهام النهارده', rows(function(t){ return t.date===today; }))
      + card('🚚 تسليمات مستحقة', orderRows())
      + card('💳 أقساط قريبة', dueRows())
      + card('🗓️ القادم', rows(function(t){ return t.date>today; }));
    if(!html) html = '<div class="empty-msg">لا يوجد شيء مستحق. أضف مهمة من الأعلى.</div>';
    if(done.length) html += '<button class="btn sm outline" onclick="todayPage.toggleDone()">'+(showDone?'إخفاء':'عرض')+' المنجزة ('+done.length.toLocaleString('ar-EG')+')</button>'
      + (showDone ? card('✅ المنجزة', done.reverse().slice(0,30).map(taskRow).join('')) : '');
    box.innerHTML = html;
  }

  // المهام في البحث الشامل بالرئيسية: بنضيفها تحت نتايج العملاء والطلبات من غير ما نغيّر البحث نفسه
  function norm(s){ return String(s||'').toLowerCase().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي'); }
  function searchTasks(){
    var input = $('globalSearch'), box = $('globalSearchResults');
    if(!input || !box || $('taskHits') || window.userRole==='receptionist' || window.userRole==='manager') return;
    var q = norm(input.value.trim());
    if(!q) return;
    var hits = (db.tasks||[]).filter(function(t){ return norm(t.title+' '+t.cat).indexOf(q)>=0; }).slice(0,8);
    if(!hits.length) return;
    var empty = box.querySelector('.empty-msg'); if(empty) empty.remove();
    var el = document.createElement('div'); el.id = 'taskHits';
    el.innerHTML = '<div class="section-title">✅ مهام ('+hits.length.toLocaleString('ar-EG')+')</div>'
      + hits.map(function(t){ return '<div class="card" style="cursor:pointer;" onclick="showPage(\'today\')"><b>'+escapeHtml(t.title)+'</b><div class="meta">'
        + escapeHtml(t.cat)+' · '+fmtDate(t.date)+(t.done?' · منجزة':'')+'</div></div>'; }).join('');
    box.appendChild(el);
  }

  function options(list){ return list.map(function(o){ return '<option value="'+o[0]+'">'+o[1]+'</option>'; }).join(''); }

  function init(){
    var home = $('page-home'), homeBtn = document.querySelector('.navbtn[data-page="home"]');
    if(!home || !homeBtn || $('page-today')) return;
    pageTitles.today = '📅 يومي'; fabPages.today = false;

    var page = document.createElement('section'); page.className = 'page'; page.id = 'page-today';
    page.innerHTML = '<div class="card" style="margin-bottom:10px;">'
      + '<div class="field"><label>مهمة أو موعد جديد</label><input id="tk_title" type="text"></div>'
      + '<div class="field"><label>التاريخ</label><input id="tk_date" type="date"></div>'
      + '<div class="field"><label>الوقت (اختياري)</label><input id="tk_time" type="time"></div>'
      + '<div class="field"><label>التصنيف</label><select id="tk_cat">'+options(CATS.map(function(c){ return [c,c]; }))+'</select></div>'
      + '<div class="field"><label>التكرار</label><select id="tk_repeat">'+options(Object.keys(REPEATS).map(function(k){ return [k,REPEATS[k]]; }))+'</select></div>'
      + '<button class="btn accent" id="tk_save" onclick="todayPage.add()">➕ إضافة</button>'
      + '<button class="btn outline" id="tk_cancel" style="display:none" onclick="todayPage.cancel()">إلغاء التعديل</button></div><div id="todayBody"></div>';
    home.parentElement.appendChild(page);
    $('tk_date').value = todayStr();

    var btn = document.createElement('button'); btn.className = 'navbtn'; btn.setAttribute('data-page','today');
    btn.innerHTML = '<span class="ic">✅</span>يومي<span id="todayBadge" style="display:none;margin-inline-start:6px;background:var(--danger);color:#fff;border-radius:10px;padding:0 7px;font-size:11px;"></span>';
    btn.addEventListener('click', function(){ showPage('today'); closeSideNav(); });
    homeBtn.insertAdjacentElement('afterend', btn);

    var css = document.createElement('style');
    css.textContent = 'html.role-receptionist .navbtn[data-page="today"],html.role-manager .navbtn[data-page="today"]{display:none!important}';
    document.head.appendChild(css);

    var origShow = window.showPage;
    window.showPage = function(name){
      if(name==='today' && (window.userRole==='receptionist' || window.userRole==='manager')) name = 'home';
      return origShow.call(this, name);
    };
    var origAll = window.renderAll;
    window.renderAll = function(){
      var r = origAll.apply(this, arguments);
      if(currentPage==='today') render(); else badge();
      return r;
    };
    badge();
    var results = $('globalSearchResults');
    if(results) new MutationObserver(searchTasks).observe(results, {childList:true});
    // لو البيانات اتحملت بعدنا، أو اليوم اتغير والتطبيق مفتوح
    setTimeout(badge, 2000); setInterval(badge, 60000);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
