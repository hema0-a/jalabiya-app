/* ============================================================
   feature-save-unsaved-fix.js — إصلاح سؤال «تعديلات لم تُحفظ» الغلط بعد الحفظ

   المشكلة: بعد ما الحفظ ينجح والنافذة تتقفل، حارس «التعديلات غير المحفوظة»
   (patches-core.js) كان بيسأل «عندك تعديلات لم تُحفظ. هل تريد الإغلاق؟» — مع إن
   البيانات اتحفظت فعلًا. لو المستخدم ضغط «لا» النافذة تفضل مفتوحة بنفس البيانات،
   وضغطة «حفظ» تانية بتكرّر الدفعة/المصروف.

   الحل: نفس الأسلوب اللي التطبيق بيستخدمه لحفظ العميل والطلب (patches-orders.js):
   علم __skipUnsavedCheckOnce بيتفعّل طول فترة الحفظ بس، ويتفعّل تلقائي بعدها.
   - لو التحقق فشل والنافذة فضلت مفتوحة: العلم بيتشال، فحارس «غير محفوظ» يفضل شغال لو قفلت بـ ✕.
   - ما بنغيّرش أي منطق حفظ — بس بنلفّ الدوال.
   - لو الملف ما اتحمّلش: التطبيق يرجع للسلوك القديم بالظبط.
   ============================================================ */
(function () {
  if (window.__saveUnsavedFixLoaded) return;
  window.__saveUnsavedFixLoaded = true;

  var NAMES = [
    'savePayment',               // تسجيل دفعة على طلب
    'saveExpense',               // مصروف
    'saveHouseExpense',          // مصروف بيت
    'saveCommitment',            // التزام
    'saveCommitmentPaymentEdit', // تعديل دفعة التزام
    'saveSavingsGoal',           // هدف الادخار
    'saveMonthlyGoal',           // هدف الشهر
    'saveGarmentType',           // نوع تفصيل
    'saveWorker',                // عامل
    'saveInvestmentBucket',      // جيب استثمار
    'confirmWithdraw',           // سحب من جيب استثمار
    'saveReferralReward',        // مكافأة ترشيح
    'submitPartialDelivery'      // تسليم جزئي
  ];

  function clear() { window.__skipUnsavedCheckOnce = false; }

  NAMES.forEach(function (name) {
    var orig = window[name];
    if (typeof orig !== 'function' || orig.__unsavedFix) return;

    var wrapped = function () {
      window.__skipUnsavedCheckOnce = true;
      var r;
      try {
        r = orig.apply(this, arguments);
      } catch (e) {
        clear();
        throw e;
      }
      if (r && typeof r.then === 'function') {
        return r.then(function (v) { clear(); return v; }, function (e) { clear(); throw e; });
      }
      clear();
      return r;
    };
    wrapped.__unsavedFix = true;
    window[name] = wrapped;
  });
})();
