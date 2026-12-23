/* ============================================================
   feature-money-check.js — فحص مطابقة المدفوعات

   بيتضاف كقسم «💰 مطابقة المدفوعات» جوه بطاقة «فحص وتشخيص تلقائي» في الإعدادات
   (من غير ما نلمس الفحوصات الموجودة).

   بيكشف:
   1) طلبات «المدفوع» فيها ≠ مجموع سجل الدفعات
      (المالية بتحسب «المحصّل» من سجل الدفعات، والديون/المتبقي من «المدفوع» — لو اختلفوا الأرقام تتضارب)
      الإصلاح: اضبط المدفوع على مجموع الدفعات، أو سجّل دفعة بالفرق.
   2) دفعات مسجلة على طلب مش موجود  ⟵ حذفها.
   3) طلبات بدون عميل (فلوسها ما بتظهرش في قائمة الديون) ⟵ ربطها بعميل.

   كل إصلاح: بيطلب تأكيد، فيه تراجع (↩️)، بيتسجل في سجل النشاط، وبيختم updatedAt
   (عشان المزامنة السحابية). مفيش أي تغيير بيحصل من نفسه — كله بضغطة منك.
   إضافات فقط: لو الملف ما اتحمّلش التطبيق يشتغل زي الأول بالظبط.
   ============================================================ */
