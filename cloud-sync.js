/* ============================================================
   cloud-sync.js — المزامنة السحابية v2 (Firestore)
   ============================================================
   بيتحمّل قبل core.js. بيعرّف: scheduleCloudPush, pushToCloud, initCloudSync
   (المتغيرات cloudDb/cloudStatus/... لسه معرّفة في core.js).

   النموذج الجديد (بدل مستند واحد فيه كل حاجة):
     workshops/{id}                ⟵ الإعدادات + members + schemaVersion:2   (صغير)
     workshops/{id}/orders/{oid}   ⟵ سجل لكل طلب   (نفس الشيء: customers, payments,
                                      expenses, commitments, ... انظر JalabaStore.COLLECTIONS)
     workshops/{id}/backups/...    ⟵ نسخ احتياطية مجزّأة

   - الرفع: بنبعت السجلات اللي اتغيرت بس (مقارنة ببصمة آخر حالة اتأكدت مع السحابة).
   - الحذف: tombstone ({_del:true}) عشان الأجهزة التانية تعرف، وما يرجعش السجل بعدين.
   - الاستلام: استعلام بعلامة زمنية (_ts >= آخر ما استلمناه) ⟵ القراءات بتتناسب مع
     التغييرات مش مع حجم البيانات.
   - التعارض: على مستوى السجل الواحد — الأحدث updatedAt يكسب (مش المستند كله).
   - الأمان: Firebase Auth (إيميل/كلمة مرور) + قواعد firestore.rules.
   ============================================================ */

var CS = { pushCalls: 0, sched: 0, lastTry: 0, lastOk: 0, skip: '', healTimer: null, firstDone: null, pushStage: '', pushTimeout: 45000, lastErr: '', stage: 'idle', watchdog: null, pushing: false, pushAgain: false, uid: null, unsubs: [], authUnsub: null, renderT: null, startedKey: null };

