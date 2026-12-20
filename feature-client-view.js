/* ============================================================
   feature-client-view.js — تطوير «وضع عرض للعميل» 👁️
   ------------------------------------------------------------
   الهدف: لما تدّي الموبايل للعميل يشوف الطلبات والمواعيد والعملاء
   من غير ما يشوف أي فلوس أو مديونيات أو حاجة شخصية.

   اللي بيعمله لما الوضع يشتغل (html.display-mode):
   1) يخفي صفحات: المالية / العمال / الاستثمار / النظرة المالية /
      مصروفات / التزاماتي — من القائمة الجانبية ومن أي زرار بيفتحها،
      وأي محاولة لفتحها بترجّعك للرئيسية.
   2) يخفي كل مبلغ (ج.م) وكل رقم جنبه كلمة مالية (مدفوع، سعر، ربح...)
      في أي شاشة ونافذة وتنبيه — ويرجّعها زي ما كانت لما الوضع يتقفل.
   3) يخفي بالكامل أسطر وبطاقات المديونية والمتبقي والمدفوع
      والنصائح المالية وأقساط/قروض/ادخار.
   4) يغطّي حقول الأرقام (مبالغ الإدخال) بتمويه.
   5) الخروج من الوضع بيطلب الرقم السري (عشان العميل ما يقفلوش).

   ✅ إضافة فقط: مبيعدّلش بيانات ولا بيحفظ حاجة في db.
   لإلغائه: احذف 'feature-client-view.js' من boot-loader.js.
   ============================================================ */
