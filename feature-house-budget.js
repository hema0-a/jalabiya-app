/* feature-house-budget.js — حد شهري لمصروف البيت (إجمالي ولكل تصنيف) في «التزاماتي ← مصاريف البيت».
   الحد محفوظ في db.houseBudget. عرض وتنبيه فقط. لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__houseBudgetLoaded) return;
  window.__houseBudgetLoaded = true;

  var CATS = ['أكل','مواصلات','فواتير','صحة','أخرى'];
  function $(id){ return document.getElementById(id); }
  function money(n){ return Math.round(n).toLocaleString('ar-EG')+' ج.م'; }

  function stats(){
    var today = todayStr(), ym = today.slice(0,7), spent = 0, byCat = {};
    (db.houseExpenses||[]).forEach(function(e){
      if(String(e.date||'').slice(0,7)!==ym) return;
      var a = Number(e.amount)||0, c = CATS.indexOf(e.category)>=0 ? e.category : 'أخرى';
      spent += a; byCat[c] = (byCat[c]||0)+a;
    });
    var b = db.houseBudget || {}, total = Number(b.total)||0;
    var p = today.split('-').map(Number), daysLeft = new Date(p[0], p[1], 0).getDate() - p[2] + 1;
    return {spent:spent, byCat:byCat, total:total, cats:b.cats||{}, daysLeft:daysLeft,
      perDay: total ? Math.max(0, total-spent)/daysLeft : 0};
  }
  // 0 عادي · 1 وصل ٨٠٪ · 2 تعدّى الحد
  function level(spent, limit){ return !limit ? 0 : spent>limit ? 2 : spent>=limit*0.8 ? 1 : 0; }
  function levels(){
    var s = stats(), out = {'الإجمالي':level(s.spent, s.total)};
    CATS.forEach(function(c){ out[c] = level(s.byCat[c]||0, Number(s.cats[c])||0); });
    return out;
  }

  function bar(label, spent, limit){
    var l = level(spent, limit), color = l===2 ? 'var(--danger)' : l===1 ? '#C89B2C' : 'var(--ok)';
    return '<div style="margin:8px 0;"><div class="row"><span>'+label+(l===2?' ⚠️ تعدّى الحد':l===1?' ⚠️ قرّب على الحد':'')+'</span><span class="meta">'+money(spent)+' من '+money(limit)+'</span></div>'
      + '<div style="background:var(--stitch,#e5e0d5);border-radius:6px;height:8px;overflow:hidden;"><div style="height:100%;width:'+Math.min(100, spent/limit*100)+'%;background:'+color+';"></div></div></div>';
  }

  function render(){
    var box = $('hbStatus'); if(!box || !db) return;
    var s = stats(), html = '';
    if(s.total){
      html += bar('الإجمالي', s.spent, s.total)
        + '<div class="meta">'+(s.spent>s.total ? 'الزيادة: '+money(s.spent-s.total) : 'الباقي: '+money(s.total-s.spent)+' · المتاح لليوم: '+money(s.perDay))+'</div>';
    }
    CATS.forEach(function(c){ var lim = Number(s.cats[c])||0; if(lim) html += bar(c, s.byCat[c]||0, lim); });
    box.innerHTML = html || '<div class="meta">حدد مبلغاً للشهر لمتابعة المصروف.</div>';
    ['total'].concat(CATS).forEach(function(k){
      var i = $('hb_'+k), v = k==='total' ? s.total : Number(s.cats[k])||0;
      if(i && document.activeElement!==i) i.value = v || '';
    });
  }

  function saveBudget(){
    var cats = {};
    CATS.forEach(function(c){ var v = Number($('hb_'+c).value)||0; if(v>0) cats[c] = v; });
    db.houseBudget = {total:Math.max(0, Number($('hb_total').value)||0), cats:cats};
    saveDB(); render(); toast('تم حفظ الحد ✅');
  }

  // ينبّه لما إضافة مصروف تعدّي ٨٠٪ أو الحد
  function watch(fn){
    return function(){
      var before = levels(), r = fn.apply(this, arguments), after = levels();
      var hit = Object.keys(after).filter(function(k){ return after[k]>before[k]; })[0];
      if(hit) toast(after[hit]===2 ? '⚠️ مصروف البيت ('+hit+') تعدّى الحد' : '⚠️ مصروف البيت ('+hit+') وصل ٨٠٪ من الحد');
      render();
      return r;
    };
  }

  function init(){
    var page = $('personalTab-list');
    if(!page || $('houseBudgetCard')) return;
    var title = Array.prototype.filter.call(page.querySelectorAll(':scope > .section-title'), function(e){ return e.textContent.indexOf('مصاريف البيت')>=0; })[0];
    if(!title) return;
    var card = document.createElement('div'); card.className = 'card'; card.id = 'houseBudgetCard'; card.style.marginBottom = '10px';
    card.innerHTML = '<h3>🎯 حد مصروف البيت هذا الشهر</h3><div id="hbStatus"></div>'
      + '<details style="margin-top:6px;"><summary style="cursor:pointer;font-weight:700;padding:6px 0;">تعديل الحد</summary>'
      + ['total'].concat(CATS).map(function(k){ return '<div class="field"><label>'+(k==='total'?'الإجمالي (ج.م)':k+' (اختياري)')+'</label><input id="hb_'+k+'" type="number" inputmode="decimal" min="0"></div>'; }).join('')
      + '<button type="button" class="btn accent" id="hb_save">حفظ الحد</button></details>';
    title.insertAdjacentElement('afterend', card);
    $('hb_save').addEventListener('click', saveBudget);
    ['renderPersonalPage','renderHouseExpenses'].forEach(function(n){
      var orig = window[n]; if(typeof orig!=='function') return;
      window[n] = function(){ var r = orig.apply(this, arguments); render(); return r; };
    });
    if(typeof window.saveHouseExpense==='function') window.saveHouseExpense = watch(window.saveHouseExpense);
    if(window.shopping) window.shopping.record = watch(window.shopping.record);
    if(db) render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