function csCols() { return JalabaStore.COLLECTIONS; }
function csWref() { return cloudDb.collection('workshops').doc(db.cloudSync.syncId); }
function csDocId(id) { return String(id).replace(/\//g, '%2F'); }
function csTs() { return firebase.firestore.FieldValue.serverTimestamp(); }
function csNum(x) { return Number(x) || 0; }
// أي خطوة شبكة/تخزين ممكن تتعلّق بصمت — نحط لها مهلة عشان الرفع ما يفضلش "معلّق" للأبد من غير ما نعرف السبب
function csTimeout(p, ms, label) {
  return new Promise(function (res, rej) {
    var t = setTimeout(function () { var e = new Error('تعطّل الرفع (لا رد خلال ' + Math.round(ms / 1000) + ' ثانية) عند: ' + label); e.code = 'push-timeout'; rej(e); }, ms);
    Promise.resolve(p).then(function (v) { clearTimeout(t); res(v); }, function (e) { clearTimeout(t); rej(e); });
  });
}

// الجزء اللي بيروح للمستند الرئيسي: كل حاجة غير القوائم، من غير إعدادات الاتصال (خاصة بالجهاز)
// ومن غير حقول الدالة السحابية (serverState)
function csMainPart(d) {
  var m = JalabaStore.mainPart(d);
  delete m.cloudSync;
  // [توفير كتابات] updatedAt بيتغيّر مع كل saveDB حتى لو الإعدادات ما اتغيرتش، فكان بيخلّي المستند الرئيسي
  // يتكتب في Firestore مع كل تعديل (حتى تعديل طلب واحد). ترتيب الأحدث-يكسب للإعدادات بيعتمد على metaUpdatedAt مش على ده.
  delete m.updatedAt;
  if (m.pushNotify) {
    m.pushNotify = Object.assign({}, m.pushNotify);
    delete m.pushNotify.notifiedOrderIds;
    delete m.pushNotify.lastCapacityLateAlertDate;
  }
  return JSON.parse(JSON.stringify(m)); // يشيل undefined (Firestore بيرفضها)
}

var CS_MAIN_SKIP = ['cloudSync', 'members', 'schemaVersion', 'metaUpdatedAt', 'serverState', 'createdAt', 'migratedAt', 'updatedAt'];

function csStrip(o) { delete o._ts; delete o._open; delete o._del; return o; }

/* ---------- تشخيص يظهر في بطاقة المزامنة ---------- */
function csDiagText() {
  var seen = CS.seen ? Object.keys(CS.seen).length : 0, ago = function (t) { return t ? Math.round((Date.now() - t) / 1000) + 's' : '-'; };
  return 'v2.5 init=' + (cloudInitialSyncDone ? 1 : 0) + ' seen=' + seen + '/' + (csCols().length + 1) + ' pushing=' + (CS.pushing ? 1 : 0) +
    ' stage=' + (CS.pushStage || '-') + ' calls=' + CS.pushCalls + ' sched=' + CS.sched + ' try=' + ago(CS.lastTry) + ' ok=' + ago(CS.lastOk) +
    ' skip=' + (CS.skip || '-') + ' online=' + navigator.onLine + (CS.lastErr ? ' err=' + CS.lastErr : '');
}

/* ---------- جدولة الرفع ---------- */
function scheduleCloudPush() {
  CS.sched++;
  if (!db || !db.cloudSync || !db.cloudSync.enabled || cloudApplyingRemote) return;
  if (!cloudDb) { cloudPushDeferred = true; return; }
  clearTimeout(cloudPushTimer);
  cloudPushTimer = setTimeout(pushToCloud, 900);
}

/* ---------- الرفع: فروقات فقط ---------- */
async function pushToCloud() {
  CS.pushCalls++; CS.lastTry = Date.now();
  if (!cloudDb || !db.cloudSync || !db.cloudSync.syncId) { CS.skip = 'no-cloud'; return; }
  if (!cloudInitialSyncDone) {
    CS.skip = 'initial-sync-not-done';
    // لسه ما استلمناش حالة السحابة — الرفع دلوقتي ممكن يكتب فوق بيانات أحدث. نستنى.
    if (cloudPushWaitRetries > 20) { cloudPushDeferred = true; cloudStatusChanged(); return; }
    cloudPushWaitRetries++;
    clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(pushToCloud, 400);
    return;
  }
  cloudPushWaitRetries = 0;
  if (!navigator.onLine) { CS.skip = 'offline'; cloudStatusChanged(); return; }
  if (CS.pushing) { CS.pushAgain = true; CS.skip = 'busy'; return; }
  CS.skip = '';
  CS.pushing = true;
  try {
    do {
      CS.pushAgain = false;
      CS.pushStage = 'الحفظ المحلي';
      try { await csTimeout(JalabaStore.persistNow(db), 8000, 'الحفظ المحلي على الجهاز'); } catch (pe) { console.warn('[push] الحفظ المحلي تأخر — نكمّل', pe); } // يختم updatedAt قبل المقارنة
      CS.pushStage = 'مقارنة التغييرات';
      var d = JalabaStore.diffCloud(db, csMainPart);
      if (!d.total && !d.mainChanged) break;
      await csWriteChanges(d);
    } while (CS.pushAgain);
    cloudStatus = 'online';
    cloudConsecutiveFailures = 0;
    cloudLastError = null;
    var rest = JalabaStore.diffCloud(db, csMainPart);
    cloudPendingChanges = !!(rest.total || rest.mainChanged);
    if (!cloudPendingChanges) cloudPendingChangesCount = 0;
    CS.lastOk = Date.now(); CS.pushStage = '';
    markSyncedNow();
    if (typeof scheduleDailyCloudBackup === 'function') scheduleDailyCloudBackup();
  } catch (e) {
    console.warn('فشل رفع البيانات للسحابة:', e);
    cloudStatus = 'error';
    cloudConsecutiveFailures++;
    cloudLastError = (e && e.code === 'permission-denied')
      ? 'ممنوع (permission-denied): تأكد من تسجيل الدخول ومن قواعد Firestore'
      : ((e && e.message) ? e.message : String(e));
  } finally {
    CS.pushing = false;
  }
  cloudStatusChanged();
}

async function csWriteChanges(d) {
  var S = JalabaStore, ref = csWref(), ops = [];
  d.cols.forEach(function (c) {
    var cref = ref.collection(c.name);
    c.up.forEach(function (u) {
      var data = JSON.parse(JSON.stringify(u.item));
      data._ts = csTs();
      if (c.name === 'orders') data._open = data.status !== 'تم التسليم'; // الدالة السحابية بتستعلم بيه
      ops.push({ ref: cref.doc(csDocId(u.id)), data: data, col: c.name, id: u.id, entry: u.entry, size: JSON.stringify(u.item).length + 60 });
    });
    c.del.forEach(function (id) {
      ops.push({ ref: cref.doc(csDocId(id)), data: { id: id, _del: true, _ts: csTs(), updatedAt: Date.now() }, col: c.name, id: id, entry: null, size: 100 });
    });
  });
  var i = 0;
  while (i < ops.length) {
    var batch = cloudDb.batch(), n = 0, bytes = 0, slice = [];
    while (i < ops.length && n < 400 && bytes < 3000000) {
      var o = ops[i++];
      batch.set(o.ref, o.data);
      slice.push(o); n++; bytes += o.size;
    }
    CS.pushStage = 'إرسال ' + slice.length + ' سجل إلى Firebase';
    await csTimeout(batch.commit(), CS.pushTimeout, CS.pushStage);
    slice.forEach(function (o) { S.markCloud(o.col, o.id, o.entry); });
  }
  if (d.mainChanged) {
    var part = csMainPart(db), at = Date.now();
    part.schemaVersion = 2;
    part.metaUpdatedAt = at;
    CS.pushStage = 'إرسال الإعدادات إلى Firebase';
    await csTimeout(ref.set(part, { merge: true }), CS.pushTimeout, CS.pushStage);
    S.markCloudMain(d.mainHash);
    S.sync.lastPushedMetaAt = at;
    S.sync.mainAppliedAt = Math.max(S.sync.mainAppliedAt, at);
  }
  S.saveSyncState();   // بدون await: الحالة بتتحفظ بعد لحظات، ولو ضاعت الرفع بيتعاد بأمان
}

/* ---------- الاستلام ---------- */
function csDidApply() {
  clearTimeout(CS.renderT);
  CS.renderT = setTimeout(function () {
    try { JalabaStore.forcePersist(); JalabaStore.persistNow(db); } catch (e) { console.warn('[cloud-apply: persist]', e); }
    try { renderAll(); } catch (e) { console.warn('[cloud-apply: renderAll]', e); }
    try { renderConflictBackupsCard(); } catch (e) { }
    try { applyWorkshopBranding(); applyTheme(); applyFontSettings(); applyWideMode(); applyDarkMode(); applyCustomCSS(); applyHomeWidgetsLayout(); } catch (e) { console.warn('[cloud-apply: appliers]', e); }
  }, 250);
}

function csApplyRemote(col, items) {
  var S = JalabaStore, changed = false;
  cloudApplyingRemote = true;
  try {
    var arr = db[col] || (db[col] = []);
    var idx = new Map();
    arr.forEach(function (x, i) { if (x && x.id != null) idx.set(String(x.id), i); });
    var snapC = S.cloudSnap[col] || (S.cloudSnap[col] = {});
    var remove = new Set();

    items.forEach(function (d) {
      var id = String(d.id), i = idx.get(id), local = i !== undefined ? arr[i] : null;
      if (local) S.stampItem(col, local);
      var rU = csNum(d.updatedAt), lU = local ? csNum(local.updatedAt) : 0;
      var dirty = false;
      if (local) { var sv = snapC[id]; dirty = sv === undefined || S.snapH(sv) !== S.hash(JSON.stringify(local)); }

      if (d._del) {
        if (local && !(dirty && lU > rU)) { remove.add(i); changed = true; }
        if (!local || !(dirty && lU > rU)) S.markCloud(col, id, null);
        return;
      }
      csStrip(d);
      if (local) {
        if (dirty && lU > rU) return;                 // تعديلي المحلي أحدث ولسه ما اتبعتش ⟵ يكسب
        if (rU === lU && S.stable(local) === S.stable(d)) { S.markCloud(col, id, S.entryOf(local)); return; } // نفس المحتوى
        arr[i] = d;
      } else {
        arr.push(d); idx.set(id, arr.length - 1);
      }
      S.markCloud(col, id, S.entryOf(d));
      S.noteRemoteApplied(col, id);
      changed = true;
    });

    if (remove.size) {
      var keep = arr.filter(function (_, i) { return !remove.has(i); });
      arr.length = 0; keep.forEach(function (x) { arr.push(x); });
    }
  } finally { cloudApplyingRemote = false; }
  if (changed) csDidApply();
}

function csApplyMain(r) {
  var S = JalabaStore, rt = csNum(r.metaUpdatedAt);
  if (!rt || rt <= S.sync.mainAppliedAt) return;
  var curHash = S.hash(JSON.stringify(csMainPart(db)));
  var dirty = S.cloudSnap.main !== null && curHash !== S.cloudSnap.main;
  if (dirty && csNum(db.updatedAt) > rt) return;      // إعداداتي المحلية أحدث ⟵ هتتبعت
  // [منع حلقة إعادة الرسم] كتابتنا إحنا للإعدادات بترجع لنا فورًا كـ"صدى" من Firestore. لو اللي وصل نفس اللي عندنا
  // بالظبط ماينفعش نعيد رسم الشاشة كلها (كانت سبب حلقة: رسم ⟵ حفظ ⟵ رفع ⟵ صدى ⟵ رسم، وبتعطّل الأزرار مع القوائم الكبيرة).
  try {
    var rp = {};
    Object.keys(r).forEach(function (k) { if (csCols().indexOf(k) >= 0 || CS_MAIN_SKIP.indexOf(k) >= 0) return; rp[k] = r[k]; });
    if (S.stable(rp) === S.stable(csMainPart(db))) {
      S.sync.mainAppliedAt = rt;
      S.markCloudMain(curHash);
      return;
    }
  } catch (e) { /* لو فشلت المقارنة نكمّل بالتطبيق العادي */ }
  cloudApplyingRemote = true;
  try {
    Object.keys(r).forEach(function (k) {
      if (csCols().indexOf(k) >= 0 || CS_MAIN_SKIP.indexOf(k) >= 0) return;
      db[k] = r[k];
    });
    db.updatedAt = Math.max(csNum(db.updatedAt), csNum(r.updatedAt));
    fillMissingDefaults();
    S.sync.mainAppliedAt = rt;
    S.markCloudMain(S.hash(JSON.stringify(csMainPart(db))));
  } finally { cloudApplyingRemote = false; }
  csDidApply();
}

/* ---------- نسخ احتياطية مجزّأة (مستند Firestore حده 1MB) ---------- */
async function csWriteBackupText(id, text, meta) {
  var bref = csWref().collection('backups').doc(id), CH = 180000;
  var n = Math.max(1, Math.ceil(text.length / CH));
  for (var i = 0; i < n; i++) {
    await bref.collection('parts').doc(String(i).padStart(4, '0')).set({ i: i, text: text.slice(i * CH, (i + 1) * CH) });
  }
  await bref.set(Object.assign({ updatedAt: Date.now(), parts: n, format: 'json-chunks-v1' }, meta || {}));
}
async function csReadBackupText(id) {
  var bref = csWref().collection('backups').doc(id);
  var m = await bref.get();
  if (!m.exists) return null;
  var d = m.data();
  if (!d.parts) return JSON.stringify(d);              // نسخة قديمة (مستند واحد فيه db كاملة)
  var qs = await bref.collection('parts').orderBy('i').get();
  var s = ''; qs.forEach(function (p) { s += p.data().text; });
  return s;
}

/* ---------- دمج مصفوفة قديمة (للترقية من النظام القديم) ---------- */
function csMergeArrays(localArr, remoteArr) {
  var by = new Map();
  (remoteArr || []).forEach(function (x) { if (x && x.id != null) by.set(String(x.id), x); });
  (localArr || []).forEach(function (x) {
    if (!x || x.id == null) return;
    var r = by.get(String(x.id));
    if (!r || csNum(x.updatedAt) >= csNum(r.updatedAt)) by.set(String(x.id), x);
  });
  return Array.from(by.values());
}

async function csMigrateLegacy(ref, remote, user) {
  try { toast('🔄 جاري ترقية المزامنة للنظام الجديد (مرة واحدة)...'); } catch (e) { }
  CS.stage = 'ترقية: حفظ نسخة أمان من المستند القديم';
  // ١) نسخة أمان مجزّأة من المستند القديم قبل أي تعديل
  await csWriteBackupText('legacy-' + Date.now(), JSON.stringify(remote), {
    customers: (remote.customers || []).length, orders: (remote.orders || []).length, note: 'نسخة قبل الترقية'
  });
  // ٢) دمج القوائم القديمة مع المحلية (بالـ id، الأحدث يكسب) — بما فيها الدفعات اللي كانت بتضيع
  csCols().forEach(function (c) { if (Array.isArray(remote[c])) db[c] = csMergeArrays(db[c], remote[c]); });
  if (csNum(remote.updatedAt) > csNum(db.updatedAt)) {
    Object.keys(remote).forEach(function (k) {
      if (csCols().indexOf(k) >= 0 || CS_MAIN_SKIP.indexOf(k) >= 0) return;
      db[k] = remote[k];
    });
    db.updatedAt = csNum(remote.updatedAt);
  }
  fillMissingDefaults();
  // ٣) المستند الرئيسي الجديد (بدون القوائم) — set كامل بيشيل المصفوفات القديمة
  CS.stage = 'ترقية: كتابة المستند الرئيسي الجديد';
  JalabaStore.resetCloudSnap();
  var part = csMainPart(db), at = Date.now();
  part.schemaVersion = 2; part.metaUpdatedAt = at; part.members = [user.uid]; part.migratedAt = at;
  await ref.set(part);
  JalabaStore.markCloudMain(JalabaStore.hash(JSON.stringify(csMainPart(db))));
  JalabaStore.sync.mainAppliedAt = at;
  // ٤) الباقي (كل السجلات) هيترفع تلقائيًا لأن cloudSnap فاضي
  JalabaStore.forcePersist(); JalabaStore.persistNow(db);
}

/* ---------- بدء الجلسة بعد تسجيل الدخول ---------- */
async function csStart(user) {
  var key = user.uid + '|' + db.cloudSync.syncId;
  if (CS.startedKey === key && cloudInitialSyncDone) return;
  CS.startedKey = key; CS.uid = user.uid;
  cloudInitialSyncDone = false; cloudPushWaitRetries = 0; cloudConsecutiveFailures = 0; cloudLastError = null;
  cloudStatus = 'connecting'; cloudStatusChanged();

  // مراقب: لو ما خلصناش المزامنة الأولى خلال 40 ثانية نعرض أين توقفنا بدل "جاري الاتصال" للأبد
  clearTimeout(CS.watchdog);
  CS.watchdog = setTimeout(function () {
    if (cloudInitialSyncDone) return;
    cloudStatus = 'error'; cloudConsecutiveFailures = Math.max(2, cloudConsecutiveFailures);
    var missing = ['__main'].concat(csCols()).filter(function (k) { return !(CS.seen && CS.seen[k]); });
    cloudLastError = '[v2.4] لا يوجد رد من Firebase — توقّف عند المرحلة: ' + CS.stage + ' (online=' + navigator.onLine + ')' +
      (missing.length ? ' (لم يصل: ' + missing.join('، ') + ')' : '') +
      (CS.lastErr ? ' | آخر خطأ من Firebase: ' + CS.lastErr : '') +
      '. جرّب شبكة أخرى (واي فاي بدل بيانات الموبايل أو العكس) ثم اضغط إعادة المحاولة.';
    cloudStatusChanged();
  }, 40000);

  clearTimeout(CS.fbTimer); CS.fbTimer = setTimeout(function () { csFallbackLoad().catch(csOnErr); }, 20000);
  var ref = csWref(), snap;
  CS.stage = 'قراءة مستند الورشة';
  try {
    snap = await Promise.race([ref.get({ source: 'server' }), new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, 15000); })]);
  } catch (e) { try { snap = await ref.get(); } catch (e2) { throw e; } } // أوفلاين: من الكاش لو موجود
  var remote = snap.exists ? snap.data() : null;

  CS.stage = remote ? (remote.schemaVersion === 2 ? 'التحقق من العضوية' : 'ترقية المستند القديم') : 'إنشاء الورشة';
  if (!remote) {
    JalabaStore.resetCloudSnap();
    var part = csMainPart(db), at = Date.now();
    part.schemaVersion = 2; part.metaUpdatedAt = at; part.members = [user.uid]; part.createdAt = at;
    await ref.set(part);
    JalabaStore.markCloudMain(JalabaStore.hash(JSON.stringify(csMainPart(db))));
    JalabaStore.sync.mainAppliedAt = at;
  } else if (remote.schemaVersion !== 2) {
    await csMigrateLegacy(ref, remote, user);
  } else if (!Array.isArray(remote.members) || remote.members.indexOf(user.uid) < 0) {
    var err = new Error('هذا الحساب غير مصرّح له بهذه الورشة. سجّل الدخول بنفس حساب صاحب الورشة.');
    err.code = 'not-member'; throw err;
  }
  CS.stage = 'استلام البيانات من السحابة';
  csAttach(ref);
}

