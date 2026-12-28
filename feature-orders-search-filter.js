/* ============================================================
   feature-orders-search-filter.js — تطوير البحث وفلاتر الطلبات

   (1) بحث أذكى في: الطلبات، الكانبان، العملاء، البحث الشامل
       - توحيد الحروف العربية: أ/إ/آ = ا  •  ة = ه  •  ى = ي  •  التشكيل  •  الأرقام ٠١٢ = 012
         (فـ «احمد» تلاقي «أحمد»، و«فاطمه» تلاقي «فاطمة»، و«٠١٠١٢» تلاقي الهاتف)
       - بحث بعدة كلمات: «احمد جلابية» ⟵ كل كلمة لازم تتلاقى في أي مكان
       - الطلبات بتتبحث كمان برقم الهاتف ورقم الفاتورة (1001 أو #1001)
       - النتيجة دايمًا ⊇ نتيجة البحث القديم (مفيش حاجة كانت بتظهر واختفت)

   (2) فلاتر سريعة للطلبات + ترتيب
       - 💰 عليه متبقي  •  ⏰ متأخر  •  🔥 مستعجل  (تتجمع مع بعض ومع فلتر الحالة)
       - ترتيب: الأحدث استلامًا (الافتراضي) / الأقرب تسليمًا / الأكبر متبقيًا / الأقدم استلامًا
       - الطلبات المثبّتة بتفضل فوق زي الأول

   ربط آمن: core.js بيستدعي الدوال دي لو موجودة، ولو الملف ما اتحمّلش بيرجع للسلوك الأصلي بالظبط.
   ============================================================ */
