/* ============================================================
   store-idb.js — طبقة التخزين المحلية (IndexedDB) بدل localStorage
   ============================================================
   المشكلة القديمة: كل قاعدة البيانات كانت نص JSON واحد في localStorage
   (حد ~5MB ⟵ يتعطل الحفظ بعد ~4000 طلب) وكل حفظ بيعيد كتابة كل حاجة.

   الحل: كل سجل (عميل/طلب/دفعة/مصروف...) بيتخزن لوحده في IndexedDB،
   وبنكتب بس السجلات اللي اتغيرت (بنكتشفها ببصمة hash لكل سجل).
   باقي الإعدادات (كل ما ليس قائمة سجلات) بتتخزن في سجل واحد صغير 'main'.

   نفس الكائن db بالظبط بيفضل في الذاكرة — باقي التطبيق ما بيتغيرش.
   لو IndexedDB مش متاحة (تصفح خاص مثلًا) ⟵ Store.available=false
   والتطبيق يرجع لـ localStorage زي ما كان.

   بيتحمّل قبل core.js، وبيتم استدعاء Store.init() من boot-loader.js.
   ============================================================ */
(function (root) {
  'use strict';

  var DB_NAME = 'jalaba_store_v2';
  var DB_VER = 1;
  var LEGACY_KEY = 'jalaba_db_v1';

  // القوائم اللي بتتفصل لسجلات مستقلة (محليًا وعلى السحابة).
  // أي قائمة تانية (workers, inventoryLog...) بتفضل جوه 'main' لأنها صغيرة.
  var COLLECTIONS = ['customers', 'orders', 'payments', 'expenses', 'commitments',
    'houseExpenses', 'commitmentPayments', 'personalLoans', 'trash', 'workerPayments',
    'tasks', 'shopping', 'jameyas', 'lending', 'workers', 'workerAdjustments'];
  // قوائم كانت جوه 'main' وبقت سجلات مستقلة: بتتنقل مرة واحدة عند التحميل
  var FROM_MAIN = ['tasks', 'shopping', 'workers', 'workerAdjustments'];

  /* ---------- أدوات ---------- */
  // بصمة 53-bit سريعة (cyrb53) — تصادمها مهمل عمليًا لسجلات الورشة
  function hash(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57, ch;
    for (var i = 0; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
  }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function num(x) { return Number(x) || 0; }

  // قيمة الـ snapshot = "بصمة:updatedAt"
  function snapH(v) { var k = v.lastIndexOf(':'); return k < 0 ? v : v.slice(0, k); }
  function snapU(v) { var k = v.lastIndexOf(':'); return k < 0 ? 0 : num(v.slice(k + 1)); }
  function entryOf(item) { return hash(JSON.stringify(item)) + ':' + num(item.updatedAt); }

  // JSON بترتيب مفاتيح ثابت — للمقارنة بين نسخة محلية ونسخة جاية من السحابة
  function stable(o) {
    if (o === null || typeof o !== 'object') return JSON.stringify(o);
    if (Array.isArray(o)) return '[' + o.map(stable).join(',') + ']';
    return '{' + Object.keys(o).sort().filter(function (k) { return o[k] !== undefined; })
      .map(function (k) { return JSON.stringify(k) + ':' + stable(o[k]); }).join(',') + '}';
  }

  function mainPart(db) {
    var m = {};
    Object.keys(db).forEach(function (k) { if (COLLECTIONS.indexOf(k) < 0) m[k] = db[k]; });
    return m;
  }

  /* ---------- الحالة ---------- */
  var Store = {
    COLLECTIONS: COLLECTIONS,
    available: false,
    hash: hash, newId: newId, stable: stable, entryOf: entryOf, snapH: snapH, snapU: snapU, mainPart: mainPart,
    _idb: null,
    _chain: Promise.resolve(),
    _baselined: false,           // بعد أول تحميل — بس بعدها بنختم updatedAt للسجلات الجديدة
    _forceNext: false,
    _lastUpdatedAt: null,
    iMap: {},                    // {col:{id:ترتيب}} — موضع كل سجل (عشان ترتيب المصفوفات يفضل ثابت بعد إعادة التحميل)
    localSnap: { main: null },   // {col:{id:entry}, main:hash} — اللي اتكتب فعلًا في IndexedDB
    cloudSnap: { main: null },   // نفس الشكل — اللي اتبعت/اتاخد من السحابة
    sync: { lastPull: {}, mainAppliedAt: 0, lastPushedMetaAt: 0 },
    remoteIds: {}                // سجلات جت من السحابة — ما تتختمش updatedAt جديد
  };
  COLLECTIONS.forEach(function (c) { Store.localSnap[c] = {}; Store.cloudSnap[c] = {}; Store.iMap[c] = {}; });

  /* ---------- IndexedDB خام ---------- */
  function openIDB() {
    return new Promise(function (res, rej) {
      if (!root.indexedDB) return rej(new Error('IndexedDB غير متاحة'));
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; rej(new Error('IndexedDB timeout')); } }, 5000);
      var rq;
      try { rq = root.indexedDB.open(DB_NAME, DB_VER); } catch (e) { clearTimeout(t); return rej(e); }
      rq.onupgradeneeded = function () {
        var d = rq.result;
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
        if (!d.objectStoreNames.contains('records')) d.createObjectStore('records', { keyPath: ['c', 'id'] });
      };
      rq.onsuccess = function () { if (done) { try { rq.result.close(); } catch (e) { } return; } done = true; clearTimeout(t); res(rq.result); };
      rq.onerror = function () { if (!done) { done = true; clearTimeout(t); rej(rq.error); } };
      rq.onblocked = function () { if (!done) { done = true; clearTimeout(t); rej(new Error('IndexedDB blocked')); } };
    });
  }
  function reqP(rq) { return new Promise(function (res, rej) { rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error); }; }); }
  function txP(tx) { return new Promise(function (res, rej) { tx.oncomplete = function () { res(); }; tx.onerror = function () { rej(tx.error); }; tx.onabort = function () { rej(tx.error || new Error('tx aborted')); }; }); }

  /* ---------- تحميل ---------- */
  async function loadAll() {
    var tx = Store._idb.transaction(['meta', 'records'], 'readonly');
    var meta = tx.objectStore('meta'), recs = tx.objectStore('records');
    var pMain = reqP(meta.get('main')), pCS = reqP(meta.get('cloudSnap')), pSync = reqP(meta.get('sync')), pAll = reqP(recs.getAll());
    var main = await pMain, cs = await pCS, sy = await pSync, all = await pAll;
    if (!main) return { db: null, cloudSnap: cs, sync: sy };
    if (FROM_MAIN.some(function (c) { return Array.isArray(main[c]); })) all = await moveFromMain(main, all);
    var db = Object.assign({}, main);
    COLLECTIONS.forEach(function (c) { db[c] = []; });
    var by = {};
    all.forEach(function (r) { (by[r.c] = by[r.c] || []).push(r); });
    COLLECTIONS.forEach(function (c) {
      var list = (by[c] || []).sort(function (a, b) { return a.i - b.i; });
      Store.iMap[c] = {};
      list.forEach(function (r) { db[c].push(r.v); Store.iMap[c][r.id] = r.i; });
    });
    return { db: db, cloudSnap: cs, sync: sy };
  }

  // ينقل القوائم من 'main' لسجلات في معاملة واحدة (يا الاتنين يتكتبوا يا ولا حاجة)
  async function moveFromMain(main, all) {
    var tx = Store._idb.transaction(['meta', 'records'], 'readwrite');
    var recs = tx.objectStore('records'), have = {};
    all.forEach(function (r) { have[r.c + '|' + r.id] = 1; });
    FROM_MAIN.forEach(function (c) {
      (main[c] || []).forEach(function (it, i) {
        if (!isObj(it)) return;
        if (it.id == null) it.id = newId();
        // العمال: ختم قديم، عشان جهاز اتحدث متأخر ببيانات قديمة ما يكتبش فوق اللي اترفع قبله
        if (!it.updatedAt) it.updatedAt = (c === 'workers' || c === 'workerAdjustments') ? 1 : Date.now();
        var id = String(it.id);
        if (have[c + '|' + id]) return;
        var r = { c: c, id: id, i: i, v: it };
        recs.put(r); all.push(r);
      });
      delete main[c];
    });
    tx.objectStore('meta').put(main, 'main');
    await txP(tx);
    return all;
  }

  function rebuildLocalSnap(db) {
    Store.localSnap = { main: hash(JSON.stringify(mainPart(db))) };
    COLLECTIONS.forEach(function (c) {
      var s = {};
      (db[c] || []).forEach(function (it) { if (isObj(it) && it.id != null) s[String(it.id)] = entryOf(it); });
      Store.localSnap[c] = s;
    });
  }

  // يكتب كل db من الصفر (ترحيل / استيراد / استرجاع)
  async function writeFull(db) {
    var tx = Store._idb.transaction(['meta', 'records'], 'readwrite');
    var recs = tx.objectStore('records'), meta = tx.objectStore('meta');
    recs.clear();
    COLLECTIONS.forEach(function (c) {
      Store.iMap[c] = {};
      (db[c] || []).forEach(function (it, i) {
        if (!isObj(it)) return;
        if (it.id == null) it.id = newId();
        Store.iMap[c][String(it.id)] = i;
        recs.put({ c: c, id: String(it.id), i: i, v: it });
      });
    });
    meta.put(mainPart(db), 'main');
    await txP(tx);
    rebuildLocalSnap(db);
  }

  async function countRecords() { return reqP(Store._idb.transaction('records', 'readonly').objectStore('records').count()); }

  /* ---------- init: بيرجّع db أو null ---------- */
  Store.init = async function () {
    try {
      Store._idb = await openIDB();
      Store.available = true;
    } catch (e) {
      console.warn('[store] IndexedDB غير متاحة — هنستخدم localStorage', e);
      Store.available = false;
      return null;
    }
    try {
      var loaded = await loadAll();
      var db = loaded.db;
      var raw = null;
      try { raw = root.localStorage.getItem(LEGACY_KEY); } catch (e) { }

      if (raw) {
        // موجود نص قديم في localStorage: إما ترحيل أول مرة، أو استرجاع من recovery.html
        var parsed = null;
        try { parsed = JSON.parse(raw); } catch (e) { console.warn('[store] نص localStorage تالف', e); }
        if (parsed && isObj(parsed) && Array.isArray(parsed.customers) && Array.isArray(parsed.orders)) {
          if (!db) { // ترحيل أول مرة: نحتفظ بالنص الأصلي في IndexedDB كنسخة أمان
            await new Promise(function (res) {
              var tx = Store._idb.transaction('meta', 'readwrite');
              tx.objectStore('meta').put({ ts: Date.now(), raw: raw }, 'preMigrationRaw');
              tx.oncomplete = res; tx.onerror = res; tx.onabort = res;
            });
          }
          await writeFull(parsed);
          var expected = 0; COLLECTIONS.forEach(function (c) { expected += (parsed[c] || []).filter(isObj).length; });
          var got = await countRecords();
          if (got === expected) {
            try { root.localStorage.removeItem(LEGACY_KEY); } catch (e) { }
            console.log('[store] تم ترحيل البيانات إلى IndexedDB (' + got + ' سجل)');
          } else {
            console.warn('[store] عدد السجلات بعد الترحيل لا يطابق (' + got + '/' + expected + ') — تم الإبقاء على نسخة localStorage');
          }
          db = parsed;
          Store.cloudSnap = { main: null }; COLLECTIONS.forEach(function (c) { Store.cloudSnap[c] = {}; });
          return db;
        }
      }

      if (db) {
        rebuildLocalSnap(db);
        if (loaded.cloudSnap) {
          Store.cloudSnap = loaded.cloudSnap;
          COLLECTIONS.forEach(function (c) { if (!Store.cloudSnap[c]) Store.cloudSnap[c] = {}; });
        }
        if (loaded.sync) Store.sync = Object.assign({ lastPull: {}, mainAppliedAt: 0, lastPushedMetaAt: 0 }, loaded.sync);
      }
      return db;   // _baselined بيتفعّل في rebaseline() بعد ما الإقلاع يخلّص

    } catch (e) {
      console.warn('[store] فشل تحميل IndexedDB — fallback لـ localStorage', e);
      Store.available = false;
      return null;
    }
  };

  /* ---------- حفظ التغييرات فقط ---------- */
  async function doPersist(db) {
    if (!Store._forceNext && Store._lastUpdatedAt !== null && db.updatedAt === Store._lastUpdatedAt) return true;
    Store._forceNext = false;
    var puts = [], dels = [], newSnap = { main: Store.localSnap.main }, newIm_all = {};

    COLLECTIONS.forEach(function (c) {
      var arr = db[c];
      if (!Array.isArray(arr)) arr = db[c] = [];
      var snap = Store.localSnap[c] || {}, cur = {}, rem = Store.remoteIds[c] || {};
      var im = Store.iMap[c] || (Store.iMap[c] = {}), lastI = -1, newIm = {};
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i];
        if (!isObj(it)) continue;
        if (it.id == null) it.id = newId();
        var id = String(it.id);
        var h = hash(JSON.stringify(it)), prev = snap[id];
        var pos = im[id];
        if (pos === undefined) pos = lastI + 1e-6;   // سجل جديد: ياخد موضع بعد اللي قبله مباشرة
        lastI = pos; newIm[id] = pos;
        if (prev === undefined || snapH(prev) !== h) {
          if (!rem[id] && Store._baselined) {
            // ختم updatedAt عشان "آخر تعديل يكسب" بين الأجهزة يشتغل حتى لو الشاشة نسيت تختم
            if (prev !== undefined && !(num(it.updatedAt) > snapU(prev))) {
              it.updatedAt = Math.max(Date.now(), snapU(prev) + 1);
              h = hash(JSON.stringify(it));
            } else if (prev === undefined && !it.updatedAt) {
              it.updatedAt = Date.now();
              h = hash(JSON.stringify(it));
            }
          }
          puts.push({ c: c, id: id, i: pos, v: it });
        }
        cur[id] = h + ':' + num(it.updatedAt);
      }
      for (var k in snap) if (!(k in cur)) dels.push([c, k]);
      newSnap[c] = cur;
      newIm_all[c] = newIm;
      Store.remoteIds[c] = {};
    });

    var mh = hash(JSON.stringify(mainPart(db)));
    var mainChanged = mh !== Store.localSnap.main;
    newSnap.main = mh;

    if (puts.length || dels.length || mainChanged) {
      var tx = Store._idb.transaction(['meta', 'records'], 'readwrite');
      var recs = tx.objectStore('records');
      puts.forEach(function (r) { recs.put(r); });
      dels.forEach(function (d) { recs.delete(d); });
      if (mainChanged) tx.objectStore('meta').put(mainPart(db), 'main');
      await txP(tx);
    }
    Store.localSnap = newSnap;
    Store.iMap = newIm_all;
    Store._lastUpdatedAt = db.updatedAt;
    return true;
  }

  Store.persist = function (db) {
    if (!Store.available) return Promise.resolve(false);
    var p = Store._chain.then(function () { return doPersist(db); }).catch(function (e) {
      console.warn('[store] فشل الحفظ في IndexedDB — هنعيد كتابة كل شيء في المرة الجاية', e);
      var m = {}; COLLECTIONS.forEach(function (c) { m[c] = {}; }); m.main = null;
      Store.localSnap = m; Store._lastUpdatedAt = null;
      return false;
    });
    Store._chain = p;
    return p;
  };
  Store.persistNow = Store.persist;

  // بعد ما التطبيق يخلّص إقلاعه (وملء الحقول الافتراضية الناقصة) نثبّت الحالة الحالية كنقطة أساس،
  // عشان تكملة الحقول الافتراضية ما تتحسبش "تعديل مستخدم" وما يتختمش لها updatedAt جديد.
  Store.rebaseline = function (db) {
    if (!db) return;
    rebuildLocalSnap(db);
    Store._lastUpdatedAt = db.updatedAt;
    Store._baselined = true;
  };

  // ختم updatedAt لسجل واحد فورًا (قبل ما نقارنه بنسخة جاية من السحابة) —
  // عشان تعديل محلي لسه ما اتحفظش ما يخسرش قدام تعديل أقدم منه وصل من جهاز تاني.
  Store.stampItem = function (col, it) {
    if (!Store._baselined) return;
    var snap = Store.localSnap[col] || {}, prev = snap[String(it.id)];
    if (prev !== undefined) {
      if (snapH(prev) !== hash(JSON.stringify(it)) && !(num(it.updatedAt) > snapU(prev))) it.updatedAt = Math.max(Date.now(), snapU(prev) + 1);
    } else if (!it.updatedAt && Store._baselined) it.updatedAt = Date.now();
  };
  Store.forcePersist = function () { Store._forceNext = true; };

  // استبدال كل البيانات (استيراد نسخة احتياطية مثلًا) — بيتنفذ عبر persist العادي لأنه بيقارن بالـ snapshot
  Store.noteRemoteApplied = function (col, id) { (Store.remoteIds[col] = Store.remoteIds[col] || {})[String(id)] = true; };

  /* ---------- مساعدات المزامنة السحابية ---------- */
  Store.resetCloudSnap = function () {
    var s = { main: null }; COLLECTIONS.forEach(function (c) { s[c] = {}; });
    Store.cloudSnap = s;
    Store.sync = { lastPull: {}, mainAppliedAt: 0, lastPushedMetaAt: 0 };
  };
  Store.markCloud = function (col, id, entry) {
    var s = Store.cloudSnap[col] || (Store.cloudSnap[col] = {});
    if (entry == null) delete s[String(id)]; else s[String(id)] = entry;
  };
  Store.markCloudMain = function (h) { Store.cloudSnap.main = h; };

  // قائمة التغييرات المعلّقة للسحابة (مقارنة بآخر حالة اتأكدت مع السحابة)
  Store.diffCloud = function (db, cloudPartFn) {
    var out = { cols: [], total: 0, mainChanged: false, mainHash: null };
    COLLECTIONS.forEach(function (c) {
      var arr = db[c] || [], snap = Store.cloudSnap[c] || {}, cur = {}, up = [], del = [];
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i];
        if (!isObj(it) || it.id == null) continue;
        var id = String(it.id), e = entryOf(it);
        cur[id] = 1;
        if (snap[id] === undefined || snapH(snap[id]) !== snapH(e)) up.push({ id: id, item: it, entry: e });
      }
      for (var k in snap) if (!(k in cur)) del.push(k);
      if (up.length || del.length) out.cols.push({ name: c, up: up, del: del });
      out.total += up.length + del.length;
    });
    var part = cloudPartFn ? cloudPartFn(db) : mainPart(db);
    out.mainHash = hash(JSON.stringify(part));
    out.mainChanged = out.mainHash !== Store.cloudSnap.main;
    return out;
  };

  var syncTimer = null, syncWaiters = [];
  Store.saveSyncState = function () {
    if (!Store.available) return Promise.resolve();
    return new Promise(function (res) {
      syncWaiters.push(res);
      clearTimeout(syncTimer);               // تجميع الطلبات المتتالية في كتابة واحدة، وكل المنتظرين يتحرروا
      syncTimer = setTimeout(function () {
        var w = syncWaiters; syncWaiters = [];
        function done() { w.forEach(function (r) { r(); }); }
        try {
          var tx = Store._idb.transaction('meta', 'readwrite');
          tx.objectStore('meta').put(Store.cloudSnap, 'cloudSnap');
          tx.objectStore('meta').put(Store.sync, 'sync');
          tx.oncomplete = done; tx.onerror = done; tx.onabort = done;
        } catch (e) { done(); }
      }, 300);
    });
  };

  // للـ recovery.html: يرجّع نص db الحالي من IndexedDB
  Store.exportRaw = async function () {
    if (!Store._idb) { Store._idb = await openIDB(); }
    var l = await loadAll();
    return l.db ? JSON.stringify(l.db) : null;
  };
  Store.readPreMigration = async function () {
    if (!Store._idb) { Store._idb = await openIDB(); }
    var r = await reqP(Store._idb.transaction('meta', 'readonly').objectStore('meta').get('preMigrationRaw'));
    return r || null;
  };

  root.JalabaStore = Store;
  if (typeof module !== 'undefined' && module.exports) module.exports = Store;
})(typeof window !== 'undefined' ? window : globalThis);