function csAttach(ref) {
  var S = JalabaStore;
  CS.unsubs.forEach(function (f) { try { f(); } catch (e) { } });
  CS.unsubs = [];
  var seen = {}, need = csCols().length + 1;
  CS.seen = seen; CS.attachRef = ref;
  function firstDone(key, fromCache) {
    if (fromCache || seen[key]) return;
    seen[key] = true;
    if (Object.keys(seen).length === need) {
      cloudInitialSyncDone = true;
      clearTimeout(CS.watchdog); clearTimeout(CS.fbTimer);
      flushDeferredCloudPush();
      markSyncedNow();
      cloudStatusChanged();
      scheduleCloudPush();   // أي تعديل محلي معلّق (أوفلاين / ترحيل) يتبعت دلوقتي
    }
  }
  CS.firstDone = firstDone;
  CS.unsubs.push(ref.onSnapshot(function (s) {
    var fc = !!(s.metadata && s.metadata.fromCache);
    cloudStatus = fc ? 'connecting' : 'online';
    if (s.exists) csApplyMain(s.data());
    firstDone('__main', fc);
    cloudStatusChanged();
  }, csOnErr));

  csCols().forEach(function (c) {
    var wm = csNum(S.sync.lastPull[c]);
    var q = ref.collection(c).where('_ts', '>=', firebase.firestore.Timestamp.fromMillis(wm));
    CS.unsubs.push(q.onSnapshot(function (s) {
      var fc = !!(s.metadata && s.metadata.fromCache), items = [], maxTs = wm;
      s.docChanges().forEach(function (ch) {
        if (ch.type === 'removed') return;
        var d = ch.doc.data({ serverTimestamps: 'estimate' });
        var t = d._ts && d._ts.toMillis ? d._ts.toMillis() : 0;
        if (!ch.doc.metadata.hasPendingWrites && t > maxTs) maxTs = t;
        if (d.id == null) d.id = ch.doc.id;
        items.push(d);
      });
      if (items.length) csApplyRemote(c, items);
      if (!fc && maxTs > wm) { wm = maxTs; S.sync.lastPull[c] = maxTs; S.saveSyncState(); }
      firstDone(c, fc);
    }, csOnErr));
  });
}

