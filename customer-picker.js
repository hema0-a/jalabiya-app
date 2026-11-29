/* ============================================================
   customer-picker.js — منتقي عميل بحثي بدل القائمة المنسدلة الطويلة في نافذة الطلب
   ------------------------------------------------------------
   المشكلة: قائمة العميل كانت <select> فيها كل العملاء (مئات على الموبايل = تعب)، وأول عميل كان بيتختار
   تلقائيًا (فممكن تحفظ الطلب لعميل غلط لو نسيت تغيّره).
   دلوقتي:
   ✅ بتكتب حرفين من الاسم (أو رقم الهاتف) فتظهر الأسماء المطابقة، وعند الفتح بتظهر «آخر العملاء».
   ✅ مفيش عميل بيتختار تلقائيًا — لازم تختار (والحفظ بدون عميل بيطلب منك تختار، زي ما كان).
   ✅ البحث بيتجاهل الفروق (أ/ا، ة/ه، ى/ي، التشكيل، الأرقام العربية).
   ✅ الـ <select> الأصلي لسه موجود (مخفي) وهو مصدر القيمة: كل باقي الكود (الحفظ، المقاسات، الخصومات...) شغّال زي ما هو.
   ✅ بعد اختيار العميل: خصم الولاء وآخر نوع وسعر بيتطبّقوا لهذا العميل (كانوا بيتطبّقوا على العميل الافتراضي بس).
   لإلغائه: احذف سطر <script src="customer-picker.js"> من index.html.
   ============================================================ */
