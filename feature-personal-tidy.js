/* feature-personal-tidy.js — تبسيط تبويب «القائمة» في التزاماتي: ٣ أقسام فرعية (إخفاء وإظهار فقط) + مشاركة القائمة.
   لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__personalTidyLoaded) return;
  window.__personalTidyLoaded = true;

  var TABS = [['comm','💳 الالتزامات'],['house','🏠 مصاريف البيت'],['other','🧳 السجل والقروض']];
  var current = 'comm';

  function apply(){
    var page = document.getElementById('personalTab-list');
    if(!page) return;
    var group = 'comm';
    Array.prototype.forEach.call(page.children, function(el){
      if(el.id==='persSubTabs') return;
      if(el.classList.contains('section-title')){
        if(el.textContent.indexOf('مصاريف البيت')>=0) group = 'house';
        else if(el.textContent.indexOf('سجل دفعات')>=0) group = 'other';
      }
      el.classList.toggle('pers-hide', group!==current);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#persSubTabs>button'), function(b){
      b.className = 'btn sm ' + (b.getAttribute('data-sub')===current ? 'accent' : 'outline');
    });
  }

  function fold(first, rest, title){
    if(!first) return;
    var d = document.createElement('details');
    d.style.margin = '6px 0';
    d.innerHTML = '<summary style="cursor:pointer;padding:9px 0;font-weight:700;">'+title+'</summary>';
    first.parentElement.insertBefore(d, first);
    [first].concat(rest).forEach(function(el){ if(el) d.appendChild(el); });
  }

  function shareText(){
    var total = 0;
    var lines = (db.commitments||[]).filter(function(c){ return c.active!==false; }).map(function(c){
      var share = commitmentMonthlyShare(c); total += share;
      return '• '+c.desc+': '+Math.round(share).toLocaleString('ar-EG')+' ج.م';
    });
    if(!lines.length) return '';
    return ['التزاماتي الشهرية'].concat(lines, 'الإجمالي: '+Math.round(total).toLocaleString('ar-EG')+' ج.م').join('\n');
  }
  window.commitmentsShareText = shareText;

  function share(){
    var text = shareText();
    if(!text){ toast('لا توجد التزامات للمشاركة'); return; }
    if(navigator.share) navigator.share({text:text}).catch(function(){});
    else window.open('https://wa.me/?text='+encodeURIComponent(text));
  }

  // الترتيب: زر الإضافة ← الإجمالي ← القائمة ← المشاركة ← الأدوات المطوية
  function organize(page){
    var list = document.getElementById('commitmentsList');
    var add = page.querySelector('button[onclick="openCommitmentModal()"]');
    if(!list || !add) return;
    // بطاقة الشرح: إجماليها ظاهر في شريط الإجمالي
    var intro = document.getElementById('totalCommitmentsTxt');
    intro = intro && intro.closest('.card');
    if(intro) intro.style.display = 'none';
    fold(document.getElementById('savingsGoalCard'), [], '🎯 هدف الادخار');
    var total = document.getElementById('stickyCommitmentsTotalTxt');
    var after = add;
    [document.getElementById('commitmentsSummaryLine'), total && total.closest('.sticky-total-bar'), list, list.nextElementSibling].forEach(function(el){
      if(!el) return;
      after.insertAdjacentElement('afterend', el);
      after = el;
    });
  }

  function init(){
    var page = document.getElementById('personalTab-list');
    if(!page || document.getElementById('persSubTabs')) return;
    var css = document.createElement('style');
    css.textContent = '.pers-hide{display:none!important}#persSubTabs{display:flex;gap:5px;margin-bottom:12px}#persSubTabs>button{flex:1;margin:0;padding:9px 2px;font-size:12px}';
    document.head.appendChild(css);

    fold(document.getElementById('commitmentsTemplates'), [], '⚡ إضافة سريعة من قوالب');
    var search = document.getElementById('commitmentsSearchInput'), sort = document.getElementById('commitmentsSortSelect');
    if(search && sort) fold(search.parentElement, [sort.parentElement, document.getElementById('commitmentsTypeChips'), document.getElementById('commitmentsPriorityChips')], '🔎 بحث وترتيب وفلترة');

    var list = document.getElementById('commitmentsList');
    if(list){
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn sm secondary'; btn.textContent = '📲 مشاركة قائمة الالتزامات';
      btn.addEventListener('click', share);
      list.insertAdjacentElement('afterend', btn);
    }

    organize(page);

    var bar = document.createElement('div'); bar.id = 'persSubTabs';
    TABS.forEach(function(t){
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('data-sub', t[0]); b.textContent = t[1];
      b.addEventListener('click', function(){
        current = t[0]; apply();
        // الرسم البياني يترسم وهو ظاهر
        if(current==='house' && typeof renderPersonalPage==='function'){ renderPersonalPage(); apply(); }
      });
      bar.appendChild(b);
    });
    page.insertBefore(bar, page.firstChild);
    new MutationObserver(apply).observe(page, {childList:true});
    apply();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