// لو البث المباشر ما وصلش لحد ما المهلة تخلص، نجيب الأجزاء الناقصة بطلب مباشر عادي (get) ونكمّل
async function csFallbackLoad() {
  var ref = CS.attachRef, S = JalabaStore;
  if (!ref || cloudInitialSyncDone || !CS.seen || !CS.firstDone) return;
  CS.stage = 'تحميل بديل (get) للأجزاء الناقصة';
  var jobs = [];
  if (!CS.seen['__main']) jobs.push(ref.get().then(function (s) { if (s.exists) csApplyMain(s.data()); CS.firstDone('__main', false); }));
  csCols().forEach(function (c) {
    if (CS.seen[c]) return;
    var wm = csNum(S.sync.lastPull[c]);
    jobs.push(ref.collection(c).where('_ts', '>=', firebase.firestore.Timestamp.fromMillis(wm)).get().then(function (qs) {
      var items = [], maxTs = wm;
      qs.forEach(function (d) { var x = d.data(); var t = x._ts && x._ts.toMillis ? x._ts.toMillis() : 0; if (t > maxTs) maxTs = t; if (x.id == null) x.id = d.id; items.push(x); });
      if (items.length) csApplyRemote(c, items);
      if (maxTs > wm) { S.sync.lastPull[c] = maxTs; S.saveSyncState(); }
      CS.firstDone(c, false);
    }));
  });
  await Promise.allSettled(jobs);
}

