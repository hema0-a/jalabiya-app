/* feature-wage-check.js — تنبيه أجور العمال في صفحة المالية (عرض فقط، لا يعدّل أي بيانات).
   لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__wageCheckLoaded) return;
  window.__wageCheckLoaded = true;

  var WORDS = /اجر|اجور|يوميه|مرتب|راتب|قبض/;
  function norm(s){ return String(s||'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').trim(); }
  function days(a,b){ return Math.abs(new Date(a) - new Date(b)) / 86400000; }
  function money(n){ return Math.round(n).toLocaleString('ar-EG')+' ج.م'; }

  // دفعة أجر + مصروف بنفس المبلغ خلال ٣ أيام ووصفه فيه اسم العامل أو كلمة أجر
  function analyze(ym){
    var pays = (db.workerPayments||[]).filter(function(p){ return String(p.date||'').slice(0,7)===ym; });
    var used = {}, dups = [];
    pays.forEach(function(p){
      var w = (db.workers||[]).filter(function(x){ return x.id===p.workerId; })[0];
      var name = norm(w && w.name);
      var e = (db.expenses||[]).filter(function(x){
        var d = norm(x.desc);
        return !used[x.id] && Number(x.amount)===Number(p.amount) && days(x.date,p.date)<=3
          && (WORDS.test(d) || (name && d.indexOf(name)>=0));
      })[0];
      if(e){ used[e.id] = 1; dups.push({expense:e, name:w?w.name:'عامل', amount:Number(p.amount)}); }
    });
    var total = pays.reduce(function(s,p){ return s+Number(p.amount||0); },0);
    var dupTotal = dups.reduce(function(s,d){ return s+d.amount; },0);
    return {total:total, dups:dups, notInExpenses:total-dupTotal};
  }
  window.analyzeWageEntries = analyze;

  function render(){
    var stats = document.getElementById('financeStats');
    if(!stats) return;
    var box = document.getElementById('wageCheckBox');
    if(!box){
      box = document.createElement('div'); box.id = 'wageCheckBox';
      stats.insertAdjacentElement('afterend', box);
    }
    var r = analyze(todayStr().slice(0,7));
    if(!r.total){ box.innerHTML = ''; return; }
    var html = '<div class="card" style="margin-bottom:10px;"><b>👷 أجور العمال المدفوعة هذا الشهر: '+money(r.total)+'</b>';
    if(r.notInExpenses>0) html += '<div class="meta">منها '+money(r.notInExpenses)+' غير مسجلة في المصروفات، و«صافي الشهر» لا يخصمها.</div>';
    if(r.dups.length){
      html += '<div class="meta" style="color:var(--danger);">⚠️ قد تكون مسجلة أيضاً كمصروف (صفحة الاستثمار تخصمها مرتين). راجعها:</div>'
        + r.dups.map(function(d){ return '<div class="meta">• '+escapeHtml(d.name)+' — '+money(d.amount)+' — «'+escapeHtml(d.expense.desc)+'» ('+fmtDate(d.expense.date)+')</div>'; }).join('');
    }
    box.innerHTML = html + '</div>';
  }

  if(typeof window.renderFinance === 'function'){
    var orig = window.renderFinance;
    window.renderFinance = function(){
      var res = orig.apply(this, arguments);
      try { render(); } catch(e) { console.warn('[wage-check]', e); }
      return res;
    };
  }
})();