(function () {
  'use strict';
  if (window.__clientViewLoaded) return;
  window.__clientViewLoaded = true;

  var ROOT = document.documentElement;
  var MASK = '••••';
  var REQUIRE_PIN_TO_EXIT = true;     // غيّرها لـ false لو عايز الخروج بدون رقم سري

  /* الصفحات الحساسة (ids في الـ showPage) */
  var HIDDEN_PAGES = ['finance', 'workers', 'investment', 'financial-overview', 'expenses', 'personal'];

  /* ───────────── أنماط النص ───────────── */
  var DIGITS = '[\\d٠-٩]';
  var NUM_RE_SRC = DIGITS + '+(?:[.,٬٫،]' + DIGITS + '+)*';
  // تاريخ/وقت (يتسيب زي ما هو): 18/08/2026 — 2026-08-01 — 10:30
  var DATE_RE_SRC = DIGITS + '{1,4}[\\/\\-:]' + DIGITS + '{1,2}(?:[\\/\\-:]' + DIGITS + '{1,4})?';
  var DIGIT_TOKEN_RE = new RegExp('(' + DATE_RE_SRC + ')|(' + NUM_RE_SRC + ')', 'g');
  var HAS_DIGIT_RE = /[\d٠-٩]/;

  // عملة
  var UNIT_RE = /ج\s?\.?\s?م|جنيه|جنية|EGP|\bL\.?E\b/i;
  // كلمات مالية: لو ظهرت جنب أرقام نخفي الأرقام
  var MONEY_KW_RE = /مدفوع|المدفوع|دفعة|دفعات|مبلغ|المبلغ|سعر|السعر|أسعار|رصيد|صافي|ربح|أرباح|تكلفة|تكلفه|قسط|أقساط|خصم|ضريبة|عربون|مصروف|مصاريف|إيراد|ايراد|دخل|تحصيل|حصّلت|حصلت|مطلوب|المطلوب|ادخار|هدف|قرض|قروض|فائدة|أجر|أجور|مرتب|راتب|عمولة|ميزانية|استثمار|إجمالي المبيعات|الإجمالي|مستحق/;
  // كلمات لازم يتخفّى السطر كله (مديونية / شخصي / مالي)
  var HIDE_KW_RE = /مديون|ديون|دين\s|متأخرات|متبقي|المتبقي|المتبقى|باقي\s|غير مدفوع|مدفوع|المدفوع|مسدد|سداد|خالص|عربون|رصيد|صافي|إيراد|ايراد|قرض|قروض|فائدة|ادخار|طوارئ|استثمار|التزاماتي|التزامات|قسط|أقساط|ميزانية|راتب|مرتب|احتياجك|ربح|أرباح|مصروف|مصاريف|هدف شهري|هدف مالي/;

  /* أقرب حاوية يتخفّى كلها لما نلاقي مالية */
  var HIDE_BLOCK_SEL = '.alert-banner, .stat-card, .dash-cell, .meta, tr, li';
  /* حاويات مش ممكن نخفيها (هتبوظ الواجهة) */
  var NEVER_HIDE_IDS = { toast: 1, modalBox: 1, modalOverlay: 1, app: 1, ordersList: 1, customersList: 1, cvPinOverlay: 1 };

  /* ───────────── CSS ───────────── */
  function injectStyle() {
    if (document.getElementById('clientViewStyle')) return;
    var sels = [];
    HIDDEN_PAGES.forEach(function (p) {
      sels.push('html.display-mode [data-page="' + p + '"]');
      sels.push('html.display-mode [onclick*="showPage(\'' + p + '\')"]');
      sels.push('html.display-mode #page-' + p);
    });
    var css = sels.join(',\n') + '{ display:none !important; }\n' + [
      '[data-cv-hide="1"]{ display:none !important; }',
      'html.display-mode input[type="number"], html.display-mode input[inputmode="decimal"]{ filter:blur(6px); }',
      '#cvPinOverlay{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:20px;}',
      '#cvPinBox{background:var(--card,#fff);color:var(--text,#222);border-radius:18px;padding:22px 20px;width:100%;max-width:320px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.35);}',
      '#cvPinBox h3{margin:0 0 6px;font-size:17px;}',
      '#cvPinBox p{margin:0 0 14px;font-size:13px;opacity:.75;}',
      '#cvPinInput{width:100%;box-sizing:border-box;text-align:center;letter-spacing:10px;font-size:22px;padding:10px;border:1.5px solid var(--border,#ccc);border-radius:12px;direction:ltr;background:transparent;color:inherit;}',
      '#cvPinErr{color:#c0392b;font-size:12.5px;min-height:18px;margin:8px 0 4px;}',
      '#cvPinBox .cvrow{display:flex;gap:8px;margin-top:6px;}',
      '#cvPinBox button{flex:1;padding:11px;border-radius:12px;border:0;font-size:15px;font-family:inherit;cursor:pointer;}',
      '#cvPinOk{background:var(--primary,#1F6D57);color:#fff;}',
      '#cvPinCancel{background:var(--card-alt,#eee);color:inherit;}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'clientViewStyle';
    st.textContent = css;
    document.head.appendChild(st);
  }

  /* ───────────── حالة التخبئة (للاسترجاع) ───────────── */
  var maskedNodes = new Map();   // textNode -> { orig, masked }
  var hiddenEls = new Set();     // عناصر اتحطّ عليها data-cv-hide
  var active = false;

  function inOwnUi(node) {
    var el = node.nodeType === 1 ? node : node.parentElement;
    return !!(el && el.closest && el.closest('#cvPinOverlay'));
  }

  function maskDigits(str) {
    return str.replace(DIGIT_TOKEN_RE, function (m, date) { return date ? m : MASK; });
  }

  var LETTER_RE = /[A-Za-z\u0621-\u064A]/;

  function contextText(textNode) {
    // لو النص فيه كلام لوحده (مثلاً «مينا (2 طلب)») ما نطلعش لفوق — عشان ما نلخبطش الأعداد العادية.
    // لو النص رقم بس (<b>٣٠٠</b>) نطلع لأقرب حاوية صغيرة فيها كلمة («المتبقي: … ج.م»).
    var ctx = textNode.data;
    if (LETTER_RE.test(ctx)) return ctx;
    var el = textNode.parentElement;
    for (var i = 0; i < 3 && el && el !== document.body; i++) {
      var tc = el.textContent || '';
      if (tc.length > 120) break;
      ctx = tc;
      if (LETTER_RE.test(tc)) break;      // لقينا حاوية فيها كلام — كفاية
      el = el.parentElement;
    }
    return ctx;
  }

  function isPureMoney(t) {
    var r = t.replace(DIGIT_TOKEN_RE, '').replace(new RegExp(UNIT_RE.source, 'gi'), '').replace(/[\s\/\-%()+:،,.•]/g, '');
    return r === '';
  }

  function isUnitOnly(t) {
    return new RegExp('^\\s*(?:' + UNIT_RE.source + ')\\s*$', 'i').test(t);
  }

  function hideTarget(textNode) {
    var el = textNode.parentElement;
    if (!el) return null;
    var blk = el.closest(HIDE_BLOCK_SEL);
    var target = blk || el;
    // ماينفعش نخفي حاويات رئيسية
    if (!target || target === document.body || target === ROOT) return null;
    if (target.id && NEVER_HIDE_IDS[target.id]) return null;
    if (target.classList && (target.classList.contains('page') || target.classList.contains('card') ||
        target.classList.contains('modal-box') || target.classList.contains('home-widget'))) return null;
    if ((target.textContent || '').length > 220) return null;
    return target;
  }

  function hideEl(el) {
    if (el.getAttribute('data-cv-hide') === '1') return;
    el.setAttribute('data-cv-hide', '1');
    hiddenEls.add(el);
  }

  function processTextNode(n) {
    var rec = maskedNodes.get(n);
    if (rec && n.data === rec.masked) return;          // معالَج بالفعل
    if (rec) maskedNodes.delete(n);                    // التطبيق غيّر النص — نعالجه من جديد
    var t = n.data;
    if (!t || !t.trim()) return;
    var par = n.parentElement;
    if (!par) return;
    var tag = par.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'NOSCRIPT') return;
    if (inOwnUi(n)) return;

    var hasDigit = HAS_DIGIT_RE.test(t);
    var unitHere = UNIT_RE.test(t);
    var hideHere = HIDE_KW_RE.test(t);

    // 1) سطر مديونية/شخصي → نخفي الحاوية كلها
    if (hideHere || (unitHere && par.closest('.stat-card, .dash-cell'))) {
      var tgt = hideTarget(n);
      if (tgt) { hideEl(tgt); return; }
    }

    // وحدة العملة لوحدها («ج.م») → نفضّي النص
    if (!hasDigit && isUnitOnly(t)) {
      maskedNodes.set(n, { orig: t, masked: '' });
      n.data = '';
      return;
    }

    if (!hasDigit) return;

    // مبلغ لوحده في عنصر لوحده (<b>٣٠٠</b> / «٥٠٠ / ٥٠٠ ج.م (100%)») → نخفي العنصر بدل نقط
    if ((unitHere || MONEY_KW_RE.test(contextText(n)) || UNIT_RE.test(contextText(n))) && isPureMoney(t)) {
      var pe = par;
      var okEl = pe && pe !== document.body && !(pe.id && NEVER_HIDE_IDS[pe.id]) &&
        !(pe.classList && (pe.classList.contains('page') || pe.classList.contains('card') || pe.classList.contains('modal-box') || pe.classList.contains('home-widget'))) &&
        (pe.textContent || '').trim() === t.trim();
      if (okEl) { hideEl(pe); return; }
    }

    // 2) رقم فلوس → نغطّي الأرقام
    var ctx = (unitHere || MONEY_KW_RE.test(t)) ? t : contextText(n);
    if (unitHere || MONEY_KW_RE.test(ctx) || UNIT_RE.test(ctx) || HIDE_KW_RE.test(ctx)) {
      var masked = maskDigits(t);
      if (masked !== t) {
        maskedNodes.set(n, { orig: t, masked: masked });
        n.data = masked;
      }
    }
  }

  function scan(root) {
    if (!root) return;
    if (root.nodeType === 3) { processTextNode(root); return; }
    if (root.nodeType !== 1) return;
    if (inOwnUi(root)) return;
    // صفوف تذكير المديونية (اسم العميل + مبلغ + زر 💬) → نخفيها كلها
    var dr = root.querySelectorAll ? root.querySelectorAll('[onclick*="sendDebtReminder"]') : [];
    for (var k = 0; k < dr.length; k++) hideEl(dr[k].closest('.row') || dr[k]);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n, list = [];
    while ((n = w.nextNode())) list.push(n);
    for (var i = 0; i < list.length; i++) processTextNode(list[i]);
  }

  /* ───────────── مراقبة التغييرات (بدون حلقات) ───────────── */
  var pending = new Set();
  var flushTimer = null;
  var observer = new MutationObserver(function (records) {
    if (!active) return;
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.type === 'childList') {
        for (var j = 0; j < r.addedNodes.length; j++) pending.add(r.addedNodes[j]);
        if (r.target && r.removedNodes.length) pending.add(r.target);  // إعادة كتابة textContent
      } else if (r.type === 'characterData') {
        pending.add(r.target);
      }
    }
    if (!flushTimer) flushTimer = setTimeout(flush, 30);
  });

  function flush() {
    flushTimer = null;
    if (!active) { pending.clear(); return; }
    var items = Array.from(pending);
    pending.clear();
    for (var i = 0; i < items.length; i++) {
      try { scan(items[i]); } catch (e) { /* تجاهل */ }
    }
    observer.takeRecords();    // نتجاهل التغييرات اللي إحنا عملناها
  }

  /* ───────────── تفعيل / إلغاء ───────────── */
  function currentPageHidden() {
    for (var i = 0; i < HIDDEN_PAGES.length; i++) {
      var p = document.getElementById('page-' + HIDDEN_PAGES[i]);
      if (p && p.classList.contains('active')) return true;
    }
    return false;
  }

  function activate() {
    if (active) return;
    active = true;
    injectStyle();
    if (currentPageHidden() && typeof window.showPage === 'function') {
      try { window.showPage('home'); } catch (e) { }
    }
    scan(document.body);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
    observer.takeRecords();
  }

  function deactivate() {
    if (!active) return;
    active = false;
    observer.disconnect();
    pending.clear();
    maskedNodes.forEach(function (rec, node) {
      if (node.data === rec.masked) node.data = rec.orig;     // لو التطبيق غيّره مانلمسوش
    });
    maskedNodes.clear();
    hiddenEls.forEach(function (el) { el.removeAttribute('data-cv-hide'); });
    hiddenEls.clear();
  }

  function syncWithClass() {
    var on = ROOT.classList.contains('display-mode');
    if (on) activate(); else deactivate();
  }

  new MutationObserver(syncWithClass).observe(ROOT, { attributes: true, attributeFilter: ['class'] });

  /* ───────────── منع فتح الصفحات الحساسة ───────────── */
  function wrapShowPage() {
    var orig = window.showPage;
    if (typeof orig !== 'function' || orig.__cvWrapped) return;
    var wrapped = function (name) {
      if (ROOT.classList.contains('display-mode') && HIDDEN_PAGES.indexOf(name) !== -1) {
        if (typeof window.toast === 'function') window.toast('🙈 الصفحة دي مش متاحة في وضع عرض العميل');
        name = 'home';
      }
      return orig.apply(this, [name].concat([].slice.call(arguments, 1)));
    };
    wrapped.__cvWrapped = true;
    window.showPage = wrapped;
  }

  /* ───────────── الرقم السري عند الخروج ───────────── */
  var exitAllowed = false;

  function closePrompt() {
    var o = document.getElementById('cvPinOverlay');
    if (o) o.remove();
  }

  async function checkPass(pass) {
    var real = (window.db && window.db.password) ? window.db.password : '0000';
    if (typeof window.verifyPin === 'function') {
      try { return !!(await window.verifyPin(pass, real)); } catch (e) { }
    }
    return pass === real;
  }

  function askPinThenExit(btn) {
    if (document.getElementById('cvPinOverlay')) return;
    var o = document.createElement('div');
    o.id = 'cvPinOverlay';
    o.innerHTML =
      '<div id="cvPinBox">' +
      '<h3>🔒 الخروج من وضع العميل</h3>' +
      '<p>اكتب الرقم السري لإظهار الأرقام والأسعار</p>' +
      '<input id="cvPinInput" type="password" inputmode="numeric" maxlength="8" autocomplete="off">' +
      '<div id="cvPinErr"></div>' +
      '<div class="cvrow"><button id="cvPinCancel" type="button">إلغاء</button>' +
      '<button id="cvPinOk" type="button">تأكيد</button></div></div>';
    document.body.appendChild(o);
    var inp = document.getElementById('cvPinInput');
    var err = document.getElementById('cvPinErr');
    setTimeout(function () { try { inp.focus(); } catch (e) { } }, 50);

    async function submit() {
      var ok = await checkPass((inp.value || '').trim());
      if (!ok) { err.textContent = 'الرقم السري غير صحيح'; inp.value = ''; inp.focus(); return; }
      closePrompt();
      exitAllowed = true;
      try { btn.click(); } finally { exitAllowed = false; }
    }
    document.getElementById('cvPinOk').onclick = submit;
    document.getElementById('cvPinCancel').onclick = closePrompt;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  }

  // نلقط الضغط على زرار الوضع (سواء من الهيدر أو من قائمة ⋮ لأنها بتنادي displayBtn.click())
  document.addEventListener('click', function (e) {
    if (!REQUIRE_PIN_TO_EXIT || exitAllowed) return;
    var btn = e.target && e.target.closest ? e.target.closest('#displayModeBtn') : null;
    if (!btn) return;
    if (!ROOT.classList.contains('display-mode')) return;      // الدخول للوضع مالوش رقم سري
    e.preventDefault();
    e.stopImmediatePropagation();
    askPinThenExit(btn);
  }, true);

  /* ───────────── تشغيل ───────────── */
  function boot() {
    injectStyle();
    wrapShowPage();
    syncWithClass();
    // لو showPage اتبدّلت بعدنا من ملف تاني
    setTimeout(wrapShowPage, 1500);
  }
  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
