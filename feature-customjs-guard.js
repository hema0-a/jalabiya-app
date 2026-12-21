/* ============================================================
   feature-customjs-guard.js — حماية حقل «JavaScript مخصص»

   المشكلة: التطبيق بينفّذ نص JavaScript مخزَّن في البيانات (db.customJS) عند كل تشغيل
   بـ new Function(...). والبيانات دي بتتزامن سحابيًا وبتتستورد من ملفات النسخ الاحتياطي،
   فلو حد قدر يكتب في السحابة أو سلّمك نسخة احتياطية مفخّخة، كان الكود بيشتغل عندك
   ويقدر يقرا كل عملاءك وفلوسك ويبعتها بره.

   الحل: التفعيل بقى «على الجهاز» مش جوه البيانات:
   - بنخزّن في localStorage بصمة SHA-256 للنص اللي إنت راجعته وفعّلته على الجهاز ده.
   - الكود ما بيشتغلش إلا لو بصمته = البصمة المعتمدة. أي تغيير في النص (من مزامنة أو
     استيراد) بيلغي التفعيل لوحده لحد ما تراجعه وتفعّله.
   - لما تكتب إنت الكود بنفسك وتضغط «تطبيق وحفظ» بيتفعّل تلقائي (لأنك إنت اللي كتبته).
   - مفيش أي تغيير لو الحقل فاضي (أغلب الناس).

   إضافات فقط: لو الملف ما اتحمّلش التطبيق يرجع للسلوك القديم بالظبط.
   ============================================================ */
