/* feature-orders-tidy.js — صفحة الطلبات: زر الخطوة التالية، كارت أقصر، تحديد عند الطلب، وعدد على الأزرار.
   مفيش حذف لأي وظيفة. لإلغائه: شيله من boot-loader.js */
(function(){
  var n = function(v){ return fmtAmount(v); };
  var css = document.createElement('style');
  css.textContent = '#ordersList .card>.btn-row>.btn{padding:7px 6px!important;font-size:12.5px!important;min-height:0!important;height:auto!important}'
    + '#ordersList:not(.bulk-on) .card>label:has(.bulkChk){display:none!important}'
    + '#ordersList .next-step{width:100%;margin:8px 0 10px;padding:18px 10px!important;font-size:20px!important;font-weight:800;min-height:64px}'
    + '#ordersList .money-line{margin:8px 0 0;font-size:14px;font-weight:700;text-align:center}'
    // أربع حالات في صف واحد، والأداتين في صف تحتهم
    + '#orderStatusFilters{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px!important;overflow:visible!important}'
    + '#orderStatusFilters>.btn{margin:0!important;padding:7px 2px!important;min-width:0!important;min-height:0!important;height:auto!important;width:100%!important;font-size:11.5px!important;line-height:1.3!important;white-space:normal!important}'
    + '#orderStatusFilters>.btn:nth-child(n+5){grid-column:span 2}'
    + '#bulkToggle{margin:0 0 8px}';
  document.head.appendChild(css);

  // الخطوة الجاية حسب حالة الطلب
  function nextStep(o){
    var left = Math.max(0, orderRemaining(o));
    if(o.status==='تم التسليم') return left ? ['openPaymentModal','💵 دفعة — باقي '+n(left)] : null;
    if(o.status==='جاهز للتسليم') return left ? ['payAndDeliver','✅ استلم ودفع '+n(left)] : ['markOrderDelivered','✅ اتسلّم'];
    if(o.hold) return ['openResumeModal','▶️ استئناف'];
    return o.cutAt ? ['finishToReady','🧵 خلصت ← جاهز + إشعار'] : ['toggleCut','✂️ اتقص'];
  }

  window.orderNextStep = nextStep;

  function cards(list){
    Array.prototype.forEach.call(list.querySelectorAll('.card[data-order-id]'), function(card){
      var o = db.orders.find(function(x){ return x.id===card.getAttribute('data-order-id'); });
      var row = card.querySelector(':scope > .btn-row');
      if(!o || !row || card.querySelector(':scope > .next-step')) return;
      var step = nextStep(o);
      if(!step) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn sm accent next-step'; b.textContent = step[1];
      b.addEventListener('click', function(){ window[step[0]](o.id); });
      card.insertBefore(b, row);
      var extras = (o.items||[]).reduce(function(out,it){ return out.concat((it.addons||[]).map(function(a){ return a.name+' ('+it.type+')'; })); }, []);
      if(extras.length){
        var ex = document.createElement('div');
        ex.className = 'money-line';
        ex.textContent = '➕ '+extras.join('، ');
        card.insertBefore(ex, b);
      }
      // تفصيل المبلغ فوق الزر علشان يبان الرقم اللي عليه جه منين
      if(orderTotal(o)>0){
        var line = document.createElement('div');
        line.className = 'money-line';
        line.textContent = 'الإجمالي '+n(orderTotal(o))+' · المدفوع '+n(Number(o.paid)||0)+' · الباقي '+n(Math.max(0, orderRemaining(o)));
        card.insertBefore(line, b);
      }
    });
  }

  // كارت أقصر: الظاهر «فاتورة واتساب» و«المزيد» بس، وباقي الأزرار بتدخل جوه «المزيد»
  function compact(list){
    Array.prototype.forEach.call(list.querySelectorAll('.card[data-order-id]'), function(card){
      var row = card.querySelector(':scope > .btn-row');
      var menu = row && row.querySelector('.card-more-menu');
      if(!menu) return;
      var extra = Array.prototype.filter.call(row.children, function(el){
        var t = el.textContent.trim();
        return el.tagName==='BUTTON' && t!=='⋮ المزيد' && t.indexOf('فاتورة واتساب')<0;
      });
      var statement = card.querySelector(':scope > .sh-statement');
      if(statement) extra.push(statement);
      var first = menu.firstChild;
      extra.forEach(function(b){
        var hidden = b.style.display==='none';
        b.classList.remove('sm','outline','secondary','accent','danger');
        b.style.cssText = 'display:block;width:100%;text-align:start;background:none;border:none;border-bottom:1px solid var(--border);padding:13px 14px;font-size:15px;color:var(--text);border-radius:0;flex:none;';
        if(hidden) b.style.display = 'none';
        menu.insertBefore(b, first);
      });
    });
  }

  function counts(){
    var bar = document.getElementById('orderStatusFilters');
    if(!bar) return;
    [['قيد العمل','قيد العمل'],['جاهز للتسليم','جاهز']].forEach(function(s){
      var btn = bar.querySelector('[onclick="setOrderFilter(\''+s[0]+'\')"]');
      if(!btn) return;
      var text = s[1]+' ('+n(db.orders.filter(function(o){ return o.status===s[0]; }).length)+')';
      if(btn.textContent!==text) btn.textContent = text;
    });
  }

  function bulkToggle(list){
    if(document.getElementById('bulkToggle')) return;
    var b = document.createElement('button');
    b.id = 'bulkToggle'; b.type = 'button'; b.className = 'btn sm outline'; b.textContent = '☑️ تحديد عدة طلبات';
    b.addEventListener('click', function(){
      var on = list.classList.toggle('bulk-on');
      b.textContent = on ? '✕ إلغاء التحديد' : '☑️ تحديد عدة طلبات';
      // عند الإلغاء نشيل العلامات، علشان مايفضلش طلب متحدد وهو مخفي
      if(!on) Array.prototype.forEach.call(list.querySelectorAll('.bulkChk:checked'), function(x){ x.click(); });
    });
    list.parentElement.insertBefore(b, list);
  }

  function init(){
    var list = document.getElementById('ordersList');
    if(!list) return;
    bulkToggle(list);
    var apply = function(){ cards(list); counts(); setTimeout(function(){ compact(list); }, 0); };
    new MutationObserver(apply).observe(list, {childList:true});
    // أزرار بتتضاف للكارت بعد رسمه (زي كشف الحساب)
    new MutationObserver(function(){ compact(list); }).observe(list, {childList:true, subtree:true});
    apply();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
