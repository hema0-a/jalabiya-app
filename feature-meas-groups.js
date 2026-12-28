/* feature-meas-groups.js — قياسات متقاربة (مطوّرة): تجميع للقص بأكتر من قياس */
(function(){
  var FIELDS = [['length','الطول',3],['chest','الصدر',2],['sleeve','طول الكم',2],['waist','الخزنة',2],['shoulder','وسع الكم',2]];
  var groups = [];
  var n = function(v){ return v.toLocaleString('ar-EG'); };
  function num(v){
    var s = String(v===undefined||v===null?'':v).replace(/[٠-٩]/g, function(d){ return d.charCodeAt(0)-1632; }).replace('٫','.');
    return parseFloat(s) || 0;
  }
  function el(id){ return document.getElementById(id); }

  function compute(){
    var used = FIELDS.filter(function(f){ return el('mg_'+f[0]).checked; })
      .map(function(f){ return {key:f[0], label:f[1], tol:Math.max(0, num(el('mgt_'+f[0]).value))}; });
    var type = el('mg_type').value, days = Number(el('mg_days').value)||0;
    var limit = '';
    if(days){ var d = new Date(); d.setDate(d.getDate()+days); limit = localYMD(d); }
    var items = [], missing = {};
    db.orders.forEach(function(o){
      if(o.hold || o.cutAt || o.status==='جاهز للتسليم' || o.status==='تم التسليم') return;
      if(limit && (!o.dateDelivery || nextDueDate(o)>limit)) return;
      var byType = {};
      (o.items||[]).forEach(function(i){ if(!type || i.type===type) byType[i.type] = (byType[i.type]||0) + (Number(i.qty)||1); });
      var c = customerById(o.customerId);
      if(!c || !Object.keys(byType).length) return;
      var lack = used.filter(function(f){ return !num(c[f.key]); });
      if(lack.length){ missing[c.id] = c.name+' ('+lack.map(function(f){ return f.label; }).join('، ')+')'; return; }
      // كل نوع لوحده: القالب بيختلف من نوع للتاني
      Object.keys(byType).forEach(function(t){ items.push({o:o, c:c, type:t, qty:byType[t], m:used.map(function(f){ return num(c[f.key]); })}); });
    });
    items.sort(function(a,b){
      if(a.type!==b.type) return a.type.localeCompare(b.type,'ar');
      for(var i=0;i<a.m.length;i++) if(a.m[i]!==b.m[i]) return a.m[i]-b.m[i];
      return 0;
    });
    // الطلب يدخل المجموعة لو قريب من كل اللي فيها، مش من أولهم بس
    var all = [];
    items.forEach(function(it){
      var g = all.filter(function(g){
        return g[0].type===it.type && g.every(function(x){ return used.every(function(f,i){ return Math.abs(x.m[i]-it.m[i])<=f.tol; }); });
      })[0];
      if(g) g.push(it); else all.push([it]);
    });
    var first = function(g){ return g.map(function(x){ return nextDueDate(x.o)||'9999'; }).sort()[0]; };
    groups = all.filter(function(g){ return g.length>1; }).sort(function(a,b){ return first(a).localeCompare(first(b)); });
    return {used:used, missing:Object.keys(missing).map(function(k){ return missing[k]; })};
  }

  function measures(it, used){ return used.map(function(f,i){ return f.label+' '+n(it.m[i]); }).join(' · '); }
  var lastUsed = [];

  window.renderMeasurementClusters = function(){
    var box = el('mg_result'); if(!box) return;
    var r = compute(); lastUsed = r.used;
    if(!r.used.length){ box.innerHTML = '<p class="meta">اختار قياس واحد على الأقل.</p>'; return; }
    var html = groups.map(function(g,gi){
      var pieces = g.reduce(function(s,x){ return s+x.qty; },0);
      var range = r.used.map(function(f,i){
        var v = g.map(function(x){ return x.m[i]; }), lo = Math.min.apply(null,v), hi = Math.max.apply(null,v);
        return f.label+' '+(lo===hi ? n(lo) : n(lo)+'–'+n(hi));
      }).join(' · ');
      return '<div class="card" style="padding:12px;margin-bottom:10px;"><b>'+escapeHtml(g[0].type)+' — '+n(pieces)+' قطع</b><div class="meta">'+range+'</div>'
        + g.map(function(x){
            return '<div style="padding:7px 0;border-top:1px solid var(--border);"><b>'+escapeHtml(x.c.name)+'</b> × '+n(x.qty)+(x.o.urgent?' 🔥':'')
              + '<div class="meta">'+(nextDueDate(x.o) ? fmtDate(nextDueDate(x.o)) : 'بدون موعد')+' · '+measures(x, r.used)+'</div></div>';
          }).join('')
        + '<button class="btn sm outline" onclick="shareMeasGroup('+gi+')">📤 ابعت ورقة القص</button> <button class="btn sm accent" onclick="cutMeasGroup('+gi+')">✂️ المجموعة اتقصّت</button></div>';
    }).join('') || '<p class="meta">مفيش مجموعات متقاربة بالمعايير دي. جرّب تزود الفرق المسموح.</p>';
    if(r.missing.length) html += '<div class="alert-banner danger" style="display:block;">📏 خارج التجميع لأن مقاسهم ناقص ('+n(r.missing.length)+'): '+escapeHtml(r.missing.slice(0,12).join('، '))+(r.missing.length>12?'…':'')+'</div>';
    box.innerHTML = html;
  };

  window.cutMeasGroup = async function(gi){
    var g = groups[gi]; if(!g) return;
    var orders = g.map(function(x){ return x.o; }).filter(function(o,i,a){ return a.indexOf(o)===i; });
    var mixed = orders.some(function(o){ return (o.items||[]).some(function(i){ return i.type!==g[0].type; }); });
    if(!await appConfirm('أعلّم '+n(orders.length)+' طلب إنه اتقص؟'+(mixed ? ' فيه طلبات فيها أنواع تانية، والعلامة على الطلب كله.' : ''), {okText:'أيوه', danger:false})) return;
    var changed = orders.filter(function(o){ return !o.cutAt; });
    changed.forEach(function(o){ o.cutAt = todayStr(); o.updatedAt = Date.now(); });
    setUndo('علامة القص', function(){
      changed.forEach(function(o){ delete o.cutAt; o.updatedAt = Date.now(); });
      saveDB(); renderAll();
    });
    saveDB(); renderAll(); window.renderMeasurementClusters(); toast('اتعلّم ✂️');
  };

  window.shareMeasGroup = function(gi){
    var g = groups[gi]; if(!g) return;
    var text = '✂️ ورقة قص — '+g[0].type+'\n\n'+g.map(function(x,i){
      return n(i+1)+') '+x.c.name+' × '+n(x.qty)+(nextDueDate(x.o)?' — تسليم '+fmtDate(nextDueDate(x.o)):'')
        + '\n'+FIELDS.filter(function(f){ return num(x.c[f[0]]); }).map(function(f){ return f[1]+': '+n(num(x.c[f[0]])); }).join(' | ');
    }).join('\n\n');
    window.open('https://wa.me/?text='+encodeURIComponent(text), '_blank');
  };

  function open(){
    var types = (db.garmentTypes||[]).slice().sort(function(a,b){ return a.name.localeCompare(b.name,'ar'); });
    openModal('<div class="modal-head"><h3>📐 قياسات متقاربة</h3><button class="modal-close" onclick="closeModal()">✕</button></div>'
      + '<p class="meta">الطلبات اللي لسه ما اتقصتش، متجمعة علشان تقصّها مع بعض.</p>'
      + '<div class="field"><label>النوع</label><select id="mg_type"><option value="">كل الأنواع</option>'
      + types.map(function(g){ return '<option value="'+escapeHtml(g.name)+'">'+escapeHtml(g.name)+'</option>'; }).join('')+'</select></div>'
      + '<div class="field"><label>المواعيد</label><select id="mg_days"><option value="0">كل المواعيد</option><option value="7">خلال أسبوع</option><option value="14">خلال أسبوعين</option></select></div>'
      + '<div class="meta">القياسات اللي تتقارن، والفرق المسموح (سم):</div>'
      + FIELDS.map(function(f,i){
          return '<div style="display:flex;align-items:center;gap:8px;padding:3px 0;"><label style="flex:1;display:flex;gap:6px;"><input type="checkbox" id="mg_'+f[0]+'"'+(i<2?' checked':'')+'>'+f[1]+'</label>'
            + '<input id="mgt_'+f[0]+'" type="number" min="0" step="0.5" value="'+f[2]+'" style="width:70px;"></div>';
        }).join('')
      + '<button class="btn sm secondary" style="margin-top:8px;" onclick="openMissingMeasurements()">📏 أكمل المقاسات الناقصة</button>'
      + '<div id="mg_result" style="margin-top:12px;"></div>');
    Array.prototype.forEach.call(document.querySelectorAll('[id^="mg_"],[id^="mgt_"]'), function(x){
      if(x.id!=='mg_result') x.addEventListener('change', window.renderMeasurementClusters);
    });
    window.renderMeasurementClusters();
  }

  // ---------- أكمل المقاسات الناقصة (بالدور) ----------
  var queue = [], pos = 0, saved = 0;
  var NEEDED = ['length','chest'];

  function buildQueue(){
    var seen = {};
    return db.orders.filter(function(o){ return !o.hold && o.status!=='جاهز للتسليم' && o.status!=='تم التسليم'; })
      .sort(function(a,b){ return (nextDueDate(a)||'9999').localeCompare(nextDueDate(b)||'9999'); })
      .filter(function(o){
        var c = customerById(o.customerId);
        if(!c || seen[c.id]) return false;
        if(!NEEDED.some(function(k){ return !num(c[k]); })) return false;
        return (seen[c.id] = true);
      }).map(function(o){ return {id:o.customerId, due:nextDueDate(o)}; });
  }

  function step(){
    while(pos<queue.length && !customerById(queue[pos].id)) pos++;
    if(pos>=queue.length){
      openModal('<h3>✅ خلصت القائمة</h3><p class="meta">حفظت مقاسات '+n(saved)+' من '+n(queue.length)+'.</p><button class="btn" onclick="openMeasurementClusterTool()">📐 ارجع للتجميع</button>');
      renderCustomers(); return;
    }
    var q = queue[pos], c = customerById(q.id);
    openModal('<div class="modal-head"><h3>📏 '+n(pos+1)+' من '+n(queue.length)+'</h3><button class="modal-close" onclick="closeModal()">✕</button></div>'
      + '<b>'+escapeHtml(c.name)+'</b>'+(q.due ? '<div class="meta">تسليم '+fmtDate(q.due)+'</div>' : '')
      + FIELDS.map(function(f){
          return '<div style="display:flex;align-items:center;gap:8px;padding:4px 0;"><label style="flex:1;">'+f[1]+(NEEDED.indexOf(f[0])>=0 && !num(c[f[0]]) ? ' ⚠️' : '')+'</label>'
            + '<input id="mm_'+f[0]+'" type="text" inputmode="decimal" value="'+escapeHtml(String(c[f[0]]||''))+'" style="width:110px;"></div>';
        }).join('')
      + '<button class="btn" onclick="measSave()">💾 حفظ والتالي</button> <button class="btn sm outline" onclick="measSkip()">تخطَّ ⏭️</button>'
      + (c.phone ? ' <button class="btn sm outline" onclick="measAsk()">واتساب</button>' : ''));
  }

  window.openMissingMeasurements = function(){
    queue = buildQueue(); pos = 0; saved = 0;
    if(!queue.length){ toast('كل الطلبات المفتوحة مقاسات أصحابها كاملة ✅'); return; }
    step();
  };
  window.measSave = function(){
    var c = customerById(queue[pos].id); if(!c){ pos++; step(); return; }
    var values = {}, bad = false;
    FIELDS.forEach(function(f){
      var raw = el('mm_'+f[0]).value.trim();
      if(!raw){ return; } // الفاضي مش بيمسح القديم
      var v = num(raw);
      if(!(v>0 && v<300)) bad = true; else values[f[0]] = String(v);
    });
    if(bad){ toast('راجع الأرقام المكتوبة'); return; }
    if(!Object.keys(values).length){ toast('اكتب مقاس أو اضغط تخطَّ'); return; }
    Object.assign(c, values); c.updatedAt = Date.now(); saveDB();
    logActivity('📏 تحديث مقاسات '+c.name);
    saved++; pos++; step();
  };
  window.measSkip = function(){ pos++; step(); };
  window.measAsk = function(){
    var c = customerById(queue[pos].id); if(!c || !c.phone) return;
    var phone = String(c.phone).replace(/[^0-9]/g,'');
    if(phone.startsWith('0')) phone = '2'+phone;
    openWhatsAppChat(phone, (db.workshopName||'ورشة تفصيل الجلابيب')+' 🧵\nأهلاً '+c.name+'، محتاجين ناخد مقاسك علشان نبدأ طلبك. ياريت تعدّي علينا في أقرب وقت 🙏');
  };

  // بتحل محل الأداة القديمة، ونفس الزرار بيفتحها
  function init(){ window.openMeasurementClusterTool = open; }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
