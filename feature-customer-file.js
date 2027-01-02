/* ============================================================
   feature-customer-file.js — ملف العميل
   ============================================================
   بيضيف جوّه نافذة "سجل العميل" (openCustomerHistory) قسم "📁 ملف العميل" فيه:
     🧵 الطلبات بتفاصيلها: الأصناف والكميات والأسعار، المصاريف الإضافية والاستعجال والخصم والضريبة،
        التواريخ ورقم الفاتورة، التسليمات الجزئية، ودفعات كل طلب بتاريخها.
     💵 سجل الدفعات: كل دفعات العميل مرتّبة بالتاريخ ومربوطة بالطلب.
     📲 🖨️ كشف تفصيلي (طلبات + دفعات) للمشاركة أو الطباعة.

   قراءة فقط: مابيكتبش ولا بيعدّل أي بيانات (db) ولا بيستدعي saveDB —
   فمفيش أي تأثير على الحفظ المحلي أو المزامنة السحابية.
   بيتركّب فوق النافذة الأصلية من غير ما يبدّلها: زر كشف الحساب (patches-orders) وقسم الإحالات
   (feature-referrals) فاضلين شغّالين. لو حصل أي خطأ بنسيب النافذة الأصلية زي ما هي.
   ============================================================ */
(function () {
  'use strict';
  if (window.__customerFileLoaded) return;
  window.__customerFileLoaded = true;

  /* ---------- أدوات صغيرة ---------- */
  function num(x) { return Number(x) || 0; }
  function money(n) { return (Math.round(num(n) * 100) / 100).toLocaleString('ar-EG'); }
  function esc(s) { return (typeof escapeHtml === 'function') ? escapeHtml(s) : String(s == null ? '' : s); }
  function sum(arr, fn) { return arr.reduce(function (s, x) { return s + fn(x); }, 0); }
  function byDateDesc(a, b) {
    return String(b.date || '').localeCompare(String(a.date || '')) || String(b.id || '').localeCompare(String(a.id || ''));
  }
  function byDateAsc(a, b) { return byDateDesc(b, a); }

  /* ---------- حساب بيانات العميل ---------- */
  function itemRows(o) {
    if (Array.isArray(o.items) && o.items.length) {
      return o.items.map(function (it) {
        var q = num(it.qty) || 1, u = itemUnitPrice(it);
        var extra = (it.addons || []).map(function (a) { return a.name; }).join('، ');
        return { type: (it.type || '-') + (extra ? ' (+ ' + extra + ')' : ''), qty: q, unit: u, sub: q * u };
      });
    }
    // طلب قديم من غير items: السعر الكلي في fee
    var qty = num(o.qty) || 1, fee = num(o.fee);
    return [{ type: o.type || '-', qty: qty, unit: fee / qty, sub: fee }];
  }

  function compute(c) {
    var orders = db.orders.filter(function (o) { return o.customerId === c.id; })
      .sort(function (a, b) { return String(b.dateReceived || '').localeCompare(String(a.dateReceived || '')); });
    var ids = {};
    orders.forEach(function (o) { ids[o.id] = o; });
    var byOrder = {}, all = [];
    (db.payments || []).forEach(function (p) {
      if (!p || !ids[p.orderId]) return;
      (byOrder[p.orderId] = byOrder[p.orderId] || []).push(p);
      all.push({ p: p, o: ids[p.orderId] });
    });
    all.sort(function (a, b) { return byDateDesc(a.p, b.p); });
    var rows = orders.map(function (o) {
      var pays = (byOrder[o.id] || []).slice().sort(byDateAsc);
      var recorded = sum(pays, function (p) { return num(p.amount); });
      var paid = num(o.paid);
      return { o: o, total: orderTotal(o), paid: paid, remaining: orderRemaining(o), pays: pays, recorded: recorded, diff: paid - recorded };
    });
    return {
      c: c, rows: rows, allPays: all,
      totalBilled: sum(rows, function (r) { return r.total; }),
      totalPaid: sum(rows, function (r) { return r.paid; }),
      totalRemaining: sum(rows, function (r) { return Math.max(0, r.remaining); }),
      undated: sum(rows, function (r) { return r.diff > 0.5 ? r.diff : 0; }),
      undatedOrders: rows.filter(function (r) { return r.diff > 0.5; }).length,
      overRecorded: rows.filter(function (r) { return r.diff < -0.5; }).length
    };
  }

  /* ---------- الواجهة ---------- */
  function injectStyle() {
    if (document.getElementById('cfStyle')) return;
    var st = document.createElement('style');
    st.id = 'cfStyle';
    st.textContent =
      '.cf-wrap{margin-top:14px}' +
      '.cf-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 2px}' +
      '.cf-chip{background:var(--card-alt);border-radius:999px;padding:4px 10px;font-size:12.5px;font-weight:700}' +
      '.cf-tabs{display:flex;gap:6px;margin:10px 0}' +
      '.cf-tab{flex:1;padding:9px 6px;border-radius:var(--radius-sm,10px);border:1.5px solid var(--border);background:var(--card);color:var(--text);font-weight:800;font-family:inherit;font-size:14px;cursor:pointer}' +
      '.cf-tab.active{background:var(--primary);color:#fff;border-color:var(--primary)}' +
      '.cf-pane[hidden]{display:none}' +
      '.cf-order{border:1px solid var(--border);border-radius:var(--radius-sm,10px);background:var(--card);margin-bottom:8px;overflow:hidden}' +
      '.cf-order>summary{list-style:none;cursor:pointer;padding:10px 12px}' +
      '.cf-order>summary::-webkit-details-marker{display:none}' +
      '.cf-top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.cf-body{padding:6px 12px 12px;border-top:1px dashed var(--border)}' +
      '.cf-line{display:flex;justify-content:space-between;gap:8px;padding:3px 0;font-size:13px}' +
      '.cf-line.tot{font-weight:900;border-top:1px solid var(--border);margin-top:4px;padding-top:6px}' +
      '.cf-sub{font-weight:800;font-size:13px;margin:10px 0 4px;color:var(--heading,var(--text))}' +
      '.cf-table{width:100%;border-collapse:collapse;font-size:13px}' +
      '.cf-table th,.cf-table td{padding:5px 4px;border-bottom:1px solid var(--border);text-align:start}' +
      '.cf-table .n{text-align:end;white-space:nowrap}' +
      '.cf-warn{background:var(--warn-light);color:var(--warn);border-radius:8px;padding:6px 8px;font-size:12px;margin-top:6px;line-height:1.6}' +
      '.cf-ok{color:var(--ok);font-weight:800}.cf-bad{color:var(--danger);font-weight:800}';
    document.head.appendChild(st);
  }

  function ordersPaneHtml(d) {
    if (!d.rows.length) return '<div class="empty-msg">لا توجد طلبات لهذا العميل</div>';
    return d.rows.map(function (r, idx) {
      var o = r.o;
      var items = itemRows(o);
      var itemsTable = '<table class="cf-table"><tr><th>الصنف</th><th class="n">الكمية</th><th class="n">السعر</th><th class="n">الإجمالي</th></tr>' +
        items.map(function (it) {
          return '<tr><td>' + esc(it.type) + '</td><td class="n">' + money(it.qty) + '</td><td class="n">' + money(it.unit) + '</td><td class="n">' + money(it.sub) + '</td></tr>';
        }).join('') + '</table>';

      var lines = '';
      var itemsSum = orderItemsSum(o), extra = num(o.extra), urgentFee = orderUrgentFeeAmount(o),
        disc = orderDiscountAmount(o), tax = orderTaxAmount(o);
      lines += '<div class="cf-line"><span>إجمالي الأصناف</span><span>' + money(itemsSum) + '</span></div>';
      if (extra > 0) lines += '<div class="cf-line"><span>مصاريف إضافية</span><span>+ ' + money(extra) + '</span></div>';
      if (urgentFee > 0) lines += '<div class="cf-line"><span>رسوم استعجال (' + money(o.urgentFeePercent) + '%)</span><span>+ ' + money(urgentFee) + '</span></div>';
      if (disc > 0) lines += '<div class="cf-line"><span>خصم' + (o.discountType === 'percent' ? ' (' + money(o.discountValue) + '%)' : '') + '</span><span>− ' + money(disc) + '</span></div>';
      if (tax > 0) lines += '<div class="cf-line"><span>ضريبة/رسوم (' + money(o.taxPercent) + '%)</span><span>+ ' + money(tax) + '</span></div>';
      lines += '<div class="cf-line tot"><span>الإجمالي</span><span>' + money(r.total) + ' ج.م</span></div>';
      lines += '<div class="cf-line"><span>المدفوع</span><span>' + money(r.paid) + ' ج.م</span></div>';
      lines += '<div class="cf-line"><span>المتبقي</span><span class="' + (r.remaining > 0.5 ? 'cf-bad' : 'cf-ok') + '">' + (r.remaining > 0.5 ? money(r.remaining) + ' ج.م' : 'مسدّد ✅') + '</span></div>';

      var paysHtml = r.pays.length
        ? '<table class="cf-table"><tr><th>التاريخ</th><th class="n">المبلغ</th></tr>' +
          r.pays.map(function (p) { return '<tr><td>' + esc(fmtDate(p.date)) + '</td><td class="n">' + money(p.amount) + '</td></tr>'; }).join('') + '</table>'
        : '<div class="meta">لا توجد دفعات مسجّلة بتاريخ لهذا الطلب</div>';
      var warn = '';
      if (r.diff > 0.5) warn = '<div class="cf-warn">⚠️ المدفوع على الطلب (' + money(r.paid) + ') أكبر من مجموع الدفعات المسجّلة بتاريخ (' + money(r.recorded) + ') — الفرق ' + money(r.diff) + ' ج.م غير مؤرّخ (غالبًا بيانات قديمة).</div>';
      else if (r.diff < -0.5) warn = '<div class="cf-warn">⚠️ مجموع الدفعات المسجّلة (' + money(r.recorded) + ') أكبر من المدفوع على الطلب (' + money(r.paid) + ') — راجع الطلب.</div>';

      var deliv = '';
      if (Array.isArray(o.deliveries) && o.deliveries.length) {
        deliv = '<div class="cf-sub">📦 التسليمات</div>' + o.deliveries.map(function (dl) {
          var its = Array.isArray(dl.items) ? dl.items.map(function (x) { return num(x.qty) + ' ' + esc(x.type); }).join('، ') : '';
          return '<div class="meta">• ' + esc(fmtDate(dl.date)) + (its ? ' — ' + its : '') + (dl.note ? ' (' + esc(dl.note) + ')' : '') + '</div>';
        }).join('');
      }

      var dates = '<div class="cf-line"><span>📅 الاستلام</span><span>' + esc(fmtDate(o.dateReceived)) + '</span></div>' +
        '<div class="cf-line"><span>🚚 التسليم المتوقع</span><span>' + esc(fmtDate(o.dateDelivery)) + '</span></div>' +
        (o.deliveredDate ? '<div class="cf-line"><span>✅ تم التسليم فعليًا</span><span>' + esc(fmtDate(o.deliveredDate)) + '</span></div>' : '') +
        (o.invoiceNumber ? '<div class="cf-line"><span>🧾 رقم الفاتورة</span><span>' + esc(o.invoiceNumber) + '</span></div>' : '');

      return '<details class="cf-order"' + (d.rows.length === 1 ? ' open' : '') + '>' +
        '<summary><div class="cf-top"><b>' + esc(orderTypeLabel(o)) + '</b>' + statusBadge(o) + '</div>' +
        '<div class="meta">📅 ' + esc(fmtDate(o.dateReceived)) + ' | 💰 ' + money(r.total) + ' | ' +
        (r.remaining > 0.5 ? '<span class="cf-bad">متبقي ' + money(r.remaining) + '</span>' : '<span class="cf-ok">مسدّد ✅</span>') + '</div></summary>' +
        '<div class="cf-body">' + dates + '<div class="cf-sub">🧵 الأصناف</div>' + itemsTable +
        '<div class="cf-sub">💰 الحساب</div>' + lines +
        '<div class="cf-sub">💵 دفعات هذا الطلب</div>' + paysHtml + warn + deliv + '</div></details>';
    }).join('');
  }

  function paysPaneHtml(d) {
    var html = '';
    if (!d.allPays.length) {
      html += '<div class="empty-msg">لا توجد دفعات مسجّلة بتاريخ لهذا العميل</div>';
    } else {
      html += '<table class="cf-table"><tr><th>التاريخ</th><th>الطلب</th><th class="n">المبلغ</th></tr>' +
        d.allPays.map(function (x) {
          return '<tr><td>' + esc(fmtDate(x.p.date)) + '</td><td>' + esc(orderTypeLabel(x.o)) + '</td><td class="n">' + money(x.p.amount) + '</td></tr>';
        }).join('') +
        '<tr><th colspan="2">إجمالي الدفعات المسجّلة</th><th class="n">' + money(sum(d.allPays, function (x) { return num(x.p.amount); })) + '</th></tr></table>';
    }
    if (d.undated > 0.5) {
      html += '<div class="cf-warn">⚠️ يوجد ' + money(d.undated) + ' ج.م مدفوعة على ' + d.undatedOrders + ' طلب بدون سجل دفعة مؤرّخ، لذلك لا تظهر في القائمة أعلاه (غالبًا بيانات قديمة). تظهر ضمن "إجمالي المدفوع" فقط.</div>';
    }
    if (d.overRecorded > 0) {
      html += '<div class="cf-warn">⚠️ ' + d.overRecorded + ' طلب مجموع دفعاته المسجّلة أكبر من المدفوع عليه — راجع تفاصيل الطلبات.</div>';
    }
    return html;
  }

  /* ---------- الكشف التفصيلي: نص للمشاركة ---------- */
  function statementText(d) {
    var c = d.c, t = [];
    t.push('📁 كشف حساب تفصيلي - ' + c.name);
    t.push(db.workshopName || 'ورشة تفصيل الجلابيب');
    if (c.phone) t.push('📞 ' + c.phone);
    t.push('تاريخ الكشف: ' + fmtDate(todayStr()));
    t.push('');
    if (!d.rows.length) t.push('لا توجد طلبات.');
    d.rows.slice().reverse().forEach(function (r, i) {
      var o = r.o;
      t.push((i + 1) + ') ' + orderTypeLabel(o) + ' — استلام ' + fmtDate(o.dateReceived) + ' / تسليم ' + fmtDate(o.dateDelivery));
      itemRows(o).forEach(function (it) { t.push('   - ' + (it.qty > 1 ? it.qty + ' × ' : '') + it.type + ': ' + money(it.sub) + ' ج.م'); });
      var ex = num(o.extra), uf = orderUrgentFeeAmount(o), ds = orderDiscountAmount(o), tx = orderTaxAmount(o);
      if (ex > 0) t.push('   + مصاريف إضافية: ' + money(ex));
      if (uf > 0) t.push('   + استعجال: ' + money(uf));
      if (ds > 0) t.push('   − خصم: ' + money(ds));
      if (tx > 0) t.push('   + ضريبة/رسوم: ' + money(tx));
      t.push('   الإجمالي: ' + money(r.total) + ' | المدفوع: ' + money(r.paid) + ' | المتبقي: ' + money(r.remaining) + ' ج.م');
      r.pays.forEach(function (p) { t.push('   • دفعة ' + fmtDate(p.date) + ': ' + money(p.amount) + ' ج.م'); });
      if (r.diff > 0.5) t.push('   • مدفوع بدون تاريخ مسجّل: ' + money(r.diff) + ' ج.م');
      t.push('');
    });
    t.push('إجمالي الطلبات: ' + money(d.totalBilled) + ' ج.م');
    t.push('إجمالي المدفوع: ' + money(d.totalPaid) + ' ج.م');
    t.push('إجمالي المتبقي: ' + money(d.totalRemaining) + ' ج.م');
    return t.join('\n');
  }

  /* ---------- الكشف التفصيلي: صفحة للطباعة ---------- */
  function printHtml(d) {
    var c = d.c;
    var ordersHtml = d.rows.slice().reverse().map(function (r) {
      var o = r.o;
      var it = itemRows(o).map(function (x) {
        return '<tr><td>' + esc(x.type) + '</td><td>' + money(x.qty) + '</td><td>' + money(x.unit) + '</td><td>' + money(x.sub) + '</td></tr>';
      }).join('');
      var ex = num(o.extra), uf = orderUrgentFeeAmount(o), ds = orderDiscountAmount(o), tx = orderTaxAmount(o);
      var adj = '';
      if (ex > 0) adj += '<div>مصاريف إضافية: +' + money(ex) + '</div>';
      if (uf > 0) adj += '<div>استعجال: +' + money(uf) + '</div>';
      if (ds > 0) adj += '<div>خصم: −' + money(ds) + '</div>';
      if (tx > 0) adj += '<div>ضريبة/رسوم: +' + money(tx) + '</div>';
      var pays = r.pays.length ? r.pays.map(function (p) { return '<tr><td>' + esc(fmtDate(p.date)) + '</td><td>' + money(p.amount) + '</td></tr>'; }).join('') : '<tr><td colspan="2" style="color:#888">لا توجد دفعات مسجّلة بتاريخ</td></tr>';
      return '<div class="ord"><h3>' + esc(orderTypeLabel(o)) + '</h3>' +
        '<p class="m">استلام: ' + esc(fmtDate(o.dateReceived)) + ' — تسليم: ' + esc(fmtDate(o.dateDelivery)) + (o.invoiceNumber ? ' — فاتورة #' + esc(o.invoiceNumber) : '') + ' — ' + esc(o.status || '') + '</p>' +
        '<table><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr>' + it + '</table>' + adj +
        '<p><b>الإجمالي: ' + money(r.total) + '</b> — المدفوع: ' + money(r.paid) + ' — <b>المتبقي: ' + money(r.remaining) + '</b></p>' +
        '<table><tr><th>تاريخ الدفعة</th><th>المبلغ</th></tr>' + pays + '</table>' +
        (r.diff > 0.5 ? '<p class="m">* ' + money(r.diff) + ' ج.م مدفوعة بدون تاريخ مسجّل</p>' : '') + '</div>';
    }).join('');
    return '<html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>كشف حساب تفصيلي - ' + esc(c.name) + '</title><style>' +
      'body{font-family:Tahoma,Arial,sans-serif;padding:24px;color:#222}h1{font-size:19px;border-bottom:2px solid #1F6D57;padding-bottom:8px}' +
      'h3{font-size:15px;margin:0 0 4px}.ord{border:1px solid #ddd;border-radius:8px;padding:10px 12px;margin:12px 0;page-break-inside:avoid}' +
      '.m{font-size:12px;color:#666;margin:2px 0 6px}table{width:100%;border-collapse:collapse;font-size:13px;margin:6px 0}' +
      'th,td{padding:6px;border-bottom:1px solid #ddd;text-align:center}th{background:#f5f3ef}.tot{margin-top:16px;font-size:14px}.tot b{color:#1F6D57}' +
      '</style></head><body>' +
      (typeof printBrandHeaderHtml === 'function' ? printBrandHeaderHtml() : '') +
      '<h1>📁 كشف حساب تفصيلي - ' + esc(c.name) + '</h1>' +
      '<p class="m">📞 ' + esc(c.phone || '-') + ' — تاريخ الكشف: ' + esc(fmtDate(todayStr())) + '</p>' +
      (ordersHtml || '<p>لا توجد طلبات.</p>') +
      '<div class="tot">إجمالي الطلبات: <b>' + money(d.totalBilled) + '</b> — إجمالي المدفوع: <b>' + money(d.totalPaid) + '</b> — إجمالي المتبقي: <b>' + money(d.totalRemaining) + ' ج.م</b></div>' +
      '</body></html>';
  }

  /* ---------- مشاركة ---------- */
  function shareStatement(d) {
    var msg = statementText(d);
    if (navigator.share) { navigator.share({ title: 'كشف حساب ' + d.c.name, text: msg }).catch(function () { }); return; }
    var phone = (d.c.phone || '').replace(/[^0-9]/g, '');
    if (phone && phone.indexOf('0') === 0) phone = '2' + phone;
    var url = 'https://wa.me/' + (phone || '') + '?text=' + encodeURIComponent(msg);
    if (typeof openExternalLink === 'function') openExternalLink(url); else window.open(url, '_blank');
  }

  /* ---------- تركيب القسم داخل النافذة ---------- */
  function hideOriginalOrders(box, count) {
    var titles = box.querySelectorAll('.section-title'), title = null, i;
    for (i = 0; i < titles.length; i++) { if ((titles[i].textContent || '').indexOf('طلبات العميل') > -1) { title = titles[i]; break; } }
    if (!title) return;
    var need = Math.max(1, count), els = [], el = title.nextElementSibling;
    while (el && els.length < need) { els.push(el); el = el.nextElementSibling; }
    if (els.length !== need) return;
    var ok = count > 0 ? els.every(function (e) { return e.classList.contains('card'); }) : els[0].classList.contains('empty-msg');
    if (!ok) return;            // مش متأكدين من الشكل ⟵ نسيب القائمة الأصلية ظاهرة
    title.style.display = 'none';
    els.forEach(function (e) { e.style.display = 'none'; });
  }

  function addFile(id, standalone) {
    var box = document.getElementById('modalBox');
    var c = (typeof customerById === 'function') ? customerById(id) : null;
    if (!box || !c) return;
    injectStyle();
    var d = compute(c);
    var last = d.allPays[0];

    var wrap = document.createElement('div');
    wrap.className = 'cf-wrap';
    wrap.id = 'cfWrap';
    wrap.innerHTML =
      '<div class="section-title">📁 ملف العميل</div>' +
      '<div class="cf-chips"><span class="cf-chip">💼 إجمالي قيمة الطلبات: ' + money(d.totalBilled) + ' ج.م</span>' +
      (last ? '<span class="cf-chip">🕒 آخر دفعة: ' + esc(fmtDate(last.p.date)) + ' — ' + money(last.p.amount) + ' ج.م</span>' : '') +
      (standalone ? '<span class="cf-chip">💵 المدفوع: ' + money(d.totalPaid) + ' ج.م</span><span class="cf-chip">⏳ المتبقي: ' + money(d.totalRemaining) + ' ج.م</span>' : '') + '</div>' +
      '<div class="cf-tabs"><button type="button" class="cf-tab active" data-tab="orders">🧵 الطلبات (' + d.rows.length + ')</button>' +
      '<button type="button" class="cf-tab" data-tab="pays">💵 الدفعات (' + d.allPays.length + ')</button></div>' +
      '<div class="cf-pane" data-pane="orders">' + ordersPaneHtml(d) + '</div>' +
      '<div class="cf-pane" data-pane="pays" hidden>' + paysPaneHtml(d) + '</div>' +
      '<div class="btn-row" style="margin-top:10px;">' +
      '<button type="button" class="btn sm accent" data-act="share">📲 مشاركة الكشف التفصيلي</button>' +
      '<button type="button" class="btn sm secondary" data-act="print">🖨️ طباعة الكشف التفصيلي</button></div>';

    wrap.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-tab],[data-act]') : null;
      if (!t || !wrap.contains(t)) return;
      if (t.hasAttribute('data-tab')) {
        var name = t.getAttribute('data-tab');
        wrap.querySelectorAll('.cf-tab').forEach(function (b) { b.classList.toggle('active', b === t); });
        wrap.querySelectorAll('.cf-pane').forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== name; });
      } else if (t.getAttribute('data-act') === 'share') {
        try { shareStatement(compute(c)); } catch (err) { console.warn('[customer-file] share', err); if (typeof toast === 'function') toast('تعذّرت المشاركة'); }
      } else if (t.getAttribute('data-act') === 'print') {
        try { openPrintWindow(printHtml(compute(c)), 'كشف_تفصيلي_' + c.name); } catch (err) { console.warn('[customer-file] print', err); if (typeof toast === 'function') toast('تعذّرت الطباعة'); }
      }
    });

    hideOriginalOrders(box, d.rows.length);
    var grid = box.querySelector('.grid-cards');
    if (grid) grid.insertAdjacentElement('afterend', wrap); else box.appendChild(wrap);

    var h = box.querySelector('.modal-head h3');
    if (h) h.textContent = '📁 ملف ' + c.name;
  }

  /* ---------- نافذة مستقلة (لو نافذة السجل الأصلية فشلت أو ماظهرتش) ---------- */
  function openStandalone(id) {
    var c = (typeof customerById === 'function') ? customerById(id) : null;
    if (!c) { if (typeof toast === 'function') toast('العميل ده مبقاش موجود — حدّث الصفحة'); return; }
    try {
      openModal('<div class="modal-head"><h3>📁 ملف ' + esc(c.name) + '</h3><button class="modal-close" onclick="closeModal()">✕</button></div>');
      addFile(id, true);
    } catch (e) {
      console.warn('[customer-file] standalone', e);
      if (typeof toast === 'function') toast('تعذّر فتح ملف العميل: ' + ((e && e.message) || e));
    }
  }

  function modalIsOpen() {
    var box = document.getElementById('modalBox');
    var ov = box && box.closest ? box.closest('.modal-overlay') : null;
    return !!(box && box.firstElementChild && (!ov || ov.classList.contains('active')));
  }

  /* ---------- الربط بالنافذة الموجودة ---------- */
  if (typeof window.openCustomerHistory === 'function') {
    var orig = window.openCustomerHistory;
    window.openCustomerHistory = function (id) {
      var r, legacyFailed = false;
      try { r = orig.apply(this, arguments); }
      catch (e) { legacyFailed = true; console.warn('[customer-file] نافذة السجل الأصلية فشلت:', e); }
      if (legacyFailed || !modalIsOpen()) { openStandalone(id); return r; }
      try { addFile(id, false); } catch (e) { console.warn('[customer-file]', e); }
      return r;
    };
  }

  /* ---------- زر "📁 ملف العميل" ظاهر مباشرة في بطاقة العميل ---------- */
  // الزر الأصلي "📜 السجل" بيتنقل لقائمة "⋮ المزيد". هنا بنسمّيه "📁 ملف العميل" ونرجّعه للصف الظاهر.
  // بيشتغل بعد باقي الـ wrappers (بما فيهم رفع الزر لحساب الاستقبال)، وبيقبل الاسمين القديم والجديد.
  function tidyCustomerButtons() {
    var list = document.getElementById('customersList');
    if (!list) return;
    list.querySelectorAll('.card').forEach(function (card) {
      var row = card.querySelector('.btn-row');
      if (!row) return;
      var btn = Array.prototype.slice.call(row.querySelectorAll('button')).filter(function (b) {
        var t = b.textContent.trim(); return t === '📜 السجل' || t === '📁 ملف العميل';
      })[0];
      if (!btn) return;
      btn.textContent = '📁 ملف العميل';
      if (btn.closest('.card-more-menu')) {
        btn.className = 'btn sm outline';
        btn.removeAttribute('style');
        var more = Array.prototype.slice.call(row.children).filter(function (b) {
          return b.tagName === 'BUTTON' && b.textContent.trim() === '⋮ المزيد';
        })[0];
        row.insertBefore(btn, more || null);
      }
    });
  }
  if (typeof window.renderCustomers === 'function') {
    var origRC = window.renderCustomers;
    window.renderCustomers = function () {
      var r = origRC.apply(this, arguments);
      try { tidyCustomerButtons(); } catch (e) { console.warn('[customer-file] buttons', e); }
      return r;
    };
  }

  // للاختبار والاستخدام من ملفات تانية (قراءة فقط)
  window.customerFileData = function (id) { var c = customerById(id); return c ? compute(c) : null; };
  window.customerFileStatementText = function (id) { var c = customerById(id); return c ? statementText(compute(c)) : ''; };
})();
