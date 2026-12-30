/* NX Digital — site em português, espanhol e inglês.
   As páginas continuam escritas em português. Quando a pessoa clica na bandeira (ou abre com ?lang=es / ?lang=en),
   este arquivo troca os textos pelos de /assets/nx-i18n-es.json e /assets/nx-i18n-en.json. Texto que não estiver lá fica em português.
   Entra em todas as páginas públicas pelo tools/build.mjs.
   Também cuida do mascote correndo nos botões que levam para a /agenda (1,4 segundo, do clique até a página). */
(function () {
  'use strict';
  var D = document, R = D.documentElement, C = window.nxI18n || {}, LANGS = { pt: 1, es: 1, en: 1 };
  var L = 'pt', dic = null, cache = {}, ocupado = false;
  var tem = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  /* ---------- textos que mudam sozinhos: datas, valores e quantidades ---------- */
  var MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var MC = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var DS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  var DC = ['DOM.', 'SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.'];
  var F = {
    es: {
      mes: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
      mc: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
      ds: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
      dc: ['DOM.', 'LUN.', 'MAR.', 'MIÉ.', 'JUE.', 'VIE.', 'SÁB.'],
      hoje: 'hoy', 'amanhã': 'mañana', as: ' a las ', dia: function (d, m) { return d + ' ' + m; },
      longa: function (d, m, a) { return d + ' de ' + m + ' de ' + a; }, livre: ' – horarios libres',
      prox: 'Próximo horario: ', proxd: 'Próximo horario disponible: ', porMes: '/mes', num: function (s) { return s; },
      us: function (n) { return n + ' usuarios'; }, ate: 'Hasta ', porUs: ' por usuario', plano: function (n) { return 'Plan de ' + n + ' meses'; },
      meses: function (n) { return n + ' meses'; }, api: function (n, t) { return 'Hasta ' + n + ' números API ' + (t === 'comum' ? 'común' : 'oficial'); }
    },
    en: {
      mes: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
      mc: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      ds: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      dc: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
      hoje: 'today', 'amanhã': 'tomorrow', as: ' at ', dia: function (d, m) { return m + ' ' + Number(d); },
      longa: function (d, m, a) { return m + ' ' + d + ', ' + a; }, livre: ' – times available',
      prox: 'Next available: ', proxd: 'Next available time: ', porMes: '/month',
      num: function (s) { return s.replace(/[.,]/g, function (c) { return c === '.' ? ',' : '.'; }); },
      us: function (n) { return n + ' users'; }, ate: 'Up to ', porUs: ' per user', plano: function (n) { return n + '-month plan'; },
      meses: function (n) { return n + ' months'; }, api: function (n, t) { return 'Up to ' + n + ' ' + (t === 'comum' ? 'regular' : 'official') + ' API numbers'; }
    }
  };
  var RX = {
    quando: new RegExp('^(Próximo horário: |Próximo horário disponível: )?(?:(' + DS.join('|') + '|hoje|amanhã)(?:, )?)?(?:(\\d\\d) (' + MC.join('|') + '))? ?às (\\d\\d:\\d\\d)$'),
    longa: new RegExp('^(\\d{1,2}) de (' + MES.join('|') + ') de (\\d{4})(.*)$')
  };
  function regra(t) {
    var f = F[L], m, i;
    if (!f || t.length > 90) return null;
    if ((i = DS.indexOf(t.replace(/,$/, ''))) >= 0) return f.ds[i] + (/,$/.test(t) ? ',' : '');
    if ((i = MES.indexOf(t)) >= 0) return f.mes[i];
    if ((i = DC.indexOf(t)) >= 0) return f.dc[i];
    if (/^[A-Z]{3}\.$/.test(t) && (i = MC.indexOf(t.slice(0, 3).toLowerCase())) >= 0) return f.mc[i].toUpperCase() + '.';
    if ((m = RX.quando.exec(t))) {
      var o = m[1] ? (m[1].length > 20 ? f.proxd : f.prox) : '', d = m[2] ? (f[m[2]] || f.ds[DS.indexOf(m[2])]) : '';
      if (m[3]) d += (d ? ', ' : '') + f.dia(m[3], f.mc[MC.indexOf(m[4])]);
      return o + (d ? d + f.as : f.as.trim() + ' ') + m[5];
    }
    if ((m = RX.longa.exec(t))) return f.longa(m[1], f.mes[MES.indexOf(m[2])], m[3]) + m[4].replace(' – horários livres', f.livre);
    if ((m = /^(-?R\$ )([\d.]+(?:,\d\d)?)(\/mês| por usuário)?$/.exec(t))) return m[1] + f.num(m[2]) + (m[3] ? (m[3] === '/mês' ? f.porMes : f.porUs) : '');
    if ((m = /^(Até )?(\d+) usuários$/.exec(t))) return (m[1] ? f.ate : '') + f.us(m[2]);
    if ((m = /^Até (\d+) números API (comum|oficial)$/.exec(t))) return f.api(m[1], m[2]);
    if ((m = /^Plano de (\d+) meses$/.exec(t))) return f.plano(m[1]);
    if ((m = /^(\d+) meses$/.exec(t))) return f.meses(m[1]);
    return null;
  }
  function tr(t) { return tem(dic, t) ? dic[t] : regra(t); }

  /* ---------- troca dos textos na página (guarda sempre o original em português) ---------- */
  var orig = new WeakMap(), ATR = ['placeholder', 'aria-label', 'title', 'alt'], PULA = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, TEXTAREA: 1, 'X-DC': 1 };
  var limpa = function (s) { return s.replace(/\s+/g, ' ').trim(); };
  // frase quebrada em pedaços: a chave "pedaço|próximo pedaço" vale mais que a do pedaço sozinho
  function vizinho(n) { var x = n.nextSibling || n.parentNode && n.parentNode.nextSibling; while (x && x.nodeType === 1) x = x.firstChild; if (!x || x.nodeType !== 3) return ''; var o = orig.get(x); return limpa(o && o.out === x.nodeValue ? o.pt : x.nodeValue); }
  function troca(raw, n) {
    if (L === 'pt') return raw;
    var k = limpa(raw), c = n && k && k.length < 40 ? k + '|' + vizinho(n) : '', v = c && tem(dic, c) ? dic[c] : k && tr(k);
    return v || v === '' ? raw.match(/^\s*/)[0] + v + (v ? raw.match(/\s*$/)[0] : '') : raw;
  }
  function texto(n) {
    var raw = n.nodeValue; if (!raw || !/\S/.test(raw)) return;
    var o = orig.get(n); if (o && o.out === raw) raw = o.pt;
    var p = n.parentNode, out = troca(raw, n);
    if (p && p.nodeName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', raw.trim()); // o formulário continua enviando em português
    if (out !== raw || o) orig.set(n, { pt: raw, out: out });
    if (n.nodeValue !== out) n.nodeValue = out;
  }
  function atributos(e) {
    for (var i = 0; i < ATR.length; i++) {
      var a = ATR[i], raw = e.getAttribute(a); if (!raw) continue;
      var o = orig.get(e) || {}; if (o[a] && o[a].out === raw) raw = o[a].pt;
      var out = troca(raw);
      if (out !== raw || o[a]) { o[a] = { pt: raw, out: out }; orig.set(e, o); }
      if (e.getAttribute(a) !== out) e.setAttribute(a, out);
    }
  }
  function anda(raiz) {
    if (raiz.nodeType === 3) { var p = raiz.parentElement; if (p && !PULA[p.nodeName] && !p.closest('x-dc')) texto(raiz); return; }
    if (raiz.nodeType !== 1 || PULA[raiz.nodeName] && raiz.nodeName !== 'TEXTAREA' || raiz.closest('x-dc')) return;
    atributos(raiz); if (raiz.nodeName === 'TEXTAREA') return;
    var w = D.createTreeWalker(raiz, 5, { acceptNode: function (n) { return PULA[n.nodeName] ? (n.nodeName === 'TEXTAREA' ? 1 : 2) : 1; } }), n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) { if (n.parentNode.nodeName !== 'TEXTAREA') texto(n); } else atributos(n); }
  }
  var vigia = new MutationObserver(function (l) {
    for (var i = 0; i < l.length; i++) {
      var r = l[i];
      if (r.type === 'childList') { for (var j = 0; j < r.addedNodes.length; j++) if (r.addedNodes[j].isConnected) anda(r.addedNodes[j]); }
      else if (r.type === 'attributes') { if (!PULA[r.target.nodeName] || r.target.nodeName === 'TEXTAREA') atributos(r.target); }
      else anda(r.target);
    }
  });
  function aplica(l) {
    L = l; dic = cache[l] || {};
    vigia.disconnect();
    R.lang = l === 'pt' ? 'pt-BR' : l;
    if (l === 'pt') R.removeAttribute('data-nx-lang'); else R.setAttribute('data-nx-lang', l);
    anda(R);
    if (l !== 'pt') vigia.observe(R, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATR });
  }
  function carrega(l) {
    if (l === 'pt' || cache[l]) return Promise.resolve();
    var p = C.pre && C.lang === l ? C.pre : fetch('/assets/nx-i18n-' + l + '.json' + (C.v ? '?v=' + C.v : '')).then(function (r) { if (!r.ok) throw r.status; return r.json(); });
    C.pre = null;
    return p.then(function (j) { cache[l] = j; });
  }

  /* ---------- mascote correndo enquanto troca ---------- */
  var FRASE = { pt: 'Voltando para o português…', es: 'Cambiando a español…', en: 'Switching to English…' };
  function mostra(frase) {
    var t = D.getElementById('nx-tr-t') || D.createElement('div'); t.id = 'nx-tr-t'; t.setAttribute('role', 'status'); t.textContent = frase;
    D.body.appendChild(t); R.classList.remove('nx-tr-fim'); R.classList.add('nx-tr');
  }
  function some() {
    clearTimeout(C.t);
    if (!R.classList.contains('nx-tr')) return;
    R.classList.add('nx-tr-fim');
    setTimeout(function () { R.classList.remove('nx-tr', 'nx-tr-fim'); var t = D.getElementById('nx-tr-t'); if (t) t.remove(); }, 380);
  }
  var espera = function (ms) { return new Promise(function (ok) { setTimeout(ok, Math.max(0, ms)); }); };

  function muda(l) {
    if (!LANGS[l] || l === L || ocupado) return;
    ocupado = true;
    var t0 = Date.now(), parado = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
    mostra(FRASE[l]);
    if (R.classList.contains('nx-menu')) D.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    if (R.classList.contains('mopen')) { var b = D.querySelector('.bg'); if (b) b.click(); }
    Promise.all([carrega(l), espera(350), Promise.race([lobo().then(function () { t0 = Date.now(); }), espera(2500)])]).then(function () {
      aplica(l);
      try { localStorage.setItem('nx-lang', l); } catch (e) {}
      if (/[?&]lang=/.test(location.search)) try { var u = new URL(location.href); u.searchParams.delete('lang'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) {}
      return espera((parado ? 700 : 2000) - (Date.now() - t0));
    }).catch(function () {}).then(function () { some(); ocupado = false; });
  }

  /* ---------- bandeiras ---------- */
  var NOME = { 'Português': 'pt', 'Español': 'es', 'English': 'en' }, SEL = '[data-nx-bt],button[title="Português"],button[title="Español"],button[title="English"],.fl[title]';
  var idioma = function (e) { return e.getAttribute('data-nx-bt') || NOME[e.getAttribute('title')]; };
  var SVG = {
    pt: '<svg width="26" height="19" viewBox="0 0 26 19"><rect width="26" height="19" fill="#009c3b"/><path d="M13 2.5 23.5 9.5 13 16.5 2.5 9.5Z" fill="#ffdf00"/><circle cx="13" cy="9.5" r="3.4" fill="#002776"/></svg>',
    es: '<svg width="26" height="19" viewBox="0 0 26 19"><rect width="26" height="19" fill="#c60b1e"/><rect y="4.75" width="26" height="9.5" fill="#ffc400"/></svg>',
    en: '<svg width="26" height="19" viewBox="0 0 26 19"><rect width="26" height="19" fill="#fff"/><path d="M0 .73h26M0 3.65h26M0 6.58h26M0 9.5h26M0 12.42h26M0 15.35h26M0 18.27h26" stroke="#b22234" stroke-width="1.46"/><rect width="11.5" height="10.2" fill="#3c3b6e"/></svg>'
  };
  function grupo(cls) {
    var g = D.createElement('div'); g.className = 'nx-fls ' + cls;
    ['pt', 'es', 'en'].forEach(function (l) {
      var b = D.createElement('button'), n = { pt: 'Português', es: 'Español', en: 'English' }[l];
      b.type = 'button'; b.setAttribute('data-nx-bt', l); b.title = n; b.setAttribute('aria-label', n); b.innerHTML = SVG[l]; g.appendChild(b);
    });
    return g;
  }
  function poe() {
    // /planos esconde as bandeiras do topo no celular: ficam dentro do menu. /agenda não tem cabeçalho: canto de cima da página
    var m = D.getElementById('mob'); if (m && !m.querySelector('.nx-fls')) m.appendChild(grupo('nx-fls-mob'));
    var h = D.querySelector('.hero > .wrap > a > img.logo'); h = h && h.parentNode;
    if (h && !h.parentNode.querySelector(':scope > .nx-fls')) h.insertAdjacentElement('afterend', grupo('nx-fls-topo'));
    [].forEach.call(D.querySelectorAll('span.fl[title]'), function (s) { if (!s.hasAttribute('tabindex')) { s.tabIndex = 0; s.setAttribute('role', 'button'); s.setAttribute('aria-label', s.title); } });
  }
  D.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var b = t.closest(SEL); if (b) { e.preventDefault(); muda(idioma(b)); return; }
    // WhatsApp: a mensagem pronta também sai no idioma da pessoa
    var a = L !== 'pt' && t.closest('a[href*="wa.me/"]');
    if (a) { var antes = a.getAttribute('href'); a.setAttribute('href', zap(antes)); setTimeout(function () { a.setAttribute('href', antes); }, 0); }
  }, true);
  D.addEventListener('keydown', function (e) { var b = (e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('span.fl[title]'); if (b) { e.preventDefault(); muda(idioma(b)); } });
  D.addEventListener('pointerover', function (e) {
    var b = e.target.closest && e.target.closest(SEL), l = b && idioma(b);
    if (l && l !== L) { carrega(l).catch(function () {}); lobo(); }
  }, { passive: true });
  // o mascote é baixado com a página já pronta, para estar na mão quando clicarem
  function lobo() {
    if (!lobo.p) lobo.p = new Promise(function (ok) { var i = new Image(); i.onload = i.onerror = ok; i.src = '/assets/mascote-correndo.webp' + (C.v ? '?v=' + C.v : ''); });
    return lobo.p;
  }
  /* ---------- botões que levam para a /agenda ---------- */
  // clique -> mascote na hora -> /agenda abre em SAI ms -> lá ele termina a corrida e some em FIM ms (+0,4 s de saída = 1,4 s no total)
  var SAI = 550, FIM = 1000, AGENDA = { pt: 'Abrindo a agenda…', es: 'Abriendo la agenda…', en: 'Opening the calendar…' };
  function vaiDemo(a) { return a && a.origin === location.origin && /^\/agenda\/?$/.test(a.pathname) && !/^\/agenda\/?$/.test(location.pathname) && (!a.target || a.target === '_self') && !a.hasAttribute('download'); }
  function adianta() { if (adianta.ok) return; adianta.ok = 1; var k = D.createElement('link'); k.rel = 'prefetch'; k.href = '/agenda'; D.head.appendChild(k); }
  D.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !vaiDemo(a)) return;
    if (window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    e.preventDefault(); if (ocupado) return; ocupado = true;
    var url = a.href, t0 = Date.now();
    lobo(); adianta(); mostra(AGENDA[L]);
    setTimeout(function () { try { sessionStorage.setItem('nx-corre', t0); } catch (x) {} location.href = url; }, SAI);
  });
  ['pointerover', 'touchstart'].forEach(function (ev) { D.addEventListener(ev, function (e) { if (vaiDemo(e.target.closest && e.target.closest('a[href]'))) { lobo(); adianta(); } }, { passive: true }); });
  // voltou pelo botão do navegador: a página guardada reaparece sem o mascote por cima
  window.addEventListener('pageshow', function (e) { if (!e.persisted) return; ocupado = false; R.classList.remove('nx-tr', 'nx-tr-fim'); var t = D.getElementById('nx-tr-t'); if (t) t.remove(); });

  function deixaPronto() { setTimeout(function () { var n = navigator.connection; if (!(n && n.saveData)) (window.requestIdleCallback || setTimeout)(lobo); }, 1200); }
  if (D.readyState === 'complete') deixaPronto(); else window.addEventListener('load', deixaPronto);

  function zap(u) {
    try {
      var x = new URL(u), q = x.searchParams.get('text'); if (!/(^|\.)wa\.me$/.test(x.hostname) || !q) return u;
      var sup = x.pathname.indexOf('5548936180186') >= 0, pg = location.pathname === '/' ? '' : ' (' + location.pathname + ')', l = q.split('\n');
      l[0] = L === 'es' ? '¡Hola! Vengo del sitio de NX Digital' + pg + (sup ? ' y necesito soporte.' : ' y me gustaría hablar con un especialista.')
        : 'Hi! I came from the NX Digital website' + pg + (sup ? ' and I need support.' : ' and I would like to talk to a specialist.');
      for (var i = 1; i < l.length; i++) { var m = /^([^:]+)(: ?[\s\S]*)$/.exec(l[i]); if (m) l[i] = (tr(m[1].trim()) || m[1]) + m[2]; }
      return x.origin + x.pathname + '?text=' + encodeURIComponent(l.join('\n'));
    } catch (e) { return u; }
  }
  var abre = window.open; window.open = function (u) { var a = [].slice.call(arguments); if (L !== 'pt' && u && String(u).indexOf('wa.me/') >= 0) a[0] = zap(String(u)); return abre.apply(window, a); };
  var avisa = window.alert; window.alert = function (m) { return avisa.call(window, L !== 'pt' && dic && tr(String(m)) || m); };

  /* ---------- página aberta já em espanhol ou inglês ---------- */
  function inicio() {
    poe();
    var resto = function () { return espera(C.corre ? FIM - (Date.now() - C.corre) : 700 - performance.now()); };   // 700: corre só o suficiente para não parecer um piscar
    if (C.lang !== 'es' && C.lang !== 'en') { if (C.corre) resto().then(some); return; }
    ocupado = true;
    carrega(C.lang).then(function () {
      aplica(C.lang);
      return resto();
    }).catch(function () { R.removeAttribute('data-nx-lang'); }).then(function () { some(); ocupado = false; });
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', inicio); else inicio();
  window.nxLingua = muda;
})();
