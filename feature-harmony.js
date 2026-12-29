/* feature-harmony.js — ربط الأقسام: الاسم يفتح ملف العميل من أي مكان، والمديونيات بنفس المعنى في كل صفحة */
(function(){
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };
  var css = document.createElement('style');
  css.textContent = '.cust-link{cursor:pointer;text-decoration:underline dotted;text-underline-offset:4px}';
  document.head.appendChild(css);

  // مين العميل اللي الاسم ده بتاعه؟
  function customerOf(el){
    var card = el.closest('[data-order-id]');
    if(card){
      var o = db.orders.find(function(x){ return x.id===card.getAttribute('data-order-id'); });
      if(o) return customerById(o.customerId);
    }
    var copy = el.cloneNode(true);
    Array.prototype.forEach.call(copy.querySelectorAll('button,.avatar,.avatar-chip,[class*="avatar"]'), function(x){ x.remove(); });
    var text = copy.textContent.trim();
    var same = db.customers.filter(function(c){ return c.name && c.name.trim()===text; });
    return same.length===1 ? same[0] : null; // لو فيه اسمين متطابقين مانخمنش
  }

  var AREAS = ['ordersList','deliveriesList','homeWidgetsContainer','debtsList','lastPayments'];
  function nameElement(target){
    var el = target.closest && target.closest('.name-row, b');
    if(!el || target.closest('button,a,input,select,label,summary')) return null;
    return AREAS.some(function(id){ var a = document.getElementById(id); return a && a.contains(el); }) ? el : null;
  }
  function underline(){
    AREAS.forEach(function(id){
      var area = document.getElementById(id); if(!area) return;
      Array.prototype.forEach.call(area.querySelectorAll('.name-row, b'), function(el){
        if(!el.classList.contains('cust-link') && !el.closest('button,summary') && customerOf(el)) el.classList.add('cust-link');
      });
    });
  }

  // نفس الأساس في كل الصفحات: اللي مستحق دلوقتي (جاهز ومتسلم) واللي على شغل لسه ما خلصش
  function debtSplit(){
    var list = document.getElementById('debtsList'); if(!list) return;
    var due = 0, working = 0;
    db.orders.forEach(function(o){
      var left = Math.max(0, orderRemaining(o));
      if(o.status==='جاهز للتسليم' || o.status==='تم التسليم') due += left; else working += left;
    });
    var box = document.getElementById('finDebtSplit');
    if(!box){
      box = document.createElement('div'); box.id = 'finDebtSplit'; box.className = 'card'; box.style.marginBottom = '10px';
      list.parentElement.insertBefore(box, list);
    }
    box.innerHTML = '<div class="row"><span>💰 مستحق دلوقتي (جاهز ومتسلّم)</span><b style="color:var(--danger);">'+n(due)+' ج.م</b></div>'
      + '<div class="row" style="margin-top:6px;"><span>🧵 على طلبات لسه تحت التفصيل</span><b>'+n(working)+' ج.م</b></div>';
  }

  function refresh(){ underline(); debtSplit(); }
  function init(){
    document.addEventListener('click', function(e){
      var el = nameElement(e.target); if(!el) return;
      var c = customerOf(el); if(!c) return;
      e.preventDefault(); e.stopPropagation();
      openCustomerHistory(c.id);
    }, true);
    var timer;
    var later = function(){ clearTimeout(timer); timer = setTimeout(refresh, 150); };
    AREAS.forEach(function(id){
      var a = document.getElementById(id);
      if(a) new MutationObserver(later).observe(a, {childList:true, subtree:true});
    });
    refresh();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