(function () {
  if (window.__customerPickerLoaded) return;
  window.__customerPickerLoaded = true;

  var RECENT_N = 6;     // عدد «آخر العملاء» اللي بتظهر عند الفتح
  var MAX_SHOWN = 8;    // أقصى نتائج بتتعرض مرة واحدة

  /* ---------- تطبيع النص العربي للبحث ---------- */
  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); })
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')       // التشكيل والتطويل
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }
  function digitsOf(s) { return norm(s).replace(/[^0-9]/g, ''); }

  /* ---------- آخر العملاء (حسب آخر طلب)، وتكملة بالأبجدي ---------- */
  function recentIds() {
    var seen = {}, out = [];
    var orders = (db.orders || []).slice().sort(function (a, b) { return String(b.dateReceived || '').localeCompare(String(a.dateReceived || '')); });
    for (var i = 0; i < orders.length && out.length < RECENT_N; i++) {
      var cid = orders[i].customerId;
      if (cid && !seen[cid] && customerById(cid)) { seen[cid] = 1; out.push(cid); }
    }
    if (out.length < RECENT_N) {
      var rest = db.customers.slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'ar'); });
      for (var j = 0; j < rest.length && out.length < RECENT_N; j++) { if (!seen[rest[j].id]) { seen[rest[j].id] = 1; out.push(rest[j].id); } }
    }
    return out;
  }

  function enhance(sel, opts) {
    if (!sel || sel.dataset.pickerBound) return;
    sel.dataset.pickerBound = '1';
    var editing = !!(opts && opts.id);
    var preset = opts && opts.presetCustomerId;
    var field = sel.closest('.field') || sel.parentNode;

    /* خيار فاضي في الـ select الأصلي: عشان «مفيش عميل مختار» يبقى ممكن */
    if (!sel.querySelector('option[value=""]')) {
      var empty = document.createElement('option');
      empty.value = ''; empty.textContent = '— اختر العميل —';
      sel.insertBefore(empty, sel.firstChild);
    }
    if (!editing && !preset) sel.value = '';

    /* بيانات البحث مرة واحدة لكل فتح نافذة (بدون ما نلمس بيانات العملاء نفسها) */
    var info = {};
    var ordersCount = {};
    (db.orders || []).forEach(function (o) { ordersCount[o.customerId] = (ordersCount[o.customerId] || 0) + 1; });
    db.customers.forEach(function (c) { info[c.id] = { n: norm(c.name), p: digitsOf(c.phone) }; });
    var recent = recentIds();

    /* ---------- العناصر ---------- */
    var wrap = document.createElement('div');
    wrap.className = 'cust-picker';
    wrap.style.cssText = 'position:relative;';
    var input = document.createElement('input');
    input.type = 'text'; input.id = 'f_customer_search';
    input.setAttribute('autocomplete', 'off'); input.setAttribute('autocapitalize', 'off'); input.setAttribute('spellcheck', 'false');
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-controls', 'f_customer_list');
    input.placeholder = db.customers.length ? '🔍 اكتب اسم العميل أو رقم هاتفه…' : 'لا يوجد عملاء — أضف عميلاً أولاً';
    input.style.cssText = 'padding-inline-end:40px;';
    if (!db.customers.length) input.disabled = true;
    var clearBtn = document.createElement('button');
    clearBtn.type = 'button'; clearBtn.textContent = '✕'; clearBtn.setAttribute('aria-label', 'تغيير العميل');
    clearBtn.style.cssText = 'position:absolute;inset-inline-end:6px;top:50%;transform:translateY(-50%);border:0;background:transparent;color:var(--muted,#666);font-size:16px;padding:8px 10px;cursor:pointer;display:none;';
    var list = document.createElement('div');
    list.id = 'f_customer_list'; list.setAttribute('role', 'listbox');
    list.style.cssText = 'display:none;position:absolute;z-index:60;top:100%;left:0;right:0;margin-top:4px;max-height:260px;overflow-y:auto;background:var(--card,#fff);color:var(--text,#000);border:1px solid var(--border,#ccc);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);';
    wrap.appendChild(input); wrap.appendChild(clearBtn); wrap.appendChild(list);
    field.appendChild(wrap);
    sel.style.display = 'none';

    var active = -1, shown = [];
    function selectedCustomer() { return sel.value ? customerById(sel.value) : null; }
    function syncInput() {
      var c = selectedCustomer();
      input.value = c ? c.name : '';
      clearBtn.style.display = c ? '' : 'none';
      input.style.fontWeight = c ? '700' : '';
      input.style.borderColor = c ? 'var(--primary,#1F6D57)' : '';
    }
    function closeList() { list.style.display = 'none'; input.setAttribute('aria-expanded', 'false'); active = -1; }
    function fire() { sel.dispatchEvent(new Event('change', { bubbles: true })); }

    function search(q) {
      var nq = norm(q), tokens = nq.split(' ').filter(Boolean), dq = digitsOf(q), res = [];
      db.customers.forEach(function (c) {
        var d = info[c.id], score = -1;
        if (tokens.length && tokens.every(function (t) { return d.n.indexOf(t) >= 0; })) {
          score = d.n.indexOf(tokens[0]) === 0 ? 0 : (d.n.indexOf(' ' + tokens[0]) >= 0 ? 1 : 2);
        } else if (dq.length >= 3 && d.p.indexOf(dq) >= 0) {
          score = 1;
        }
        if (score >= 0) res.push({ c: c, s: score });
      });
      res.sort(function (a, b) { return a.s - b.s || String(a.c.name || '').localeCompare(String(b.c.name || ''), 'ar'); });
      return res;
    }

    function addRow(text, cls) {
      var d = document.createElement('div');
      d.textContent = text; d.style.cssText = 'padding:9px 12px;font-size:12.5px;color:var(--muted,#666);' + (cls || '');
      list.appendChild(d);
    }
    function render() {
      var q = input.value;
      var results, header = '', more = 0;
      if (!norm(q)) { results = recent.map(function (id) { return { c: customerById(id) }; }).filter(function (r) { return r.c; }); header = '⏱️ آخر العملاء'; }
      else { var all = search(q); results = all.slice(0, MAX_SHOWN); more = all.length - results.length; }
      list.innerHTML = '';
      shown = results.map(function (r) { return r.c; }); active = -1;
      if (header) addRow(header, 'font-weight:700;');
      if (!results.length) addRow('لا يوجد عميل بهذا الاسم أو الرقم — أضفه من صفحة العملاء أولاً');
      results.forEach(function (r, idx) {
        var c = r.c, row = document.createElement('div');
        row.setAttribute('role', 'option'); row.dataset.idx = String(idx);
        row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;padding:11px 12px;cursor:pointer;border-top:1px solid var(--border,#eee);';
        var nm = document.createElement('b'); nm.textContent = c.name || '(بدون اسم)'; nm.style.fontWeight = '600';
        var meta = document.createElement('span'); meta.style.cssText = 'font-size:12px;color:var(--muted,#666);white-space:nowrap;';
        meta.textContent = (c.phone ? c.phone + ' ' : '') + (ordersCount[c.id] ? '· ' + ordersCount[c.id] + ' طلب' : '');
        row.appendChild(nm); row.appendChild(meta);
        /* pointerdown بدل click: مايسيبش الـ input يفقد التركيز قبل الاختيار */
        row.addEventListener('pointerdown', function (e) { e.preventDefault(); choose(c.id); });
        row.addEventListener('mousedown', function (e) { e.preventDefault(); });
        list.appendChild(row);
      });
      if (more > 0) addRow('… و ' + more + ' نتيجة أخرى — اكتب أكثر لتضييق البحث');
      list.style.display = ''; input.setAttribute('aria-expanded', 'true');
    }
    function highlight() {
      Array.prototype.forEach.call(list.querySelectorAll('[role="option"]'), function (el, i) {
        el.style.background = i === active ? 'var(--card-alt,#f2f2f2)' : '';
        el.setAttribute('aria-selected', i === active ? 'true' : 'false');
        if (i === active && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
      });
    }

    function resetAutoDiscounts() { if (!editing && window.__loyalty) window.__loyalty.clear(); }
    function choose(id) {
      if (!customerById(id)) return;
      resetAutoDiscounts();                 // لو كان فيه خصم ولاء اتحط لعميل قبل كده نشيله
      sel.value = id; syncInput(); closeList(); fire();
      if (!editing) {
        if (window.__loyalty) window.__loyalty.apply(id);
        if (window.applyLastOrderFor) window.applyLastOrderFor(id, true);
      }
      input.blur();
    }
    function clearSelection() {
      if (!sel.value) return;
      resetAutoDiscounts();
      sel.value = ''; fire();
    }

    input.addEventListener('input', function () {
      var c = selectedCustomer();
      if (c && input.value !== c.name) { clearSelection(); clearBtn.style.display = 'none'; input.style.fontWeight = ''; input.style.borderColor = ''; }
      render();
    });
    input.addEventListener('focus', function () {
      if (selectedCustomer()) { try { input.select(); } catch (e) { /* تجاهل */ } return; }
      render();
    });
    input.addEventListener('blur', function () { setTimeout(closeList, 120); });
    input.addEventListener('keydown', function (e) {
      var open = list.style.display !== 'none';
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!open) render();
        if (shown.length) { active = e.key === 'ArrowDown' ? (active + 1) % shown.length : (active <= 0 ? shown.length - 1 : active - 1); highlight(); }
        e.preventDefault();
      } else if (e.key === 'Enter') {
        if (open && shown.length && !selectedCustomer()) { choose(shown[active >= 0 ? active : 0].id); }
        e.preventDefault();                 // مايعملش submit ولا يقفل النافذة
      } else if (e.key === 'Escape') {
        if (open) { closeList(); e.stopPropagation(); }
      }
    });
    clearBtn.addEventListener('click', function () { clearSelection(); syncInput(); input.focus(); render(); });

    syncInput();
    /* طلب جديد بدون عميل محدد ⟵ ندخل على خانة البحث على طول */
    if (!editing && !preset && db.customers.length) setTimeout(function () { try { input.focus(); } catch (e) { /* تجاهل */ } }, 80);
  }

  var orig = window.openOrderModal;
  if (typeof orig === 'function' && !orig.__pickerWrapped) {
    var wrapped = function (id, presetCustomerId) {
      var r = orig.apply(this, arguments);
      try { enhance(document.getElementById('f_customer'), { id: id, presetCustomerId: presetCustomerId }); }
      catch (e) { console.warn('[customer-picker] تعذّر تفعيل المنتقي (القائمة العادية شغّالة):', e); }
      return r;
    };
    wrapped.__pickerWrapped = true;
    window.openOrderModal = wrapped;
  }
})();
