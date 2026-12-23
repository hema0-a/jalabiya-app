const CACHE_NAME = 'workshop-app-v31'; // v31: إصلاح ختم updatedAt الخاطئ للطلبات عند مجرد العرض (feature-partial-delivery.js) — v30: تقليل إعادة الرسم بعد عمليات الدفعات/المطابقة/الديون (الصفحة الظاهرة فقط) — v29: إصلاح أزرار فيها علامات تنصيص/شرطة مائلة (نصيحة اليوم، كشف العائلة، فئات المصروف) — v28: تقوية الأرقام السرية — إصلاح حفظ أرقام المدير/الاستقبال/المالية + قفل مؤقت لبوابة المالية (feature-pin-security.js) — v27: حماية حقل JavaScript المخصص بتفعيل على الجهاز (feature-customjs-guard.js) — v26: إصلاح سؤال «تعديلات لم تُحفظ» الغلط بعد حفظ 13 نموذج (feature-save-unsaved-fix.js) — v25: بحث موحّد الحروف العربية + فلاتر وترتيب الطلبات (feature-orders-search-filter.js) — v24: تعديل/حذف الدفعات (feature-payment-edit.js) + فحص مطابقة المدفوعات (feature-money-check.js) — v23: متتبع الديون (debt-tracker.js) — v22: تطوير وضع عرض للعميل (feature-client-view.js) — v21: القائمة تفتح لفوق قرب آخر الشاشة — v20: إصلاح قائمة «المزيد» في كروت الطلبات/العملاء (z-index للكارت المفتوح) — v19: إصلاح تجمّد وضع عرض للعميل (patches-core.js) — v18: التقرير الشهري الموسّع (feature-monthly-report-plus.js) — v17: إزالة بطاقة الشريط السفلي (dock) غير الفعّالة من الإعدادات — v16: منع إعادة الرسم من صدى كتابة الإعدادات — v15: ملف العميل مقاوم للفشل + زر ظاهر — v14: ملف العميل (feature-customer-file.js) — v13: رسم صفحات (العمال/الاستثمار/النظرة المالية) وهي ظاهرة بس + نقل ملفات غير محمّلة لأرشيف — v12: توفير كتابات المستند الرئيسي (cloud-sync.js) — v11: إصلاح حلقة الحفظ/الرفع اللانهائية (feature-financial-overview.js) — v10: إصلاح تشغيل مستمعات DOMContentLoaded + عدم ختم updatedAt وقت الإقلاع — v9: إجبار تحديث cloud-sync.js (long-polling + تشخيص) — v8: تخزين IndexedDB + مزامنة بالسجلات (store-idb/cloud-sync/boot-loader) — v7: مهلة للشبكة (إنترنت ضعيف) — v6: ماعدش يعترض الموارد الخارجية — v5: التسليم الجزئي
const NETWORK_TIMEOUT_MS = 2500; // لو السيرفر ماردّش في المهلة دي وعندنا نسخة محفوظة ⟵ نستخدمها فورًا (والتحديث بيكمل في الخلفية)
const META_CACHE = 'workshop-meta'; // كاش صغير بيحفظ «الشبكة بطيئة لحد وقت كذا» — بيعيش حتى لو الـ Service Worker اتقفل واتفتح
const SLOW_MODE_MS = 120000;       // بعد أول مهلة: دقيقتين نخدم النسخة المحفوظة فورًا من غير ما نستنى الشبكة تاني
const CORE_ASSETS = [
  'index.html',
  'manifest.json',
  'icon-192.png',
  'icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .catch(() => { /* تجاهل أي ملف غير متاح وقت التثبيت */ })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== META_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// استراتيجية "الإنترنت أولاً مع مهلة + وضع الشبكة البطيئة":
// - إنترنت كويس ⟵ بنجيب أحدث نسخة من السيرفر (زي الأول بالظبط).
// - أول طلب بطيء (السيرفر ماردّش خلال NETWORK_TIMEOUT_MS) وعندنا نسخة محفوظة ⟵ بنستخدمها، وبندخل «وضع الشبكة
//   البطيئة» SLOW_MODE_MS: باقي الطلبات (مئات الـ KB من ملفات التطبيق) بتتخدم من النسخة المحفوظة فورًا
//   من غير ما كل ملف يستنى مهلته — قبل كده الفتح كان بياخد مهلتين ورا بعض (الصفحة ثم السكربتات) ≈ ٥ ثواني كل مرة.
//   في الوضع ده مابنعملش طلبات في الخلفية كمان (عشان ماننافسش المزامنة على الإشارة الضعيفة، وتفضل ملفات التطبيق متناسقة).
// - الوضع بيتحفظ (META_CACHE) فيفضل شغّال حتى لو الـ Service Worker اتقفل واتفتح، وبيخلص لوحده بعد SLOW_MODE_MS.
// - اتصال 2G أو «توفير البيانات» ⟵ بنبدأ بالوضع ده على طول.
// - مفيش إنترنت خالص ⟵ آخر نسخة محفوظة. ولو مفيش نسخة محفوظة (أول زيارة) ⟵ بننتظر السيرفر مهما اتأخر.
let slowUntil = 0;
let slowLoaded = false;
async function readSlowUntil() {
  if (slowLoaded) return slowUntil;
  slowLoaded = true;
  try {
    const cache = await caches.open(META_CACHE);
    const r = await cache.match('/__slow');
    if (r) { const n = Number(await r.text()); if (n > slowUntil) slowUntil = n; }
  } catch (e) { /* تجاهل */ }
  return slowUntil;
}
function markSlow() {
  slowUntil = Date.now() + SLOW_MODE_MS;
  try { caches.open(META_CACHE).then((c) => c.put('/__slow', new Response(String(slowUntil)))).catch(() => {}); } catch (e) { /* تجاهل */ }
}
function connectionIsSlow() {
  try {
    const c = self.navigator && self.navigator.connection;
    return !!c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType || ''));
  } catch (e) { return false; }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  // الموارد الخارجية (خطوط جوجل، Firebase...) نسيبها للمتصفح يتعامل معاها مباشرة:
  // لو اعترضناها وفشل الطلب كنا بنرجّع ردّ فاضي بدل ما المتصفح يتصرف طبيعي.
  if (!event.request.url.startsWith(self.location.origin)) return;

  event.respondWith((async () => {
    await readSlowUntil();
    // وضع الشبكة البطيئة: النسخة المحفوظة فورًا (لو موجودة) ومن غير طلب في الخلفية
    if (connectionIsSlow() || Date.now() < slowUntil) {
      const cachedNow = await caches.match(event.request);
      if (cachedNow) return cachedNow;
    }

    const networkPromise = fetch(event.request).then((response) => {
      if (response && response.ok) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
      }
      return response;
    });
    const timeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), NETWORK_TIMEOUT_MS));
    const first = await Promise.race([networkPromise.catch(() => 'failed'), timeout]);
    if (first !== 'timeout' && first !== 'failed') return first;          // السيرفر رد في المهلة
    const cached = await caches.match(event.request);
    if (cached) {
      if (first === 'timeout') { markSlow(); event.waitUntil(networkPromise.catch(() => {})); } // ندخل وضع البطيء ونكمّل تحديث الكاش في الخلفية (للطلب ده بس)
      return cached;
    }
    return networkPromise;                                                // مفيش نسخة محفوظة: ننتظر السيرفر زي الأول
  })());
});
