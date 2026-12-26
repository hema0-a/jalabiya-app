/* feature-customers-tidy.js — كارت العميل أخف: المقاسات مطوية، والفاضي منها مخفي. لإلغائه: شيله من boot-loader.js */
(function(){
  var css = document.createElement('style');
  css.textContent = '#customersList details.cust-meas{margin:4px 0}'
    + '#customersList details.cust-meas>summary{cursor:pointer;padding:6px 0;font-weight:700;font-size:13px}'
    + '#customersList .card .btn-row .btn{padding:7px 6px;font-size:12.5px}';
  document.head.appendChild(css);

  function tidy(list){
    var chips = Array.prototype.filter.call(list.querySelectorAll('.meas-chip'), function(c){ return !c.closest('details.cust-meas'); });
    var groups = [];
    chips.forEach(function(chip){
      var g = groups.filter(function(x){ return x.parent===chip.parentElement; })[0];
      if(!g){ g = {parent:chip.parentElement, chips:[]}; groups.push(g); }
      g.chips.push(chip);
    });
    groups.forEach(function(g){
      var filled = g.chips.filter(function(c){ return !/\s-\s*$/.test(c.textContent); });
      g.chips.forEach(function(c){ if(filled.indexOf(c)<0) c.style.display = 'none'; });
      var box = document.createElement('details');
      box.className = 'cust-meas';
      box.innerHTML = '<summary>📏 المقاسات ('+(filled.length ? filled.length.toLocaleString('ar-EG') : 'لا توجد')+')</summary>';
      g.parent.insertBefore(box, g.chips[0]);
      g.chips.forEach(function(c){ box.appendChild(c); box.appendChild(document.createTextNode(' ')); });
    });
  }

  function init(){
    var list = document.getElementById('customersList');
    if(!list) return;
    new MutationObserver(function(){ tidy(list); }).observe(list, {childList:true, subtree:true});
    tidy(list);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
