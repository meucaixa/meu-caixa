(function () {
  /* ====== AJUSTES QUE VOCÊ PODE MUDAR ======
     O humor é calculado pelo saldo do mês (receitas - despesas) em relação às receitas. */
  var HAPPY_PCT = 0.20;     // sobrou 20% das receitas (ou a meta de guardar, o que for maior): muito feliz
  var RISK_PCT = 0.05;      // sobrou menos que 5% das receitas: positivo, mas na margem de risco
  var VERY_NEG_PCT = 0.10;  // faltou mais de 10% das receitas: muito negativo
  var EXP_CATS = ["Mercado", "Moradia", "Transporte", "Lazer", "Saúde", "Educação", "Outros"];
  var INC_CATS = ["Salário", "Extra", "Outros"];
  var KEY = "meu-caixa-v1";   // usado só no modo local

  var MOODS = {
    1: { title: "Mês incrível!", text: "Sobrou bastante. Dá para guardar com folga." },
    2: { title: "No azul, mas com cuidado", text: "Sobrou um pouco. A margem é curta, então vale vigiar os gastos." },
    3: { title: "No zero a zero", text: "Sem dívida, mas também sem sobra. Hora de segurar os gastos." },
    4: { title: "Passou do que entrou", text: "As despesas passaram das receitas. Dá tempo de ajustar." },
    5: { title: "Mês bem no vermelho", text: "O buraco está grande. Revise os maiores gastos primeiro." }
  };

  function emptyState() { return { tx: [], budgets: {}, cats: { exp: [], inc: [] }, examples: false, goal: { name: "", target: 0, current: 0, monthly: 0 } }; }
  function normalize(s) {
    var base = emptyState();
    if (!s || !Array.isArray(s.tx)) return base;
    base.tx = s.tx; base.budgets = s.budgets || {}; base.examples = !!s.examples;
    base.goal = s.goal || base.goal;
    base.cats = { exp: (s.cats && Array.isArray(s.cats.exp)) ? s.cats.exp : [], inc: (s.cats && Array.isArray(s.cats.inc)) ? s.cats.inc : [] };
    return base;
  }

  var state = emptyState();
  var type = "exp";
  var view = new Date(); view.setDate(1);

  /* ====== MODO NUVEM x MODO LOCAL ======
     Com o firebase-config.js preenchido e o site aberto por um endereço http(s), usa login e nuvem.
     Caso contrário, roda em modo local (sem login). */
  var cfg = window.FIREBASE_CONFIG || {};
  var cloud = !!(cfg.apiKey && cfg.apiKey.indexOf("COLE") !== 0 && typeof firebase !== "undefined" && /^https?:$/.test(location.protocol));
  var auth = null, db = null, uid = null, unsub = null, saveTimer = null;

  var brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  function pad(n) { return String(n).padStart(2, "0"); }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function monthKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1); }
  function uidGen() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function setStatus(t) { el("status").textContent = t; }

  /* ====== SALVAR ====== */
  function save() {
    if (!cloud) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} return; }
    if (!uid) return;
    setStatus("Salvando…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      db.collection("users").doc(uid).set({ state: JSON.stringify(state), updatedAt: firebase.firestore.FieldValue.serverTimestamp() })
        .then(function () { setStatus("Salvo na nuvem"); })
        .catch(function () { setStatus("Não foi possível salvar. Verifique a internet e as regras do Firestore."); });
    }, 400);
  }

  /* ====== MASCOTE: usa as imagens da pasta images/ e, se faltar alguma, um monstrinho desenhado em SVG ====== */
  function mascot(level) {
    var body = '<ellipse cx="75" cy="182" rx="22" ry="9" fill="#6a5bc4"/><ellipse cx="125" cy="182" rx="22" ry="9" fill="#6a5bc4"/>' +
      '<polygon points="62,64 70,30 88,56" fill="#f2c14e"/><polygon points="138,64 130,30 112,56" fill="#f2c14e"/>' +
      '<ellipse cx="100" cy="118" rx="72" ry="66" fill="#8274dc"/><ellipse cx="100" cy="140" rx="42" ry="34" fill="#a99ceb"/>';
    var eyes, mouth, extra = "";
    var white = function (cx) { return '<circle cx="' + cx + '" cy="92" r="17" fill="#fff"/>'; };
    var pupil = function (cx, dy) { return '<circle cx="' + cx + '" cy="' + (92 + dy) + '" r="8" fill="#1d1b3a"/><circle cx="' + (cx + 3) + '" cy="' + (89 + dy) + '" r="2.5" fill="#fff"/>'; };
    if (level === 1) {
      eyes = white(75) + white(125) + pupil(75, 0) + pupil(125, 0);
      mouth = '<path d="M68 122 Q100 172 132 122 Z" fill="#2a1f4d"/><path d="M84 142 Q100 158 116 142 Q100 148 84 142 Z" fill="#ff8fa3"/>';
      extra = '<circle cx="52" cy="120" r="9" fill="#ff9fb3" opacity=".6"/><circle cx="148" cy="120" r="9" fill="#ff9fb3" opacity=".6"/>' +
        '<path d="M28 50 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 z" fill="#f2c14e"/><path d="M172 40 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z" fill="#f2c14e"/>';
    } else if (level === 2) {
      eyes = white(75) + white(125) + pupil(75, 0) + pupil(125, 0);
      mouth = '<path d="M82 128 Q100 146 118 128" fill="none" stroke="#2a1f4d" stroke-width="5" stroke-linecap="round"/>';
      extra = '<circle cx="54" cy="122" r="7" fill="#ff9fb3" opacity=".45"/><circle cx="146" cy="122" r="7" fill="#ff9fb3" opacity=".45"/>';
    } else if (level === 3) {
      eyes = white(75) + white(125) + pupil(75, 4) + pupil(125, 4);
      mouth = '<path d="M84 136 Q100 131 116 136" fill="none" stroke="#2a1f4d" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M58 72 L88 78 M142 72 L112 78" stroke="#2a1f4d" stroke-width="4" stroke-linecap="round"/>';
    } else if (level === 4) {
      eyes = white(75) + white(125) + pupil(75, 6) + pupil(125, 6);
      mouth = '<path d="M80 146 Q100 124 120 146" fill="none" stroke="#2a1f4d" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M56 80 L90 70 M144 80 L110 70" stroke="#2a1f4d" stroke-width="4" stroke-linecap="round"/>';
      extra = '<path d="M62 112 Q58 124 62 130 Q70 124 62 112 Z" fill="#7cc6ff"/>';
    } else {
      eyes = '<path d="M58 94 Q75 78 92 94" fill="none" stroke="#1d1b3a" stroke-width="5" stroke-linecap="round"/><path d="M108 94 Q125 78 142 94" fill="none" stroke="#1d1b3a" stroke-width="5" stroke-linecap="round"/>';
      mouth = '<ellipse cx="100" cy="146" rx="20" ry="15" fill="#2a1f4d"/><ellipse cx="100" cy="152" rx="11" ry="6" fill="#ff8fa3"/>';
      extra = '<path d="M68 100 Q54 130 62 160 Q78 140 76 102 Z" fill="#7cc6ff"/><path d="M132 100 Q146 130 138 160 Q122 140 124 102 Z" fill="#7cc6ff"/>' +
        '<path d="M50 78 L86 64 M150 78 L114 64" stroke="#2a1f4d" stroke-width="4" stroke-linecap="round"/>';
    }
    return '<svg viewBox="0 0 200 200" role="img" aria-label="Humor: ' + MOODS[level].title + '">' + body + extra + eyes + mouth + '</svg>';
  }

  var lastKey = "";
  var IMGKEY = "meu-caixa-imgs";
  var MOOD_NAMES = { 1: "Muito feliz (sobrou bastante)", 2: "Sorriso suave (positivo, na margem)", 3: "Um pouco triste (zero a zero)", 4: "Triste (negativo)", 5: "Chorando (muito negativo)" };
  function getImgs() { try { return JSON.parse(localStorage.getItem(IMGKEY) || "{}") || {}; } catch (e) { return {}; } }
  function setImgs(o) { try { localStorage.setItem(IMGKEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function showMood(lvl) {
    var box = el("mascot"), src = getImgs()[lvl] || "";
    var key = lvl + "|" + src.length;
    if (key === lastKey && box.firstChild) return;
    lastKey = key;
    if (src) box.innerHTML = '<img class="moodimg" src="' + src + '" alt="' + MOODS[lvl].title + '" width="200" height="200">';
    else box.innerHTML = mascot(lvl);
  }
  function renderPicker() {
    var imgs = getImgs();
    el("picker").innerHTML = [1, 2, 3, 4, 5].map(function (n) {
      var thumb = imgs[n] ? '<img class="thumb" src="' + imgs[n] + '" alt="">' : '<div class="thumb ph">sem imagem</div>';
      return '<div class="pick">' + thumb + '<div><div class="name">' + n + '. ' + MOOD_NAMES[n] + '</div><div class="acts">' +
        '<label class="filebtn">' + (imgs[n] ? "Trocar" : "Escolher") + '<input type="file" accept="image/*" data-lvl="' + n + '"></label>' +
        (imgs[n] ? '<button class="del" type="button" data-rm="' + n + '">Remover</button>' : "") + '</div></div></div>';
    }).join("");
  }
  function pickMsg(t) { el("pickMsg").textContent = t; }
  function resizeToJpeg(file, cb) {
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var max = 480, s = Math.min(1, max / Math.max(im.width, im.height));
        var c = document.createElement("canvas");
        c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        cb(c.toDataURL("image/jpeg", 0.85));
      };
      im.onerror = function () { cb(null); };
      im.src = fr.result;
    };
    fr.onerror = function () { cb(null); };
    fr.readAsDataURL(file);
  }
  el("picker").addEventListener("change", function (e) {
    var n = e.target.getAttribute && e.target.getAttribute("data-lvl");
    if (!n || !e.target.files || !e.target.files[0]) return;
    pickMsg("Carregando imagem…");
    resizeToJpeg(e.target.files[0], function (data) {
      if (!data) { pickMsg("Não consegui abrir essa imagem. Tente outra."); return; }
      var imgs = getImgs(); imgs[n] = data;
      if (!setImgs(imgs)) { pickMsg("Não coube no armazenamento do aparelho. Tente uma imagem menor."); return; }
      pickMsg("Imagem salva."); lastKey = ""; renderPicker(); render();
    });
  });
  el("picker").addEventListener("click", function (e) {
    var n = e.target.getAttribute && e.target.getAttribute("data-rm");
    if (!n) return;
    var imgs = getImgs(); delete imgs[n]; setImgs(imgs);
    pickMsg("Imagem removida."); lastKey = ""; renderPicker(); render();
  });

  function moodLevel(income, out) {
    var saldo = income - out;
    if (income <= 0) return out > 0 ? 5 : 3;
    var happyMin = Math.max(HAPPY_PCT * income, Number(state.goal.monthly) || 0);
    if (saldo >= happyMin) return 1;
    if (saldo > RISK_PCT * income) return 2;
    if (saldo >= 0) return 3;
    if (saldo >= -VERY_NEG_PCT * income) return 4;
    return 5;
  }

  function seedExamples() {
    var m = monthKey(new Date());
    state = {
      examples: true,
      budgets: { "Mercado": 600, "Lazer": 250, "Transporte": 200 },
      goal: { name: "Reserva de emergência", target: 6000, current: 1500, monthly: 400 },
      tx: [
        { id: uidGen(), type: "inc", desc: "Salário", val: 3200, cat: "Salário", date: m + "-05", ex: 1 },
        { id: uidGen(), type: "exp", desc: "Aluguel", val: 1100, cat: "Moradia", date: m + "-06", ex: 1 },
        { id: uidGen(), type: "exp", desc: "Compras do mês", val: 480.5, cat: "Mercado", date: m + "-08", ex: 1 },
        { id: uidGen(), type: "exp", desc: "Combustível", val: 190, cat: "Transporte", date: m + "-10", ex: 1 },
        { id: uidGen(), type: "exp", desc: "Cinema e lanche", val: 95, cat: "Lazer", date: m + "-12", ex: 1 }
      ]
    };
    save();
  }

  function allCats(t) {
    var base = (t === "exp" ? EXP_CATS : INC_CATS).filter(function (c) { return c !== "Outros"; });
    var extra = (state.cats && state.cats[t]) || [];
    return base.concat(extra, ["Outros"]);
  }
  var catsKey = "";
  function renderCats() {
    catsKey = JSON.stringify(state.cats);
    var cur = el("cat").value;
    fillCats();
    if (allCats(type).indexOf(cur) >= 0) el("cat").value = cur;
    el("catsBox").innerHTML = ["exp", "inc"].map(function (t) {
      var def = (t === "exp" ? EXP_CATS : INC_CATS).join(", ");
      var chips = (state.cats[t] || []).map(function (c) {
        return '<span class="catchip">' + esc(c) + '<button type="button" data-rm="' + t + '" data-name="' + esc(c) + '" aria-label="Remover ' + esc(c) + '">\u00d7</button></span>';
      }).join("");
      return '<div class="catgrp"><h3>' + (t === "exp" ? "Categorias de despesa" : "Categorias de receita") + '</h3>' +
        '<small class="hint">Já existem: ' + def + '</small>' +
        (chips ? '<div class="catchips">' + chips + '</div>' : '') +
        '<div class="catadd"><input id="new-' + t + '" type="text" maxlength="24" placeholder="' + (t === "exp" ? "Ex.: Cartão" : "Ex.: Décimo") + '" aria-label="Nova categoria"><button type="button" class="btn" data-add="' + t + '">Adicionar</button></div></div>';
    }).join("");
  }
  el("catsBox").addEventListener("click", function (e) {
    var add = e.target.getAttribute && e.target.getAttribute("data-add");
    var rm = e.target.getAttribute && e.target.getAttribute("data-rm");
    if (add) {
      var name = el("new-" + add).value.replace(/["'<>&]/g, "").trim().slice(0, 24);
      if (!name) { el("catMsg").textContent = "Digite o nome da categoria."; return; }
      var exists = allCats(add).some(function (c) { return c.toLowerCase() === name.toLowerCase(); });
      if (exists) { el("catMsg").textContent = "Essa categoria já existe."; return; }
      state.cats[add].push(name);
      save(); renderCats(); render();
      el("catMsg").textContent = "Categoria \u201c" + name + "\u201d adicionada.";
    } else if (rm) {
      var nm = e.target.getAttribute("data-name");
      state.cats[rm] = state.cats[rm].filter(function (c) { return c !== nm; });
      save(); renderCats(); render();
      el("catMsg").textContent = "Categoria removida. Lançamentos antigos continuam na lista.";
    }
  });

  function fillCats() {
    var list = allCats(type);
    el("cat").innerHTML = list.map(function (c) { return "<option>" + c + "</option>"; }).join("");
  }
  function setType(t) {
    type = t;
    el("typeExp").setAttribute("aria-pressed", t === "exp");
    el("typeInc").setAttribute("aria-pressed", t === "inc");
    fillCats();
  }
  function monthTx() {
    var k = monthKey(view);
    return state.tx.filter(function (t) { return t.date.slice(0, 7) === k; })
      .sort(function (a, b) { return b.date.localeCompare(a.date); });
  }

  function setVal(id, v) { var n = el(id); if (document.activeElement !== n) n.value = v; }
  function renderGoal() {
    var g = state.goal, target = Number(g.target) || 0, cur = Number(g.current) || 0, mon = Number(g.monthly) || 0;
    setVal("gName", g.name || ""); setVal("gTarget", target || ""); setVal("gCurrent", cur || ""); setVal("gMonthly", mon || "");
    var pct = target ? Math.min(cur / target * 100, 100) : 0;
    el("gFill").style.width = pct + "%";
    el("gLabel").textContent = (g.name || "Meu objetivo") + ": " + brl.format(cur) + (target ? " de " + brl.format(target) : "");
    el("gPct").textContent = target ? pct.toFixed(0) + "%" : "";
    var eta;
    if (target && cur >= target) eta = "Objetivo alcançado!";
    else if (target && mon > 0) { var n = Math.ceil((target - cur) / mon); eta = "Faltam " + brl.format(target - cur) + ". Guardando " + brl.format(mon) + " por mês, você chega lá em cerca de " + n + (n === 1 ? " mês." : " meses."); }
    else if (target) eta = "Faltam " + brl.format(target - cur) + ". Defina quanto quer guardar por mês para ver a previsão.";
    else eta = "Preencha o valor que quer juntar para acompanhar o progresso.";
    el("gEta").textContent = eta;
  }

  function render() {
    el("monthLabel").textContent = view.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    el("banner").hidden = !state.examples;
    if (JSON.stringify(state.cats) !== catsKey) renderCats();
    var tx = monthTx();
    var inc = 0, out = 0, byCat = {};
    tx.forEach(function (t) {
      if (t.type === "inc") inc += t.val; else { out += t.val; byCat[t.cat] = (byCat[t.cat] || 0) + t.val; }
    });
    el("tIn").textContent = brl.format(inc);
    el("tOut").textContent = brl.format(out);
    var bal = inc - out;
    var b = el("tBal"); b.textContent = brl.format(bal); b.className = "num " + (bal >= 0 ? "in" : "out");

    var lvl = moodLevel(inc, out);
    showMood(lvl);
    el("moodTitle").textContent = MOODS[lvl].title;
    el("moodText").textContent = MOODS[lvl].text;

    var mon = Number(state.goal.monthly) || 0;
    var left = inc - mon - out;
    el("spendVal").textContent = brl.format(left);
    el("spend").className = "spend" + (left < 0 ? " neg" : "");
    el("spendCalc").textContent = "Receitas " + brl.format(inc) + " − guardar " + brl.format(mon) + " − despesas " + brl.format(out);
    var now = new Date(), day = "";
    if (monthKey(now) === monthKey(view)) {
      var last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      var daysLeft = last - now.getDate() + 1;
      day = left > 0 ? "Dá cerca de " + brl.format(left / daysLeft) + " por dia nos " + daysLeft + " dias que restam." : (left < 0 ? "Você já passou do planejado para guardar." : "");
    }
    el("spendDay").textContent = day;

    var cats = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; });
    el("bars").innerHTML = cats.length ? cats.map(function (c) {
      var pct = out ? byCat[c] / out * 100 : 0;
      return '<div><div class="bar-head"><span>' + esc(c) + '</span><span class="num">' + brl.format(byCat[c]) + " · " + pct.toFixed(0) + '%</span></div><div class="track"><div class="fill" style="width:' + pct + '%"></div></div></div>';
    }).join("") : '<p class="empty">Nenhuma despesa neste mês ainda.</p>';

    el("budgets").innerHTML = allCats("exp").map(function (c) {
      var lim = Number(state.budgets[c]) || 0, spent = byCat[c] || 0;
      var pct = lim ? spent / lim * 100 : 0;
      var color = pct > 100 ? "var(--expense)" : pct >= 80 ? "var(--warn)" : "var(--accent)";
      var info = lim ? brl.format(spent) + " de " + brl.format(lim) + " (" + pct.toFixed(0) + "%)" : "Sem limite definido · gasto " + brl.format(spent);
      return '<div class="budget"><div class="info"><div class="bar-head"><span>' + c + '</span></div><small class="num">' + info +
        '</small><div class="track"><div class="fill" style="width:' + Math.min(pct, 100) + '%;background:' + color + '"></div></div></div>' +
        '<label for="b-' + c.replace(/\s/g, "_") + '">Limite (R$)<input id="b-' + c.replace(/\s/g, "_") + '" data-cat="' + c + '" type="number" min="0" step="10" inputmode="decimal" value="' + (lim || "") + '"></label></div>';
    }).join("");

    el("list").innerHTML = tx.length ? tx.map(function (t) {
      var d = t.date.slice(8, 10) + "/" + t.date.slice(5, 7);
      return '<div class="tx"><span class="d num">' + d + '</span><span class="t">' + esc(t.desc) + "<small>" + esc(t.cat) + '</small></span>' +
        '<b class="num ' + t.type + '">' + (t.type === "inc" ? "+ " : "− ") + brl.format(t.val) + '</b>' +
        '<button class="del" data-id="' + t.id + '">Excluir</button></div>';
    }).join("") : '<p class="empty">Nenhum lançamento neste mês. Use o formulário para adicionar o primeiro.</p>';
  }

  /* ====== EVENTOS DO APP ====== */
  el("typeExp").onclick = function () { setType("exp"); };
  el("typeInc").onclick = function () { setType("inc"); };
  el("prev").onclick = function () { view.setMonth(view.getMonth() - 1); render(); };
  el("next").onclick = function () { view.setMonth(view.getMonth() + 1); render(); };

  el("form").addEventListener("submit", function (e) {
    e.preventDefault();
    var val = parseFloat(el("val").value);
    if (!(val > 0)) return;
    state.tx.push({ id: uidGen(), type: type, desc: el("desc").value.trim(), val: Math.round(val * 100) / 100, cat: el("cat").value, date: el("date").value });
    save();
    var d = el("date").value;
    if (d) { view = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, 1); }
    el("desc").value = ""; el("val").value = "";
    render();
    el("desc").focus();
  });

  el("clearExamples").onclick = function () {
    state.tx = state.tx.filter(function (t) { return !t.ex; });
    state.budgets = {}; state.goal = { name: "", target: 0, current: 0, monthly: 0 };
    state.examples = false; save(); renderGoal(); render();
  };

  function goalChange() {
    state.goal = {
      name: el("gName").value.trim(),
      target: parseFloat(el("gTarget").value) || 0,
      current: parseFloat(el("gCurrent").value) || 0,
      monthly: parseFloat(el("gMonthly").value) || 0
    };
    save(); renderGoal(); render();
  }
  ["gName", "gTarget", "gCurrent", "gMonthly"].forEach(function (id) { el(id).addEventListener("change", goalChange); });

  el("budgets").addEventListener("change", function (e) {
    var c = e.target.getAttribute("data-cat");
    if (!c) return;
    var v = parseFloat(e.target.value);
    if (v > 0) state.budgets[c] = v; else delete state.budgets[c];
    save(); render();
  });

  var pending = null;
  el("list").addEventListener("click", function (e) {
    var id = e.target.getAttribute && e.target.getAttribute("data-id");
    if (!id) return;
    if (pending === id) {
      state.tx = state.tx.filter(function (t) { return t.id !== id; });
      pending = null; save(); render();
    } else {
      pending = id;
      e.target.textContent = "Confirmar?"; e.target.classList.add("sure");
    }
  });

  /* ====== BACKUP ====== */
  function bkMsg(t) { el("bkMsg").textContent = t; }
  el("bkCopy").onclick = function () {
    var txt = JSON.stringify(state);
    el("bk").value = txt;
    var fallback = function () { el("bk").focus(); el("bk").select(); bkMsg("Selecione o texto acima e copie (toque e segure, depois Copiar)."); };
    try { navigator.clipboard.writeText(txt).then(function () { bkMsg("Backup copiado. Cole em um lugar seguro."); }, fallback); }
    catch (e) { fallback(); }
  };
  var confirmRestore = false;
  el("bkRestore").onclick = function () {
    var s;
    try { s = JSON.parse(el("bk").value); } catch (e) { s = null; }
    var ok = s && Array.isArray(s.tx) && s.tx.every(function (t) {
      return t && (t.type === "inc" || t.type === "exp") && typeof t.val === "number" && typeof t.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.date);
    });
    if (!ok) { confirmRestore = false; el("bkRestore").textContent = "Restaurar do texto"; bkMsg("Esse texto não parece um backup do Meu Caixa. Confira se copiou tudo."); return; }
    if (!confirmRestore) {
      confirmRestore = true;
      el("bkRestore").textContent = "Confirmar: substituir meus dados";
      bkMsg("Isso troca os dados atuais pelos do backup (" + s.tx.length + " lançamentos). Toque de novo para confirmar.");
      return;
    }
    confirmRestore = false;
    state = normalize(s);
    save(); renderGoal(); render();
    el("bkRestore").textContent = "Restaurar do texto";
    bkMsg("Dados restaurados.");
  };

  /* ====== LOGIN ====== */
  var signup = false;
  function authMsg(t) { el("authMsg").textContent = t; }
  function setAuthMode(isSignup) {
    signup = isSignup;
    el("tabLogin").setAttribute("aria-pressed", !isSignup);
    el("tabSignup").setAttribute("aria-pressed", isSignup);
    el("authBtn").textContent = isSignup ? "Criar conta" : "Entrar";
    el("pass").setAttribute("autocomplete", isSignup ? "new-password" : "current-password");
    el("forgot").hidden = isSignup;
    authMsg("");
  }
  function authError(e) {
    var map = {
      "auth/invalid-email": "E-mail inválido.",
      "auth/user-not-found": "E-mail ou senha incorretos.",
      "auth/wrong-password": "E-mail ou senha incorretos.",
      "auth/invalid-credential": "E-mail ou senha incorretos.",
      "auth/email-already-in-use": "Esse e-mail já tem conta. Use a aba Entrar.",
      "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
      "auth/network-request-failed": "Sem conexão com a internet.",
      "auth/too-many-requests": "Muitas tentativas. Espere um pouco e tente de novo.",
      "auth/unauthorized-domain": "Este endereço do site ainda não foi autorizado no Firebase (passo 6 do guia).",
      "auth/operation-not-allowed": "O login por e-mail e senha não está ativado no Firebase (passo 2 do guia)."
    };
    authMsg(map[e && e.code] || ("Não foi possível entrar. (" + (e && e.code || "erro") + ")"));
  }

  function showApp(who) {
    el("auth").hidden = true; el("app").hidden = false;
    el("who").textContent = who;
    el("logout").hidden = !cloud;
  }
  function showAuth() { el("app").hidden = true; el("auth").hidden = false; }

  function subscribe() {
    var ref = db.collection("users").doc(uid);
    setStatus("Carregando…");
    unsub = ref.onSnapshot(function (snap) {
      if (snap.metadata.hasPendingWrites) return;
      var incoming = null;
      if (snap.exists) { try { incoming = JSON.parse(snap.data().state); } catch (e) {} }
      var next = normalize(incoming);
      if (JSON.stringify(next) !== JSON.stringify(state)) { state = next; renderGoal(); render(); }
      setStatus("Salvo na nuvem");
    }, function () { setStatus("Não foi possível carregar. Verifique a internet e as regras do Firestore (passo 3 do guia)."); });
  }

  if (cloud) {
    firebase.initializeApp(cfg);
    auth = firebase.auth();
    db = firebase.firestore();
    el("tabLogin").onclick = function () { setAuthMode(false); };
    el("tabSignup").onclick = function () { setAuthMode(true); };
    el("authForm").addEventListener("submit", function (e) {
      e.preventDefault();
      authMsg("Aguarde…");
      var email = el("email").value.trim(), pass = el("pass").value;
      var p = signup ? auth.createUserWithEmailAndPassword(email, pass) : auth.signInWithEmailAndPassword(email, pass);
      p.then(function () { authMsg(""); el("pass").value = ""; }, authError);
    });
    el("forgot").onclick = function () {
      var email = el("email").value.trim();
      if (!email) { authMsg("Digite seu e-mail acima e toque de novo em \"Esqueci minha senha\"."); return; }
      auth.sendPasswordResetEmail(email).then(function () { authMsg("Enviamos um e-mail para redefinir a senha. Olhe também o spam."); }, authError);
    };
    el("logout").onclick = function () { auth.signOut(); };
    auth.onAuthStateChanged(function (user) {
      if (unsub) { unsub(); unsub = null; }
      if (user) {
        uid = user.uid; state = emptyState(); lastKey = "";
        showApp(user.email);
        renderGoal(); render();
        subscribe();
      } else {
        uid = null; state = emptyState(); lastKey = "";
        showAuth();
      }
    });
  } else {
    // Modo local: sem login, dados só neste navegador.
    var loaded = false;
    try { var raw = localStorage.getItem(KEY); if (raw) { state = normalize(JSON.parse(raw)); loaded = true; } } catch (e) {}
    if (!loaded) seedExamples();
    showApp("Modo local (sem login)");
    setStatus("Os dados ficam só neste navegador");
    renderGoal(); render();
  }

  renderPicker();
  el("date").value = ymd(new Date());
  setType("exp");
  setAuthMode(false);
})();