// فحص ذاتي كل 15 ثانية: لو فيه تعديل معلّق والرفع مش شغّال نعيد المحاولة
if (!CS.healTimer) {
  CS.healTimer = setInterval(function () {
    try {
      if (db && db.cloudSync && db.cloudSync.enabled && cloudDb && cloudPendingChanges && !CS.pushing && navigator.onLine) {
        if (cloudInitialSyncDone) pushToCloud(); else csFallbackLoad();
      }
    } catch (e) { /* تجاهل */ }
  }, 15000);
}

function csOnErr(e) {
  console.warn('خطأ في المزامنة السحابية:', e);
  CS.lastErr = (e && (e.code || '')) + ' ' + ((e && e.message) || '');
  cloudStatus = 'error';
  cloudConsecutiveFailures++;
  cloudLastError = (e && e.code === 'permission-denied')
    ? 'ممنوع (permission-denied): سجّل الدخول بحساب صاحب الورشة وتأكد من نشر firestore.rules'
    : ((e && e.message) ? e.message : String(e));
  cloudStatusChanged();
}

/* ---------- initCloudSync ---------- */
function initCloudSync() {
  if (!db.cloudSync || !db.cloudSync.enabled || !db.cloudSync.firebaseConfig || !db.cloudSync.syncId) {
    cloudStatus = 'off'; cloudStatusChanged(); return;
  }
  if (typeof firebase === 'undefined' || !firebase.firestore || !firebase.auth) {
    if (firebaseInitQueued) return;
    firebaseInitQueued = true;
    cloudStatus = 'connecting'; cloudStatusChanged();
    loadFirebaseLibs(false).then(function (ok) {
      firebaseInitQueued = false;
      if (ok && typeof firebase !== 'undefined' && firebase.firestore && firebase.auth) { firebaseRetryCount = 0; initCloudSync(); return; }
      cloudStatus = 'error';
      cloudLastError = 'تعذّر تحميل مكتبة المزامنة — الإنترنت ضعيف أو مقطوع (هنعيد المحاولة تلقائيًا)';
      cloudStatusChanged();
      scheduleFirebaseRetry();
    });
    return;
  }
  cloudInitialSyncDone = false; cloudPushWaitRetries = 0; cloudConsecutiveFailures = 0; cloudLastError = null;
  CS.startedKey = null;
  try {
    cloudStatus = 'connecting'; cloudStatusChanged();
    cloudApp = firebase.apps && firebase.apps.length ? firebase.apps[0] : firebase.initializeApp(db.cloudSync.firebaseConfig);
    cloudDb = firebase.firestore();
    // بعض الشبكات (خصوصًا بيانات الموبايل) بتقطع اتصال البث المباشر؛ نخلي Firestore يكتشف ذلك ويتحول لـ long-polling
    // نجبر long-polling (مش اكتشاف تلقائي): الكتابة كانت بتتعلّق بصمت على بعض الشبكات مع البث المباشر
    try { cloudDb.settings({ experimentalForceLongPolling: true, merge: true }); } catch (e) { /* الإعداد اتطبق قبل كده */ }
    // ملاحظة: عمدًا لا نفعّل enablePersistence — التطبيق عنده تخزينه المحلي (IndexedDB) وطابور تعديلاته،
    // وكاش Firestore المتزامن بين التبويبات كان ممكن يعلّق الاستلام لو فيه تبويب/نافذة قديمة مفتوحة.
    if (cloudUnsub) { try { cloudUnsub(); } catch (e) { } }
    CS.unsubs.forEach(function (f) { try { f(); } catch (e) { } }); CS.unsubs = [];
    if (CS.authUnsub) { try { CS.authUnsub(); } catch (e) { } CS.authUnsub = null; }
    CS.authUnsub = firebase.auth().onAuthStateChanged(function (user) {
      if (!user) { cloudStatus = 'auth'; cloudStatusChanged(); csWhenUnlocked(function () { csShowLogin(); }); return; }
      csHideLogin();
      csStart(user).catch(csOnErr);
    });
    cloudUnsub = function () {
      CS.unsubs.forEach(function (f) { try { f(); } catch (e) { } }); CS.unsubs = [];
      if (CS.authUnsub) { try { CS.authUnsub(); } catch (e) { } CS.authUnsub = null; }
      CS.startedKey = null;
    };
  } catch (e) {
    console.warn('تعذر تفعيل المزامنة السحابية:', e);
    cloudStatus = 'error'; cloudStatusChanged();
  }
}

