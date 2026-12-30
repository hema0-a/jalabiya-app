/* feature-shopping.js — قائمة المشتريات (البيت / الورشة) داخل صفحة «يومي». محفوظة في db.shopping.
   المبلغ بيتسجل في المصروفات بس لما تضغط «سجّل المبلغ». لإلغائه: احذف سطره من boot-loader.js و sw.js */
(function(){
  if (window.__shoppingLoaded) return;
  window.__shoppingLoaded = true;

  var LISTS = [['home','🏠 البيت'],['shop','🧵 الورشة']];
  function $(id){ return document.getElementById(id); }
  function items(){ if(!Array.isArray(db.shopping)) db.shopping = []; return db.shopping; }
  function find(id){ return items().filter(function(x){ return x.id===id; })[0]; }
  function save(){ saveDB(); render(); }

  // آخر ١٥ صنف اتضافوا لكل قائمة، الأحدث أولاً
  function remember(list, name){
    if(!db.shopHistory) db.shopHistory = {};
    db.shopHistory[list] = [name].concat((db.shopHistory[list]||[]).filter(function(x){ return x!==name; })).slice(0,15);
  }
  function suggestions(list){
    var inList = ((db&&db.shopping)||[]).filter(function(x){ return x.list===list; }).map(function(x){ return x.name; });
    return (((db&&db.shopHistory)||{})[list]||[]).filter(function(n){ return inList.indexOf(n)<0; });
  }
  function renderChips(){
    var box = $('shopChips'); if(!box) return;
    box.textContent = '';
    var list = $('shop_list').value;
    suggestions(list).forEach(function(name){
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn sm outline'; b.textContent = '+ '+name;
      b.style.cssText = 'width:auto;margin:0;';
      b.addEventListener('click', function(){ addItem(list, name); });
      box.appendChild(b);
    });
  }
  function addItem(list, name){
    items().push({id:uid(), list:list, name:name, bought:false});
    remember(list, name);
    save();
  }

  function render(){
    renderChips();
    var box = $('shopBody'); if(!box) return;
    var all = (db && db.shopping) || [];
    box.innerHTML = LISTS.map(function(l){
      var list = all.filter(function(x){ return x.list===l[0]; });
      if(!list.length) return '';
      var bought = list.filter(function(x){ return x.bought; }).length;
      return '<div style="margin-top:8px;"><b>'+l[1]+'</b>'
        + list.map(function(x){
          var id = "'"+escapeHtml(x.id)+"'";
          return '<div class="row" style="padding:5px 0;gap:8px;">'
            + '<button class="btn sm outline" style="width:auto;margin:0;" aria-label="اشتريته" onclick="shopping.toggle('+id+')">'+(x.bought?'✅':'⬜')+'</button>'
            + '<span style="flex:1;'+(x.bought?'text-decoration:line-through;':'')+'">'+escapeHtml(x.name)+'</span>'
            + '<button class="btn sm outline" style="width:auto;margin:0;" aria-label="حذف" onclick="shopping.remove('+id+')">🗑️</button></div>';
        }).join('')
        + (bought ? '<div class="field"><label>دفعت كام في المشتَرى؟</label><input id="shop_amount_'+l[0]+'" type="number" inputmode="decimal" min="0"></div>'
          + '<button class="btn sm secondary" onclick="shopping.record(\''+l[0]+'\')">💾 سجّل المبلغ في '+(l[0]==='home'?'مصاريف البيت':'مصروفات الورشة')+'</button>' : '')
        + '</div>';
    }).join('');
  }

  window.shopping = {
    render: render,
    add: function(){
      var name = $('shop_name').value.trim();
      if(!name){ toast('اكتب اسم الصنف'); return; }
      $('shop_name').value = '';
      addItem($('shop_list').value, name);
    },
    toggle: function(id){ var x = find(id); if(x){ x.bought = !x.bought; save(); } },
    remove: function(id){
      var x = find(id); if(!x) return;
      db.shopping = items().filter(function(y){ return y.id!==id; });
      setUndo('حذف صنف', function(){ if(!find(id)){ items().push(x); save(); } });
      save();
    },
    // تسجيل مبلغ المشتَرى كمصروف واحد، وإزالة أصنافه من القائمة (مع إمكانية التراجع)
    record: function(list){
      var input = $('shop_amount_'+list), amount = Number(input && input.value)||0;
      if(amount<=0){ toast('أدخل مبلغاً صحيحاً'); return; }
      var done = items().filter(function(x){ return x.list===list && x.bought; });
      if(!done.length) return;
      var key = list==='home' ? 'houseExpenses' : 'expenses';
      var record = {id:uid(), desc:'مشتريات: '+done.map(function(x){ return x.name; }).join('، '), amount:amount, date:todayStr()};
      if(list==='home') record.category = 'أخرى';
      if(!db[key]) db[key] = [];
      db[key].push(record);
      db.shopping = items().filter(function(x){ return done.indexOf(x)<0; });
      setUndo('تسجيل المشتريات', function(){
        db[key] = db[key].filter(function(e){ return e.id!==record.id; });
        done.forEach(function(x){ if(!find(x.id)) items().push(x); });
        save();
      });
      save();
      toast('✅ اتسجل المصروف');
    }
  };

  function init(){
    var page = $('page-today');
    if(!page || $('shopCard')) return;
    var card = document.createElement('div'); card.className = 'card'; card.id = 'shopCard'; card.style.marginTop = '10px';
    card.innerHTML = '<h3>🛒 قائمة المشتريات</h3>'
      + '<div class="field"><input id="shop_name" type="text" placeholder="اسم الصنف"></div>'
      + '<div class="field"><select id="shop_list">'+LISTS.map(function(l){ return '<option value="'+l[0]+'">'+l[1]+'</option>'; }).join('')+'</select></div>'
      + '<button class="btn accent" onclick="shopping.add()">➕ أضف للقائمة</button>'
      + '<div id="shopChips" style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;"></div><div id="shopBody"></div>';
    page.appendChild(card);
    $('shop_list').addEventListener('change', renderChips);
    var orig = window.renderAll;
    window.renderAll = function(){
      var r = orig.apply(this, arguments);
      // ما نعيدش الرسم وهو بيكتب المبلغ
      var a = document.activeElement;
      if(currentPage==='today' && !(a && String(a.id).indexOf('shop_amount_')===0)) render();
      return r;
    };
    render();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
