/* feature-quick-order.js — طلب سريع: شاشة واحدة، والحفظ بنفس طريقة النموذج الكامل */
(function(){
  var st;
  var n = function(v){ return Math.round(v).toLocaleString('ar-EG'); };
  function el(id){ return document.getElementById(id); }
  function cleanPhone(v){ return String(v||'').replace(/[\s\-]/g,''); }

  function findCustomer(){
    var name = el('q_name').value.trim(), phone = cleanPhone(el('q_phone').value);
    var byPhone = phone && db.customers.find(function(c){ return c.phone===phone; });
    return byPhone || (name && db.customers.find(function(c){ return c.name===name && (!phone || !c.phone); })) || null;
  }
  function lastOrder(cid){
    return db.orders.filter(function(o){ return o.customerId===cid; })
      .sort(function(a,b){ return (b.dateReceived||'').localeCompare(a.dateReceived||''); })[0];
  }
  function typeByName(name){ return (db.garmentTypes||[]).find(function(g){ return g.name===name; }); }

  window.openQuickOrder = function(){
    if(!(db.garmentTypes||[]).length){ toast('ضيف أنواع التفصيل وأسعارها من الإعدادات الأول'); return; }
    st = {items:[], cid:null, dateEdited:false};
    openModal('<h3>⚡ طلب سريع</h3>'
      + '<div class="field"><label>اسم العميل</label><input id="q_name" list="q_names" autocomplete="off"><datalist id="q_names">'
      + db.customers.map(function(c){ return '<option value="'+escapeHtml(c.name)+'">'; }).join('') + '</datalist></div>'
      + '<div class="field"><label>رقم الهاتف</label><input id="q_phone" type="tel" inputmode="numeric"></div>'
      + '<div id="q_known" class="meta"></div>'
      + '<div class="meta" style="margin-top:8px;">اضغط على النوع:</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;">'
      + db.garmentTypes.map(function(g){ return '<button type="button" class="btn sm outline q_type" data-id="'+g.id+'">'+escapeHtml(g.name)+'</button>'; }).join('')
      + '</div><div id="q_items"></div>'
      + '<label style="display:flex;gap:8px;margin:8px 0;"><input type="checkbox" id="q_urgent">🔥 مستعجل</label>'
      + '<div class="field"><label>موعد التسليم (مقترح)</label><input id="q_date" type="date"></div>'
      + '<div class="field"><label>العربون (ج.م)</label><input id="q_paid" type="number" min="0" inputmode="numeric"></div>'
      + '<div id="q_total" style="font-weight:700;margin:6px 0;"></div>'
      + '<div id="q_rest" style="font-weight:700;"></div><div id="q_season" style="color:var(--danger);font-weight:700;"></div>'
      + '<button class="btn" id="q_save" onclick="saveQuickOrder()">💾 حفظ</button>');
    el('q_name').addEventListener('change', customerChanged);
    el('q_phone').addEventListener('change', customerChanged);
    el('q_urgent').addEventListener('change', suggest);
    el('q_paid').addEventListener('input', showRest);
    el('q_date').addEventListener('change', showRest);
    el('q_date').addEventListener('change', function(){ st.dateEdited = true; });
    Array.prototype.forEach.call(document.querySelectorAll('.q_type'), function(b){
      b.addEventListener('click', function(){
        var g = db.garmentTypes.find(function(x){ return x.id===b.getAttribute('data-id'); });
        var item = st.items.find(function(i){ return i.name===g.name; });
        if(item) item.qty++; else st.items.push({name:g.name, qty:1, price:Number(g.price)||0});
        renderItems();
      });
    });
  };

  function customerChanged(){
    var c = findCustomer();
    st.cid = c ? c.id : null;
    el('q_known').textContent = '';
    if(!c) return;
    if(!el('q_name').value.trim()) el('q_name').value = c.name;
    if(!el('q_phone').value.trim()) el('q_phone').value = c.phone||'';
    var last = lastOrder(c.id);
    var msg = '✅ عميل مسجل: '+c.name;
    if(last && !st.items.length){
      st.items = (last.items||[]).filter(function(i){ return typeByName(i.type); })
        .map(function(i){ return {name:i.type, qty:Number(i.qty)||1, price:Number(i.unitPrice)||0, addons:(i.addons||[]).slice()}; });
      if(st.items.length){ msg += ' — جبنا أصناف آخر طلب، راجعها'; renderItems(); }
    }
    if(last && last.dateReceived && (new Date(todayStr())-new Date(last.dateReceived))/86400000 > 365) msg += ' ⚠️ آخر طلب من أكتر من سنة، خد المقاس من جديد';
    el('q_known').textContent = msg;
  }

  // إضافات الصنف: المتضافة تتشال بـ ✕، والمحفوظة تتضاف بضغطة
  function addonChips(item,k){
    var mine = item.addons || [];
    var html = mine.map(function(a,j){ return '<button type="button" class="btn sm" style="flex:none;" onclick="quickAddonOff('+k+','+j+')">'+escapeHtml(a.name)+' +'+fmtAmount(a.price)+' ✕</button>'; }).join('')
      + (db.addonCatalog||[]).map(function(a,j){
          if(mine.some(function(x){ return x.name===a.name; })) return '';
          return '<button type="button" class="btn sm outline q_addon" style="flex:none;" onclick="quickAddonOn('+k+','+j+')">+ '+escapeHtml(a.name)+' '+fmtAmount(a.price)+'</button>';
        }).join('');
    return html ? '<div style="display:flex;flex-wrap:wrap;gap:6px;padding-bottom:8px;border-bottom:1px solid var(--border);">'+html+'</div>' : '';
  }
  window.quickAddonOn = function(k,j){ var a = db.addonCatalog[j]; st.items[k].addons = (st.items[k].addons||[]).concat({name:a.name, price:a.price}); renderItems(); };
  window.quickAddonOff = function(k,j){ st.items[k].addons = st.items[k].addons.filter(function(x,n){ return n!==j; }); renderItems(); };

  function renderItems(){
    el('q_items').innerHTML = st.items.map(function(i,k){
      return '<div style="display:flex;align-items:center;gap:8px;padding:6px 0;"><b style="flex:1;">'+escapeHtml(i.name)+'</b>'
        + '<button type="button" class="btn sm outline" onclick="quickQty('+k+',-1)">−</button><b>'+n(i.qty)+'</b>'
        + '<button type="button" class="btn sm outline" onclick="quickQty('+k+',1)">+</button>'
        + '<input type="number" min="0" value="'+i.price+'" aria-label="سعر القطعة" style="width:80px;" onchange="quickPrice('+k+',this.value)"></div>' + addonChips(i,k);
    }).join('');
    suggest();
  }
  window.quickQty = function(k,d){ st.items[k].qty += d; if(st.items[k].qty<1) st.items.splice(k,1); renderItems(); };
  window.quickPrice = function(k,v){ st.items[k].price = Math.max(0, Number(v)||0); suggest(); };

  // الباقي بعد العربون (بنفس حساب الإجمالي اللي هيتحفظ)، وتنبيه موسم العيد
  function showRest(){
    var urgent = el('q_urgent').checked;
    var total = orderTotal({items: st.items.map(function(i){ return {qty:i.qty, unitPrice:i.price, addons:i.addons}; }), urgent:urgent, urgentFeePercent: urgent ? Number(db.urgentFeeDefaultPercent)||0 : 0});
    var rest = roundMoney(total - (Number(el('q_paid').value)||0));
    el('q_rest').textContent = !total ? '' : rest<0 ? 'العربون أكبر من الإجمالي' : 'الباقي: '+fmtAmount(rest)+' ج.م';
    el('q_rest').style.color = rest ? 'var(--danger)' : '';
    var work = st.items.reduce(function(s,i){ return s+i.qty*(i.price+addonsPrice(i))*typeWeight(i.name); }, 0);
    el('q_season').textContent = window.seasonWarning ? seasonWarning(el('q_date').value, work) : '';
  }

  function suggest(){
    var total = roundMoney(st.items.reduce(function(s,i){ return s+i.qty*(i.price+addonsPrice(i)); }, 0));
    var work = st.items.reduce(function(s,i){ return s+i.qty*(i.price+addonsPrice(i))*typeWeight(i.name); }, 0);
    el('q_total').textContent = total ? 'الإجمالي: '+fmtAmount(total)+' ج.م' : '';
    if(st.dateEdited || !work){ showRest(); return; }
    var urgent = el('q_urgent').checked;
    var plan = capacityPlan({size:work, capacity: urgent ? undefined : normalCapacity()});
    el('q_date').value = plan.earliest ? (urgent ? plan.earliest : addWorkDaysAfter(plan.earliest, safetyWorkDays())) : '';
    showRest();
  }

  window.saveQuickOrder = async function(){
    var name = el('q_name').value.trim(), phone = cleanPhone(el('q_phone').value);
    var date = el('q_date').value, paid = el('q_paid').value, urgent = el('q_urgent').checked;
    var items = st.items.slice();
    var c = findCustomer();
    if(!c && !name){ toast('اكتب اسم العميل'); return; }
    if(phone && !isValidEgyptPhone(phone)){ toast('رقم الهاتف غير صحيح'); return; }
    if(!items.length){ toast('اضغط على نوع التفصيل'); return; }
    if(!date || date<todayStr()){ toast('راجع موعد التسليم'); return; }
    var free = items.filter(function(i){ return !(i.price>0); }).map(function(i){ return i.name; });
    if(free.length && !await appConfirm('«'+free.join('، ')+'» من غير سعر. تحفظ كده؟', {okText:'أيوه، احفظ', danger:false})) return;
    // نفس حساب الإجمالي اللي هيتحفظ بيه الطلب، قبل ما نضيف أي عميل
    var feeEl = db.urgentFeeDefaultPercent;
    var total = orderTotal({items: items.map(function(i){ return {qty:i.qty, unitPrice:i.price, addons:i.addons}; }), urgent:urgent, urgentFeePercent: urgent ? Number(feeEl)||0 : 0});
    if(Number(paid)<0){ toast('العربون لا يمكن أن يكون رقماً سالباً'); return; }
    if(Number(paid)>total){ toast('العربون أكبر من إجمالي الطلب ('+n(total)+' ج.م)'); return; }
    if(!c){
      c = {id:uid(), name:name, phone:phone, updatedAt:Date.now()};
      db.customers.push(c); saveDB();
    }
    // نملأ النموذج الكامل ونحفظ منه، علشان نفس التحقق والمخزون والعمال
    openOrderModal(null, c.id);
    el('f_customer').value = c.id;
    items.forEach(function(item, k){
      if(k>0) addItemRow();
      var row = document.querySelectorAll('#itemsContainer .item-row')[k];
      var sel = row.querySelector('.it-type');
      sel.value = typeByName(item.name).id; onItemTypeChange(sel);
      row.querySelector('.it-qty').value = item.qty;
      row.querySelector('.it-price').value = item.price;
      (item.addons||[]).forEach(function(a){ addAddonRow(sel, a); });
    });
    if(urgent){ el('f_urgent').checked = true; onUrgentToggle(); }
    el('f_dateDelivery').value = date;
    el('f_paid').value = paid;
    dateManuallyEdited = true;
    recalcItemsTotal();
    await saveOrder(null);
  };

  function init(){
    var anchor = document.querySelector('[onclick="openOrderModal(null)"]');
    if(anchor && !el('quickOrderBtn')){
      var b = document.createElement('button');
      b.id = 'quickOrderBtn'; b.type = 'button'; b.className = 'btn accent'; b.textContent = '⚡ طلب سريع';
      b.style.cssText = 'width:100%;margin:8px 0;';
      b.addEventListener('click', window.openQuickOrder);
      var host = anchor.parentElement;
      host.parentElement.insertBefore(b, host);
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
