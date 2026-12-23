# طبقات التغليف على دوال الرسم — دليل الصيانة

**الخلاصة:** قياسًا بالتشغيل الفعلي (400 عميل، 1200 طلب)، كود التطبيق نفسه بكل طبقاته لا يتجاوز نحو 5% من وقت الرسم، والباقي بناء عناصر الصفحة (DOM). فالطبقات **مشكلة صيانة** (ترتيب التحميل يهم، وكل ملف يلفّ ما قبله) وليست مشكلة أداء. لا يُنصح بإعادة هيكلتها.

## السلسلة الحالية (بترتيب التحميل)

| الدالة | عدد الطبقات | الملفات (من الأقدم إلى الأحدث) |
|---|---|---|
| `renderOrders` | 9 | `core.js` ← `patches-core.js` ← `patches-cloud-admin.js` ← `feature-today-focus.js`×2 ← `feature-workers.js` ← `feature-worker-split.js` ← `feature-partial-delivery.js` ← `feature-orders-search-filter.js` |
| `renderHome` | 9 | `core.js` ← `feature-capacity-reminders.js` ← `feature-today-focus.js` ← `feature-production-board.js` ← `feature-financial-wellbeing.js` ← `feature-home-dashboard.js` ← `feature-home-redesign.js` ← `feature-daily-workplan.js` ← `feature-fabric-calculator.js` |
| `renderHomeAlerts` | 4 | `core.js` ← `patches-cloud-admin.js` ← `debt-tracker.js` ← `feature-pin-security.js` |
| `renderCustomers` | 11 | `core.js` ← `patches-core.js`×2 ← `patches-orders.js`×3 ← `patches-cloud-admin.js` ← `feature-referrals.js` ← `feature-receptionist-restrict.js` ← `feature-craft-visuals-2.js` ← `feature-customer-file.js` |
| `renderFinance` | 8 | `core.js` ← `patches-orders.js` ← `patches-finance.js`×3 ← `feature-inventory.js` ← `debt-tracker.js` ← `feature-payment-edit.js` |
| `renderSettings` | 7 | `core.js` ← `patches-cloud-admin.js`×2 ← `feature-today-focus.js` ← `backup-guardian.js` ← `feature-customjs-guard.js` ← `feature-pin-security.js` |
| `showPage` | 3 | `core.js` ← `patches-cloud-admin.js` ← `feature-receptionist-restrict.js` |
| `closeModal` | 3 | `patches-core.js`×2 ← `patches-orders.js` |
| `openPaymentModal` | 2 | `core.js` ← `feature-payment-edit.js` |

> «×2» تعني أن الملف يغلّف الدالة مرتين.

## قواعد إضافة ميزة جديدة بدون كسر شيء

1. **سجّل الملف في آخر قائمة `boot-loader.js`.** كل ملف يلفّ النسخة النهائية مما قبله، فالتحميل الأخير يعني الطبقة الأخيرة.
2. **استدعِ الدالة الأصلية أولًا** (`var r = orig.apply(this, arguments)`) ثم أضِف عملك، وارجع بـ`r`. ولُفّ عملك بـ`try/catch` كي لا يفسد فشله الرسم الأصلي.
3. **اجعل الملف قابلًا للحذف:** لو حُذف سطره من `boot-loader.js` يجب أن يعمل التطبيق كما كان. ولهذا يستدعي `core.js` دوال الإضافات بشرط `typeof … === 'function'` ويحتفظ بالتعبير الأصلي بديلًا.
4. **ارسم الصفحة الظاهرة فقط بعد أي عملية** (`window.currentPage`)، لا كل الصفحات. بقية الصفحات تُرسم عند الدخول إليها. وهذا ما فعله `renderAll` الأصلي وما تلتزم به الميزات الجديدة.
5. **لا تعدّل بيانات السجلات داخل دوال الرسم.** عيب قديم في التطبيق: أول رسم لصفحة الطلبات يضيف `deliveries: []` لكل طلب، وأول رسم للعملاء يضيف `referredById` و`referralSourceText` لكل عميل. فيعدّ الحفظ التالي هذه السجلات «معدَّلة الآن» ويختم عليها `updatedAt` الحالي، فيظهر «آخر تعديل» بتاريخ اليوم لسجلات لم تُمسّ، وتُرفع للمزامنة السحابية.
6. **النصوص داخل `onclick`:** مرّر أي نص يكتبه المستخدم عبر `escapeHtml(text.replace(/\\/g,'\\\\').replace(/'/g,"\\'"))` وليس تهريب الفاصلة العليا وحدها.
7. **قبل التسليم:** شغّل الاختبارات، وقارن حالة الصفحات والبيانات قبل التعديل وبعده، وتأكد من أن حذف سطر الملف يعيد السلوك القديم.

## ما قيس
- رسم صفحة الطلبات 60 بطاقة من 1200 طلب: نحو 0.45 ثانية، والرئيسية 1.7 إلى 2.9 ثانية، والعملاء 0.5، والمالية 0.45 (في بيئة اختبار أبطأ من الهاتف؛ المهم النِّسب).
- إضافات الدفعات والمطابقة والديون كانت تعيد رسم أربع صفحات بعد كل عملية. بعد التعديل صارت صفحة واحدة: تعديل الدفعة من 2.7 إلى 0.5 ثانية، والتراجع من 2.0 إلى 0.3.