(function () {
  if (window.__moneyCheckLoaded) return;
  window.__moneyCheckLoaded = true;

  var TOL = 0.5; // فرق أقل من نص جنيه بنتجاهله

  /* ---------------- أدوات ---------------- */
  function esc(s) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function fmt(n) { return (Number(n) || 0).toLocaleString('ar-EG'); }
  function fmtD(d) { return typeof window.fmtDate === 'function' ? window.fmtDate(d) : (d || ''); }
  function today() {
    if (typeof window.todayStr === 'function') return window.todayStr();
    var t = new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  }
  function toast(m) { if (typeof window.toast === 'function') window.toast(m); }
  function isReceptionist() { return window.userRole === 'receptionist'; }
  function cust(id) { return typeof window.customerById === 'function' ? window.customerById(id) : null; }
  function typeLabel(o) { try { return typeof window.orderTypeLabel === 'function' ? window.orderTypeLabel(o) : ''; } catch (e) { return ''; } }
  function orderById(id) { return (window.db.orders || []).find(function (o) { return o.id === id; }); }
  function newId() {
    return typeof window.uid === 'function' ? window.uid() : ('pay-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  }

  // نرسم الصفحة الظاهرة بس (زي renderAll الأصلي) — باقي الصفحات بتتحدّث لما تتفتح
  var PAGE_RENDER = { orders: 'renderOrders', home: 'renderHome', customers: 'renderCustomers', finance: 'renderFinance', deliveries: 'renderDeliveries', expenses: 'renderExpenses' };
  function refreshAll() {
    var fn = PAGE_RENDER[window.currentPage];
    try { if (fn && typeof window[fn] === 'function') window[fn](); } catch (e) { console.warn('[money-check] ' + fn, e); }
    try { if (typeof window.renderSystemHealthCard === 'function') window.renderSystemHealthCard(); } catch (e) { console.warn('[money-check] health', e); }
  }

  function guard() {
    if (isReceptionist()) { toast('🔒 الإصلاح مش متاح في وضع الاستقبال'); return false; }
    return true;
  }

  /* ---------------- التحليل ---------------- */
  function analyze() {
    var db = window.db;
    var orders = db.orders || [], payments = db.payments || [];
    var sums = {}, orderIds = {};
    orders.forEach(function (o) { orderIds[o.id] = true; });
    payments.forEach(function (p) {
      if (orderIds[p.orderId]) sums[p.orderId] = (sums[p.orderId] || 0) + (Number(p.amount) || 0);
    });

    var mismatches = [];
    orders.forEach(function (o) {
      var paid = Number(o.paid) || 0, sum = sums[o.id] || 0;
      if (Math.abs(paid - sum) > TOL) mismatches.push({ order: o, paid: paid, sum: sum });
    });

    var orphanPayments = payments.filter(function (p) { return !orderIds[p.orderId]; });
    var orphanOrders = orders.filter(function (o) { return !cust(o.customerId); });

    return { mismatches: mismatches, orphanPayments: orphanPayments, orphanOrders: orphanOrders,
             orders: orders.length, payments: payments.length };
  }
  window.runMoneyCheck = analyze;

  /* ---------------- العرض داخل بطاقة الفحص ---------------- */
  var SHOW = 8;

  function issueCard(title, detail, rowsHtml) {
    return '<div class="card" style="padding:10px 12px;margin-bottom:8px;border-right-color:var(--warn);">' +
      '<b>' + title + '</b>' +
      '<div class="meta" style="margin:4px 0 6px;">' + detail + '</div>' + rowsHtml + '</div>';
  }

  function renderMoneyCheck() {
    var box = document.getElementById('systemHealthBox');
    if (!box || !window.db) return;
    var old = document.getElementById('moneyCheckBox');
    if (old) old.remove();

    var r = analyze();
    var html = '<div class="meta" style="font-weight:700;margin:12px 0 6px;">💰 مطابقة المدفوعات</div>';
    var issues = 0;

    // 1) المدفوع ≠ مجموع الدفعات
    if (r.mismatches.length) {
      issues++;
      var rows = r.mismatches.slice(0, SHOW).map(function (m) {
        var c = cust(m.order.customerId);
        var diffAdd = m.paid > m.sum + TOL;
        return '<div style="padding:6px 0;border-bottom:1px solid var(--border);">' +
          '<div><b>' + esc(c ? c.name : 'عميل محذوف') + '</b> — ' + esc(typeLabel(m.order)) + '</div>' +
          '<div class="meta">المدفوع في الطلب: <b>' + fmt(m.paid) + '</b> • مجموع الدفعات: <b>' + fmt(m.sum) + '</b> ج.م</div>' +
          '<div class="btn-row" style="margin-top:4px;">' +
          '<button class="btn sm accent" style="padding:4px 8px;" onclick="moneyFixPaid(\'' + esc(m.order.id) + '\')">🔧 اضبط المدفوع = الدفعات</button>' +
          (diffAdd ? '<button class="btn sm outline" style="padding:4px 8px;" onclick="moneyAddDiffPayment(\'' + esc(m.order.id) + '\')">➕ سجّل دفعة بالفرق</button>' : '') +
          '</div></div>';
      }).join('');
      if (r.mismatches.length > SHOW) {
        rows += '<div class="meta" style="padding:6px 0;">... و ' + (r.mismatches.length - SHOW) + ' طلب آخر</div>';
      }
      rows += '<button class="btn sm outline" style="margin-top:8px;" onclick="moneyFixAllPaid()">🔧 اضبط كل الطلبات على سجل الدفعات (' + r.mismatches.length + ')</button>';
      html += issueCard('⚖️ ' + r.mismatches.length + ' طلب المدفوع فيه لا يطابق سجل الدفعات',
        'المالية بتحسب «المحصّل» من سجل الدفعات، والديون والمتبقي من «المدفوع» في الطلب — لو اختلفوا الأرقام بتتضارب. ' +
        '<b>اضبط المدفوع</b> لو سجل الدفعات هو الصح، أو <b>سجّل دفعة بالفرق</b> لو الفلوس اتحصّلت فعلًا ومتسجلتش.', rows);
    }

    // 2) دفعات يتيمة
    if (r.orphanPayments.length) {
      issues++;
      var totalOrph = r.orphanPayments.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
      var prow = r.orphanPayments.slice(0, SHOW).map(function (p) {
        return '<div class="row" style="padding:4px 0;"><span>📅 ' + esc(fmtD(p.date)) + ' — <b>' + fmt(p.amount) + ' ج.م</b></span>' +
          '<button class="btn sm danger" style="padding:4px 8px;" onclick="moneyDeleteOrphanPayment(\'' + esc(p.id) + '\')">🗑️ حذف</button></div>';
      }).join('');
      if (r.orphanPayments.length > SHOW) prow += '<div class="meta" style="padding:6px 0;">... و ' + (r.orphanPayments.length - SHOW) + ' دفعة أخرى</div>';
      prow += '<button class="btn sm outline" style="margin-top:8px;" onclick="moneyDeleteAllOrphanPayments()">🗑️ حذف كل الدفعات دي</button>';
      html += issueCard('💳 ' + r.orphanPayments.length + ' دفعة على طلب مش موجود (' + fmt(totalOrph) + ' ج.م)',
        'الدفعات دي بتزوّد «إجمالي المحصّل» في المالية بلا طلب يقابلها. لو الطلب اتحذف قبل كده فدي بقايا.', prow);
    }

    // 3) طلبات بدون عميل
    if (r.orphanOrders.length) {
      issues++;
      var rem = function (o) { return typeof window.orderRemaining === 'function' ? Math.max(0, window.orderRemaining(o)) : 0; };
      var totalRem = r.orphanOrders.reduce(function (s, o) { return s + rem(o); }, 0);
      var orow = r.orphanOrders.slice(0, SHOW).map(function (o) {
        return '<div class="row" style="padding:4px 0;"><span>' + esc(typeLabel(o)) + ' — متبقي <b>' + fmt(rem(o)) + '</b></span>' +
          '<button class="btn sm outline" style="padding:4px 8px;" onclick="moneyAssignOrder(\'' + esc(o.id) + '\')">🔗 ربط بعميل</button></div>';
      }).join('');
      if (r.orphanOrders.length > SHOW) orow += '<div class="meta" style="padding:6px 0;">... و ' + (r.orphanOrders.length - SHOW) + ' طلب آخر</div>';
      html += issueCard('🔗 ' + r.orphanOrders.length + ' طلب بدون عميل (متبقي ' + fmt(totalRem) + ' ج.م)',
        'الطلبات دي ما بتظهرش في قائمة الديون ولا في ملف أي عميل، فأي متبقي عليها بيضيع من الحساب. اربطها بالعميل الصح.', orow);
    }

    if (!issues) {
      html += '<div class="meta" style="color:var(--ok);">✅ المدفوع مطابق لسجل الدفعات في كل الطلبات (' + r.orders + ' طلب • ' + r.payments + ' دفعة).</div>';
    }

    var div = document.createElement('div');
    div.id = 'moneyCheckBox';
    div.innerHTML = html;
    box.appendChild(div);
  }

  if (typeof window.renderSystemHealthCard === 'function' && !window.renderSystemHealthCard.__moneyWrapped) {
    var origHealth = window.renderSystemHealthCard;
    window.renderSystemHealthCard = function () {
      var r = origHealth.apply(this, arguments);
      try { renderMoneyCheck(); } catch (e) { console.warn('[money-check] render', e); }
      return r;
    };
    window.renderSystemHealthCard.__moneyWrapped = true;
  }

  /* ---------------- الإصلاحات ---------------- */
  function sumFor(orderId) {
    return (window.db.payments || []).reduce(function (s, p) { return p.orderId === orderId ? s + (Number(p.amount) || 0) : s; }, 0);
  }
  function who(o) { var c = cust(o.customerId); return c ? c.name : 'عميل محذوف'; }

  window.moneyFixPaid = async function (orderId) {
    if (!guard()) return;
    var o = orderById(orderId);
    if (!o) return;
    var oldPaid = Number(o.paid) || 0, sum = sumFor(orderId);
    if (Math.abs(oldPaid - sum) <= TOL) { refreshAll(); return; }
    var ok = await window.appConfirm(
      '🔧 ضبط المدفوع\n' + who(o) + '\nالمدفوع الحالي: ' + fmt(oldPaid) + ' ج.م\nهيبقى (مجموع الدفعات): ' + fmt(sum) + ' ج.م\n\nمتأكد؟',
      { okText: 'نعم، اضبط', cancelText: 'إلغاء', danger: false });
    if (!ok) return;
    o.paid = sum;
    o.updatedAt = Date.now();
    if (typeof window.logActivity === 'function') window.logActivity('🔧 ضبط مدفوع طلب ' + who(o) + ': ' + fmt(oldPaid) + ' ← ' + fmt(sum) + ' ج.م (فحص المطابقة)');
    if (typeof window.setUndo === 'function') {
      window.setUndo('ضبط المدفوع', function () {
        var oo = orderById(orderId);
        if (oo) { oo.paid = oldPaid; oo.updatedAt = Date.now(); }
        window.saveDB();
        refreshAll();
      });
    }
    window.saveDB();
    toast('تم ضبط المدفوع ✅');
    refreshAll();
  };

  window.moneyFixAllPaid = async function () {
    if (!guard()) return;
    var list = analyze().mismatches;
    if (!list.length) { refreshAll(); return; }
    var net = list.reduce(function (s, m) { return s + (m.sum - m.paid); }, 0);
    var ok = await window.appConfirm(
      '🔧 ضبط ' + list.length + ' طلب على سجل الدفعات\nصافي التغيير في «المدفوع»: ' + (net >= 0 ? '+' : '') + fmt(net) + ' ج.م\n\n' +
      'ده بيفترض إن سجل الدفعات هو الصح. تقدر تتراجع بعدها.\n\nمتابعة؟',
      { okText: 'نعم، اضبط الكل', cancelText: 'إلغاء', danger: false });
    if (!ok) return;
    var before = list.map(function (m) { return { id: m.order.id, paid: m.paid }; });
    list.forEach(function (m) { m.order.paid = m.sum; m.order.updatedAt = Date.now(); });
    if (typeof window.logActivity === 'function') window.logActivity('🔧 ضبط مدفوع ' + list.length + ' طلب على سجل الدفعات (فحص المطابقة)');
    if (typeof window.setUndo === 'function') {
      window.setUndo('ضبط المدفوع لـ' + list.length + ' طلب', function () {
        before.forEach(function (b) { var oo = orderById(b.id); if (oo) { oo.paid = b.paid; oo.updatedAt = Date.now(); } });
        window.saveDB();
        refreshAll();
      });
    }
    window.saveDB();
    toast('تم ضبط ' + list.length + ' طلب ✅');
    refreshAll();
  };

  window.moneyAddDiffPayment = async function (orderId) {
    if (!guard()) return;
    var o = orderById(orderId);
    if (!o) return;
    var paid = Number(o.paid) || 0, sum = sumFor(orderId), diff = paid - sum;
    if (diff <= TOL) { refreshAll(); return; }
    var date = o.dateReceived || today();
    var ok = await window.appConfirm(
      '➕ تسجيل دفعة بالفرق\n' + who(o) + '\nمبلغ الدفعة: ' + fmt(diff) + ' ج.م\nالتاريخ: ' + fmtD(date) + ' (تاريخ استلام الطلب)\n\n' +
      'المدفوع في الطلب هيفضل زي ما هو، وسجل الدفعات هيتطابق معاه.\n\nمتابعة؟',
      { okText: 'نعم، سجّل', cancelText: 'إلغاء', danger: false });
    if (!ok) return;
    var rec = { id: newId(), orderId: orderId, amount: diff, date: date, updatedAt: Date.now() };
    window.db.payments.push(rec);
    o.updatedAt = Date.now();
    if (typeof window.logActivity === 'function') window.logActivity('➕ دفعة تسوية ' + fmt(diff) + ' ج.م لطلب ' + who(o) + ' (فحص المطابقة)');
    if (typeof window.setUndo === 'function') {
      window.setUndo('دفعة التسوية', function () {
        window.db.payments = window.db.payments.filter(function (p) { return p.id !== rec.id; });
        window.saveDB();
        refreshAll();
      });
    }
    window.saveDB();
    toast('تم تسجيل دفعة التسوية ✅');
    refreshAll();
  };

  window.moneyDeleteOrphanPayment = async function (paymentId) {
    if (!guard()) return;
    var p = (window.db.payments || []).find(function (x) { return x.id === paymentId; });
    if (!p) { refreshAll(); return; }
    // نتأكد إنها لسه يتيمة فعلًا
    if (orderById(p.orderId)) { refreshAll(); return; }
    var ok = await window.appConfirm(
      '🗑️ حذف دفعة يتيمة\n' + fmt(p.amount) + ' ج.م — ' + fmtD(p.date) + '\n(مسجلة على طلب مش موجود)\n\nمتأكد؟',
      { okText: 'نعم، احذف', cancelText: 'إلغاء', danger: true });
    if (!ok) return;
    var snap = JSON.parse(JSON.stringify(p));
    window.db.payments = window.db.payments.filter(function (x) { return x.id !== paymentId; });
    if (typeof window.logActivity === 'function') window.logActivity('🗑️ حذف دفعة يتيمة ' + fmt(snap.amount) + ' ج.م (فحص المطابقة)');
    if (typeof window.setUndo === 'function') {
      window.setUndo('حذف الدفعة اليتيمة', function () {
        if (!(window.db.payments || []).some(function (x) { return x.id === snap.id; })) { snap.updatedAt = Date.now(); window.db.payments.push(snap); }
        window.saveDB();
        refreshAll();
      });
    }
    window.saveDB();
    toast('تم الحذف ✅');
    refreshAll();
  };

  window.moneyDeleteAllOrphanPayments = async function () {
    if (!guard()) return;
    var list = analyze().orphanPayments;
    if (!list.length) { refreshAll(); return; }
    var total = list.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
    var ok = await window.appConfirm(
      '🗑️ حذف ' + list.length + ' دفعة يتيمة\nإجمالي: ' + fmt(total) + ' ج.م\n(كلها مسجلة على طلبات مش موجودة)\n\nتقدر تتراجع بعدها.\n\nمتأكد؟',
      { okText: 'نعم، احذف الكل', cancelText: 'إلغاء', danger: true });
    if (!ok) return;
    var snaps = JSON.parse(JSON.stringify(list));
    var ids = {};
    list.forEach(function (p) { ids[p.id] = true; });
    window.db.payments = window.db.payments.filter(function (p) { return !ids[p.id]; });
    if (typeof window.logActivity === 'function') window.logActivity('🗑️ حذف ' + snaps.length + ' دفعة يتيمة بإجمالي ' + fmt(total) + ' ج.م (فحص المطابقة)');
    if (typeof window.setUndo === 'function') {
      window.setUndo('حذف ' + snaps.length + ' دفعة يتيمة', function () {
        snaps.forEach(function (s) {
          if (!window.db.payments.some(function (x) { return x.id === s.id; })) { s.updatedAt = Date.now(); window.db.payments.push(s); }
        });
        window.saveDB();
        refreshAll();
      });
    }
    window.saveDB();
    toast('تم حذف ' + snaps.length + ' دفعة ✅');
    refreshAll();
  };

  /* ربط طلب يتيم بعميل */
  window.moneyAssignOrder = function (orderId) {
    if (!guard()) return;
    var o = orderById(orderId);
    if (!o) return;
    var custs = (window.db.customers || []).slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'ar'); });
    if (!custs.length) { toast('مفيش عملاء مسجلين تربط بيهم'); return; }
    window.openModal(
      '<div class="modal-head"><h3>🔗 ربط الطلب بعميل</h3><button class="modal-close" onclick="closeModal()">✕</button></div>' +
      '<p class="meta">' + esc(typeLabel(o)) + ' — المدفوع ' + fmt(o.paid) + ' ج.م</p>' +
      '<div class="field"><label>اختر العميل</label><select id="f_moneyAssignCust">' +
      custs.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + (c.phone ? ' — ' + esc(c.phone) : '') + '</option>'; }).join('') +
      '</select></div>' +
      '<button class="btn" onclick="moneyDoAssign(\'' + esc(orderId) + '\')">🔗 ربط</button>'
    );
  };

  window.moneyDoAssign = function (orderId) {
    if (!guard()) return;
    var o = orderById(orderId), sel = document.getElementById('f_moneyAssignCust');
    if (!o || !sel || !sel.value) return;
    var c = cust(sel.value);
    if (!c) { toast('العميل مش موجود'); return; }
    var oldCust = o.customerId;
    o.customerId = c.id;
    o.updatedAt = Date.now();
    if (typeof window.logActivity === 'function') window.logActivity('🔗 ربط طلب بالعميل ' + c.name + ' (فحص المطابقة)');
    if (typeof window.setUndo === 'function') {
      window.setUndo('ربط الطلب بعميل', function () {
        var oo = orderById(orderId);
        if (oo) { oo.customerId = oldCust; oo.updatedAt = Date.now(); }
        window.saveDB();
        refreshAll();
      });
    }
    window.saveDB();
    toast('تم الربط بـ' + c.name + ' ✅');
    window.__skipUnsavedCheckOnce = true;
    window.closeModal();
    refreshAll();
  };
})();