(function () {
  if (window.__customJsGuardLoaded) return;
  window.__customJsGuardLoaded = true;

  var KEY = 'jalabiya_customjs_approved';

  /* ---------------- SHA-256 متزامن (عشان runCustomJS دالة متزامنة) ---------------- */
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    var s = unescape(encodeURIComponent(str)), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function ror(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256(str) {
    var bytes = utf8(String(str));
    var len = bytes.length;
    var total = ((len + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(len / 0x20000000));
    dv.setUint32(total - 4, (len << 3) >>> 0);

    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Uint32Array(64);

    for (var o = 0; o < total; o += 64) {
      var i;
      for (i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (i = 16; i < 64; i++) {
        var s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[i] + w[i]) | 0;
        var S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }
  window.__sha256Hex = sha256; // للاختبار

  /* ---------------- تخزين التفعيل على الجهاز فقط ---------------- */
  function approvedHash() {
    try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; }
  }
  function isApproved(code) {
    var a = approvedHash();
    return !!a && a === sha256(code);
  }
  function approve(code) {
    try { localStorage.setItem(KEY, sha256(code)); return true; } catch (e) { return false; }
  }
  function toast(m) { if (typeof window.toast === 'function') window.toast(m); }
  function hasCode() { return !!(window.db && window.db.customJS && String(window.db.customJS).trim()); }

  /* ---------------- runCustomJS المحمية ---------------- */
  var noticeShown = false;
  window.runCustomJS = function () {
    if (!hasCode()) return;
    var code = window.db.customJS;
    if (!isApproved(code)) {
      if (!noticeShown) {
        noticeShown = true;
        setTimeout(function () { toast('🔒 الكود المخصص غير مفعّل على هذا الجهاز — راجعه وفعّله من الإعدادات'); }, 1500);
      }
      return;
    }
    try {
      new Function(code)();
    } catch (e) {
      toast('⚠️ خطأ في الكود المخصص: ' + e.message);
    }
  };

  /* ---------------- تفعيل تلقائي لما المستخدم يكتب الكود بنفسه ---------------- */
  var jsFieldEdited = false;
  document.addEventListener('input', function (ev) {
    if (ev.target && ev.target.id === 'customJSInput') jsFieldEdited = true;
  }, true);

  if (typeof window.saveCustomCode === 'function' && !window.saveCustomCode.__guard) {
    var origSave = window.saveCustomCode;
    window.saveCustomCode = function () {
      try {
        var el = document.getElementById('customJSInput');
        // نفعّل بس لو المستخدم عدّل خانة الـ JavaScript بنفسه في الجلسة دي
        // (مش لو الحفظ كان لتعديل CSS والخانة فيها كود جاي من مزامنة/استيراد)
        if (el && jsFieldEdited && el.value.trim()) approve(el.value);
      } catch (e) { console.warn('[customjs-guard] approve', e); }
      jsFieldEdited = false;
      var r = origSave.apply(this, arguments);
      try { injectStatus(); } catch (e) { /* واجهة فقط */ }
      return r;
    };
    window.saveCustomCode.__guard = true;
  }

  /* ---------------- تفعيل يدوي بعد المراجعة ---------------- */
  window.approveCustomJS = async function () {
    if (!hasCode()) return;
    var ok = await window.appConfirm(
      '⚠️ تفعيل الكود المخصص على هذا الجهاز\n\n' +
      'راجع نص JavaScript في الخانة تحت قبل ما تفعّله.\n' +
      'الكود بيشتغل مع كل تشغيل للتطبيق، وبيقدر يقرا كل بياناتك (عملاء، طلبات، مبالغ) ويبعتها لأي موقع.\n\n' +
      'فعّله بس لو إنت اللي كتبته أو متأكد من مصدره.',
      { okText: 'راجعته — فعّله', cancelText: 'إلغاء', danger: true });
    if (!ok) return;
    if (!hasCode()) return;
    if (!approve(window.db.customJS)) { toast('تعذّر حفظ التفعيل على الجهاز'); return; }
    window.runCustomJS();
    toast('تم تفعيل الكود المخصص على هذا الجهاز ✅');
    injectStatus();
  };

  /* ---------------- حالة الكود في بطاقة الإعدادات ---------------- */
  function injectStatus() {
    var page = document.getElementById('page-settings');
    if (!page) return;
    var old = document.getElementById('customJSGuardStatus');
    if (old) old.remove();
    if (!hasCode()) return;

    var card = null;
    page.querySelectorAll('.card').forEach(function (c) {
      var h = c.querySelector('h3');
      if (h && h.textContent.indexOf('تعديل متقدم') !== -1) card = c;
    });
    if (!card) return;

    var box = document.createElement('div');
    box.id = 'customJSGuardStatus';
    if (isApproved(window.db.customJS)) {
      box.className = 'meta';
      box.style.margin = '6px 0 10px';
      box.textContent = '🟢 كود JavaScript المخصص مفعّل على هذا الجهاز';
    } else {
      box.className = 'alert-banner warn';
      box.style.marginBottom = '12px';
      box.innerHTML =
        '<span class="ic">🔒</span><div>' +
        '<b>كود JavaScript المخصص غير مفعّل على هذا الجهاز</b>' +
        'حماية لبياناتك: الكود بيقدر يقرا كل شيء، فلازم تراجعه وتفعّله بنفسك على كل جهاز. ' +
        'أي تغيير في نصه (من مزامنة أو استيراد نسخة) بيلغي التفعيل لحد ما تراجعه من جديد.' +
        '<div class="btn-row" style="margin-top:8px;">' +
        '<button class="btn sm accent" onclick="approveCustomJS()">✅ راجعت الكود — فعّله</button>' +
        '</div></div>';
    }
    // أكورديون الإعدادات بيلفّ محتوى البطاقة في div.acc-body — فنُدرج جنب أول خانة مباشرةً
    var anchor = card.querySelector('.field');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor);
    else card.appendChild(box);
  }

  if (typeof window.renderSettings === 'function' && !window.renderSettings.__customJsGuard) {
    var origRenderSettings = window.renderSettings;
    window.renderSettings = function () {
      var r = origRenderSettings.apply(this, arguments);
      try { injectStatus(); } catch (e) { console.warn('[customjs-guard] ui', e); }
      setTimeout(function () { try { injectStatus(); } catch (e) { /* واجهة فقط */ } }, 700);
      return r;
    };
    window.renderSettings.__customJsGuard = true;
  }
})();