(function () {
  if (window.__ordersSearchFilterLoaded) return;
  window.__ordersSearchFilterLoaded = true;

  /* ---------------- توحيد النص العربي (نفس قواعد customer-picker.js) ---------------- */
  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); })
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')   // التشكيل والتطويل
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }
  function digitsOf(s) { return norm(s).replace(/[^0-9]/g, ''); }

  /* ---------------- تجهيز كلمات البحث (مع ذاكرة لآخر استعلام) ---------------- */
  var memoRaw = null, memoTokens = [];
  function prep(q) {
    if (q === memoRaw) return memoTokens;
    memoRaw = q;
    memoTokens = norm(q).replace(/[#+]/g, ' ').split(' ')
      .map(function (t) { return t.replace(/^[\-_.،,]+|[\-_.،,]+$/g, ''); })
      .filter(Boolean)
      .map(function (t) {
        var o = { t: t, alt: null };
        // رقم دولي (2010…) ⟵ نجرّب كمان الشكل المحلي (010…)
        if (/^20\d{9,}$/.test(t)) o.alt = '0' + t.slice(2);
        return o;
      });
    return memoTokens;
  }
  function hasAll(hay, tokens) {
    for (var i = 0; i < tokens.length; i++) {
      var k = tokens[i];
      if (hay.indexOf(k.t) < 0 && !(k.alt && hay.indexOf(k.alt) >= 0)) return false;
    }
    return true;
  }

  function customerHay(c) {
    if (!c) return '';
    return norm(c.name) + ' ' + norm(c.family) + ' ' + digitsOf(c.phone) + ' ' + norm(c.phone);
  }

  /* ---------------- واجهة المطابقة (بتستدعيها core.js) ---------------- */
  window.smartCustomerMatch = function (c, q) {
    var tokens = prep(q);
    if (!tokens.length) return true;
    return hasAll(customerHay(c), tokens);
  };

  window.smartOrderMatch = function (o, c, q) {
    var tokens = prep(q);
    if (!tokens.length) return true;
    var label = '';
    try { label = typeof window.orderTypeLabel === 'function' ? window.orderTypeLabel(o) : ''; } catch (e) { label = ''; }
    var items = '';
    if (o && Array.isArray(o.items)) items = o.items.map(function (i) { return i && i.type ? i.type : ''; }).join(' ');
    var hay = customerHay(c) + ' ' + norm(label) + ' ' + norm(o && o.type) + ' ' + norm(items) + ' ' + norm(o && o.invoiceNumber);
    return hasAll(hay, tokens);
  };

  /* ---------------- فلاتر الطلبات السريعة + الترتيب ---------------- */
  var active = { unpaid: false, late: false, urgent: false };
  var sortMode = 'default';
  var lastCounts = null;

  function todayS() {
    if (typeof window.todayStr === 'function') return window.todayStr();
    var t = new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  }
  function isUnpaid(o) {
    try { return typeof window.orderRemaining === 'function' ? window.orderRemaining(o) > 0.01 : false; } catch (e) { return false; }
  }
  function isLate(o) {
    if (typeof window.isOverdue === 'function') { try { return !!window.isOverdue(o); } catch (e) { /* نكمّل للبديل */ } }
    return o.status !== 'تم التسليم' && o.status !== 'جاهز للتسليم' && !o.hold && !!o.dateDelivery && o.dateDelivery < todayS();
  }
  function isUrgent(o) { return !!o.urgent && o.status !== 'تم التسليم'; }
  function remainingOf(o) {
    try { return Math.max(0, window.orderRemaining(o)); } catch (e) { return 0; }
  }

  function anyActive() { return active.unpaid || active.late || active.urgent || sortMode !== 'default'; }

  window.ordersExtraSig = function () {
    return (active.unpaid ? 'u' : '-') + (active.late ? 'l' : '-') + (active.urgent ? 'g' : '-') + sortMode;
  };

  // بتاخد القائمة بعد فلتر الحالة/البحث/التاريخ وترجّعها بعد الفلاتر السريعة والترتيب
  window.ordersExtraApply = function (list, kind) {
    try {
      if (kind !== 'kanban') {
        var c = { unpaid: 0, late: 0, urgent: 0 };
        list.forEach(function (o) {
          if (isUnpaid(o)) c.unpaid++;
          if (isLate(o)) c.late++;
          if (isUrgent(o)) c.urgent++;
        });
        lastCounts = c;
      }
      var out = list;
      if (active.unpaid) out = out.filter(isUnpaid);
      if (active.late) out = out.filter(isLate);
      if (active.urgent) out = out.filter(isUrgent);

      if (sortMode === 'delivery') {
        out = out.slice().sort(function (a, b) {
          var ad = a.status === 'تم التسليم', bd = b.status === 'تم التسليم';
          if (ad !== bd) return ad ? 1 : -1;
          var x = a.dateDelivery || '9999-99-99', y = b.dateDelivery || '9999-99-99';
          return x < y ? -1 : (x > y ? 1 : 0);
        });
      } else if (sortMode === 'remaining') {
        out = out.slice().sort(function (a, b) { return remainingOf(b) - remainingOf(a); });
      } else if (sortMode === 'oldest') {
        out = out.slice().sort(function (a, b) { return String(a.dateReceived || '').localeCompare(String(b.dateReceived || '')); });
      }
      return out;
    } catch (e) {
      console.warn('[orders-filter] تعذّر تطبيق الفلاتر — عرض القائمة كما هي', e);
      return list;
    }
  };

  /* ---------------- الواجهة ---------------- */
  var CHIPS = [
    { key: 'unpaid', label: '💰 عليه متبقي' },
    { key: 'late', label: '⏰ متأخر' },
    { key: 'urgent', label: '🔥 مستعجل' }
  ];

  function styleChip(btn, on) {
    btn.style.background = on ? 'var(--primary)' : '';
    btn.style.color = on ? '#fff' : '';
  }

  function updateUI() {
    var row = document.getElementById('orderExtraFilters');
    if (!row) return;
    CHIPS.forEach(function (ch) {
      var b = document.getElementById('ofx-' + ch.key);
      if (!b) return;
      var n = lastCounts ? lastCounts[ch.key] : null;
      b.textContent = ch.label + (n === null || n === undefined ? '' : ' (' + n.toLocaleString('ar-EG') + ')');
      styleChip(b, active[ch.key]);
    });
    var sel = document.getElementById('orderSortSel');
    if (sel && sel.value !== sortMode) sel.value = sortMode;
    var clr = document.getElementById('ofx-clear');
    if (clr) clr.style.display = anyActive() ? '' : 'none';
  }

  function ensureUI() {
    var anchor = document.getElementById('orderStatusFilters');
    if (!anchor || document.getElementById('orderExtraFilters')) return;
    var row = document.createElement('div');
    row.id = 'orderExtraFilters';
    row.className = 'btn-row';
    row.style.marginBottom = '12px';
    row.innerHTML = CHIPS.map(function (ch) {
      return '<button class="btn sm outline" id="ofx-' + ch.key + '" onclick="toggleOrderExtra(\'' + ch.key + '\')">' + ch.label + '</button>';
    }).join('') +
      '<select id="orderSortSel" onchange="setOrderSort(this.value)" aria-label="ترتيب الطلبات" ' +
      'style="padding:6px 8px;border-radius:10px;border:1px solid var(--border);background:var(--card);color:var(--text);font-size:12px;font-weight:700;max-width:100%;">' +
      '<option value="default">↕ الأحدث استلامًا</option>' +
      '<option value="delivery">↕ الأقرب تسليمًا</option>' +
      '<option value="remaining">↕ الأكبر متبقيًا</option>' +
      '<option value="oldest">↕ الأقدم استلامًا</option>' +
      '</select>' +
      '<button class="btn sm outline" id="ofx-clear" style="display:none;" onclick="clearOrderExtra()">✕ مسح</button>';
    anchor.insertAdjacentElement('afterend', row);

    var s = document.getElementById('orderSearch');
    if (s) s.placeholder = '🔍 اسم، هاتف، نوع أو فاتورة';
    updateUI();
  }

  function rerender() {
    try { if (typeof window.renderOrders === 'function') window.renderOrders(); } catch (e) { console.warn('[orders-filter] render', e); }
    updateUI();
  }

  window.toggleOrderExtra = function (key) {
    if (!(key in active)) return;
    active[key] = !active[key];
    rerender();
  };
  window.setOrderSort = function (v) {
    sortMode = (v === 'delivery' || v === 'remaining' || v === 'oldest') ? v : 'default';
    rerender();
  };
  window.clearOrderExtra = function () {
    active.unpaid = active.late = active.urgent = false;
    sortMode = 'default';
    rerender();
  };

  // تحديث الأعداد بعد كل رسم للطلبات
  if (typeof window.renderOrders === 'function' && !window.renderOrders.__searchFilterWrapped) {
    var origRenderOrders = window.renderOrders;
    window.renderOrders = function () {
      var r = origRenderOrders.apply(this, arguments);
      try { ensureUI(); updateUI(); } catch (e) { console.warn('[orders-filter] ui', e); }
      return r;
    };
    window.renderOrders.__searchFilterWrapped = true;
  }

  try { ensureUI(); } catch (e) { console.warn('[orders-filter] init', e); }

  /* دالة اختبار */
  window.__ordersFilterState = function () { return { active: active, sort: sortMode, counts: lastCounts }; };
})();
