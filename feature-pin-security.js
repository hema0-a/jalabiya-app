/* ============================================================
   feature-pin-security.js — تقوية الأرقام السرية

   1) إصلاح خلل: بطاقات «رقم المدير / الاستقبال / المالية» (patches-cloud-admin.js)
      كانت بتعرض «✅ تم الحفظ» وبتكتب null في البيانات لأن دالة sha256 مش موجودة في
      النسخة دي — يعني وضع المدير والاستقبال ما كانش ينفع يتفعّل، وبطاقة المالية
      الإضافية كانت بتمسح رقم المالية الموجود. دلوقتي بتتحفظ صح وبتعرض الحالة الحقيقية.
   2) بوابة صفحة المالية: قفل مؤقت بعد المحاولات الغلط (5 ← 30 ثانية، 10 ← دقيقتين،
      15 ← 5 دقايق) — نفس سياسة قفل التطبيق (pin-lockout.js). الحالة محفوظة على الجهاز.
   3) رقم المالية يقبل من 4 لـ 6 أرقام (الأرقام القديمة ذات الـ4 تفضل شغالة).
   4) تنبيه لصاحب الورشة لو رقم قفل التطبيق لسه الافتراضي 0000 (يتأجّل 30 يوم).

   مش بنلمس شاشة قفل التطبيق نفسها (لوحة أرقام 4 خانات + قفلها المؤقت الحالي).
   إضافات فقط: لو الملف ما اتحمّلش التطبيق يرجع للسلوك القديم بالظبط.
   ============================================================ */
