/* ============================================================
   feature-monthly-report-plus.js — التقرير الشهري الموسّع
   ============================================================
   بيضيف تحت التقرير الشهري الموجود (صفحة المالية) من غير ما يبدّل حاجة فيه:
     📈 مقارنة بالشهر السابق (المحصَّل، المصروفات، الصافي، الطلبات المستلمة)
     🏆 أعلى 5 عملاء دفعًا + 🧵 أكثر الأصناف طلبًا + 💸 أكبر المصروفات
     📲 مشاركة ملخص الشهر   📥 تصدير الشهر لملف Excel (CSV): الإيرادات والمصروفات بالتاريخ
   وزر "🖨️ طباعة / حفظ كـ PDF" الموجود بيطبع نفس التقرير بالإضافات.

   قراءة فقط: مابيكتبش ولا بيعدّل أي بيانات ولا بيستدعي saveDB — مفيش أي تأثير على الحفظ أو المزامنة.
   لو حصل أي خطأ بنسيب التقرير الأصلي زي ما هو.
   ============================================================ */
(function () {
  'use strict';
  if (window.__monthlyReportPlusLoaded) return;
  window.__monthlyReportPlusLoaded = true;

  /* ---------- أدوات ---------- */
  function num(x) { return Number(x) || 0; }
  function money(n) { return (Math.round(num(n) * 100) / 100).toLocaleString('ar-EG'); }
  function esc(s) { return (typeof escapeHtml === 'function') ? escapeHtml(s) : String(s == null ? '' : s); }
  function sum(arr, fn) { return arr.reduce(function (s, x) { return s + fn(x); }, 0); }
  function monthOf(str) { return String(str || '').slice(0, 7); }
  function selectedMonth() {
    var sel = document.getElementById('reportMonthSelect');
    return (sel && sel.value) || todayStr().slice(0, 7);
  }
  function prevMonth(m) {
    var y = Number(m.slice(0, 4)), mo = Number(m.slice(5, 7));
    var d = new Date(y, mo - 2, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function monthLabel(m) {
    try { return new Date(m + '-01').toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' }); } catch (e) { return m; }
  }
  function customerOfOrder(o) { return o ? customerById(o.customerId) : null; }

  /* ---------- حساب أرقام الشهر ---------- */
  function stats(m) {
    var orders = db.orders || [], pays = db.payments || [], exps = db.expenses || [];
    var received = orders.filter(function (o) { return monthOf(o.dateReceived) === m; });
    var delivered = orders.filter(function (o) { return o.deliveredDate && monthOf(o.deliveredDate) === m; });
    var payM = pays.filter(function (p) { return monthOf(p.date) === m; });
    var expM = exps.filter(function (e) { return monthOf(e.date) === m; });
    var collected = sum(payM, function (p) { return num(p.amount); });
    var expenses = sum(expM, function (e) { return num(e.amount); });
    return {
      m: m, received: received, delivered: delivered, payM: payM, expM: expM,
      collected: collected, expenses: expenses, wages: workerWagesTotal(m), net: collected - expenses - workerWagesTotal(m),
      ordersValue: sum(received, function (o) { return orderTotal(o); })
    };
  }

  function topCustomers(s) {
    var map = {};
    s.payM.forEach(function (p) {
      var o = (db.orders || []).filter(function (x) { return x.id === p.orderId; })[0];
      var c = customerOfOrder(o);
      var key = c ? c.id : '_none';
      var name = c ? c.name : 'عميل محذوف';
      map[key] = map[key] || { name: name, total: 0, n: 0 };
      map[key].total += num(p.amount); map[key].n++;
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.total - a.total; }).slice(0, 5);
  }

  function topItems(s) {
    var map = {};
    s.received.forEach(function (o) {
      var rows = (Array.isArray(o.items) && o.items.length)
        ? o.items.map(function (it) { return { type: it.type, qty: num(it.qty) || 1 }; })
        : [{ type: o.type, qty: num(o.qty) || 1 }];
      rows.forEach(function (r) {
        var k = String(r.type || 'غير محدد').trim() || 'غير محدد';
        map[k] = (map[k] || 0) + r.qty;
      });
    });
    return Object.keys(map).map(function (k) { return { type: k, qty: map[k] }; })
      .sort(function (a, b) { return b.qty - a.qty; }).slice(0, 5);
  }

  function topExpenses(s) {
    return s.expM.slice().sort(function (a, b) { return num(b.amount) - num(a.amount); }).slice(0, 5);
  }

  /* ---------- مقارنة بالشهر السابق ---------- */
  function deltaHtml(cur, prev, upIsGood) {
    if (!prev) return '<span class="meta">—</span>';
    var pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
    if (pct === 0) return '<span class="meta">بدون تغيير</span>';
    var up = pct > 0, good = (up === upIsGood);
    return '<b style="color:' + (good ? 'var(--ok)' : 'var(--danger)') + '">' + (up ? '▲ ' : '▼ ') + Math.abs(pct).toLocaleString('ar-EG') + '٪</b>';
  }
  function deltaText(cur, prev) {
    if (!prev) return '';
    var pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
    return pct === 0 ? ' (بدون تغيير)' : ' (' + (pct > 0 ? '▲' : '▼') + Math.abs(pct) + '٪ عن الشهر السابق)';
  }

  function compareRow(label, cur, prev, upIsGood, isMoney) {
    var f = isMoney ? money : function (x) { return num(x).toLocaleString('ar-EG'); };
    return '<tr><td>' + label + '</td><td style="text-align:end">' + f(cur) + '</td><td style="text-align:end" class="meta">' + f(prev) + '</td><td style="text-align:end">' + deltaHtml(cur, prev, upIsGood) + '</td></tr>';
  }

  function plusHtml(m) {
    var s = stats(m), p = stats(prevMonth(m));
    var tc = topCustomers(s), ti = topItems(s), te = topExpenses(s);
    var html = '<hr class="sep">';
    html += '<div class="meta" style="margin-bottom:4px">🧶 قيمة الطلبات المستلمة هذا الشهر: <b>' + money(s.ordersValue) + ' ج.م</b></div>';
    html += '<div class="section-title" style="margin-top:10px">📈 مقارنة بالشهر السابق (' + esc(monthLabel(p.m)) + ')</div>';
    html += '<table style="width:100%;border-collapse:collapse;font-size:13px">' +
      '<tr class="meta"><td></td><td style="text-align:end">هذا الشهر</td><td style="text-align:end">السابق</td><td style="text-align:end">التغيّر</td></tr>' +
      compareRow('💰 المحصَّل', s.collected, p.collected, true, true) +
      compareRow('🧵 المصروفات', s.expenses, p.expenses, false, true) +
      compareRow('👷 أجور العمال', s.wages, p.wages, false, true) +
      compareRow('الصافي', s.net, p.net, true, true) +
      compareRow('📥 طلبات مستلمة', s.received.length, p.received.length, true, false) + '</table>';
    if (tc.length) {
      html += '<div class="section-title" style="margin-top:12px">🏆 أعلى العملاء دفعًا</div>' + tc.map(function (c, i) {
        return '<div class="row" style="padding:3px 0"><span>' + (i + 1) + ') ' + esc(c.name) + ' <span class="meta">(' + c.n.toLocaleString('ar-EG') + ' دفعة)</span></span><b>' + money(c.total) + ' ج.م</b></div>';
      }).join('');
    }
    if (ti.length) {
      html += '<div class="section-title" style="margin-top:12px">🧵 أكثر الأصناف طلبًا</div>' + ti.map(function (x, i) {
        return '<div class="row" style="padding:3px 0"><span>' + (i + 1) + ') ' + esc(x.type) + '</span><b>' + x.qty.toLocaleString('ar-EG') + '</b></div>';
      }).join('');
    }
    if (te.length) {
      html += '<div class="section-title" style="margin-top:12px">💸 أكبر المصروفات</div>' + te.map(function (e) {
        return '<div class="row" style="padding:3px 0"><span>' + esc(e.desc) + ' <span class="meta">' + esc(fmtDate(e.date)) + '</span></span><b style="color:var(--danger)">' + money(e.amount) + ' ج.م</b></div>';
      }).join('');
    }
    html += '<div class="btn-row" style="margin-top:12px">' +
      '<button type="button" class="btn sm accent" data-mr="share">📲 مشاركة الملخص</button>' +
      '<button type="button" class="btn sm secondary" data-mr="csv">📥 تصدير Excel</button></div>';
    return '<div id="mrPlus" data-month="' + esc(m) + '">' + html + '</div>';
  }

  /* ---------- ملخص للمشاركة ---------- */
  function summaryText(m) {
    var s = stats(m), p = stats(prevMonth(m)), tc = topCustomers(s), ti = topItems(s);
    var t = [];
    t.push('📊 تقرير ' + monthLabel(m) + ' - ' + (db.workshopName || 'ورشة تفصيل الجلابيب'));
    t.push('');
    t.push('📥 طلبات مستلمة: ' + s.received.length + deltaText(s.received.length, p.received.length));
    t.push('📤 طلبات مسلّمة: ' + s.delivered.length);
    t.push('💰 المحصَّل: ' + money(s.collected) + ' ج.م' + deltaText(s.collected, p.collected));
    t.push('🧵 المصروفات: ' + money(s.expenses) + ' ج.م' + deltaText(s.expenses, p.expenses));
    t.push('👷 أجور العمال: ' + money(s.wages) + ' ج.م' + deltaText(s.wages, p.wages));
    t.push('✅ الصافي: ' + money(s.net) + ' ج.م' + deltaText(s.net, p.net));
    if (tc.length) { t.push(''); t.push('🏆 أعلى العملاء دفعًا:'); tc.forEach(function (c, i) { t.push((i + 1) + ') ' + c.name + ' — ' + money(c.total) + ' ج.م'); }); }
    if (ti.length) { t.push(''); t.push('🧵 أكثر الأصناف طلبًا:'); ti.forEach(function (x, i) { t.push((i + 1) + ') ' + x.type + ' — ' + x.qty); }); }
    return t.join('\n');
  }

  /* ---------- تصدير CSV ---------- */
  function csvCell(v, isText) {
    var s = String(v == null ? '' : v);
    if (isText && /^[=+\-@\t\r]/.test(s)) s = "'" + s;      // حماية من تنفيذ صيغ Excel
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function csvFor(m) {
    var s = stats(m), rows = [];
    s.payM.forEach(function (p) {
      var o = (db.orders || []).filter(function (x) { return x.id === p.orderId; })[0];
      var c = customerOfOrder(o);
      rows.push({ date: p.date || '', type: 'إيراد (دفعة)', desc: o ? orderTypeLabel(o) : '', cust: c ? c.name : '', amount: num(p.amount) });
    });
    s.expM.forEach(function (e) {
      rows.push({ date: e.date || '', type: 'مصروف', desc: e.desc || '', cust: '', amount: -num(e.amount) });
    });
    rows.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    var out = [['التاريخ', 'النوع', 'البيان', 'العميل', 'المبلغ (ج.م)'].map(function (h) { return csvCell(h, false); }).join(',')];
    rows.forEach(function (r) {
      out.push([csvCell(r.date, false), csvCell(r.type, false), csvCell(r.desc, true), csvCell(r.cust, true), r.amount].join(','));
    });
    out.push('');
    out.push(['', '', '', csvCell('إجمالي الإيرادات', false), s.collected].join(','));
    out.push(['', '', '', csvCell('إجمالي المصروفات', false), -s.expenses].join(','));
    out.push(['', '', '', csvCell('إجمالي أجور العمال', false), -s.wages].join(','));
    out.push(['', '', '', csvCell('الصافي', false), s.net].join(','));
    return '\uFEFF' + out.join('\r\n');
  }
  function exportCsv(m) {
    var blob = new Blob([csvFor(m)], { type: 'text/csv;charset=utf-8' });
    var name = 'تقرير_' + m + '.csv';
    if (typeof saveOrShareFile === 'function') return saveOrShareFile(blob, name);
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- مشاركة ---------- */
  function shareSummary(m) {
    var msg = summaryText(m);
    if (navigator.share) { navigator.share({ title: 'تقرير ' + monthLabel(m), text: msg }).catch(function () { }); return; }
    var url = 'https://wa.me/?text=' + encodeURIComponent(msg);
    if (typeof openExternalLink === 'function') openExternalLink(url); else window.open(url, '_blank');
  }

  /* ---------- طباعة موسّعة (بتحل محل زر الطباعة الحالي) ---------- */
  function printPlus() {
    var m = selectedMonth(), label = monthLabel(m);
    var s = stats(m), p = stats(prevMonth(m)), tc = topCustomers(s), ti = topItems(s);
    function row(l, v) { return '<tr><td class="lbl">' + l + '</td><td class="val">' + v + '</td></tr>'; }
    function plain(cur, prev) { var t = deltaText(cur, prev); return t ? '<span class="d">' + t + '</span>' : ''; }
    var pays = s.payM.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); }).map(function (pm) {
      var o = (db.orders || []).filter(function (x) { return x.id === pm.orderId; })[0], c = customerOfOrder(o);
      return '<tr><td class="lbl">' + esc(fmtDate(pm.date)) + ' — ' + esc(c ? c.name : 'عميل') + (o ? ' (' + esc(orderTypeLabel(o)) + ')' : '') + '</td><td class="val">' + money(pm.amount) + ' ج.م</td></tr>';
    }).join('');
    var exps = s.expM.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); }).map(function (e) {
      return '<tr><td class="lbl">' + esc(e.desc) + ' (' + esc(fmtDate(e.date)) + ')</td><td class="val">' + money(e.amount) + ' ج.م</td></tr>';
    }).join('');
    var html = '<html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>تقرير ' + esc(label) + '</title><style>' +
      'body{font-family:Tahoma,Arial,sans-serif;padding:24px;color:#222}h1{font-size:20px;border-bottom:2px solid #1F6D57;padding-bottom:8px}' +
      'table{width:100%;border-collapse:collapse;margin-top:10px}td{padding:8px 6px;border-bottom:1px solid #ddd;font-size:14px}' +
      'td.lbl{color:#444;width:62%}td.val{font-weight:bold}.total-row td{font-size:16px;color:#1F6D57}h2{font-size:15px;margin-top:20px}.d{font-weight:normal;color:#777;font-size:12px}' +
      '</style></head><body>' + (typeof printBrandHeaderHtml === 'function' ? printBrandHeaderHtml() : '') +
      '<h1>📊 التقرير الشهري — ' + esc(label) + '</h1><table>' +
      row('طلبات استُلمت', s.received.length.toLocaleString('ar-EG') + plain(s.received.length, p.received.length)) +
      row('طلبات تم تسليمها', s.delivered.length.toLocaleString('ar-EG')) +
      row('قيمة الطلبات المستلمة', money(s.ordersValue) + ' ج.م') +
      row('إجمالي المحصَّل', money(s.collected) + ' ج.م' + plain(s.collected, p.collected)) +
      row('إجمالي المصروفات', money(s.expenses) + ' ج.م' + plain(s.expenses, p.expenses)) +
      row('أجور العمال', money(s.wages) + ' ج.م' + plain(s.wages, p.wages)) +
      '<tr class="total-row"><td class="lbl">الصافي</td><td class="val">' + money(s.net) + ' ج.م' + plain(s.net, p.net) + '</td></tr></table>' +
      (tc.length ? '<h2>🏆 أعلى العملاء دفعًا</h2><table>' + tc.map(function (c) { return row(esc(c.name), money(c.total) + ' ج.م'); }).join('') + '</table>' : '') +
      (ti.length ? '<h2>🧵 أكثر الأصناف طلبًا</h2><table>' + ti.map(function (x) { return row(esc(x.type), x.qty.toLocaleString('ar-EG')); }).join('') + '</table>' : '') +
      (pays ? '<h2>💵 تفاصيل الإيرادات</h2><table>' + pays + '</table>' : '') +
      (exps ? '<h2>🧵 تفاصيل المصروفات</h2><table>' + exps + '</table>' : '') +
      '</body></html>';
    openPrintWindow(html, 'تقرير_' + label);
  }

  /* ---------- الربط ---------- */
  function bindOnce() {
    var body = document.getElementById('monthlyReportBody');
    if (!body || body.__mrBound) return;
    body.__mrBound = true;
    body.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-mr]') : null;
      if (!b || !body.contains(b)) return;
      var m = selectedMonth();
      try {
        if (b.getAttribute('data-mr') === 'share') shareSummary(m);
        else if (b.getAttribute('data-mr') === 'csv') exportCsv(m);
      } catch (err) {
        console.warn('[monthly-report-plus]', err);
        if (typeof toast === 'function') toast('تعذّرت العملية: ' + ((err && err.message) || err));
      }
    });
  }

  if (typeof window.renderMonthlyReport === 'function') {
    var origRender = window.renderMonthlyReport;
    window.renderMonthlyReport = function () {
      var r = origRender.apply(this, arguments);
      try {
        var body = document.getElementById('monthlyReportBody');
        if (body) {
          var old = body.querySelector('#mrPlus'); if (old) old.remove();
          body.insertAdjacentHTML('beforeend', plusHtml(selectedMonth()));
          bindOnce();
        }
      } catch (e) { console.warn('[monthly-report-plus]', e); }
      return r;
    };
  }
  if (typeof window.printMonthlyReport === 'function') {
    var origPrint = window.printMonthlyReport;
    window.printMonthlyReport = function () {
      try { printPlus(); } catch (e) { console.warn('[monthly-report-plus] print', e); return origPrint.apply(this, arguments); }
    };
  }

  // للاختبار (قراءة فقط)
  window.monthlyReportPlus = { stats: stats, summaryText: summaryText, csvFor: csvFor };
})();
