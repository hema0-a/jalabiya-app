/* feature-home-planning.js — يجمع كروت السعة والعيد ورجّع زبائنك في كارت واحد مطوي
   بينقل الكروت الموجودة بس، من غير ما يغيّر حساباتها. لإلغائه: شيله من boot-loader.js */
(function(){
  var SECTIONS = [
    {id:'delays',   title:'⏰ متابعة التأخير'},
    {id:'capacity', title:'📊 جدولة السعة'},
    {id:'season',   title:'🌙 خطة العيد'},
    {id:'winback',  title:'📣 رجّع زبائنك'}
  ];
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };

  function hint(id){
    try{
      if(id==='delays'){ var d = document.getElementById('widget-delays'); var k = d ? Number(d.getAttribute('data-risk')) : 0; return k ? n(k)+' مهدد' : 'تمام'; }
      if(id==='capacity'){ var p = capacityPlan(); return p.earliest ? 'أقرب موعد '+fmtDate(p.earliest) : 'مفيش موعد متاح'; }
      if(id==='season'){ var s = seasonPlan(); return s.ended ? 'حدد تاريخ العيد' : s.count===0 ? 'اكتمل' : s.count===null ? '' : 'باقي '+n(s.count)+' طلب'; }
      var m = document.querySelector('#widget-winback .meta'); return m ? m.textContent.split(' لم')[0] : '';
    }catch(e){ return ''; }
  }

  function arrange(){
    var container = document.getElementById('homeWidgetsContainer');
    if(!container) return;
    var card = document.getElementById('widget-planning');
    if(!card){
      card = document.createElement('div');
      card.id = 'widget-planning'; card.className = 'home-widget';
      card.innerHTML = '<style>#widget-planning .section-title.plan-inner{display:none}#widget-planning summary{cursor:pointer;padding:11px 0;display:flex;justify-content:space-between;gap:8px}</style>'
        + '<div class="section-title">🗂️ تخطيط الورشة</div>'
        + SECTIONS.map(function(s){
            return '<details id="plan-'+s.id+'" style="border-bottom:1px solid var(--stitch,#e5e0d5);"><summary><b>'+s.title+'</b><span class="meta"></span></summary></details>';
          }).join('');
    }
    SECTIONS.forEach(function(s){
      var w = document.getElementById('widget-'+s.id);
      var box = card.querySelector('#plan-'+s.id);
      if(w && w.parentNode!==box){
        var t = w.querySelector('.section-title'); if(t) t.classList.add('plan-inner');
        box.appendChild(w);
      }
      box.style.display = w ? '' : 'none';
      box.querySelector('summary .meta').textContent = hint(s.id);
    });
    // بعد «خطة النهاردة» لو ظاهرة، وإلا في آخر الرئيسية
    var today = document.getElementById('widget-today');
    if(today && today.parentNode===container) container.insertBefore(card, today.nextSibling);
    else container.appendChild(card);
  }

  function wrap(name){
    var orig = window[name];
    if(typeof orig!=='function') return;
    window[name] = function(){ var r = orig.apply(this, arguments); arrange(); return r; };
  }
  function init(){ wrap('renderHome'); wrap('applyHomeWidgetsLayout'); arrange(); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
