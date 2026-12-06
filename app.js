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

  function emptyState() { return { tx: [], budgets: {}, cats: { exp: [], inc: [] }, examples: false, goals: [], fixed: [] }; }
  function normalize(s) {
    var base = emptyState();
    if (!s || !Array.isArray(s.tx)) return base;
    base.tx = s.tx; base.budgets = s.budgets || {}; base.examples = !!s.examples;
    if (Array.isArray(s.goals)) base.goals = s.goals;
    else if (s.goal && (s.goal.name || Number(s.goal.target))) {
      base.goals = [{ id: uidGen(), name: s.goal.name || "Minha meta", target: Number(s.goal.target) || 0,
        deposits: Number(s.goal.current) > 0 ? [{ id: uidGen(), val: Number(s.goal.current), date: ymd(new Date()) }] : [] }];
    }
    base.fixed = Array.isArray(s.fixed) ? s.fixed : [];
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
  function fuzz(cx, cy, rx, ry, n, amp) {
    var d = "";
    for (var i = 0; i < n * 2; i++) {
      var ang = i / (n * 2) * Math.PI * 2 - Math.PI / 2, k = i % 2 ? 1 - amp : 1;
      d += (i ? "L" : "M") + (cx + Math.cos(ang) * rx * k).toFixed(1) + " " + (cy + Math.sin(ang) * ry * k).toFixed(1);
    }
    return d + "Z";
  }
  function mascot(level) {
    var FUR = "#b784f0", EDGE = "#7a4fc0", INK = "#1a1030", BLUSH = "#ff8fa3";
    var HL = "M60 66 C42 56 36 34 48 20 C60 30 70 44 76 58 Z", HR = "M140 66 C158 56 164 34 152 20 C140 30 130 44 124 58 Z";
    var horn = function (d, id) {
      return '<clipPath id="' + id + '"><path d="' + d + '"/></clipPath><path d="' + d + '" fill="#6cc0f2" stroke="#2f7fbf" stroke-width="2" stroke-linejoin="round"/>' +
        '<path clip-path="url(#' + id + ')" d="M30 30H170M30 43H170M30 56H170" stroke="#c4e8fb" stroke-width="5"/>';
    };
    var foot = function (cx) {
      return '<ellipse cx="' + cx + '" cy="184" rx="26" ry="14" fill="' + FUR + '" stroke="' + EDGE + '" stroke-width="2.5"/>' +
        '<ellipse cx="' + cx + '" cy="187" rx="9" ry="6" fill="#6f3fa5"/><circle cx="' + (cx - 11) + '" cy="178" r="3.4" fill="#6f3fa5"/><circle cx="' + cx + '" cy="175" r="3.4" fill="#6f3fa5"/><circle cx="' + (cx + 11) + '" cy="178" r="3.4" fill="#6f3fa5"/>';
    };
    var body = horn(HL, "hl") + horn(HR, "hr") +
      '<path d="' + fuzz(100, 162, 48, 34, 14, 0.08) + '" fill="' + FUR + '" stroke="' + EDGE + '" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<ellipse cx="100" cy="166" rx="24" ry="22" fill="#e2c8fb"/>' + foot(62) + foot(138) +
      '<path d="' + fuzz(100, 102, 78, 64, 24, 0.07) + '" fill="' + FUR + '" stroke="' + EDGE + '" stroke-width="2.5" stroke-linejoin="round"/>';
    var eye = function (cx, dx, dy) {
      return '<ellipse cx="' + cx + '" cy="102" rx="17" ry="19" fill="#fff" stroke="' + INK + '" stroke-width="2"/>' +
        '<circle cx="' + (cx + dx) + '" cy="' + (104 + dy) + '" r="12" fill="#6b3fa8"/><circle cx="' + (cx + dx) + '" cy="' + (104 + dy) + '" r="8.5" fill="' + INK + '"/>' +
        '<circle cx="' + (cx + dx - 4) + '" cy="' + (99 + dy) + '" r="4" fill="#fff"/><circle cx="' + (cx + dx + 4) + '" cy="' + (109 + dy) + '" r="2" fill="#fff"/>';
    };
    var brow = function (d) { return '<path d="' + d + '" fill="none" stroke="' + EDGE + '" stroke-width="3.5" stroke-linecap="round"/>'; };
    var cheeks = function (o) { return '<ellipse cx="48" cy="124" rx="11" ry="7" fill="' + BLUSH + '" opacity="' + o + '"/><ellipse cx="152" cy="124" rx="11" ry="7" fill="' + BLUSH + '" opacity="' + o + '"/>'; };
    var stroke = function (d) { return '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="4.5" stroke-linecap="round"/>'; };
    var eyes, mouth, extra = "";
    if (level === 1) {
      eyes = eye(72, 1, 0) + eye(128, 1, 0) + brow("M58 74Q70 66 84 72") + brow("M116 72Q130 66 142 74");
      mouth = '<path d="M82 124Q100 152 118 124Z" fill="#8a1f3a" stroke="' + INK + '" stroke-width="2.5" stroke-linejoin="round"/><path d="M91 138Q100 130 109 138Q100 146 91 138Z" fill="' + BLUSH + '"/>' +
        '<path d="M86 125l3 7 4-7zM107 125l4 7 3-7z" fill="#fff"/>';
      extra = cheeks(0.6) + '<path d="M172 44c-9-9-20 3-9 12l9 8 9-8c11-9 0-21-9-12z" fill="none" stroke="#9a4fd0" stroke-width="3" stroke-linejoin="round"/><path d="M186 30l6-5M190 42l7-1" stroke="#9a4fd0" stroke-width="3" stroke-linecap="round"/>';
    } else if (level === 2) {
      eyes = eye(72, 3, 0) + eye(128, 3, 0) + brow("M58 76Q70 70 84 74") + brow("M116 74Q130 70 142 76");
      mouth = stroke("M86 128Q100 140 114 128");
      extra = cheeks(0.45);
    } else if (level === 3) {
      eyes = eye(72, 0, 5) + eye(128, 0, 5) + brow("M58 76L84 76") + brow("M116 76L142 76");
      mouth = stroke("M88 132L112 132");
      extra = cheeks(0.3);
    } else if (level === 4) {
      eyes = eye(72, 0, 6) + eye(128, 0, 6) + brow("M58 80L84 70") + brow("M116 70L142 80");
      mouth = stroke("M86 138Q100 122 114 138");
      extra = cheeks(0.3) + '<path d="M168 66c-6 9-9 14-9 19a9 9 0 0 0 18 0c0-5-3-10-9-19z" fill="#7cc6ff" stroke="#3b8fd6" stroke-width="2"/>';
    } else {
      eyes = '<path d="M55 104Q72 90 89 104M111 104Q128 90 145 104" fill="none" stroke="' + INK + '" stroke-width="5" stroke-linecap="round"/>' + brow("M58 82L84 72") + brow("M116 72L142 82");
      mouth = '<ellipse cx="100" cy="136" rx="14" ry="12" fill="#8a1f3a" stroke="' + INK + '" stroke-width="2.5"/><ellipse cx="100" cy="142" rx="8" ry="5" fill="' + BLUSH + '"/>';
      extra = cheeks(0.3) + '<path d="M66 108Q56 130 62 150Q76 134 76 110Z M134 108Q144 130 138 150Q124 134 124 110Z" fill="#7cc6ff" stroke="#3b8fd6" stroke-width="2" stroke-linejoin="round"/>';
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
    var happyMin = HAPPY_PCT * income;
    if (saldo >= happyMin) return 1;
    if (saldo > RISK_PCT * income) return 2;
    if (saldo >= 0) return 3;
    if (saldo >= -VERY_NEG_PCT * income) return 4;
    return 5;
  }

  function seedExamples() {
    var m = monthKey(new Date());
    state = {
      cats: { exp: [], inc: [] }, fixed: [],
      examples: true,
      budgets: { "Mercado": 600, "Lazer": 250, "Transporte": 200 },
      goals: [{ id: uidGen(), name: "Reserva de emergência", target: 6000, deposits: [{ id: uidGen(), val: 1500, date: m + "-03" }] }],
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
    var fc = el("fxCat").value;
    el("fxCat").innerHTML = allCats("exp").map(function (c) { return "<option>" + esc(c) + "</option>"; }).join("");
    if (allCats("exp").indexOf(fc) >= 0) el("fxCat").value = fc;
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
  function fxActive(f, k) { return k >= f.start && (!f.end || k <= f.end); }
  function fxVal(f, k) {
    if (f.once && f.once[k] != null) return f.once[k];
    var v = f.vals[0].val;
    f.vals.forEach(function (x) { if (x.from <= k) v = x.val; });
    return v;
  }
  function fxDate(f, k) {
    var d = Math.min(f.day, new Date(+k.slice(0, 4), +k.slice(5, 7), 0).getDate());
    return k + "-" + (d < 10 ? "0" : "") + d;
  }
  function prevKey(k) {
    var y = +k.slice(0, 4), m = +k.slice(5, 7) - 1;
    if (m < 1) { m = 12; y--; }
    return y + "-" + (m < 10 ? "0" : "") + m;
  }
  function mY(k) { return k.slice(5, 7) + "/" + k.slice(0, 4); }
  var fixedKey = "";
  function renderFixed() {
    var k = monthKey(view), key = JSON.stringify([state.fixed, k]);
    if (key === fixedKey) return;
    fixedKey = key;
    var mlabel = view.toLocaleDateString("pt-BR", { month: "long" });
    el("fxHint").textContent = "A despesa passa a valer a partir de " + mY(k) + " e se repete todo mês.";
    el("fixedList").innerHTML = state.fixed.length ? state.fixed.map(function (f) {
      var on = fxActive(f, k);
      var info = esc(f.cat) + " · dia " + f.day + (f.end ? " · até " + mY(f.end) : " · sem data final");
      return '<div class="fx" data-fid="' + f.id + '"><div class="fxhead"><b>' + esc(f.name) + '</b><small>' + info + '</small></div>' +
        (on ? '<div class="fxedit"><input type="number" data-fxv inputmode="decimal" min="0" step="0.01" value="' + fxVal(f, k) + '" aria-label="Valor em ' + mlabel + '"><button class="btn" type="button" data-fx-once>Só em ' + mlabel + '</button><button class="btn alt" type="button" data-fx-fwd>Daqui para frente</button></div>'
          : '<small class="hint">Não vale em ' + mY(k) + '.</small>') +
        '<div class="gacts">' + (on ? '<button type="button" data-fx-stop>Parar a partir de ' + mlabel + '</button>' : '') + '<button type="button" data-fx-del>Excluir</button></div></div>';
    }).join("") : '<p class="empty">Nenhuma despesa fixa ainda.</p>';
  }
  el("fxAdd").addEventListener("click", function () {
    var name = el("fxName").value.replace(/["'<>&]/g, "").trim().slice(0, 40), val = parseFloat(el("fxVal").value);
    var day = Math.min(Math.max(parseInt(el("fxDay").value, 10) || 1, 1), 31), end = el("fxEnd").value, start = monthKey(view);
    if (!name || !(val > 0)) { el("fxMsg").textContent = "Informe o nome e o valor."; return; }
    if (end && end < start) { el("fxMsg").textContent = "A data final não pode ser antes de " + mY(start) + "."; return; }
    state.fixed.push({ id: uidGen(), name: name, cat: el("fxCat").value, day: day, start: start, end: end || "", vals: [{ from: start, val: Math.round(val * 100) / 100 }], once: {} });
    ["fxName", "fxVal", "fxDay", "fxEnd"].forEach(function (id) { el(id).value = ""; });
    el("fxMsg").textContent = "Despesa fixa adicionada.";
    save(); render();
  });
  el("fixedList").addEventListener("click", function (e) {
    var t = e.target, card = t.closest && t.closest("[data-fid]");
    if (!card) return;
    var f = state.fixed.filter(function (x) { return x.id === card.getAttribute("data-fid"); })[0];
    if (!f) return;
    var k = monthKey(view), v = Math.round(parseFloat((card.querySelector("[data-fxv]") || {}).value) * 100) / 100;
    if (t.hasAttribute("data-fx-once")) {
      if (!(v >= 0)) return;
      f.once = f.once || {}; f.once[k] = v;
    } else if (t.hasAttribute("data-fx-fwd")) {
      if (!(v >= 0)) return;
      f.vals = f.vals.filter(function (x) { return x.from < k; }); f.vals.push({ from: k, val: v });
      Object.keys(f.once || {}).forEach(function (m) { if (m >= k) delete f.once[m]; });
    } else if (t.hasAttribute("data-fx-stop")) {
      if (prevKey(k) < f.start) state.fixed = state.fixed.filter(function (x) { return x !== f; });
      else f.end = prevKey(k);
    } else if (t.hasAttribute("data-fx-del")) {
      if (!t.classList.contains("sure")) { t.textContent = "Confirmar?"; t.classList.add("sure"); return; }
      state.fixed = state.fixed.filter(function (x) { return x !== f; });
    } else return;
    save(); render();
  });
  el("fixedList").addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.hasAttribute("data-fxv")) { e.preventDefault(); e.target.closest("[data-fid]").querySelector("[data-fx-once]").click(); }
  });
  function monthTx() {
    var k = monthKey(view);
    var list = state.tx.filter(function (t) { return t.date.slice(0, 7) === k; });
    state.fixed.forEach(function (f) {
      if (fxActive(f, k)) list.push({ id: "fx-" + f.id, type: "exp", desc: f.name, val: fxVal(f, k), cat: f.cat, date: fxDate(f, k), fixed: true });
    });
    return list.sort(function (a, b) { return b.date.localeCompare(a.date); });
  }

  function setVal(id, v) { var n = el(id); if (document.activeElement !== n) n.value = v; }
  function savedIn(key) {
    var t = 0;
    state.goals.forEach(function (g) { g.deposits.forEach(function (d) { if (d.date.slice(0, 7) === key) t += d.val; }); });
    return t;
  }
  function heart(x, y, s, c) { return '<path transform="translate(' + x + ' ' + y + ') scale(' + s + ')" d="M0 8C-14-4-8-14 0-6C8-14 14-4 0 8Z" fill="none" stroke="' + c + '" stroke-width="2.2" stroke-linejoin="round"/>'; }
  function leaf(x, y, rot, l, fill) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ')"><path d="M0 0C' + l * .3 + ' ' + -l * .45 + ' ' + l * .8 + ' ' + -l * .45 + ' ' + l + ' 0C' + l * .8 + ' ' + l * .45 + ' ' + l * .3 + ' ' + l * .45 + ' 0 0Z" fill="' + fill + '" stroke="#7a4fc0" stroke-width="2" stroke-linejoin="round"/><path d="M2 0H' + l * .8 + '" stroke="#7a4fc0" stroke-width="1.5" opacity=".5"/></g>';
  }
  function pface(cx, cy, k, sad) {
    var ink = "#1a1030", g = '<g transform="translate(' + cx + ' ' + cy + ') scale(' + k + ')">';
    [-20, 20].forEach(function (x) {
      g += '<ellipse cx="' + x + '" rx="12" ry="13" fill="#fff" stroke="' + ink + '" stroke-width="1.6"/><circle cx="' + x + '" cy="2" r="8.5" fill="#6b3fa8"/><circle cx="' + x + '" cy="2" r="6" fill="' + ink + '"/><circle cx="' + (x - 3) + '" cy="-2" r="3" fill="#fff"/>';
    });
    g += sad ? '<path d="M-9 22q9-9 18 0" fill="none" stroke="' + ink + '" stroke-width="3" stroke-linecap="round"/><path d="M-34-17l15 7M34-17l-15 7" stroke="#7a4fc0" stroke-width="3" stroke-linecap="round"/><path d="M-26 12c-4 6-5 9-5 11a5 5 0 0 0 10 0c0-2-1-5-5-11z" fill="#7cc6ff"/>'
      : '<path d="M-9 14q9 15 18 0z" fill="#8a1f3a" stroke="' + ink + '" stroke-width="1.6" stroke-linejoin="round"/><path d="M-32-17q8-6 16-1M16-18q8-5 16 1" fill="none" stroke="#7a4fc0" stroke-width="3" stroke-linecap="round"/>';
    return g + '<ellipse cx="-32" cy="15" rx="8" ry="5" fill="#ff8fa3" opacity=".6"/><ellipse cx="32" cy="15" rx="8" ry="5" fill="#ff8fa3" opacity=".6"/></g>';
  }
  var STAGE_NAMES = ["Broto murchinho", "Broto saudável", "Mudinha", "Muda crescida", "Arvorezinha", "Árvore bonita", "Árvore grande", "Você conseguiu!"];
  function stageOf(pct, total) {
    if (total <= 0) return 0;
    return pct >= 100 ? 7 : pct >= 90 ? 6 : pct >= 70 ? 5 : pct >= 50 ? 4 : pct >= 30 ? 3 : pct >= 10 ? 2 : 1;
  }
  function plant(st) {
    var F = "#b784f0", L = "#cfaaf9", E = "#7a4fc0", H = "#9a4fd0", i;
    var s = '<ellipse cx="100" cy="188" rx="70" ry="9" fill="#a47fd8"/><path d="M44 188q8-14 24-9q8-10 22-6q12-9 26 3q14-5 24 9q10-2 16 3z" fill="#8f66c9" stroke="#6f4aa8" stroke-width="2" stroke-linejoin="round"/>';
    if (st <= 3) {
      var kb = st === 0 ? 1 : [1, .8, .72][st - 1], by = 184 - 62 * kb, top = [0, 76, 58, 40][st];
      var stem = function (d) { return '<path d="' + d + '" fill="none" stroke="' + E + '" stroke-width="10" stroke-linecap="round"/><path d="' + d + '" fill="none" stroke="' + F + '" stroke-width="6" stroke-linecap="round"/>'; };
      if (st === 0) s += stem("M100 132C100 104 96 88 116 80") + leaf(116, 80, 72, 40, "#a79bb8") + leaf(100, 112, 160, 34, "#a79bb8");
      else {
        s += stem("M100 " + (by + 6) + "V" + top);
        s += leaf(100, top + 2, -35, 30 + st * 5, L) + leaf(100, top + 2, -145, 30 + st * 5, L);
        for (i = 1; i < st; i++) s += leaf(100, top + 24 * i, -22, 24 + i * 4, F) + leaf(100, top + 24 * i, -158, 24 + i * 4, F);
        s += heart(44, 120, 1, H) + heart(158, 104, 1.1, H);
      }
      s += '<g transform="translate(100 184) scale(' + kb + ')"><path d="M-38-6C-50-40-26-62 0-62C26-62 50-40 38-6C34 4-34 4-38-6Z" fill="' + (st === 0 ? "#b995d9" : F) + '" stroke="' + E + '" stroke-width="2.5" stroke-linejoin="round"/>' +
        (st === 0 ? '<ellipse cx="22" cy="-40" rx="12" ry="7" fill="#8f8199" opacity=".5"/><ellipse cx="-24" cy="-14" rx="10" ry="6" fill="#8f8199" opacity=".45"/>' : '') + '</g>';
      s += pface(100, 184 - 28 * kb, .72 * kb, st === 0);
    } else {
      var r = [0, 0, 0, 0, 34, 46, 56, 60][st], tH = [0, 0, 0, 0, 44, 52, 58, 62][st], cy = 186 - tH - r * .35, w = 12 + st * 2;
      s += '<path d="M' + (100 - w) + ' 188Q' + (100 - w * .5) + ' 164 ' + (100 - w * .45) + ' ' + (186 - tH) + 'H' + (100 + w * .45) + 'Q' + (100 + w * .5) + ' 164 ' + (100 + w) + ' 188Z" fill="#a56fe0" stroke="' + E + '" stroke-width="2.5" stroke-linejoin="round"/>';
      if (st === 7) s += heart(100, 176, .9, H);
      s += '<path d="' + fuzz(100, cy, r * 1.08, r * .92, 12 + st * 2, .07) + '" fill="' + F + '" stroke="' + E + '" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="' + (100 - r * .25) + '" cy="' + (cy - r * .5) + '" rx="' + r * .35 + '" ry="' + r * .16 + '" fill="' + L + '" opacity=".6"/>';
      var pos = [[-.55, -.4, -40], [.52, -.5, 30], [.72, .12, -10], [-.72, .25, 20]];
      for (i = 0; i < (st === 4 ? 0 : st - 3); i++) s += leaf(100 + pos[i][0] * r, cy + pos[i][1] * r, pos[i][2], r * .3, "#8fd0f6").replace(/#7a4fc0/g, "#3b8fd6");
      s += pface(100, cy + r * .1, .5 + r / 110, false);
      if (st >= 5) s += heart(38, 60, 1.2, H);
      if (st >= 6) s += heart(164, 52, 1.4, H);
      if (st === 7) {
        s += heart(30, 128, 1.1, H) + heart(172, 118, 1.2, H);
        [[62, 62], [140, 60], [112, 40]].forEach(function (p) { s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4" fill="#ff8fa3"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.5" fill="#f2c14e"/>'; });
        s += '<path d="M24 80l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM176 78l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#f2c14e"/>';
      }
    }
    return '<svg viewBox="0 0 200 200" role="img" aria-label="' + STAGE_NAMES[st] + '">' + s + '</svg>';
  }
  var goalsKey = "";
  function renderGoal() {
    var key = JSON.stringify(state.goals);
    if (key === goalsKey && el("goals").firstChild) return;
    goalsKey = key;
    el("goals").innerHTML = state.goals.length ? state.goals.map(function (g) {
      var total = g.deposits.reduce(function (a, d) { return a + d.val; }, 0), target = Number(g.target) || 0;
      var pct = target ? Math.min(total / target * 100, 100) : 0, st = stageOf(pct, total);
      var note = pct >= 100 ? "Meta alcançada! Parabéns." : "Faltam " + brl.format(Math.max(target - total, 0)) + " para chegar lá.";
      var last = g.deposits.length ? g.deposits[g.deposits.length - 1] : null;
      if (last && pct < 100) note += " Último: " + brl.format(last.val) + " em " + last.date.slice(8, 10) + "/" + last.date.slice(5, 7) + ".";
      return '<article class="goal" data-gid="' + g.id + '"><div class="gplant">' + plant(st) + '</div><div class="ginfo">' +
        '<div class="ghead"><h3>' + esc(g.name) + '</h3><span class="gstage">' + STAGE_NAMES[st] + '</span></div>' +
        '<div class="bar-head"><span class="num">' + brl.format(total) + " de " + brl.format(target) + '</span><span class="num">' + pct.toFixed(0) + '%</span></div>' +
        '<div class="track"><div class="fill" style="width:' + pct + '%"></div></div><small class="hint">' + note + '</small>' +
        '<div class="gadd"><input type="number" data-dep inputmode="decimal" min="0" step="0.01" placeholder="Valor guardado (R$)" aria-label="Valor guardado"><button class="btn" type="button" data-dep-add>Adicionar</button></div>' +
        '<div class="gacts">' + (last ? '<button type="button" data-undo>Desfazer último</button>' : '') + '<button type="button" data-del>Excluir meta</button></div></div></article>';
    }).join("") : '<p class="empty">Você ainda não tem metas. Crie a primeira acima.</p>';
  }
  el("gAdd").addEventListener("click", function () {
    var name = el("gName").value.replace(/["'<>&]/g, "").trim().slice(0, 40), target = parseFloat(el("gTarget").value) || 0;
    if (!name || target <= 0) { el("gMsg").textContent = "Informe o nome e o valor da meta."; return; }
    state.goals.push({ id: uidGen(), name: name, target: target, deposits: [] });
    el("gName").value = ""; el("gTarget").value = ""; el("gMsg").textContent = "";
    save(); renderGoal(); render();
  });
  el("goals").addEventListener("click", function (e) {
    var t = e.target, card = t.closest && t.closest("[data-gid]");
    if (!card) return;
    var g = state.goals.filter(function (x) { return x.id === card.getAttribute("data-gid"); })[0];
    if (!g) return;
    if (t.hasAttribute("data-dep-add")) {
      var v = parseFloat(card.querySelector("[data-dep]").value);
      if (!(v > 0)) return;
      g.deposits.push({ id: uidGen(), val: Math.round(v * 100) / 100, date: ymd(new Date()) });
      save(); renderGoal(); render();
    } else if (t.hasAttribute("data-undo")) {
      g.deposits.pop(); save(); renderGoal(); render();
    } else if (t.hasAttribute("data-del")) {
      if (t.classList.contains("sure")) { state.goals = state.goals.filter(function (x) { return x !== g; }); save(); renderGoal(); render(); }
      else { t.textContent = "Confirmar?"; t.classList.add("sure"); }
    }
  });
  el("goals").addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.hasAttribute("data-dep")) { e.preventDefault(); e.target.closest("[data-gid]").querySelector("[data-dep-add]").click(); }
  });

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

    renderFixed();
    var mon = savedIn(monthKey(view));
    var left = inc - mon - out;
    el("spendVal").textContent = brl.format(left);
    el("spend").className = "spend" + (left < 0 ? " neg" : "");
    el("spendCalc").textContent = "Receitas " + brl.format(inc) + " − guardado " + brl.format(mon) + " − despesas " + brl.format(out);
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
        (t.fixed ? '<span class="fixtag">Fixa</span>' : '<button class="del" data-id="' + t.id + '">Excluir</button>') + '</div>';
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
    state.budgets = {}; state.goals = [];
    state.examples = false; save(); renderGoal(); render();
  };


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
