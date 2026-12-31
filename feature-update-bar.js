/* feature-update-bar.js — شريط «تحديث الآن» لما نسخة جديدة تتفعّل. ما بيعيدش التحميل من نفسه.
   لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__updateBarLoaded) return;
  window.__updateBarLoaded = true;
  if (!('serviceWorker' in navigator)) return;

  var sw = navigator.serviceWorker;
  var hadController = !!sw.controller;   // أول تثبيت مش «تحديث»

  function show(){
    if(document.getElementById('updateBar')) return;
    var bar = document.createElement('div'); bar.id = 'updateBar';
    bar.style.cssText = 'position:fixed;left:8px;right:8px;bottom:calc(76px + env(safe-area-inset-bottom,0px));z-index:9999;background:#222;color:#fff;border-radius:12px;padding:10px;display:flex;gap:8px;align-items:center;';
    var text = document.createElement('span'); text.style.flex = '1';
    text.textContent = 'نسخة جديدة جاهزة. احفظ ما تكتبه ثم حدّث.';
    var go = document.createElement('button'); go.type = 'button'; go.className = 'btn sm accent'; go.style.cssText = 'width:auto;margin:0;'; go.textContent = 'تحديث الآن';
    var later = document.createElement('button'); later.type = 'button'; later.className = 'btn sm outline'; later.style.cssText = 'width:auto;margin:0;color:#fff;'; later.textContent = 'لاحقاً';
    go.addEventListener('click', apply);
    later.addEventListener('click', function(){ bar.remove(); });
    bar.appendChild(text); bar.appendChild(go); bar.appendChild(later);
    document.body.appendChild(bar);
  }

  // نحفظ الأول، ولو الحفظ فشل ما نعيدش التحميل
  async function apply(){
    try{
      if(typeof flushSaveDB==='function') flushSaveDB();
      if(window.JalabaStore && JalabaStore.available && window.db) await JalabaStore.persist(window.db);
    }catch(e){ console.warn('[update-bar]', e); toast('⚠️ تعذر الحفظ، لم يتم التحديث'); return; }
    window.__reloadApp ? window.__reloadApp() : location.reload();
  }

  sw.addEventListener('controllerchange', function(){ if(hadController) show(); hadController = true; });
  // اسأل عن تحديث لما ترجع للتطبيق
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState!=='visible') return;
    sw.getRegistration().then(function(r){ if(r) return r.update(); }).catch(function(){});
  });
})();
