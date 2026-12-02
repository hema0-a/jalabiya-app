/* ============================================================
   feature-worker-split.js — إعطاء العامل جزء من الطلب (عدد قطع تختاره) بدل الطلب كامل
   ------------------------------------------------------------
   الفكرة: الطلب فيه ٥ قطع؟ ادّي أحمد ٢ وعلي ١ وسيب الباقي لحد ما تقرر. مستحقات كل عامل (بالقطعة)
   بتتحسب على القطع اللي اتسندتله بس، ولوحة الإنتاج وخطة اليوم وكارت الطلب بيعرضوا التوزيع.
   ✅ الإسناد الكامل القديم (عامل واحد للطلب كله) شغّال زي ما هو — الطلبات القديمة ماتتغيّرش.
   ✅ المخزَّن: order.workerAssignments = [{workerId, qty}] (والإسناد الكامل لعامل واحد بيتخزّن زي الأول في assignedWorkerId).
   ✅ طريقتان: (١) من نافذة الطلب: «➗ تقسيم القطع على أكثر من عامل»، (٢) من كارت الطلب: «👷 توزيع القطع».
   لإلغائه: احذف سطر <script src="feature-worker-split.js"> من index.html (التوزيعات المحفوظة بتفضل في الطلبات لكن مش هتظهر).
   ============================================================ */