(function () {
  if (window.__pinSecurityLoaded) return;
  window.__pinSecurityLoaded = true;

  /* ---------------- أدوات ---------------- */
  function toast(m) { if (typeof window.toast === 'function') window.toast(m); }
  function db() { return window.db || {}; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  /* ---------------- 1) القفل المؤقت لبوابة المالية ---------------- */
  var FKEY = 'jalaba_fin_lockout_v1';
  var DECAY_MS = 15 * 60 * 1000;

  function fload() {
    try {
      var s = JSON.parse(localStorage.getItem(FKEY) || 'null');
      if (s && typeof s === 'object') return { fails: Number(s.fails) || 0, until: Number(s.until) || 0, last: Number(s.last) || 0 };
    } catch (e) { /* تجاهل */ }
    return { fails: 0, until: 0, last: 0 };
  }
  function fsave(s) { try { localStorage.setItem(FKEY, JSON.stringify(s)); } catch (e) { /* تجاهل */ } }
  function fclear() { try { localStorage.removeItem(FKEY); } catch (e) { /* تجاهل */ } }
  function lockSeconds(n) { return n >= 15 ? 300 : n >= 10 ? 120 : n >= 5 ? 30 : 0; }
  function fmtSecs(s) { return s >= 60 ? Math.ceil(s / 60) + ' دقيقة' : s + ' ثانية'; }

  window.openFinanceGate = function (targetPage) {
    var target = targetPage || 'finance';
    window.openModal(
      '<div class="modal-head"><h3>💰 الصفحة محمية</h3><button class="modal-close" onclick="closeModal()">✕</button></div>' +
      '<div style="padding:4px 2px 14px;font-size:14px;line-height:1.7;">الصفحة دي محمية برقم سري منفصل عن رقم قفل التطبيق. اكتب الرقم عشان تكمل.</div>' +
      '<div class="field"><label>رقم سري المالية</label>' +
      '<input type="tel" maxlength="6" id="financeGateInput" inputmode="numeric" autocomplete="off" class="pin-input">' +
      '</div>' +
      '<div id="financeGateError" style="color:var(--danger);font-size:12.5px;min-height:16px;"></div>' +
      '<div class="btn-row">' +
      '<button class="btn outline" id="financeGateCancel">إلغاء</button>' +
      '<button class="btn" id="financeGateOk">دخول</button>' +
      '</div>'
    );

    var input = document.getElementById('financeGateInput');
    var err = document.getElementById('financeGateError');
    if (!input) return;
    input.oninput = function () { this.value = this.value.replace(/\D/g, '').slice(0, 6); };

    function say(t) { if (err) err.textContent = t; }

    function tryEnter() {
      var now = Date.now();
      var s = fload();
      if (s.last && now - s.last > DECAY_MS && s.until <= now) s = { fails: 0, until: 0, last: 0 };

      if (s.until > now) {
        input.value = '';
        say('⚠️ تم إيقاف المحاولات مؤقتًا — انتظر ' + fmtSecs(Math.ceil((s.until - now) / 1000)));
        return;
      }

      var val = (input.value || '').trim();
      if (!val) return; // ضغطة فاضية ما تتحسبش محاولة

      if (window.db && val === String(window.db.financePassword)) {
        fclear();
        window.financeUnlocked = true;
        if (typeof window.updateFinanceLockUI === 'function') window.updateFinanceLockUI();
        window.__skipUnsavedCheckOnce = true;
        try { window.closeModal(); } finally { window.__skipUnsavedCheckOnce = false; }
        window.showPage(target);
        return;
      }

      s.fails += 1;
      s.last = now;
      var secs = lockSeconds(s.fails);
      if (secs) s.until = now + secs * 1000;
      fsave(s);
      input.value = '';
      if (secs) say('⚠️ محاولات كثيرة خاطئة — تم إيقاف المحاولات ' + fmtSecs(secs));
      else if (s.fails >= 3) say('الرقم السري غير صحيح — تبقّى ' + (5 - s.fails) + ' محاولات قبل الإيقاف المؤقت');
      else say('الرقم السري غير صحيح، حاول تاني');
    }

    document.getElementById('financeGateOk').onclick = tryEnter;
    document.getElementById('financeGateCancel').onclick = function () { window.closeModal(); };
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') tryEnter(); });
    setTimeout(function () { if (input) input.focus(); }, 50);
  };

  /* ---------------- 2) رقم المالية الأصلي: يقبل 4 لـ 6 أرقام ---------------- */
  if (typeof window.saveFinancePassword === 'function' && !window.saveFinancePassword.__pinSec) {
    window.saveFinancePassword = function () {
      var el = document.getElementById('fp_new');
      var v = ((el || { value: '' }).value || '').trim();
      if (!/^\d{4,6}$/.test(v)) { toast('لازم من 4 إلى 6 أرقام'); return; }
      window.db.financePassword = v;
      window.financeUnlocked = true;
      window.saveDB();
      window.updateFinanceLockUI();
      window.renderFinancePasswordCard();
      toast('تم الحفظ ✅');
    };
    window.saveFinancePassword.__pinSec = true;
  }

  function widenCoreFinanceCard() {
    var el = document.getElementById('fp_new');
    if (!el) return;
    el.maxLength = 6;
    el.placeholder = '4 إلى 6 أرقام';
    el.oninput = function () { this.value = this.value.replace(/\D/g, '').slice(0, 6); };
  }
  if (typeof window.renderFinancePasswordCard === 'function' && !window.renderFinancePasswordCard.__pinSec) {
    var origCard = window.renderFinancePasswordCard;
    window.renderFinancePasswordCard = function () {
      var r = origCard.apply(this, arguments);
      try { widenCoreFinanceCard(); } catch (e) { /* واجهة فقط */ }
      return r;
    };
    window.renderFinancePasswordCard.__pinSec = true;
  }

  /* ---------------- 3) إصلاح بطاقات المدير / الاستقبال / المالية المُضافة ---------------- */
  var SPECS = [
    { btn: 'saveManagerPinBtn', inp: 'managerPinInput', card: 'managerPinCard', key: 'managerPassword', label: 'وضع المدير', max: 4 },
    { btn: 'saveReceptionPinBtn', inp: 'receptionPinInput', card: 'receptionPinCard', key: 'receptionPassword', label: 'وضع الاستقبال', max: 4 },
    { btn: 'saveFinancePinBtn', inp: 'financePinInput', card: 'financePinCard', key: 'financePassword', label: 'صفحة المالية', max: 6 }
  ];

  function statusText(sp) { return db()[sp.key] ? '✅ مفعّل' : '⚪ غير مفعّل'; }

  function updateStatus(sp) {
    var el = document.getElementById('pinState_' + sp.key);
    if (el) el.textContent = 'الحالة: ' + statusText(sp);
  }

  async function savePin(sp) {
    var inp = document.getElementById(sp.inp);
    if (!inp) return;
    var D = window.db;
    var val = (inp.value || '').trim();

    // فاضي = إلغاء الرقم (زي ما كان مقصود) — لكن بتأكيد عشان ما يتمسحش بالغلط
    if (!val) {
      if (!D[sp.key]) { toast('الرقم مش مفعّل أصلًا — اكتب رقم جديد لتفعيله'); return; }
      var ok = await window.appConfirm('إلغاء رقم ' + sp.label + '؟', { okText: 'نعم، ألغِه', cancelText: 'تراجع', danger: true });
      if (!ok) return;
      D[sp.key] = null;
      window.saveDB();
      if (sp.key === 'financePassword' && typeof window.updateFinanceLockUI === 'function') window.updateFinanceLockUI();
      updateStatus(sp);
      toast('✅ تم إلغاء رقم ' + sp.label);
      return;
    }

    var okFormat = sp.max === 6 ? /^\d{4,6}$/.test(val) : /^\d{4}$/.test(val);
    if (!okFormat) { toast(sp.max === 6 ? 'لازم من 4 إلى 6 أرقام' : 'لازم يكون 4 أرقام بالظبط، أو سيبه فاضي'); return; }

    // الأرقام لازم تتميّز عن بعض عشان الدخول يعرف الصلاحية صح
    var owner = String(D.password || '0000');
    if (sp.key === 'managerPassword') {
      if (val === owner) { toast('لازم يكون مختلف عن رقمك الأساسي'); return; }
      if (D.receptionPassword && val === String(D.receptionPassword)) { toast('لازم يكون مختلف عن رقم الاستقبال'); return; }
    } else if (sp.key === 'receptionPassword') {
      if (val === owner) { toast('لازم يكون مختلف عن رقمك الأساسي'); return; }
      if (D.managerPassword && val === String(D.managerPassword)) { toast('لازم يكون مختلف عن رقم المدير'); return; }
    }

    D[sp.key] = val;
    window.saveDB();
    if (sp.key === 'financePassword') {
      window.financeUnlocked = true; // زي بطاقة المالية الأصلية: صاحب الورشة لسه كاتب الرقم
      if (typeof window.updateFinanceLockUI === 'function') window.updateFinanceLockUI();
      if (typeof window.renderFinancePasswordCard === 'function') window.renderFinancePasswordCard();
    }
    inp.value = '';
    updateStatus(sp);
    toast('✅ تم حفظ رقم ' + sp.label);
  }

  function fixInjectedCards() {
    SPECS.forEach(function (sp) {
      var b = document.getElementById(sp.btn), i = document.getElementById(sp.inp);
      if (!b || !i) return;
      if (!b.__pinFixed) {
        b.__pinFixed = true;
        b.onclick = function () { return savePin(sp); };
      }
      i.maxLength = sp.max;
      i.oninput = function () { this.value = this.value.replace(/\D/g, '').slice(0, sp.max); };
      if (sp.max === 6) i.placeholder = '4 إلى 6 أرقام';
      var lab = i.closest('.field') && i.closest('.field').querySelector('label');
      if (lab && sp.max === 6) lab.textContent = 'رقم سري المالية (4 إلى 6 أرقام)';

      var card = document.getElementById(sp.card);
      if (card && !document.getElementById('pinState_' + sp.key)) {
        var p = document.createElement('p');
        p.className = 'meta';
        p.id = 'pinState_' + sp.key;
        var h = card.querySelector('h3');
        if (h && h.nextSibling) h.parentNode.insertBefore(p, h.nextSibling); else card.insertBefore(p, card.firstChild);
      }
      updateStatus(sp);
    });
  }

  if (typeof window.renderSettings === 'function' && !window.renderSettings.__pinSec) {
    var origRS = window.renderSettings;
    window.renderSettings = function () {
      var r = origRS.apply(this, arguments);
      [300, 1000].forEach(function (ms) {
        setTimeout(function () { try { fixInjectedCards(); } catch (e) { console.warn('[pin-security] cards', e); } }, ms);
      });
      return r;
    };
    window.renderSettings.__pinSec = true;
  }

  /* ---------------- 4) تنبيه رقم القفل الافتراضي 0000 ---------------- */
  var DKEY = 'jalaba_defpin_dismissed';
  var SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

  function snoozed() {
    try { var t = Number(localStorage.getItem(DKEY)) || 0; return t && Date.now() - t < SNOOZE_MS; } catch (e) { return false; }
  }

  function injectDefaultPinNotice() {
    var old = document.getElementById('defaultPinBanner');
    if (old) old.remove();
    if (window.userRole !== 'owner') return;
    if (String(db().password || '0000') !== '0000') return;
    if (snoozed()) return;
    var alerts = document.getElementById('homeAlerts');
    if (!alerts) return;
    var b = document.createElement('div');
    b.id = 'defaultPinBanner';
    b.className = 'alert-banner warn';
    b.innerHTML =
      '<span class="ic">🔑</span><div><b>رقم قفل التطبيق لسه الافتراضي (0000)</b>' +
      'أي حد بيعرفه يقدر يدخل على كل بياناتك. غيّره من الإعدادات.' +
      '<div class="btn-row" style="margin-top:8px;">' +
      '<button class="btn sm accent" onclick="goChangeAppPin()">🔑 غيّره الآن</button>' +
      '<button class="btn sm outline" onclick="dismissDefaultPin()">لاحقًا</button>' +
      '</div></div>';
    alerts.appendChild(b);
  }

  window.goChangeAppPin = function () {
    window.showPage('settings');
    setTimeout(function () { toast('غيّر الرقم من بطاقة «تغيير الرقم السري»'); }, 400);
  };
  window.dismissDefaultPin = function () {
    try { localStorage.setItem(DKEY, String(Date.now())); } catch (e) { /* تجاهل */ }
    var el = document.getElementById('defaultPinBanner');
    if (el) el.remove();
  };

  if (typeof window.renderHomeAlerts === 'function' && !window.renderHomeAlerts.__pinSec) {
    var origHA = window.renderHomeAlerts;
    window.renderHomeAlerts = function () {
      var r = origHA.apply(this, arguments);
      try { injectDefaultPinNotice(); } catch (e) { console.warn('[pin-security] notice', e); }
      return r;
    };
    window.renderHomeAlerts.__pinSec = true;
  }
})();
