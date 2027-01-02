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
    'feature-customer-file.js',
    'feature-monthly-report-plus.js',
    'pin-lockout.js',
    'backup-guardian.js',
    'storage-guard.js',
    'customer-picker.js',
    'feature-client-view.js',
    'debt-tracker.js',
    'feature-payment-edit.js',
    'feature-money-check.js',
    'feature-orders-search-filter.js',
    'feature-save-unsaved-fix.js',
    'feature-customjs-guard.js',
    'feature-pin-security.js',
    'feature-delivery-signature.js',
    'feature-reschedule.js',
    'feature-season.js',
    'feature-winback.js',
    'feature-hold.js',
    'feature-emergency.js',
    'feature-delays.js',
    'feature-home-planning.js',
    'feature-home-collapse.js',
    'feature-home-workday.js',
    'feature-order-form-tidy.js',
    'feature-customers-tidy.js',
    'feature-pages-tidy.js',
    'feature-type-weights.js',
    'feature-quick-order.js',
    'feature-day-close.js',
    'feature-old-debt.js',
    'feature-pay-promise.js',
    'feature-home-simple.js',
    'feature-ready-queue.js',
    'feature-meas-groups.js',
    'feature-orders-tidy.js',
    'feature-customer-score.js',
    'feature-deliveries-tidy.js',
    'feature-finance-tabs.js',
    'feature-harmony.js',
    'feature-workers-plus.js',
    'feature-addons.js',
    'feature-wage-check.js',
    'feature-personal-tidy.js',
    'feature-today-page.js',
    'feature-shopping.js',
    'feature-house-budget.js',
    'feature-jameya.js',
    'feature-month-summary.js',
    'feature-lending.js',
    'feature-today-tidy.js',
    'feature-update-bar.js',
    'feature-nav-order.js',
    'feature-start-here.js',
    'feature-pay-receipt.js',
    'feature-health-check.js'
  ];

  // ---------- إعادة تشغيل مستمعات DOMContentLoaded / load ----------
  // السكربتات بتتحمّل هنا بعد ما الصفحة خلصت تحميل، فأحداث DOMContentLoaded وload فاتت.
  // 22 ملف ميزات بتبني واجهتها جواها. فبنجمع المستمعات اللي بتتسجّل، وبعد ما كل السكربتات
  // تتنفّذ بنشغّلها بنفس ترتيب التسجيل — زي ما كان بيحصل بالظبط في التحميل العادي.
  var queued = [], flushed = false, realState = null, hooked = false;   // realState بتتقرأ وقت التشغيل (مش وقت تحميل المحمّل نفسه)
  var origDoc = document.addEventListener, origWin = window.addEventListener;
  function hookEvents() {
    realState = document.readyState;
    if (realState === 'loading') return;                     // لسه الحدث ما فاتش — التحميل العادي يكفي
    hooked = true;
    document.addEventListener = function (type, fn, opts) {
      if (!flushed && type === 'DOMContentLoaded' && fn) { queued.push({ t: document, type: type, fn: fn }); return; }
      return origDoc.apply(this, arguments);
    };
    window.addEventListener = function (type, fn, opts) {
      if (!flushed && type === 'load' && fn && realState === 'complete') { queued.push({ t: window, type: type, fn: fn }); return; }
      return origWin.apply(this, arguments);
    };
    // بعض الملفات بتسأل document.readyState: لو 'loading' بتسجّل مستمع بدل ما تشتغل فورًا — وده الترتيب الأصلي.
    // فنخلّيها تشوف 'loading' لحد ما كل السكربتات تتحمّل، وبعدها نرجّع الحقيقي.
    try { Object.defineProperty(document, 'readyState', { configurable: true, get: function () { return 'loading'; } }); } catch (e) { }
  }
  // تسجيل خدمة العمل من غير إنترنت. لو خدمة الإشعارات هي المسجَّلة بنسيبها (بتستورد sw.js جواها).
  function registerOffline() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.getRegistration().then(function (reg) {
      var w = reg && (reg.installing || reg.waiting || reg.active);
      if (w && w.scriptURL.indexOf('firebase-messaging-sw.js') > -1) return reg.update();
      return navigator.serviceWorker.register('sw.js');
    }).catch(function (e) { console.warn('[boot] تعذّر تسجيل sw.js', e); });
  }

  function flushEvents() {
    registerOffline();
    flushed = true;
    if (hooked) {
      try { delete document.readyState; } catch (e) { }
      try { delete document.addEventListener; delete window.addEventListener; } catch (e) { }
    }
    queued.forEach(function (q) {
      try {
        var ev = new Event(q.type);
        if (typeof q.fn === 'function') q.fn.call(q.t, ev); else if (q.fn && q.fn.handleEvent) q.fn.handleEvent(ev);
      } catch (e) { console.error('[boot] خطأ في مستمع ' + q.type, e); }
    });
    queued = [];
    // ثبّت نقطة الأساس بعد ما كل شيء (ملء الافتراضيات، الميزات) يخلّص إقلاع
    setTimeout(function () { try { if (window.JalabaStore && JalabaStore.available && window.db) JalabaStore.rebaseline(window.db); } catch (e) { } }, 1500);
  }

  function start(loadedDb) {
    window.__jalabaLoadedDb = loadedDb || null;
    hookEvents();
    var remaining = SCRIPTS.length;
    function done() { if (--remaining === 0) flushEvents(); }
    SCRIPTS.forEach(function (src) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;                       // تنفيذ بالترتيب حتى مع التحميل المتوازي
      s.onload = done;
      s.onerror = function () { console.error('[boot] تعذّر تحميل ' + src); (window.__bootFailed = window.__bootFailed || []).push(src); done(); };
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
