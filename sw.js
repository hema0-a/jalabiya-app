const CACHE_NAME = 'workshop-app-v7'; // v7: مهلة للشبكة (إنترنت ضعيف) — v6: ماعدش يعترض الموارد الخارجية — v5: التسليم الجزئي
const NETWORK_TIMEOUT_MS = 2500; // لو السيرفر ماردّش في المهلة دي وعندنا نسخة محفوظة ⟵ نستخدمها فورًا (والتحديث بيكمل في الخلفية)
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
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// استراتيجية "الإنترنت أولاً مع مهلة":
// - إنترنت كويس ⟵ بنجيب أحدث نسخة من السيرفر (زي الأول بالظبط).
// - إنترنت ضعيف/بطيء ⟵ لو السيرفر ماردّش خلال NETWORK_TIMEOUT_MS وعندنا نسخة محفوظة بنستخدمها فورًا
//   (بدل ما التطبيق يفضل مستني دقايق)، والطلب بيكمل في الخلفية ويحدّث الكاش للمرة الجاية.
// - مفيش إنترنت خالص ⟵ آخر نسخة محفوظة.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  // الموارد الخارجية (خطوط جوجل، Firebase...) نسيبها للمتصفح يتعامل معاها مباشرة:
  // لو اعترضناها وفشل الطلب كنا بنرجّع ردّ فاضي بدل ما المتصفح يتصرف طبيعي.
  if (!event.request.url.startsWith(self.location.origin)) return;

  const networkPromise = fetch(event.request).then((response) => {
    if (response && response.ok) {
      const clone = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
    }
    return response;
  });

  event.respondWith((async () => {
    const timeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), NETWORK_TIMEOUT_MS));
    const first = await Promise.race([networkPromise.catch(() => 'failed'), timeout]);
    if (first !== 'timeout' && first !== 'failed') return first;          // السيرفر رد في المهلة
    const cached = await caches.match(event.request);
    if (cached) {
      if (first === 'timeout') event.waitUntil(networkPromise.catch(() => {})); // يكمّل تحديث الكاش في الخلفية
      return cached;
    }
    return networkPromise;                                                // مفيش نسخة محفوظة: ننتظر السيرفر زي الأول
  })());
});
