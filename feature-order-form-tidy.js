/* feature-order-form-tidy.js — يطوي الخانات الأقل استخداماً في نموذج الطلب (نقل بس، مفيش حذف). لإلغائه: شيله من boot-loader.js */
(function(){
  function val(id){ var e = document.getElementById(id); return e ? Number(e.value)||0 : 0; }

  function hasValues(){
    var type = document.getElementById('f_discountType');
    return val('f_extra')>0 || val('f_materialCost')>0 || val('f_taxPercent')>0 || (!!type && type.value!=='none');
  }

  // سطر الخصم أو الضريبة يختفي لو قيمته صفر
  function hideZeroRows(){
    ['sumDiscount','sumTax'].forEach(function(id){
      var e = document.getElementById(id);
      if(e) e.parentElement.style.display = /[1-9١-٩]/.test(e.textContent) ? '' : 'none';
    });
  }

  function extras(more){
    // طلب جديد: الحالة دايماً «قيد العمل» فبتتطوي. في التعديل بتفضل ظاهرة
    var status = document.getElementById('f_status');
    if(status && !currentEditingOrderId) more.appendChild(status.closest('.field'));
    var totals = document.getElementById('orderTotalsBox');
    if(totals){
      hideZeroRows();
      new MutationObserver(hideZeroRows).observe(totals, {subtree:true, childList:true, characterData:true});
    }
    var save = document.querySelector('#modalBox button[onclick^="saveOrder("]');
    if(save) save.style.cssText += ';position:sticky;bottom:0;z-index:5;box-shadow:0 -6px 14px rgba(0,0,0,.12);';
  }

  function tidy(){
    var box = document.getElementById('modalBox');
    var extra = document.getElementById('f_extra');
    if(!box || !extra || document.getElementById('orderMore')) return;
    var row = extra.closest('.field-row2');
    var type = document.getElementById('f_discountType');
    var discountRow = type && type.closest('.field-row2');
    var parts = [
      row,
      discountRow && discountRow.previousElementSibling,
      discountRow,
      document.getElementById('vipDiscountBadge'),
      (document.getElementById('f_taxPercent')||{}).parentElement,
      (document.getElementById('f_materialCost')||{}).parentElement
    ].filter(Boolean);

    var more = document.createElement('details');
    more.id = 'orderMore';
    more.style.cssText = 'margin:4px 0 14px;border:1px dashed var(--stitch,#e5e0d5);border-radius:10px;padding:0 10px;';
    more.innerHTML = '<summary style="cursor:pointer;padding:11px 0;font-weight:700;">⚙️ خصم وضريبة وتكاليف <span class="meta"></span></summary>';
    row.parentElement.insertBefore(more, row);
    parts.forEach(function(p){ more.appendChild(p); });

    function mark(){
      var has = hasValues();
      more.querySelector('summary .meta').textContent = has ? '(فيه قيم مضافة)' : '(اختياري)';
      return has;
    }
    more.open = mark();
    extras(more);
    // خانة «مسند للعامل» بتتضاف متأخر جنب تكلفة الخامة: نطلّعها بره الجزء المطوي
    setTimeout(function(){
      var worker = document.getElementById('f_assignedWorker');
      if(worker && more.contains(worker)) more.parentElement.insertBefore(worker.closest('.field'), more);
    }, 80);
    box.addEventListener('input', mark);
    var customer = document.getElementById('f_customer');
    if(customer) customer.addEventListener('change', function(){ setTimeout(function(){ if(mark()) more.open = true; }, 0); });
  }

  function init(){
    var orig = window.openOrderModal;
    if(typeof orig!=='function') return;
    window.openOrderModal = function(){ var r = orig.apply(this, arguments); tidy(); return r; };
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