/* ---------- شاشة تسجيل الدخول للمزامنة ---------- */
function csWhenUnlocked(fn) {
  if (window.userRole) { fn(); return; }
  var t = setInterval(function () { if (window.userRole) { clearInterval(t); fn(); } }, 600);
}
function csHideLogin() { var o = document.getElementById('csLoginOverlay'); if (o) o.remove(); }
function csShowLogin(msg) {
  if (document.getElementById('csLoginOverlay')) { if (msg) document.getElementById('csLoginMsg').textContent = msg; return; }
  var o = document.createElement('div');
  o.id = 'csLoginOverlay';
  o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;direction:rtl;';
  o.innerHTML =
    '<div style="background:var(--card,#fff);color:var(--text,#222);border-radius:14px;padding:18px;max-width:380px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.3);">' +
    '<h3 style="margin:0 0 6px;">🔐 تسجيل الدخول للمزامنة</h3>' +
    '<p class="meta" style="margin:0 0 10px;">سجّل بحساب صاحب الورشة (نفس الحساب على كل الأجهزة). بياناتك السحابية محمية بهذا الحساب.</p>' +
    '<input id="csEmail" type="email" autocomplete="username" placeholder="البريد الإلكتروني" style="width:100%;margin-bottom:8px;direction:ltr;">' +
    '<input id="csPass" type="password" autocomplete="current-password" placeholder="كلمة المرور (٦ أحرف على الأقل)" style="width:100%;margin-bottom:8px;direction:ltr;">' +
    '<div id="csLoginMsg" class="meta" style="color:var(--danger,#c0392b);min-height:18px;margin-bottom:8px;">' + (msg || '') + '</div>' +
    '<div class="btn-row"><button class="btn" id="csBtnLogin">دخول</button>' +
    '<button class="btn outline" id="csBtnSignup">حساب جديد (أول جهاز فقط)</button>' +
    '<button class="btn outline" id="csBtnLater">لاحقًا</button></div></div>';
  document.body.appendChild(o);
  function run(create) {
    var em = document.getElementById('csEmail').value.trim(), pw = document.getElementById('csPass').value;
    var m = document.getElementById('csLoginMsg');
    if (!em || pw.length < 6) { m.textContent = 'أدخل البريد وكلمة مرور من ٦ أحرف على الأقل'; return; }
    m.textContent = '⏳ جاري الدخول...';
    var a = firebase.auth();
    (create ? a.createUserWithEmailAndPassword(em, pw) : a.signInWithEmailAndPassword(em, pw)).catch(function (e) {
      var map = {
        'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة', 'auth/wrong-password': 'كلمة المرور غير صحيحة',
        'auth/user-not-found': 'لا يوجد حساب بهذا البريد — استخدم "حساب جديد" على أول جهاز',
        'auth/email-already-in-use': 'الحساب موجود بالفعل — استخدم "دخول"', 'auth/weak-password': 'كلمة المرور ضعيفة',
        'auth/invalid-email': 'صيغة البريد غير صحيحة', 'auth/too-many-requests': 'محاولات كثيرة — انتظر قليلًا',
        'auth/operation-not-allowed': 'فعّل Email/Password من Firebase Console ← Authentication',
        'auth/network-request-failed': 'لا يوجد اتصال بالإنترنت'
      };
      m.textContent = map[e && e.code] || ('خطأ: ' + ((e && (e.code || e.message)) || ''));
    });
  }
  document.getElementById('csBtnLogin').onclick = function () { run(false); };
  document.getElementById('csBtnSignup').onclick = function () { run(true); };
  document.getElementById('csBtnLater').onclick = csHideLogin;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { csMainPart: csMainPart, csMergeArrays: csMergeArrays };
