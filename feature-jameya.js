/* feature-jameya.js — متابعة الجمعيات في «التزاماتي ← السجل والقروض». محفوظة في db.jameyas.
   قسط الجمعية بيدخل في «المطلوب شهرياً» (ومنه فائض الاستثمار) من غير ما يتسجل كمصروف.
   لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__jameyaLoaded) return;
  window.__jameyaLoaded = true;

  function $(id){ return document.getElementById(id); }
  function money(n){ return Math.round(n).toLocaleString('ar-EG')+' ج.م'; }
  function list(){ if(!Array.isArray(db.jameyas)) db.jameyas = []; return db.jameyas; }
  function find(id){ return list().filter(function(x){ return x.id===id; })[0]; }
  function addMonths(ym,n){ var p = ym.split('-').map(Number), d = new Date(p[0], p[1]-1+n, 1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); }
  function active(j, ym){ return ym>=j.startYM && ym<=addMonths(j.startYM, j.months-1); }
  function payoutYM(j){ return addMonths(j.startYM, j.myTurn-1); }
  // لو متسجلة كمان كالتزام بنفس المبلغ ما نحسبهاش مرتين
  function duplicated(j){
    return (db.commitments||[]).some(function(c){ return c.active!==false && String(c.desc||'').indexOf('جمعي')>=0 && Number(c.amount)===j.installment; });
  }
  function monthly(){
    var ym = todayStr().slice(0,7);
    return ((db&&db.jameyas)||[]).filter(function(j){ return active(j,ym) && !duplicated(j); }).reduce(function(s,j){ return s+j.installment; },0);
  }
  function dueDate(j, ym){ return ym+'-'+String(j.dueDay).padStart(2,'0'); }

  window.jameyaPaidTotal = function(ym){
    return ((db&&db.jameyas)||[]).filter(function(j){ return j.paid.indexOf(ym)>=0 && !duplicated(j); }).reduce(function(s,j){ return s+j.installment; },0);
  };

  // لصفحة «يومي»: أقساط مستحقة خلال ٧ أيام، وتنبيه دورك في القبض (الشهر ده أو الجاي)
  window.jameyaDue = function(limit){
    var ym = todayStr().slice(0,7), out = [];
    ((db&&db.jameyas)||[]).forEach(function(j){
      if(active(j,ym) && !duplicated(j) && j.paid.indexOf(ym)<0 && dueDate(j,ym)<=limit) out.push({name:'قسط '+j.name, amount:j.installment, date:dueDate(j,ym)});
      var po = payoutYM(j);
      if(po===ym || po===addMonths(ym,1)) out.push({name:'💰 دورك تقبض '+j.name, amount:j.installment*j.months, date:dueDate(j,po)});
    });
    return out;
  };

  function render(){
    var box = $('jmList'); if(!box || !db) return;
    var ym = todayStr().slice(0,7);
    box.innerHTML = (db.jameyas||[]).map(function(j){
      var id = "'"+escapeHtml(j.id)+"'", paid = j.paid.length, po = payoutYM(j), isPaid = j.paid.indexOf(ym)>=0;
      return '<div style="padding:8px 0;border-top:1px solid var(--stitch,#e5e0d5);"><b>'+escapeHtml(j.name)+'</b>'
        + '<div class="meta">القسط '+money(j.installment)+' يوم '+j.dueDay+' · دفعت '+paid+' من '+j.months+' · باقي '+money(Math.max(0,j.months-paid)*j.installment)+'</div>'
        + '<div class="meta">دورك في القبض: '+po+' ('+money(j.installment*j.months)+')'+(po===ym?' 🎉 الشهر ده':po===addMonths(ym,1)?' ⏳ الشهر الجاي':'')+'</div>'
        + (duplicated(j)?'<div class="meta">ℹ️ متسجلة كمان في الالتزامات، فبتتحسب من هناك بس.</div>':'')
        + '<div style="display:flex;gap:6px;margin-top:4px;">'
        + (active(j,ym) ? '<button type="button" class="btn sm '+(isPaid?'outline':'accent')+'" style="margin:0;" onclick="jameya.pay('+id+')">'+(isPaid?'↩️ إلغاء دفع الشهر':'✅ دفعت هذا الشهر')+'</button>' : '')
        + '<button type="button" class="btn sm outline" style="width:auto;margin:0;" aria-label="حذف" onclick="jameya.remove('+id+')">🗑️</button></div></div>';
    }).join('');
  }
  function save(){ saveDB(); render(); }

  window.jameya = {
    render: render,
    add: function(){
      var name = $('jm_name').value.trim(), inst = Number($('jm_inst').value), months = Math.floor(Number($('jm_months').value)),
        start = $('jm_start').value, turn = Math.floor(Number($('jm_turn').value)), day = Math.floor(Number($('jm_day').value)||1),
        before = Math.floor(Number($('jm_before').value)||0);
      if(!name || !(inst>0) || !(months>0) || !/^\d{4}-\d{2}$/.test(start)){ toast('أكمل الاسم والقسط وعدد الأشهر وشهر البداية'); return; }
      if(!(turn>=1 && turn<=months)){ toast('دورك لازم يكون من ١ لعدد الأشهر'); return; }
      if(before<0 || before>months){ toast('عدد الأقساط المدفوعة غير صحيح'); return; }
      var paid = []; for(var i=0;i<before;i++) paid.push(addMonths(start,i));
      list().push({id:uid(), name:name, installment:inst, months:months, startYM:start, myTurn:turn, dueDay:Math.min(28,Math.max(1,day)), paid:paid});
      ['jm_name','jm_inst','jm_months','jm_turn','jm_before'].forEach(function(i){ $(i).value=''; });
      save(); toast('✅ اتضافت الجمعية');
    },
    pay: function(id){
      var j = find(id); if(!j) return;
      var ym = todayStr().slice(0,7), i = j.paid.indexOf(ym);
      if(i>=0) j.paid.splice(i,1); else j.paid.push(ym);
      save();
    },
    remove: function(id){
      var j = find(id); if(!j) return;
      db.jameyas = list().filter(function(x){ return x.id!==id; });
      setUndo('حذف جمعية', function(){ if(!find(id)){ list().push(j); save(); } });
      save();
    }
  };

  // القسط يدخل في المطلوب شهرياً، فتتظبط كل الحسابات المبنية عليه
  var calc = window.calcRequiredDailyCapacity;
  if(typeof calc==='function') window.calcRequiredDailyCapacity = function(){
    var r = calc.apply(this, arguments), m = monthly();
    if(m){ r.loanMonthly += m; var per = m / r.wdays; r.commitmentsPerDay += per; r.total += per; }
    return r;
  };

  function field(id,label,type){ return '<div class="field"><label>'+label+'</label><input id="'+id+'" type="'+type+'"></div>'; }
  function init(){
    var page = $('personalTab-list');
    if(!page || $('jameyaCard')) return;
    var card = document.createElement('div'); card.className = 'card'; card.id = 'jameyaCard'; card.style.marginTop = '10px';
    card.innerHTML = '<h3>🤝 الجمعيات</h3><div id="jmList"></div><details style="margin-top:6px;"><summary style="cursor:pointer;font-weight:700;padding:6px 0;">➕ إضافة جمعية</summary>'
      + field('jm_name','اسم الجمعية','text') + field('jm_inst','القسط الشهري (ج.م)','number') + field('jm_months','عدد الأشهر','number')
      + field('jm_start','شهر البداية','month') + field('jm_turn','دورك في القبض (رقم الشهر)','number') + field('jm_day','يوم الدفع (١ إلى ٢٨)','number')
      + field('jm_before','أقساط دفعتها قبل الآن','number')
      + '<button type="button" class="btn accent" onclick="jameya.add()">حفظ الجمعية</button></details>';
    page.appendChild(card);
    var orig = window.renderPersonalPage;
    if(typeof orig==='function') window.renderPersonalPage = function(){ var r = orig.apply(this, arguments); render(); return r; };
    if(db) render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
