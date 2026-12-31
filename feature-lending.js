/* feature-lending.js — دفتر السلف الشخصية (ليا وعليا) في «التزاماتي ← السجل والقروض». محفوظ في db.lending.
   السلف مش دخل ولا مصروف، فما بتدخلش في أي حساب ربح. لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__lendingLoaded) return;
  window.__lendingLoaded = true;

  function $(id){ return document.getElementById(id); }
  function money(n){ return (Math.round(n*100)/100).toLocaleString('ar-EG')+' ج.م'; }
  function list(){ if(!Array.isArray(db.lending)) db.lending = []; return db.lending; }
  function find(id){ return list().filter(function(x){ return x.id===id; })[0]; }
  function rest(r){ return Math.round((r.amount - r.payments.reduce(function(s,p){ return s+p.amount; },0))*100)/100; }
  function save(){ saveDB(); render(); }

  // لصفحة «يومي»: اللي ميعاده خلال ٧ أيام أو فات ولسه له باقي
  window.lendingDue = function(limit){
    return ((db&&db.lending)||[]).filter(function(r){ return r.due && r.due<=limit && rest(r)>0; }).map(function(r){
      return {name:(r.dir==='lent' ? 'تحصيل سلفة من ' : 'سداد سلفة لـ ')+r.person, amount:rest(r), date:r.due};
    });
  };

  function row(r){
    var id = "'"+escapeHtml(r.id)+"'", left = rest(r);
    return '<div style="padding:8px 0;border-top:1px solid var(--stitch,#e5e0d5);"><div class="row"><b>'+escapeHtml(r.person)+'</b><b>'+(left>0?money(left):'✅ خالص')+'</b></div>'
      + '<div class="meta">'+(r.dir==='lent'?'ليا عنده':'عليا له')+' · أصل المبلغ '+money(r.amount)+' · '+fmtDate(r.date)+(r.due?' · الميعاد '+fmtDate(r.due):'')+'</div>'
      + r.payments.map(function(p){ return '<div class="meta">↳ سداد '+money(p.amount)+' في '+fmtDate(p.date)+'</div>'; }).join('')
      + '<div style="display:flex;gap:6px;margin-top:4px;">'
      + (left>0 ? '<input id="ld_pay_'+escapeHtml(r.id)+'" type="number" inputmode="decimal" min="0" placeholder="مبلغ السداد" style="flex:1;"><button type="button" class="btn sm accent" style="width:auto;margin:0;" onclick="lending.pay('+id+')">سجّل</button>' : '')
      + '<button type="button" class="btn sm outline" style="width:auto;margin:0;" aria-label="حذف" onclick="lending.remove('+id+')">🗑️</button></div></div>';
  }
  function render(){
    var box = $('ldList'); if(!box || !db) return;
    var all = db.lending || [];
    var total = function(d){ return all.filter(function(r){ return r.dir===d; }).reduce(function(s,r){ return s+rest(r); },0); };
    box.innerHTML = (all.length ? '<div class="row"><span>ليا عند الناس</span><b style="color:var(--ok)">'+money(total('lent'))+'</b></div><div class="row"><span>عليا للناس</span><b style="color:var(--danger)">'+money(total('borrowed'))+'</b></div>' : '')
      + all.slice().sort(function(a,b){ return (rest(b)>0)-(rest(a)>0) || String(b.date).localeCompare(String(a.date)); }).map(row).join('');
  }

  window.lending = {
    render: render,
    add: function(){
      var person = $('ld_person').value.trim(), amount = Number($('ld_amount').value);
      if(!person || !(amount>0)){ toast('اكتب الاسم والمبلغ'); return; }
      list().push({id:uid(), person:person, dir:$('ld_dir').value, amount:amount, date:$('ld_date').value||todayStr(), due:$('ld_due').value, payments:[]});
      $('ld_person').value = ''; $('ld_amount').value = ''; $('ld_due').value = '';
      save(); toast('✅ اتسجلت');
    },
    pay: function(id){
      var r = find(id), input = $('ld_pay_'+id); if(!r || !input) return;
      var amount = Number(input.value);
      if(!(amount>0)){ toast('أدخل مبلغاً صحيحاً'); return; }
      if(amount>rest(r)){ toast('المبلغ أكبر من الباقي ('+money(rest(r))+')'); return; }
      var p = {id:uid(), amount:amount, date:todayStr()};
      r.payments.push(p);
      setUndo('سداد سلفة', function(){ var x = find(id); if(x){ x.payments = x.payments.filter(function(y){ return y.id!==p.id; }); save(); } });
      save();
    },
    remove: function(id){
      var r = find(id); if(!r) return;
      db.lending = list().filter(function(x){ return x.id!==id; });
      setUndo('حذف سلفة', function(){ if(!find(id)){ list().push(r); save(); } });
      save();
    }
  };

  function field(id,label,type){ return '<div class="field"><label>'+label+'</label><input id="'+id+'" type="'+type+'"></div>'; }
  function init(){
    var page = $('personalTab-list');
    if(!page || $('lendingCard')) return;
    var card = document.createElement('div'); card.className = 'card'; card.id = 'lendingCard'; card.style.marginTop = '10px';
    card.innerHTML = '<h3>🤲 دفتر السلف</h3><div id="ldList"></div><details style="margin-top:6px;"><summary style="cursor:pointer;font-weight:700;padding:6px 0;">➕ إضافة سلفة</summary>'
      + field('ld_person','الاسم','text') + field('ld_amount','المبلغ (ج.م)','number')
      + '<div class="field"><label>النوع</label><select id="ld_dir"><option value="lent">ليا (أنا سلّفته)</option><option value="borrowed">عليا (أنا استلفت)</option></select></div>'
      + field('ld_date','تاريخ السلفة','date') + field('ld_due','ميعاد السداد (اختياري)','date')
      + '<button type="button" class="btn accent" onclick="lending.add()">حفظ</button></details>';
    page.appendChild(card);
    var orig = window.renderPersonalPage;
    if(typeof orig==='function') window.renderPersonalPage = function(){
      var r = orig.apply(this, arguments), a = document.activeElement;
      if(!(a && String(a.id).indexOf('ld_pay_')===0)) render();
      return r;
    };
    if(db) render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