(function () {
  if (window.__workerSplitLoaded) return;
  window.__workerSplitLoaded = true;

  /* ---------- 1) دوال الحساب (بتستعملها باقي الملفات) ---------- */
  function totalPieces(o) {
    if (typeof orderPieceCount === 'function') return orderPieceCount(o);
    var items = (o && Array.isArray(o.items) && o.items.length) ? o.items : [{ qty: (o && o.qty) || 1 }];
    return items.reduce(function (s, it) { return s + (Number(it.qty) || 1); }, 0);
  }
  function cleanShares(arr) {
    var idx = {}, out = [];
    (Array.isArray(arr) ? arr : []).forEach(function (s) {
      var q = Math.floor(Number(s && s.qty));
      if (!s || !s.workerId || !(q > 0)) return;
      if (idx[s.workerId] === undefined) { idx[s.workerId] = out.length; out.push({ workerId: s.workerId, qty: q }); }
      else out[idx[s.workerId]].qty += q;      // نفس العامل مرتين ⟵ بنجمعهم
    });
    return out;
  }
  function hasSplit(o) { return !!(o && cleanShares(o.workerAssignments).length); }
  /* توزيع الطلب: [{workerId, qty}] — التقسيم لو موجود، وإلا الإسناد الكامل القديم (كل القطع)، وإلا فاضي */
  function orderWorkerShares(o) {
    if (!o) return [];
    var a = cleanShares(o.workerAssignments);
    if (a.length) return a;
    if (o.assignedWorkerId) return [{ workerId: o.assignedWorkerId, qty: totalPieces(o) }];
    return [];
  }
  function orderUnassignedPieces(o) {
    var assigned = orderWorkerShares(o).reduce(function (s, x) { return s + x.qty; }, 0);
    return Math.max(0, totalPieces(o) - assigned);
  }
  function workerById(id) { return (db.workers || []).find(function (w) { return w.id === id; }); }
  /* نص للعرض: «أحمد (٢) · علي (١) · 🔸 ٢ بدون عامل» — والإسناد الكامل بيفضل اسم العامل بس زي الأول */
  function orderWorkersText(o) {
    var shares = orderWorkerShares(o);
    if (!shares.length) return '';
    var full = !hasSplit(o);
    var parts = [];
    shares.forEach(function (s) {
      var w = workerById(s.workerId);
      if (w) parts.push(full ? w.name : (w.name + ' (' + s.qty + ')'));
    });
    if (!parts.length) return '';
    var left = orderUnassignedPieces(o);
    if (left > 0) parts.push('🔸 ' + left + ' بدون عامل');
    return parts.join(' · ');
  }
  /* يطبّق توزيع على الطلب: عامل واحد بكل القطع ⟵ الشكل القديم (assignedWorkerId)، وغير كده ⟵ workerAssignments */
  function applyShares(o, rows) {
    var clean = cleanShares(rows), total = totalPieces(o);
    if (!clean.length) { o.assignedWorkerId = null; o.workerAssignments = []; }
    else if (clean.length === 1 && clean[0].qty >= total) { o.assignedWorkerId = clean[0].workerId; o.workerAssignments = []; }
    else { o.assignedWorkerId = null; o.workerAssignments = clean; }
    o.updatedAt = Date.now();
  }
  window.orderTotalPieces = totalPieces;
  window.orderWorkerShares = orderWorkerShares;
  window.orderUnassignedPieces = orderUnassignedPieces;
  window.orderWorkersText = orderWorkersText;
  window.applyOrderWorkerShares = applyShares;

  /* ---------- 2) محرّر التوزيع (بيتستعمل في نافذة الطلب وفي نافذة التوزيع المستقلة) ---------- */
  function createSplitEditor(host, opts) {
    var rowsBox = document.createElement('div');
    var addBtn = document.createElement('button');
    addBtn.type = 'button'; addBtn.className = 'btn sm outline'; addBtn.textContent = '➕ إضافة عامل';
    addBtn.style.marginTop = '4px';
    var summary = document.createElement('div');
    summary.className = 'meta'; summary.style.cssText = 'margin-top:8px;font-weight:700;';
    host.innerHTML = '';
    host.appendChild(rowsBox); host.appendChild(addBtn); host.appendChild(summary);

    function workersFor(selectedId) {
      return (db.workers || []).filter(function (w) { return w.active !== false || w.id === selectedId; });
    }
    function rowEls() { return Array.prototype.slice.call(rowsBox.querySelectorAll('.ws-row')); }
    function readRows() {
      return rowEls().map(function (r) { return { workerId: r.querySelector('.ws-worker').value, qty: r.querySelector('.ws-qty').value }; });
    }
    function usedQty() {
      return readRows().reduce(function (s, r) { var q = Math.floor(Number(r.qty)); return s + (r.workerId && q > 0 ? q : 0); }, 0);
    }
    function refresh() {
      var total = opts.getTotal(), used = usedQty(), left = total - used;
      if (used > total) { summary.style.color = 'var(--danger,#B71C1C)'; summary.textContent = '⚠️ المسنَد ' + used + ' من ' + total + ' قطعة — زيادة ' + (used - total) + ' قطعة'; }
      else if (used === total && total > 0) { summary.style.color = 'var(--primary,#1F6D57)'; summary.textContent = '✅ المسنَد ' + used + ' من ' + total + ' قطعة — كل القطع موزّعة'; }
      else { summary.style.color = ''; summary.textContent = 'المسنَد ' + used + ' من ' + total + ' قطعة — المتبقي ' + left + ' بدون عامل'; }
      if (opts.onChange) opts.onChange();
    }
    function addRow(workerId, qty) {
      var row = document.createElement('div');
      row.className = 'ws-row';
      row.style.cssText = 'display:flex;gap:6px;align-items:center;margin-bottom:6px;';
      var sel = document.createElement('select');
      sel.className = 'ws-worker'; sel.style.flex = '2';
      var blank = document.createElement('option'); blank.value = ''; blank.textContent = '— اختر العامل —'; sel.appendChild(blank);
      workersFor(workerId).forEach(function (w) {
        var op = document.createElement('option'); op.value = w.id; op.textContent = w.name + (w.active === false ? ' (متوقف)' : '');
        sel.appendChild(op);
      });
      sel.value = workerId || '';
      var q = document.createElement('input');
      q.type = 'number'; q.className = 'ws-qty'; q.min = '1'; q.step = '1'; q.setAttribute('inputmode', 'numeric');
      q.placeholder = 'عدد القطع'; q.style.flex = '1'; q.value = qty != null ? String(qty) : '';
      var del = document.createElement('button');
      del.type = 'button'; del.textContent = '✕'; del.setAttribute('aria-label', 'حذف السطر');
      del.className = 'btn sm danger'; del.style.padding = '8px 10px';
      del.addEventListener('click', function () { row.remove(); refresh(); });
      sel.addEventListener('change', refresh);
      q.addEventListener('input', refresh);
      row.appendChild(sel); row.appendChild(q); row.appendChild(del);
      rowsBox.appendChild(row);
      refresh();
      return row;
    }
    addBtn.addEventListener('click', function () {
      var left = opts.getTotal() - usedQty();
      var row = addRow('', left > 0 ? 1 : '');      // أول قطعة جاهزة: غيّر الرقم زي ما تحب
      try { row.querySelector('.ws-worker').focus(); } catch (e) { /* تجاهل */ }
    });
    (opts.initial || []).forEach(function (s) { addRow(s.workerId, s.qty); });

    /* التحقق: يرجّع {ok, rows, error} — الأسطر الفاضية بالكامل بتتجاهل */
    function validate() {
      var raw = readRows().filter(function (r) { return r.workerId || String(r.qty).trim() !== ''; });
      for (var i = 0; i < raw.length; i++) {
        if (!raw[i].workerId) return { ok: false, error: 'اختر العامل في كل سطر من توزيع القطع (أو احذف السطر الفاضي)' };
        var q = Number(raw[i].qty);
        if (!(q >= 1) || Math.floor(q) !== q) return { ok: false, error: 'اكتب عدد القطع رقمًا صحيحًا من 1 فأكثر لكل عامل' };
      }
      var rows = cleanShares(raw), total = opts.getTotal(), used = rows.reduce(function (s, r) { return s + r.qty; }, 0);
      if (used > total) return { ok: false, error: 'عدد القطع المُسنَدة (' + used + ') أكبر من قطع الطلب (' + total + ')' };
      return { ok: true, rows: rows };
    }
    return { validate: validate, refresh: refresh, addRow: addRow, isEmpty: function () { return rowEls().length === 0; }, readRows: readRows };
  }

  /* ---------- 3) داخل نافذة الطلب ---------- */
  var orderEditor = null, savedWholeWorker = '';
  function formTotal() {
    var rows = document.querySelectorAll('#itemsContainer .item-row .it-qty');
    if (!rows.length) return 1;
    return Array.prototype.reduce.call(rows, function (s, i) { return s + (Number(i.value) || 1); }, 0);
  }
  function hasActiveWorkers() { return (db.workers || []).some(function (w) { return w.active !== false; }); }

  function injectOrderSection(id) {
    var whole = document.getElementById('f_assignedWorker');
    if (!whole || document.getElementById('workerSplitBox') || !hasActiveWorkers()) return;
    var o = id ? (db.orders || []).find(function (x) { return x.id === id; }) : null;
    var box = document.createElement('div');
    box.className = 'field'; box.id = 'workerSplitBox';
    var toggle = document.createElement('button');
    toggle.type = 'button'; toggle.className = 'btn sm outline'; toggle.id = 'workerSplitToggle';
    var host = document.createElement('div');
    host.id = 'workerSplitHost'; host.style.cssText = 'display:none;margin-top:8px;padding:8px;border:1px dashed var(--border,#999);border-radius:10px;';
    box.appendChild(toggle); box.appendChild(host);
    var anchor = whole.closest('.field') || whole.parentNode;
    anchor.parentNode.insertBefore(box, anchor.nextSibling);

    function open(initial) {
      savedWholeWorker = whole.value;
      if (!initial.length && whole.value) initial = [{ workerId: whole.value, qty: '' }];   // العامل المختار فوق بيبقى أول سطر
      whole.value = ''; whole.disabled = true;
      host.style.display = '';
      orderEditor = createSplitEditor(host, { getTotal: formTotal, initial: initial });
      if (!initial.length) orderEditor.addRow('', 1);
      toggle.textContent = '↩️ إلغاء التقسيم (إسناد الطلب كاملاً لعامل واحد)';
    }
    function close() {
      host.style.display = 'none'; host.innerHTML = ''; orderEditor = null;
      whole.disabled = false; whole.value = savedWholeWorker || '';
      toggle.textContent = '➗ تقسيم القطع على أكثر من عامل';
    }
    toggle.addEventListener('click', function () { if (orderEditor) close(); else open([]); });
    toggle.textContent = '➗ تقسيم القطع على أكثر من عامل';
    var cont = document.getElementById('itemsContainer');
    if (cont) { ['input', 'change'].forEach(function (ev) { cont.addEventListener(ev, function () { if (orderEditor) orderEditor.refresh(); }); }); }
    if (o && hasSplit(o)) open(cleanShares(o.workerAssignments));
  }

  var origOpenOrder = window.openOrderModal;
  if (typeof origOpenOrder === 'function') {
    window.openOrderModal = function (id) {
      orderEditor = null;
      var r = origOpenOrder.apply(this, arguments);
      setTimeout(function () { try { injectOrderSection(id); } catch (e) { console.warn('[worker-split]', e); } }, 90);   // بعد ما feature-workers تحقن خانة العامل (30ms)
      return r;
    };
  }

  var origSaveOrder = window.saveOrder;
  if (typeof origSaveOrder === 'function') {
    window.saveOrder = async function (id) {
      var host = document.getElementById('workerSplitHost');
      var split = !!(orderEditor && host && host.style.display !== 'none');
      var rows = null;
      if (split) {
        var v = orderEditor.validate();
        if (!v.ok) { toast(v.error); return; }
        rows = v.rows;                       // ممكن تبقى فاضية = ما فيش تقسيم فعلي
      }
      var countBefore = (db.orders || []).length;
      var existingBefore = id ? (db.orders || []).find(function (x) { return x.id === id; }) : null;
      var updatedAtBefore = existingBefore ? existingBefore.updatedAt : null;
      var r = await origSaveOrder.apply(this, arguments);
      var target = null;
      if (id) { var after = (db.orders || []).find(function (x) { return x.id === id; }); if (after && after.updatedAt !== updatedAtBefore) target = after; }
      else if ((db.orders || []).length === countBefore + 1) target = db.orders[db.orders.length - 1];
      if (target) {
        if (split && rows && rows.length) { applyShares(target, rows); saveDB(); }
        else if (!split && hasSplit(target)) { target.workerAssignments = []; saveDB(); }   // كان مقسّم وبقى كامل/بدون عامل
      }
      return r;
    };
  }

  /* ---------- 4) نافذة التوزيع المستقلة (من كارت الطلب) ---------- */
  window.openWorkerSplitModal = function (orderId) {
    var o = (db.orders || []).find(function (x) { return x.id === orderId; });
    if (!o) return;
    if (!hasActiveWorkers()) { toast('أضف عمالاً أولاً من صفحة «العمال»'); return; }
    var total = totalPieces(o);
    var c = typeof customerById === 'function' ? customerById(o.customerId) : null;
    openModal('<h3>👷 توزيع قطع الطلب على العمال</h3>' +
      '<div class="meta" id="wsInfo" style="margin-bottom:8px;"></div>' +
      '<div id="workerSplitStandalone"></div>' +
      '<div class="btn-row" style="margin-top:12px;"><button type="button" class="btn" id="wsSave">💾 حفظ التوزيع</button>' +
      '<button type="button" class="btn outline" id="wsCancel">إلغاء</button></div>');
    document.getElementById('wsInfo').textContent = (c ? c.name : 'عميل') + ' — ' + total + ' قطعة';
    var initial = orderWorkerShares(o);
    var editor = createSplitEditor(document.getElementById('workerSplitStandalone'), { getTotal: function () { return total; }, initial: initial });
    if (!initial.length) editor.addRow('', 1);
    document.getElementById('wsCancel').addEventListener('click', function () { closeModal(); });
    document.getElementById('wsSave').addEventListener('click', function () {
      var v = editor.validate();
      if (!v.ok) { toast(v.error); return; }
      applyShares(o, v.rows);
      try { logActivity('👷 توزيع قطع طلب ' + (c ? c.name : '') + ': ' + (orderWorkersText(o) || 'بدون عامل')); } catch (e) { /* تجاهل */ }
      saveDB();
      closeModal();
      toast('✅ اتحفظ توزيع القطع');
      try { if (typeof renderAll === 'function') renderAll(); } catch (e) { /* تجاهل */ }
    });
  };

  /* ---------- 5) زر «👷 توزيع القطع» على كارت الطلب ---------- */
  var origRenderOrders = window.renderOrders;
  if (typeof origRenderOrders === 'function') {
    window.renderOrders = function () {
      var r = origRenderOrders.apply(this, arguments);
      try {
        if (hasActiveWorkers()) {
          document.querySelectorAll('#ordersList .card').forEach(function (card) {
            if (card.querySelector('.ws-card-btn')) return;
            var editBtn = card.querySelector('button[onclick^="openOrderModal("]');
            if (!editBtn) return;
            var m = editBtn.getAttribute('onclick').match(/openOrderModal\('([^']+)'\)/);
            var o = m && (db.orders || []).find(function (x) { return x.id === m[1]; });
            if (!o || o.status === 'تم التسليم') return;
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'btn sm outline ws-card-btn'; b.textContent = '👷 توزيع القطع';
            b.addEventListener('click', function () { openWorkerSplitModal(o.id); });
            editBtn.insertAdjacentElement('afterend', b);
          });
        }
      } catch (e) { console.warn('[worker-split] زر الكارت:', e); }
      return r;
    };
  }
})();
