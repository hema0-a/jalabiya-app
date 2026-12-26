/* feature-type-weights.js — وزن الشغل لكل نوع تفصيل (بيأثر على المواعيد بس، مش على الأسعار) */
(function(){
  var LEVELS = [[0.75,'أخف من العادي'],[1,'عادي'],[1.25,'أتقل شوية (ربع زيادة)'],[1.5,'أتقل (النص زيادة)'],[2,'ضعف الشغل']];

  window.openTypeWeightsModal = function(){
    var list = (db.garmentTypes||[]).slice().sort(function(a,b){ return a.name.localeCompare(b.name,'ar'); });
    if(!list.length){ toast('ضيف أنواع التفصيل الأول من الإعدادات'); return; }
    openModal('<h3>⚖️ وزن الشغل لكل نوع</h3><div class="meta" style="margin-bottom:8px;">قارن وقت الخياطة بسعر النوع: لو بياخد وقت أكتر من سعره، تقّله. السعر والفاتورة مش بيتغيروا.</div>'
      + list.map(function(g){
          var current = typeWeight(g.name);
          return '<div class="field"><label>'+escapeHtml(g.name)+'</label><select class="tw" data-name="'+escapeHtml(g.name)+'">'
            + LEVELS.map(function(l){ return '<option value="'+l[0]+'"'+(l[0]===current?' selected':'')+'>'+l[1]+'</option>'; }).join('')+'</select></div>';
        }).join('')
      + '<button class="btn" onclick="saveTypeWeights()">💾 حفظ</button>');
  };

  window.saveTypeWeights = function(){
    var weights = {};
    Array.prototype.forEach.call(document.querySelectorAll('select.tw'), function(s){
      var v = Number(s.value)||1;
      if(v!==1) weights[s.getAttribute('data-name')] = v;
    });
    db.typeWeights = weights; saveDB(); closeModal(); renderAll();
    toast('اتحفظ — المواعيد الحالية زي ما هي، والحساب الجديد بالأوزان');
  };

  function init(){
    var anchor = document.getElementById('sharePricesBtn') || document.getElementById('garmentTypesList');
    if(anchor && !document.getElementById('typeWeightsBtn')){
      anchor.insertAdjacentHTML('afterend', ' <button id="typeWeightsBtn" class="btn sm outline" style="margin:0 0 8px;" onclick="openTypeWeightsModal()">⚖️ وزن الشغل لكل نوع</button>');
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
