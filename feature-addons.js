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
