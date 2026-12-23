/* ============================================================
   feature-payment-edit.js — تصحيح / حذف دفعة مسجّلة بالغلط

   - زر ✏️ تعديل (المبلغ + التاريخ) و 🗑️ حذف لكل دفعة.
   - يظهر في: «آخر الدفعات» بصفحة المالية، ونافذة «تسجيل دفعة» لكل طلب،
     ونافذة «كل الدفعات» (فلتر الشهر).
   - أي تعديل/حذف بيظبط «المدفوع» في الطلب بنفس الفرق، فالمتبقي والديون والمالية
     تفضل متطابقة. فيه تراجع (↩️)، وتسجيل في سجل النشاط، وبصمة updatedAt
     عشان المزامنة السحابية ما ترجّعش القيمة القديمة.
   - مقفول في وضع الاستقبال.
   - إضافات فقط: لو الملف ما اتحمّلش التطبيق يشتغل زي الأول بالظبط.
   ============================================================ */
(function () {
  if (window.__paymentEditLoaded) return;
  window.__paymentEditLoaded = true;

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
  function validDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(s).getTime()); }
  function isReceptionist() { return window.userRole === 'receptionist'; }
  function toast(m) { if (typeof window.toast === 'function') window.toast(m); }
  function findPayment(id) { return (window.db.payments || []).find(function (p) { return p.id === id; }); }
  function orderOf(p) { return p ? (window.db.orders || []).find(function (o) { return o.id === p.orderId; }) : null; }
  function custName(o) {
    var c = o && typeof window.customerById === 'function' ? window.customerById(o.customerId) : null;
    return c ? c.name : (o ? 'عميل محذوف' : 'طلب غير موجود');
  }
  function typeLabel(o) {
    try { return o && typeof window.orderTypeLabel === 'function' ? window.orderTypeLabel(o) : ''; } catch (e) { return ''; }
  }
  function byDateDesc(a, b) { return String(b.date || '').localeCompare(String(a.date || '')); }

  // نرسم الصفحة الظاهرة بس (زي renderAll الأصلي) — باقي الصفحات بتتحدّث لما تتفتح
  var PAGE_RENDER = { orders: 'renderOrders', home: 'renderHome', customers: 'renderCustomers', finance: 'renderFinance', deliveries: 'renderDeliveries', expenses: 'renderExpenses' };
  function refreshAll() {
    var fn = PAGE_RENDER[window.currentPage];
    try { if (fn && typeof window[fn] === 'function') window[fn](); } catch (e) { console.warn('[payment-edit] ' + fn, e); }
  }

  function closeSaved() {
    window.__skipUnsavedCheckOnce = true; // الحفظ تم — ما نسألش عن «تعديلات غير محفوظة»
    window.closeModal();
  }

  /* ---------------- كارت دفعة (نفس شكل «آخر الدفعات» + أزرار) ---------------- */
  function payCard(p, from) {
    var o = orderOf(p);
    var buttons = '';
    if (o && !isReceptionist()) {
      buttons = '<div class="btn-row" style="margin-top:6px;">' +
        '<button class="btn sm outline" onclick="openEditPayment(\'' + esc(p.id) + '\',\'' + from + '\')">✏️ تعديل</button>' +
        '<button class="btn sm outline" onclick="deletePaymentRecord(\'' + esc(p.id) + '\',\'' + from + '\')">🗑️ حذف</button>' +
        '</div>';
    }
    return '<div class="card" data-payment-id="' + esc(p.id) + '">' +
      '<div class="row"><h3>' + esc(custName(o)) + '</h3>' +
      '<b style="color:var(--primary)">' + fmt(p.amount) + ' ج.م</b></div>' +
      '<div class="meta">📅 ' + esc(fmtD(p.date)) + (o ? ' — ' + esc(typeLabel(o)) : '') + '</div>' +
      buttons + '</div>';
  }

  /* ---------------- 1) «آخر الدفعات» في المالية ---------------- */
  function enhanceLastPayments() {
    var box = document.getElementById('lastPayments');
    if (!box || !window.db) return;
    var list = (window.db.payments || []).slice().sort(byDateDesc).slice(0, 8);
    if (!list.length) return; // نسيب رسالة «لا توجد دفعات» الأصلية
    box.innerHTML = list.map(function (p) { return payCard(p, 'fin'); }).join('') +
      '<div class="btn-row"><button class="btn sm outline" onclick="openAllPayments()">📋 عرض كل الدفعات</button></div>';
  }

  if (typeof window.renderFinance === 'function' && !window.renderFinance.__payEditWrapped) {
    var origRenderFinance = window.renderFinance;
    window.renderFinance = function () {
      var r = origRenderFinance.apply(this, arguments);
      try { enhanceLastPayments(); } catch (e) { console.warn('[payment-edit] lastPayments', e); }
      return r;
    };
    window.renderFinance.__payEditWrapped = true;
  }

  /* ---------------- 2) دفعات الطلب داخل نافذة «تسجيل دفعة» ---------------- */
  function appendOrderPayments(orderId) {
    if (isReceptionist()) return;
    var box = document.getElementById('modalBox');
    if (!box || !document.getElementById('f_payAmount')) return;
    var list = (window.db.payments || []).filter(function (p) { return p.orderId === orderId; }).sort(byDateDesc);
    if (!list.length) return;
    var rows = list.map(function (p) {
      return '<div class="row" style="padding:6px 0;border-bottom:1px solid var(--border);">' +
        '<span>📅 ' + esc(fmtD(p.date)) + ' — <b>' + fmt(p.amount) + ' ج.م</b></span>' +
        '<span><button class="btn sm outline" style="padding:4px 8px;" onclick="openEditPayment(\'' + esc(p.id) + '\',\'order\')">✏️</button> ' +
        '<button class="btn sm outline" style="padding:4px 8px;" onclick="deletePaymentRecord(\'' + esc(p.id) + '\',\'order\')">🗑️</button></span>' +
        '</div>';
    }).join('');
    var wrap = document.createElement('div');
    wrap.id = 'orderPaymentsList';
    wrap.style.marginTop = '14px';
    wrap.innerHTML = '<div class="meta" style="font-weight:700;margin-bottom:4px;">الدفعات المسجّلة على الطلب (' + list.length + ')</div>' + rows;
    box.appendChild(wrap);
  }

  if (typeof window.openPaymentModal === 'function' && !window.openPaymentModal.__payEditWrapped) {
    var origOpenPaymentModal = window.openPaymentModal;
    window.openPaymentModal = function (orderId) {
      var r = origOpenPaymentModal.apply(this, arguments);
      try { appendOrderPayments(orderId); } catch (e) { console.warn('[payment-edit] orderPayments', e); }
      return r;
    };
    window.openPaymentModal.__payEditWrapped = true;
  }

  /* ---------------- 3) نافذة «كل الدفعات» ---------------- */
  var allFilter = 'month';
  var allLimit = 30;

  function monthKey(offset) {
    var d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + offset);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function filterBtn(key, label) {
    var active = allFilter === key;
    return '<button type="button" onclick="setPayFilter(\'' + key + '\')" style="background:' +
      (active ? 'var(--primary)' : 'var(--card-alt)') + ';color:' + (active ? '#fff' : 'var(--text)') +
      ';border:1px solid ' + (active ? 'var(--primary)' : 'var(--border)') +
      ';border-radius:20px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;">' +
      label + '</button>';
  }

  window.openAllPayments = function () {
    var all = (window.db.payments || []).slice().sort(byDateDesc);
    var list = all.filter(function (p) {
      var d = String(p.date || '');
      if (allFilter === 'month') return d.slice(0, 7) === monthKey(0);
      if (allFilter === 'last') return d.slice(0, 7) === monthKey(-1);
      return true;
    });
    var total = list.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
    var shown = list.slice(0, allLimit);

    window.openModal(
      '<div class="modal-head"><h3>📋 كل الدفعات</h3><button class="modal-close" onclick="closeModal()">✕</button></div>' +
      '<div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap;">' +
      filterBtn('month', 'هذا الشهر') + filterBtn('last', 'الشهر الماضي') + filterBtn('all', 'الكل') +
      '</div>' +
      '<div class="meta" style="margin-bottom:8px;">' + list.length + ' دفعة • الإجمالي <b>' + fmt(total) + ' ج.م</b></div>' +
      (shown.length ? shown.map(function (p) { return payCard(p, 'all'); }).join('') :
        '<div class="empty-msg">لا توجد دفعات في هذه الفترة</div>') +
      (list.length > shown.length ?
        '<div class="btn-row"><button class="btn sm outline" onclick="morePayments()">عرض المزيد (' + (list.length - shown.length) + ')</button></div>' : '')
    );
  };

  window.setPayFilter = function (k) { allFilter = k; allLimit = 30; window.openAllPayments(); };
  window.morePayments = function () { allLimit += 30; window.openAllPayments(); };

  /* ---------------- رجوع للشاشة اللي جاي منها ---------------- */
  function returnTo(from, orderId) {
    setTimeout(function () {
      try {
        if (from === 'all') window.openAllPayments();
        else if (from === 'order' && orderId && typeof window.openPaymentModal === 'function') window.openPaymentModal(orderId);
      } catch (e) { console.warn('[payment-edit] return', e); }
    }, 250);
  }

  /* ---------------- تعديل دفعة ---------------- */
  window.openEditPayment = function (paymentId, from) {
    if (isReceptionist()) { toast('🔒 تعديل الدفعات مش متاح في وضع الاستقبال'); return; }
    var p = findPayment(paymentId), o = orderOf(p);
    if (!p || !o) { toast('الدفعة دي مبقتش موجودة — حدّث الصفحة'); return; }
    var remaining = typeof window.orderRemaining === 'function' ? window.orderRemaining(o) : 0;

    window.openModal(
      '<div class="modal-head"><h3>✏️ تعديل دفعة</h3><button class="modal-close" onclick="closeModal()">✕</button></div>' +
      '<p class="meta">العميل: <b>' + esc(custName(o)) + '</b>' + (typeLabel(o) ? ' — ' + esc(typeLabel(o)) : '') + '</p>' +
      '<p class="meta">المدفوع على الطلب: <b>' + fmt(o.paid) + ' ج.م</b> • المتبقي: <b>' + fmt(remaining) + ' ج.م</b></p>' +
      '<div class="field"><label>مبلغ الدفعة (ج.م)</label><input id="f_editPayAmount" type="number" min="0" value="' + (Number(p.amount) || 0) + '"></div>' +
      '<div class="field"><label>التاريخ</label><input id="f_editPayDate" type="date" value="' + esc(p.date || today()) + '"></div>' +
      '<div class="btn-row">' +
      '<button class="btn" onclick="savePaymentEdit(\'' + esc(p.id) + '\',\'' + (from || '') + '\')">💾 حفظ التعديل</button>' +
      '<button class="btn outline" onclick="deletePaymentRecord(\'' + esc(p.id) + '\',\'' + (from || '') + '\',true)">🗑️ حذف الدفعة</button>' +
      '</div>'
    );
  };

  window.savePaymentEdit = async function (paymentId, from) {
    if (isReceptionist()) { toast('🔒 تعديل الدفعات مش متاح في وضع الاستقبال'); return; }
    var p = findPayment(paymentId), o = orderOf(p);
    if (!p || !o) { toast('الدفعة دي مبقتش موجودة — حدّث الصفحة'); return; }
    var aEl = document.getElementById('f_editPayAmount'), dEl = document.getElementById('f_editPayDate');
    if (!aEl || !dEl) return;

    var amount = Number(aEl.value) || 0;
    var date = dEl.value;
    if (amount <= 0) { toast('أدخل مبلغاً صحيحاً'); return; }
    if (!validDate(date)) { toast('أدخل تاريخاً صحيحاً'); return; }

    var oldAmount = Number(p.amount) || 0, oldDate = p.date, oldPaid = Number(o.paid) || 0;
    if (amount === oldAmount && date === oldDate) { closeSaved(); toast('مفيش تغيير'); returnTo(from, o.orderId || o.id); return; }

    var newPaid = Math.max(0, oldPaid - oldAmount + amount);
    var total = typeof window.orderTotal === 'function' ? window.orderTotal(o) : 0;
    var notes = [];
    if (total && newPaid > total + 0.01) {
      notes.push('المدفوع بعد التعديل (' + fmt(newPaid) + ' ج.م) أكبر من إجمالي الطلب (' + fmt(total) + ' ج.م).');
    }
    if (o.status === 'تم التسليم') notes.push('الطلب ده مُسلَّم بالفعل.');
    if (notes.length) {
      var ok = await window.appConfirm(
        '✏️ تأكيد تعديل الدفعة\n' + fmt(oldAmount) + ' ← ' + fmt(amount) + ' ج.م\n\n' + notes.join('\n') + '\n\nمتابعة؟',
        { okText: 'نعم، عدّل', cancelText: 'إلغاء', danger: false });
      if (!ok) return;
    }

    var orderId = o.id;
    p.amount = amount;
    p.date = date;
    p.updatedAt = Date.now();
    o.paid = newPaid;
    o.updatedAt = Date.now();

    if (typeof window.logActivity === 'function') {
      window.logActivity('✏️ تعديل دفعة ' + custName(o) + ': ' + fmt(oldAmount) + ' ← ' + fmt(amount) + ' ج.م');
    }
    if (typeof window.setUndo === 'function') {
      window.setUndo('تعديل الدفعة', function () {
        var pp = findPayment(paymentId);
        var oo = (window.db.orders || []).find(function (x) { return x.id === orderId; });
        if (pp) { pp.amount = oldAmount; pp.date = oldDate; pp.updatedAt = Date.now(); }
        if (oo) { oo.paid = oldPaid; oo.updatedAt = Date.now(); }
        window.saveDB();
        refreshAll();
      });
    }
    window.saveDB();
    toast('تم تعديل الدفعة ✅');
    closeSaved();
    refreshAll();
    returnTo(from, orderId);
  };

  /* ---------------- حذف دفعة ---------------- */
  window.deletePaymentRecord = async function (paymentId, from, fromEditModal) {
    if (isReceptionist()) { toast('🔒 حذف الدفعات مش متاح في وضع الاستقبال'); return; }
    var p = findPayment(paymentId), o = orderOf(p);
    if (!p || !o) { toast('الدفعة دي مبقتش موجودة — حدّث الصفحة'); return; }

    var amount = Number(p.amount) || 0;
    var oldPaid = Number(o.paid) || 0;
    var newPaid = Math.max(0, oldPaid - amount);
    var ok = await window.appConfirm(
      '🗑️ حذف دفعة ' + fmt(amount) + ' ج.م\nالعميل: ' + custName(o) + '\nبتاريخ: ' + fmtD(p.date) + '\n\n' +
      'المدفوع على الطلب هيبقى ' + fmt(newPaid) + ' ج.م والمتبقي هيزيد ' + fmt(oldPaid - newPaid) + ' ج.م.' +
      (o.status === 'تم التسليم' ? '\n⚠️ الطلب ده مُسلَّم بالفعل.' : '') + '\n\nمتأكد؟',
      { okText: 'نعم، احذف الدفعة', cancelText: 'إلغاء', danger: true });
    if (!ok) return;

    // ممكن تكون اتحذفت أثناء ما الرسالة مفتوحة
    p = findPayment(paymentId);
    if (!p) return;

    var orderId = o.id;
    var snapshot = JSON.parse(JSON.stringify(p));
    window.db.payments = window.db.payments.filter(function (x) { return x.id !== paymentId; });
    o.paid = newPaid;
    o.updatedAt = Date.now();

    if (typeof window.logActivity === 'function') {
      window.logActivity('🗑️ حذف دفعة ' + fmt(amount) + ' ج.م من ' + custName(o) + ' (' + fmtD(snapshot.date) + ')');
    }
    if (typeof window.setUndo === 'function') {
      window.setUndo('حذف الدفعة', function () {
        var oo = (window.db.orders || []).find(function (x) { return x.id === orderId; });
        if (!findPayment(snapshot.id)) { snapshot.updatedAt = Date.now(); window.db.payments.push(snapshot); }
        if (oo) { oo.paid = oldPaid; oo.updatedAt = Date.now(); }
        window.saveDB();
        refreshAll();
      });
    }
    window.saveDB();
    toast('تم حذف الدفعة ✅');
    if (fromEditModal || document.getElementById('modalOverlay') && document.getElementById('modalOverlay').classList.contains('active')) {
      closeSaved();
    }
    refreshAll();
    returnTo(from, orderId);
  };

  /* دالة اختبار */
  window.testPaymentEdit = function () {
    console.log('payments:', (window.db.payments || []).length);
  };
})();
