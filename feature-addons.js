/* feature-addons.js — قايمة الإضافات المحفوظة في الإعدادات: إضافة وتعديل سعر ومسح.
   التغيير هنا للطلبات الجديدة بس؛ كل طلب محتفظ بأسعار إضافاته */
(function(){
  if(window.__addonsLoaded) return;
  window.__addonsLoaded = true;

  function list(){ db.addonCatalog = db.addonCatalog || []; return db.addonCatalog; }
  function render(){
    var page = document.getElementById('page-settings');
    if(!page || !window.db) return;
    var box = document.getElementById('addonSettings');
    var wasOpen = box && box.open;
    if(!box){
      box = document.createElement('details');
      box.id = 'addonSettings'; box.className = 'card';
      page.appendChild(box);
    }
    box.innerHTML = '<summary style="cursor:pointer;font-weight:800;">➕ إضافات الأصناف ('+list().length.toLocaleString('ar-EG')+')</summary>'
      + '<div class="meta" style="margin:6px 0;">السعر للقطعة الواحدة. التغيير للطلبات الجديدة بس.</div>'
      + list().map(function(a, i){
          return '<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;"><b style="flex:2;min-width:0;">'+escapeHtml(a.name)+'</b>'
            + '<input type="number" inputmode="decimal" min="0" value="'+Number(a.price)+'" aria-label="سعر '+escapeHtml(a.name)+'" onchange="setAddonPrice('+i+',this.value)" style="flex:1;min-width:0;">'
            + '<button type="button" class="btn sm danger" onclick="removeSavedAddon('+i+')">🗑️</button></div>';
        }).join('')
      + '<div style="display:flex;gap:6px;margin-top:8px;"><input id="f_newAddonName" placeholder="اسم الإضافة" style="flex:2;min-width:0;">'
      + '<input id="f_newAddonPrice" type="number" inputmode="decimal" placeholder="سعر" style="flex:1;min-width:0;">'
      + '<button type="button" class="btn sm" onclick="createSavedAddon()">حفظ</button></div>';
    if(wasOpen) box.open = true;
  }

  window.setAddonPrice = function(i, value){
    var price = value==='' ? NaN : Number(value);
    if(!(price>=0)){ toast('السعر لازم يكون صفر أو أكتر'); render(); return; }
    list()[i].price = price; saveDB(); render(); toast('اتحفظ السعر ✅');
  };
  window.removeSavedAddon = async function(i){
    var a = list()[i]; if(!a) return;
    if(!await appConfirm('تمسح «'+a.name+'» من القايمة؟ الطلبات القديمة مش هتتأثر', {okText:'امسح'})) return;
    db.addonCatalog = list().filter(function(x){ return x.name!==a.name; });
    saveDB(); render();
  };
  window.createSavedAddon = function(){
    var name = document.getElementById('f_newAddonName').value.trim();
    var raw = document.getElementById('f_newAddonPrice').value, price = Number(raw);
    if(!name || raw==='' || !(price>=0)){ toast('اكتب الاسم والسعر'); return; }
    if(list().some(function(a){ return a.name===name; })){ toast('الإضافة دي موجودة، عدّل سعرها'); return; }
    list().push({name:name, price:price}); saveDB(); render();
  };

  /* ---------- سؤال قبل حفظ طلب سعره فاضي أو عدده غلط ---------- */
  function problems(){
    var out = [];
    document.querySelectorAll('#itemsContainer .item-row').forEach(function(row){
      var sel = row.querySelector('.it-type');
      var name = sel.value==='__custom__' ? row.querySelector('.it-custom').value.trim() : (sel.value ? sel.options[sel.selectedIndex].text : '');
      if(!name) return;
      var price = row.querySelector('.it-price').value, qty = Number(row.querySelector('.it-qty').value);
      if(price==='' || Number(price)===0) out.push('«'+name+'» من غير سعر');
      if(!(qty>=1)) out.push('«'+name+'» عدده غلط، وهيتحفظ 1');
    });
    return out;
  }
  var approved = false;
  // بنمسك ضغطة «حفظ» قبل ما توصل للزر، فمفيش أي جزء من الحفظ يبدأ قبل الموافقة
  document.addEventListener('click', function(e){
    var btn = e.target.closest && e.target.closest('[onclick^="saveOrder("]');
    if(!btn || approved) return;
    var list = problems();
    if(!list.length) return;
    e.preventDefault(); e.stopImmediatePropagation();
    appConfirm(list.join('، ')+'. تحفظ كده؟', {okText:'أيوه، احفظ', cancelText:'أرجع أعدّل', danger:false}).then(function(ok){
      if(!ok) return;
      approved = true;
      try{ btn.click(); } finally { approved = false; }
    });
  }, true);

  function init(){
    var orig = window.renderSettings;
    if(typeof orig==='function') window.renderSettings = function(){
      var r = orig.apply(this, arguments);
      try{ render(); }catch(e){ console.warn('[addons]', e); }
      return r;
    };
    if(window.db) render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
