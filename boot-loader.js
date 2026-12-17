/* ============================================================
   boot-loader.js — بيحمّل البيانات من IndexedDB الأول، وبعدين يشغّل
   سكربتات التطبيق بنفس الترتيب القديم بالظبط.
   ------------------------------------------------------------
   ليه؟ core.js وكل الـ patches كانت بتفترض إن db متحمّلة "فورًا" (localStorage
   متزامن)، لكن IndexedDB غير متزامنة. فبنستنى التحميل هنا، وبعدين بنضيف
   السكربتات بـ async=false عشان الترتيب يفضل مضمون (core.js أولًا).
   لو IndexedDB فشلت ⟵ بيكمل عادي والتطبيق يرجع لـ localStorage.
   ============================================================ */
(function () {
  var SCRIPTS = [
    'cloud-sync.js',
    'core.js',
    'patches-core.js',
    'patches-orders.js',
    'patches-finance.js',
    'patches-cloud-admin.js',
    'feature-capacity-reminders.js',
    'feature-today-focus.js',
    'feature-visual-refresh.js',
    'feature-personal-overview.js',
    'feature-personal-controls.js',
    'feature-inventory.js',
    'feature-workers.js',
    'feature-worker-split.js',
    'feature-production-board.js',
    'feature-expenses-filter-compare.js',
    'feature-financial-wellbeing.js',
    'feature-investment-plan.js',
    'feature-financial-overview.js',
    'feature-daily-tips.js',
    'feature-whatif-simulator.js',
    'feature-referrals.js',
    'feature-home-dashboard.js',
    'feature-changelog.js',
    'feature-receptionist-restrict.js',
    'feature-home-redesign.js',
    'feature-craft-visuals-2.js',
    'feature-topbar-and-expenses.js',
    'feature-daily-workplan.js',
    'feature-fabric-calculator.js',
    'feature-partial-delivery.js',
    'pin-lockout.js',
    'backup-guardian.js',
    'storage-guard.js',
    'customer-picker.js'
  ];

  function start(loadedDb) {
    window.__jalabaLoadedDb = loadedDb || null;
    SCRIPTS.forEach(function (src) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;                       // تنفيذ بالترتيب حتى مع التحميل المتوازي
      s.onerror = function () { console.error('[boot] تعذّر تحميل ' + src); };
      document.body.appendChild(s);
    });
  }

  var started = false;
  function once(db) { if (started) return; started = true; start(db); }

  // شبكة أمان: لو IndexedDB علّقت أكتر من 6 ثواني نكمّل بـ localStorage (store-idb.js عنده مهلة 5 ثواني أصلًا)
  var guard = setTimeout(function () { console.warn('[boot] تأخر IndexedDB — نكمّل بـ localStorage'); try { JalabaStore.available = false; } catch (e) { } once(null); }, 6500);

  (window.JalabaStore ? JalabaStore.init() : Promise.resolve(null))
    .catch(function (e) { console.warn('[boot] فشل تحميل التخزين', e); return null; })
    .then(function (db) { clearTimeout(guard); once(db); });
})();
