/* ViBES project page: interactive charts (vanilla JS, no dependencies).
   Data: static/js/data.js (window.VB), taken from the paper's tables and figure data files. */
(function () {
  'use strict';
  var VB = window.VB, NS = 'http://www.w3.org/2000/svg';
  var COL = {
    'Closed-book': '#9aa5b1', 'One-shot RAG': '#cc3311', 'RAG-SFT': '#b3a100', 'Agent, zero-shot': '#f4a81d', 'Agent + SFT': '#ee7733',
    'DeepEyes + cards': '#b08968', 'Qwen2.5-VL': '#7d8794', 'Qwen2.5-VL-32B-AWQ': '#5f6b7a', 'DeepEyes weights': '#a0703c',
    'MMSearch-R1 weights': '#12b3a0', 'SenseNova-MARS weights': '#aa3377',
    'ViBES': '#0077bb', 'ViBES + learned box': '#33bbee', 'ViBES-Lens': '#0b3d91'
  };
  var ACT = { R: ['Retrieve', '#12b3a0'], I: ['Inspect', '#f4a81d'], C: ['Crop', '#e83e8c'] };
  var DSCOL = { 'MC-Search': '#aa3377', 'WebQA': '#009988', 'SAGE': '#ee9911' };
  var ours = function (n) { return n.indexOf('ViBES') === 0; };

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function h(tag, attrs, html) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }
  function s(tag, attrs, text) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; }
  function f1(v) { return (Math.round(v * 10) / 10).toFixed(1); }
  function sgn(v) { return (v >= 0 ? '+' : '−') + f1(Math.abs(v)); }

  var tip = h('div', { class: 'vb-tip', role: 'status' }); document.body.appendChild(tip);
  function showTip(ev, html) {
    tip.innerHTML = html; tip.classList.add('on');
    var x = ev.clientX, y = ev.clientY, w = tip.offsetWidth, hh = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x + 14)) + 'px';
    tip.style.top = (y - hh - 12 < 8 ? y + 18 : y - hh - 12) + 'px';
  }
  function hideTip() { tip.classList.remove('on'); }
  function bindTip(el, fn) {
    el.addEventListener('pointermove', function (ev) { showTip(ev, fn(ev)); });
    el.addEventListener('pointerleave', hideTip);
    el.addEventListener('click', function (ev) { showTip(ev, fn(ev)); });
  }
  function seg(host, opts, cur, onPick, label) {
    var box = h('div', { class: 'seg', role: 'group', 'aria-label': label });
    opts.forEach(function (o) {
      var b = h('button', { type: 'button', class: o === cur ? 'on' : '' }, o);
      b.addEventListener('click', function () { box.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); onPick(o); });
      box.appendChild(b);
    });
    host.appendChild(box); return box;
  }
  function responsive(host, draw) {
    var last = 0;
    function run() { var w = host.clientWidth; if (w && Math.abs(w - last) > 4) { last = w; draw(w); } }
    run(); if ('ResizeObserver' in window) new ResizeObserver(run).observe(host); else window.addEventListener('resize', run);
    return function () { last = 0; run(); };
  }
  /* autoplay: runs while the visual is on screen; hovering pauses it, a click or key press hands control to the reader */
  var STILL = window.__still || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function autoplay(host, start, stop) {
    if (STILL || !('IntersectionObserver' in window)) return;
    var ok = true, vis = false, over = false;
    function sync() { if (!ok) return; if (vis && !over) start(); else stop(); }
    new IntersectionObserver(function (es) { vis = es[0].isIntersecting; sync(); }, { threshold: .1 }).observe(host);
    host.addEventListener('pointerenter', function (ev) { if (ev.pointerType === 'mouse') { over = true; sync(); } });
    host.addEventListener('pointerleave', function () { over = false; sync(); });
    host.addEventListener('pointerdown', function (ev) { if (ev.isTrusted) ok = false; }, true);
    host.addEventListener('keydown', function (ev) { if (ev.isTrusted) ok = false; }, true);
  }
  function autocycle(host, box, ms) {
    var t = null;
    autoplay(host, function () { if (!t) t = setInterval(function () {
      var bs = box.querySelectorAll('button'), i = 0; bs.forEach(function (b, k) { if (b.classList.contains('on')) i = k; }); bs[(i + 1) % bs.length].click();
    }, ms || 3800); }, function () { clearInterval(t); t = null; });
  }
  function axis(svg, x0, x1, y0, y1, xt, yt, xl, yl) {
    yt.forEach(function (t) {
      svg.appendChild(s('line', { x1: x0, x2: x1, y1: t[0], y2: t[0], class: 'grid' }));
      svg.appendChild(s('text', { x: x0 - 6, y: t[0] + 4, 'text-anchor': 'end', class: 'tick' }, t[1]));
    });
    xt.forEach(function (t) { svg.appendChild(s('text', { x: t[0], y: y1 + 16, 'text-anchor': 'middle', class: 'tick' }, t[1])); });
    svg.appendChild(s('line', { x1: x0, x2: x1, y1: y1, y2: y1, class: 'ax' }));
    if (xl) svg.appendChild(s('text', { x: (x0 + x1) / 2, y: y1 + 34, 'text-anchor': 'middle', class: 'lab' }, xl));
    if (yl) svg.appendChild(s('text', { x: 12, y: (y0 + y1) / 2, 'text-anchor': 'middle', class: 'lab', transform: 'rotate(-90 12 ' + (y0 + y1) / 2 + ')' }, yl));
  }

  /* ---------- 1. accuracy explorer ---------- */
  (function () {
    var host = $('chart-acc'); if (!host) return;
    var ds = 'SAGE', set = '8B', SETS = ['8B', '4B', 'pi', 'OpenCode'];
    var ctl = h('div', { class: 'ctl' }); host.appendChild(ctl);
    var cyc = seg(ctl, ['MC-Search', 'WebQA', 'SAGE'], ds, function (o) { ds = o; draw(); }, 'Benchmark');
    autocycle(host, cyc, 4200);
    seg(ctl, SETS, set, function (o) { set = o; draw(); }, 'Model size or harness');
    var list = h('div', { class: 'rank' }); host.appendChild(list);
    var note = h('p', { class: 'chart-note' }); host.appendChild(note);
    var rows = {};
    VB.table.forEach(function (r) {
      var row = h('div', { class: 'rk' + (ours(r.name) ? ' ours' : '') },
        '<div class="nm">' + r.name + '</div><div class="tr"><div class="b" style="background:' + COL[r.name] + '"></div><span class="v"></span></div>');
      rows[r.name] = row; list.appendChild(row);
      bindTip(row, function () {
        var i = SETS.indexOf(set), v = r.v[ds][i], base = VB.table[1].v[ds][i];
        return '<b>' + r.name + '</b><br>' + ds + ', ' + (i < 2 ? set + ' in our loop' : '8B weights in ' + set) + '<br>Accuracy <b>' + f1(v) + '%</b>' +
          (r.name === 'One-shot RAG' ? '' : '<br>' + sgn(v - base) + ' points against one-shot RAG');
      });
      row.addEventListener('pointerenter', function () { list.classList.add('dim'); row.classList.add('hot'); });
      row.addEventListener('pointerleave', function () { list.classList.remove('dim'); row.classList.remove('hot'); });
    });
    function draw() {
      var i = SETS.indexOf(set), live = VB.table.filter(function (r) { return r.v[ds][i] != null; });
      live.sort(function (a, b) { return b.v[ds][i] - a.v[ds][i]; });
      var max = Math.max.apply(null, live.map(function (r) { return r.v[ds][i]; })) * 1.12;
      VB.table.forEach(function (r) { rows[r.name].style.display = r.v[ds][i] == null ? 'none' : ''; });
      live.forEach(function (r, k) {
        var row = rows[r.name]; row.style.order = k;
        row.querySelector('.b').style.width = (r.v[ds][i] / max * 100) + '%';
        row.querySelector('.v').textContent = f1(r.v[ds][i]);
      });
      note.textContent = (i < 2 ? set + ' models in our execution loop.' : 'The 8B weights in the ' + set + ' harness, without retraining.') +
        (i === 1 ? ' External checkpoints have no 4B version.' : '') + (ds === 'MC-Search' ? ' The MC-Search agents never crop, so the three ViBES rows are the same run.' : '') + ' One run per bar.';
    }
    draw();
  })();

  /* ---------- 2a. evidence flow (alluvial) ---------- */
  (function () {
    var host = $('chart-flow'); if (!host) return;
    var L = ['All', 'Some', 'None'], SH = { All: '#0b3d91', Some: '#33a1e8', None: '#c9d6e6' }, F = VB.evid.flow;
    responsive(host, function (W) {
      host.innerHTML = ''; var H = 300, svg = s('svg', { width: W, height: H, class: 'ch' }); host.appendChild(svg);
      var x0 = 78, x1 = W - 78, bw = 18, top = 26, gap = 10, sc = (H - top - 30 - 2 * gap) / 100;
      var tot = [{}, {}], pos = [{}, {}];
      L.forEach(function (l) { tot[0][l] = 0; tot[1][l] = 0; });
      Object.keys(F).forEach(function (k) { var p = k.split('>'); tot[0][p[0]] += F[k]; tot[1][p[1]] += F[k]; });
      [0, 1].forEach(function (sd) { var y = top; L.forEach(function (l) { pos[sd][l] = y; y += tot[sd][l] * sc + gap; }); });
      var off = [{ All: 0, Some: 0, None: 0 }, { All: 0, Some: 0, None: 0 }], ribbons = [];
      L.forEach(function (a) { L.forEach(function (b) {
        var v = F[a + '>' + b]; if (!v) return;
        var ya = pos[0][a] + off[0][a], yb = pos[1][b] + off[1][b], t = Math.max(v * sc, .8); off[0][a] += v * sc; off[1][b] += v * sc;
        var xa = x0 + bw, xb = x1 - bw, xm = (xa + xb) / 2, up = L.indexOf(b) < L.indexOf(a);
        var p = s('path', { d: 'M' + xa + ',' + ya + 'C' + xm + ',' + ya + ' ' + xm + ',' + yb + ' ' + xb + ',' + yb + 'L' + xb + ',' + (yb + t) + 'C' + xm + ',' + (yb + t) + ' ' + xm + ',' + (ya + t) + ' ' + xa + ',' + (ya + t) + 'Z',
          class: 'rib' + (up ? ' up' : ''), fill: up ? '#0077bb' : (a === b ? '#9fb1c7' : '#cc3311') });
        bindTip(p, function () { return '<b>' + f1(v) + '%</b> of questions<br>one-shot RAG: <b>' + a.toLowerCase() + '</b> of the gold records<br>ViBES: <b>' + b.toLowerCase() + '</b>' + (up ? '<br>moved up' : (a === b ? '<br>same level' : '<br>moved down')); });
        ribbons.push(p);
      }); });
      ribbons.forEach(function (p) { svg.appendChild(p); });
      [0, 1].forEach(function (sd) { L.forEach(function (l) {
        var x = sd ? x1 - bw : x0, r = s('rect', { x: x, y: pos[sd][l], width: bw, height: tot[sd][l] * sc, rx: 3, fill: SH[l], class: 'node' });
        bindTip(r, function () { return '<b>' + (sd ? 'ViBES' : 'One-shot RAG') + '</b><br>' + l + ' gold records retrieved: <b>' + Math.round(tot[sd][l]) + '%</b> of questions'; });
        svg.appendChild(r);
        svg.appendChild(s('text', { x: sd ? x1 + 6 : x0 - 6, y: pos[sd][l] + tot[sd][l] * sc / 2 + 4, 'text-anchor': sd ? 'start' : 'end', class: 'lab b' }, l + ' ' + Math.round(tot[sd][l]) + '%'));
      }); });
      svg.appendChild(s('text', { x: x0 + bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'lab' }, 'One-shot RAG'));
      svg.appendChild(s('text', { x: x1 - bw / 2, y: H - 6, 'text-anchor': 'middle', class: 'lab' }, 'ViBES'));
    });
  })();

  /* ---------- 2b. accuracy by evidence level ---------- */
  (function () {
    var host = $('chart-evacc'); if (!host) return;
    var ck = -1, ct = null;
    autoplay(host, function () { if (!ct) ct = setInterval(function () { ck = ck >= 2 ? -1 : ck + 1; if (host.__cyc) host.__cyc(ck); }, 1800); }, function () { clearInterval(ct); ct = null; ck = -1; if (host.__cyc) host.__cyc(-1); });
    responsive(host, function (W) {
      host.innerHTML = ''; var H = 300, svg = s('svg', { width: W, height: H, class: 'ch' }); host.appendChild(svg);
      var x0 = 46, x1 = W - 74, y0 = 16, y1 = H - 44, X = function (i) { return x0 + 24 + i * (x1 - x0 - 48) / 2; }, Y = function (v) { return y1 - v / 100 * (y1 - y0); };
      axis(svg, x0, x1, y0, y1, ['None', 'Some', 'All'].map(function (l, i) { return [X(i), l]; }), [0, 25, 50, 75, 100].map(function (v) { return [Y(v), v]; }), 'Gold evidence ViBES retrieved', 'ViBES accuracy (%)');
      var ends = [];
      Object.keys(VB.evid.acc).forEach(function (ds) {
        var pts = VB.evid.acc[ds], g = s('g', { class: 'ser' });
        g.appendChild(s('path', { d: pts.map(function (p, i) { return (i ? 'L' : 'M') + X(i) + ',' + Y(p.acc); }).join(''), fill: 'none', stroke: DSCOL[ds], 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
        pts.forEach(function (p, i) {
          var c = s('circle', { cx: X(i), cy: Y(p.acc), r: 6.5, fill: DSCOL[ds], stroke: '#fff', 'stroke-width': 2, class: 'pt' });
          bindTip(c, function () { return '<b>' + ds + '</b><br>' + p.lv + ' gold records retrieved<br>Accuracy <b>' + f1(p.acc) + '%</b> on ' + p.n + ' questions'; });
          g.appendChild(c);
        });
        ends.push({ ds: ds, y: Y(pts[2].acc), g: g }); svg.appendChild(g);
      });
      ends.sort(function (a, b) { return a.y - b.y; });
      ends.forEach(function (e, i) { if (i && e.y - ends[i - 1].y < 15) e.y = ends[i - 1].y + 15; });
      ends.forEach(function (e) {
        var t = s('text', { x: X(2) + 12, y: e.y + 4, class: 'lab b', fill: DSCOL[e.ds] }, e.ds); t.style.fill = DSCOL[e.ds];
        e.g.appendChild(t);
        e.g.addEventListener('pointerenter', function () { svg.classList.add('dim'); e.g.classList.add('hot'); });
        e.g.addEventListener('pointerleave', function () { svg.classList.remove('dim'); e.g.classList.remove('hot'); });
      });
      host.__cyc = function (k) { svg.classList.toggle('dim', k >= 0); ends.forEach(function (e, i) { e.g.classList.toggle('hot', i === k); }); };
    });
  })();

  /* ---------- 2c. replay waterfall ---------- */
  (function () {
    var host = $('chart-replay'); if (!host) return;
    var B = [['SFT agent', 30, 36.9, '#ee7733', 'Answerer and observations from the SFT agent: <b>36.9%</b> SAGE accuracy.', '36.9'],
             ['+ RL evidence', 36.9, 44.4, '#0077bb', 'Same SFT answerer, observations collected by the RL agent: <b>+7.5</b> points (95% interval 4.3 to 11.0).', '+7.5'],
             ['+ RL answerer', 44.4, 46.7, '#aa3377', 'Then the RL answerer as well: <b>+2.2</b> points (95% interval 0.5 to 3.9).', '+2.2']];
    responsive(host, function (W) {
      host.innerHTML = ''; var H = 300, svg = s('svg', { width: W, height: H, class: 'ch' }); host.appendChild(svg);
      var x0 = 46, x1 = W - 10, y0 = 16, y1 = H - 44, bw = Math.min(70, (x1 - x0) / 4.2), X = function (i) { return x0 + (i + .5) * (x1 - x0) / 3; }, Y = function (v) { return y1 - (v - 30) / 20 * (y1 - y0); };
      axis(svg, x0, x1, y0, y1, B.map(function (b, i) { return [X(i), b[0]]; }), [30, 35, 40, 45, 50].map(function (v) { return [Y(v), v]; }), null, 'SAGE accuracy (%)');
      B.forEach(function (b, i) {
        if (i) svg.appendChild(s('line', { x1: X(i - 1) + bw / 2, x2: X(i) - bw / 2, y1: Y(b[1]), y2: Y(b[1]), class: 'grid' }));
        var r = s('rect', { x: X(i) - bw / 2, y: Y(b[2]), width: bw, height: Y(b[1]) - Y(b[2]), rx: 5, fill: b[3], class: 'wbar' });
        bindTip(r, function () { return b[4]; }); svg.appendChild(r);
        var t = s('text', { x: X(i), y: Y(b[2]) - 7, 'text-anchor': 'middle', class: 'lab b' }, b[5]); t.style.fill = b[3]; svg.appendChild(t);
      });
    });
  })();

  /* ---------- 3a. tool calls by type ---------- */
  (function () {
    var host = $('chart-tools'); if (!host) return;
    var ds = 'WebQA', ctl = h('div', { class: 'ctl' }); host.appendChild(ctl);
    autocycle(host, seg(ctl, ['WebQA', 'SAGE'], ds, function (o) { ds = o; draw(); }, 'Benchmark'), 4000);
    var list = h('div', { class: 'rank stack' }); host.appendChild(list);
    var key = h('div', { class: 'chips' }); ['R', 'I', 'C'].forEach(function (k) { key.appendChild(h('span', { class: 'chip', style: '--c:' + ACT[k][1] }, ACT[k][0])); }); host.appendChild(key);
    function draw() {
      list.innerHTML = '';
      VB.tooluse[ds].forEach(function (r) {
        var tot = r.R + r.I + r.C, row = h('div', { class: 'rk' + (ours(r.name) ? ' ours' : '') }, '<div class="nm">' + r.name.replace(' weights', '') + '</div><div class="tr"></div>');
        var tr = row.querySelector('.tr');
        ['R', 'I', 'C'].forEach(function (k) {
          var b = h('div', { class: 'b sg', style: 'background:' + ACT[k][1] + ';width:0' }, r[k] >= .85 ? '<i>' + f1(r[k]) + '</i>' : '');
          bindTip(b, function () { return '<b>' + r.name + '</b>, ' + ds + '<br>' + ACT[k][0] + ': <b>' + r[k].toFixed(2) + '</b> calls per question<br>All tools: ' + tot.toFixed(2) + ' of 10'; });
          tr.appendChild(b); setTimeout(function () { b.style.width = (r[k] / 10 * 100) + '%'; }, 30);
        });
        tr.appendChild(h('span', { class: 'v' }, f1(tot)));
        list.appendChild(row);
      });
    }
    draw();
  })();

  /* ---------- 3b. tool calls during RL ---------- */
  (function () {
    var host = $('chart-train'); if (!host) return;
    var ds = 'WebQA', ctl = h('div', { class: 'ctl' }); host.appendChild(ctl);
    autocycle(host, seg(ctl, ['WebQA', 'SAGE'], ds, function (o) { ds = o; redraw(); }, 'Benchmark'), 4600);
    var box = h('div', {}); host.appendChild(box);
    var redraw = responsive(box, function (W) {
      box.innerHTML = ''; var D = VB.training[ds], n = D.step.length, H = 250, svg = s('svg', { width: W, height: H, class: 'ch' }); box.appendChild(svg);
      var x0 = 46, x1 = W - 12, y0 = 12, y1 = H - 44, X = function (i) { return x0 + i / (n - 1) * (x1 - x0); }, Y = function (v) { return y1 - v / 10 * (y1 - y0); };
      var xt = [0, .25, .5, .75, 1].map(function (f) { var i = Math.round(f * (n - 1)); return [X(i), D.step[i]]; });
      axis(svg, x0, x1, y0, y1, xt, [0, 2, 4, 6, 8, 10].map(function (v) { return [Y(v), v]; }), 'RL training step', 'Calls per rollout');
      var base = D.step.map(function () { return 0; });
      ['R', 'I', 'C'].forEach(function (k) {
        var topv = D[k].map(function (v, i) { return base[i] + v; }), d = 'M' + X(0) + ',' + Y(topv[0]);
        for (var i = 1; i < n; i++) d += 'L' + X(i) + ',' + Y(topv[i]);
        for (i = n - 1; i >= 0; i--) d += 'L' + X(i) + ',' + Y(base[i]);
        svg.appendChild(s('path', { d: d + 'Z', fill: ACT[k][1], stroke: '#fff', 'stroke-width': 1, opacity: .92 })); base = topv;
      });
      var cur = s('line', { y1: y0, y2: y1, class: 'cur' }); svg.appendChild(cur);
      var hit = s('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: 'transparent' }); svg.appendChild(hit);
      function at(ev) {
        var r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((ev.clientX - r.left - x0) / (x1 - x0) * (n - 1))));
        cur.setAttribute('x1', X(i)); cur.setAttribute('x2', X(i)); cur.style.opacity = 1;
        return '<b>' + ds + ', step ' + D.step[i] + '</b><br>' + ['R', 'I', 'C'].map(function (k) { return '<span class="sw" style="background:' + ACT[k][1] + '"></span>' + ACT[k][0] + ' ' + D[k][i].toFixed(1); }).join('<br>') +
          '<br>All tools <b>' + (D.R[i] + D.I[i] + D.C[i]).toFixed(1) + '</b> per rollout';
      }
      bindTip(hit, at); hit.addEventListener('pointerleave', function () { cur.style.opacity = 0; });
    });
  })();

  /* ---------- 4. accuracy against cost ---------- */
  (function () {
    var host = $('chart-cost'); if (!host) return;
    var ds = 'SAGE', mode = 'Tool calls', hot = null, ctl = h('div', { class: 'ctl' }); host.appendChild(ctl);
    autocycle(host, seg(ctl, ['MC-Search', 'WebQA', 'SAGE'], ds, function (o) { ds = o; redraw(); }, 'Benchmark'), 4400);
    seg(ctl, ['Tool calls', 'Prompt tokens'], mode, function (o) { mode = o; redraw(); }, 'Cost measure');
    var box = h('div', {}); host.appendChild(box);
    var key = h('div', { class: 'chips' }); host.appendChild(key);
    var redraw = responsive(box, function (W) {
      box.innerHTML = ''; key.innerHTML = '';
      var tok = mode !== 'Tool calls', P = (tok ? VB.tokens : VB.budget)[ds], H = Math.min(380, Math.max(280, W * .5)), svg = s('svg', { width: W, height: H, class: 'ch' }); box.appendChild(svg);
      var x0 = 48, x1 = W - 20, y0 = 16, y1 = H - 44, ys = P.map(function (p) { return p.y; }), lo = Math.floor((Math.min.apply(null, ys) - 3) / 5) * 5, hi = Math.ceil((Math.max.apply(null, ys) + 3) / 5) * 5;
      var X = tok ? function (v) { return x0 + Math.log(v) / Math.log(60) * (x1 - x0); } : function (v) { return x0 + v / 10.5 * (x1 - x0); };
      var Y = function (v) { return y1 - (v - lo) / (hi - lo) * (y1 - y0); }, yt = [];
      for (var v = lo; v <= hi; v += 5) yt.push([Y(v), v]);
      axis(svg, x0, x1, y0, y1, (tok ? [1, 3, 10, 30] : [0, 2, 4, 6, 8, 10]).map(function (t) { return [X(t), tok ? t + 'k' : t]; }), yt, tok ? 'Prompt tokens per question (log scale)' : 'Tool calls per question (limit 10)', 'Accuracy (%)');
      if (!tok) svg.appendChild(s('line', { x1: X(10), x2: X(10), y1: y0, y2: y1, class: 'ax', opacity: .5 }));
      var marks = {};
      P.slice().sort(function (a, b) { return ours(a.name) - ours(b.name); }).forEach(function (p) {
        var o = ours(p.name), g = s('g', { class: 'pt', transform: 'translate(' + X(p.x) + ',' + Y(p.y) + ')' });
        g.appendChild(o ? s('path', { d: star(13), fill: COL[p.name], stroke: '#fff', 'stroke-width': 1.5 }) : s('circle', { r: 7.5, fill: COL[p.name], stroke: '#fff', 'stroke-width': 1.5 }));
        if (o) { var t = s('text', { x: 16, y: 5, class: 'lab b' }, 'ViBES ' + f1(p.y)); t.style.fill = COL[p.name]; if (X(p.x) > x1 - 90) { t.setAttribute('x', -16); t.setAttribute('text-anchor', 'end'); } g.appendChild(t); }
        bindTip(g, function () { return '<b>' + p.name + '</b>, ' + ds + '<br>Accuracy <b>' + f1(p.y) + '%</b><br>' + (tok ? p.x + 'k prompt tokens per question' : p.x.toFixed(1) + ' tool calls per question'); });
        g.addEventListener('pointerenter', function () { pick(p.name); }); g.addEventListener('pointerleave', function () { pick(null); });
        svg.appendChild(g); marks[p.name] = g;
        var c = h('span', { class: 'chip', style: '--c:' + COL[p.name] }, p.name.replace(' weights', ''));
        c.addEventListener('pointerenter', function () { pick(p.name); }); c.addEventListener('pointerleave', function () { pick(null); });
        marks[p.name].chip = c; key.appendChild(c);
      });
      function pick(nm) { svg.classList.toggle('dim', !!nm); Object.keys(marks).forEach(function (k) { marks[k].classList.toggle('hot', k === nm); marks[k].chip.classList.toggle('hot', k === nm); }); }
    });
    function star(r) { var d = ''; for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .45 : r; d += (i ? 'L' : 'M') + (q * Math.cos(a)).toFixed(2) + ',' + (q * Math.sin(a)).toFixed(2); } return d + 'Z'; }
  })();

  /* ---------- sortable table with column highlight ---------- */
  (function () {
    var t = $('res-table'); if (!t) return;
    var body = t.tBodies[0], orig = Array.prototype.slice.call(body.rows), heads = t.tHead.rows[1].cells, cur = -1;
    Array.prototype.forEach.call(heads, function (th, ci) {
      if (!ci) { th.title = 'Click to restore the paper order'; th.addEventListener('click', function () { cur = -1; mark(); orig.forEach(function (r) { r.style.display = ''; body.appendChild(r); }); }); return; }
      th.title = 'Click to sort by this column';
      th.addEventListener('click', function () {
        cur = ci; mark();
        var data = orig.filter(function (r) { return !r.classList.contains('grp'); });
        orig.forEach(function (r) { if (r.classList.contains('grp')) r.style.display = 'none'; });
        data.sort(function (a, b) { return (parseFloat(b.cells[ci].textContent) || -1) - (parseFloat(a.cells[ci].textContent) || -1); }).forEach(function (r) { body.appendChild(r); });
      });
    });
    function mark() { Array.prototype.forEach.call(heads, function (th, i) { th.classList.toggle('sorted', i === cur); }); }
    t.addEventListener('pointerover', function (ev) {
      var td = ev.target.closest('td,th'); if (!td || td.parentNode.classList.contains('grp') || td.colSpan > 1) return;
      var ci = td.cellIndex; t.querySelectorAll('.colhot').forEach(function (c) { c.classList.remove('colhot'); });
      if (ci) Array.prototype.forEach.call(body.rows, function (r) { if (r.cells[ci]) r.cells[ci].classList.add('colhot'); });
    });
    t.addEventListener('pointerleave', function () { t.querySelectorAll('.colhot').forEach(function (c) { c.classList.remove('colhot'); }); });
  })();

  /* ---------- Figure 1, interactive: one question, three runs ---------- */
  (function () {
    var host = $('fig1'); if (!host) return;
    var IM = 'static/images/fig1/', T = { r: ['Retrieve', '#12b3a0', 'search'], i: ['Inspect', '#f4a81d', 'eye'], c: ['Crop', '#e83e8c', 'crop-alt'], x: ['Rejected', '#cc3311', 'ban'] };
    var shared = [
      { a: 1, t: 'r', txt: '<b>Retrieve</b> with the question and the input image. A Septoria brown spot entry comes back.', im: ['r1a', 'r1b'] },
      { a: 2, t: 'r', txt: '<b>Retrieve</b> by the input image.', im: ['r2a', 'r2b', 'r2c'] },
      { a: 3, t: 'i', txt: '<b>Inspect</b> a Downy Mildew photo.', im: ['ins'] },
      { a: 3, t: 'n', txt: 'The inspected ‘Soybean - Downy Mildew’ image shows yellowish spots …' },
      { a: 4, t: 'r', txt: '<b>Retrieve</b> “Soybean - Downy Mildew”. The Downy Mildew entry comes back.', tag: 'gold entry found' },
      { a: 5, t: 'i', txt: '<b>Inspect</b> the Downy Mildew entry.' },
      { a: 5, t: 'n', txt: '… I will now crop the input image to examine the leaf spots in detail …' }];
    var RUNS = [
      { id: 'A', name: 'Zero-shot agent', col: '#f4a81d', calls: 'ricicicrx', ans: 'Septoria brown spot', ok: false, used: 9, steps: [
        { a: 1, t: 'r', txt: '<b>Retrieve</b> with the question and the input image. A Septoria brown spot entry and photos come back.', im: ['r1a', 'r1b'] },
        { a: 1, t: 'n', txt: '… ‘Septoria brown spot’ with symptoms matching the input image …' },
        { a: 2, b: 7, t: 'i', txt: '<b>Inspect</b> 3 Septoria photos and <b>Crop</b> the input 3 times, in turn. No retrieval by image.', im: ['zi1', 'zi2', 'zi3', 'zs_boxes', 'zs_crop1', 'zs_crop2', 'zs_crop3'] },
        { a: 7, t: 'n', txt: '… spots on the leaf, consistent with Septoria brown spot.' },
        { a: 8, t: 'r', txt: '<b>Retrieve</b> “Soybean disease with angular brown spots on leaves”. A Septoria entry and Brown Spot photos come back.' },
        { a: 9, t: 'x', txt: '<b>Inspect</b> a Brown Spot photo.', tag: 'rejected: budget exhausted', bad: true }] },
      { id: 'B', name: 'ViBES (the agent’s own box)', col: '#33a1e8', calls: 'rriricccic', ans: 'Downy Mildew', ok: true, used: 10, steps: shared.concat([
        { a: 6, b: 8, t: 'c', txt: '<b>Crop</b> 3 times with its own boxes. These are the crops the agent sees.', im: ['own_boxes', 'own_crop1', 'own_crop2', 'own_crop3'] },
        { a: 8, t: 'n', txt: 'The cropped image is too blurry to provide useful details.' },
        { a: 9, b: 10, t: 'i', txt: '<b>Inspect</b> and <b>Crop</b> again.' }]) },
      { id: 'C', name: 'ViBES + learned box', col: '#0b3d91', calls: 'rrirJccc'.replace('J', 'i'), ans: 'Downy Mildew', ok: true, used: 8, conf: '0.45', steps: shared.concat([
        { a: 6, b: 8, t: 'c', txt: '<b>Crop</b> 3 times with regions from attention. The masked view feeds the step confidence.', im: ['lrn_attn', 'lrn_crop', 'lrn_mask_full'] },
        { a: 8, t: 'n', txt: 'The cropped image shows yellowish spots on the leaf …' }]) }];
    var n = 10, timer = null, hold = 0;
    host.innerHTML = '<div class="f1-q"><img class="zoomable nohint" src="' + IM + 'input.jpg" alt="Input image: a soybean leaf"><div class="f1-qt"><span class="tag">Question</span>Which disease does the soybean plant in the input image have?</div>' +
      '<div class="f1-ctl"><button type="button" class="ep-play" id="f1-play" aria-label="Play"><i class="fas fa-play"></i></button><input type="range" min="0" max="10" value="10" id="f1-range" aria-label="Tool calls shown"><span class="f1-n">after <b id="f1-n">10</b> tool calls</span></div></div><div class="f1-cols"></div>' +
      '<p class="f1-hint">The three runs replay call by call while the figure is on screen. Hover to pause, or drag the slider to take over. Runs B and C share every turn up to the first crop. Click any picture to enlarge it.</p>';
    var cols = host.querySelector('.f1-cols');
    RUNS.forEach(function (R) {
      var c = h('div', { class: 'f1-col', style: '--c:' + R.col }, '<div class="f1-hd"><b>' + R.id + '</b>' + R.name + '</div><div class="f1-meter"></div><div class="f1-steps"></div><div class="f1-ans"></div>');
      R.el = c; R.dots = []; R.items = [];
      for (var k = 0; k < 10; k++) { var d = h('span', {}); R.dots.push(d); c.querySelector('.f1-meter').appendChild(d);
        (function (k, d) { bindTip(d, function () { var t = R.calls[k]; return 'Call ' + (k + 1) + ' of 10: <b>' + (t ? T[t][0] : 'not used') + '</b>'; }); d.addEventListener('click', function () { stop(); set(k + 1); }); })(k, d); }
      R.steps.forEach(function (st) {
        var note = st.t === 'n', el = h('div', { class: 'f1-st ' + (note ? 'note' : 'tool'), style: note ? '' : '--k:' + T[st.t][1] },
          (note ? '<i class="fas fa-robot"></i>' : '<span class="f1-no">' + (st.b ? st.a + '–' + st.b : st.a) + '</span>') +
          '<div class="f1-tx">' + (note ? '<em>' + st.txt + '</em>' : st.txt) + (st.tag ? ' <span class="f1-tag' + (st.bad ? ' bad' : '') + '">' + st.tag + '</span>' : '') +
          (st.im ? '<div class="f1-im">' + st.im.map(function (f) { return '<img class="zoomable nohint" loading="lazy" src="' + IM + f + '.jpg" alt="Run ' + R.id + ', call ' + st.a + '">'; }).join('') + '</div>' : '') + '</div>');
        R.items.push([st, el]); c.querySelector('.f1-steps').appendChild(el);
      });
      c.querySelector('.f1-ans').innerHTML = '<span class="lbl">answer</span> <b>' + R.ans + '</b> <span class="f1-tag ' + (R.ok ? 'good' : 'bad') + '">' + (R.ok ? '✓ correct' : '✗ wrong') + '</span><span class="f1-used">' + R.used + '/10 calls' + (R.conf ? ' · confidence <b>' + R.conf + '</b>' : '') + '</span>';
      cols.appendChild(c);
    });
    function set(v) {
      n = v; $('f1-range').value = v; $('f1-n').textContent = v;
      RUNS.forEach(function (R) {
        R.dots.forEach(function (d, k) { var t = R.calls[k]; d.style.background = t && k < n ? T[t][1] : ''; d.className = t ? '' : 'none'; });
        R.items.forEach(function (it) { it[1].classList.toggle('off', it[0].a > n); });
        R.el.querySelector('.f1-ans').classList.toggle('off', n < R.used);
      });
    }
    function stop() { clearInterval(timer); timer = null; $('f1-play').innerHTML = '<i class="fas fa-play"></i>'; }
    $('f1-range').addEventListener('input', function () { stop(); set(+this.value); });
    $('f1-play').addEventListener('click', function () {
      if (timer) return stop();
      this.innerHTML = '<i class="fas fa-pause"></i>'; set(n >= 10 ? 0 : n);
      timer = setInterval(function () { if (n >= 10) { if (++hold > 3) { hold = 0; set(0); } } else set(n + 1); }, 1100);
    });
    set(10);
    autoplay(host, function () { if (!timer) $('f1-play').click(); }, stop);

    /* the two plots of Figure 1 */
    function bars(id, groups, series, cols2, lo, hi, ticks, tf, fmt, unit, delta) {
      var el = $(id); if (!el) return;
      responsive(el, function (W) {
        el.innerHTML = ''; var H = 230, svg = s('svg', { width: W, height: H, class: 'ch' }); el.appendChild(svg);
        var x0 = 40, x1 = W - 8, y0 = 24, y1 = H - 28, gw = (x1 - x0) / groups.length, bw = Math.min(34, gw * .8 / series.length), Y = function (v) { return y1 - (v - lo) / (hi - lo) * (y1 - y0); };
        axis(svg, x0, x1, y0, y1, groups.map(function (g, i) { return [x0 + (i + .5) * gw, g[0]]; }), ticks.map(function (t) { return [Y(t), tf(t)]; }));
        groups.forEach(function (g, gi) {
          var cx = x0 + (gi + .5) * gw, st = cx - bw * series.length / 2;
          g[1].forEach(function (v, si) {
            var r = s('rect', { x: st + si * bw + 1.5, y: Y(v), width: bw - 3, height: y1 - Y(v), rx: 4, fill: cols2[si], class: 'wbar' });
            bindTip(r, function () { return '<b>' + series[si] + '</b>, ' + g[0] + '<br>' + unit + ' <b>' + fmt(v) + '</b>'; }); svg.appendChild(r);
            svg.appendChild(s('text', { x: st + (si + .5) * bw, y: Y(v) - 5, 'text-anchor': 'middle', class: 'tick' + (si === series.length - 1 ? ' strong' : '') }, fmt(v)));
          });
          if (delta) { var t = s('text', { x: cx, y: Y(Math.max.apply(null, g[1])) - 19, 'text-anchor': 'middle', class: 'lab b' }, '+' + (g[1][1] - g[1][0]).toFixed(3).replace(/0$/, '')); t.style.fill = cols2[1]; svg.appendChild(t); }
        });
      });
    }
    bars('f1-acc', [['MC-Search', [37.1, 37.9, 42.7]], ['WebQA', [59.0, 61.2, 66.4]], ['SAGE', [36.7, 33.1, 42.5]]], ['Zero-shot agent', 'Agent + SFT', 'ViBES'], ['#f4a81d', '#ee7733', '#0077bb'], 0, 75, [0, 20, 40, 60], String, function (v) { return v.toFixed(1); }, 'Test accuracy');
    bars('f1-auroc', [['MC-Search', [.60, .63]], ['WebQA', [.56, .60]], ['SAGE', [.64, .70]]], ['ViBES', 'ViBES + learned box'], ['#33a1e8', '#0b3d91'], .5, .76, [.5, .6, .7], function (v) { return v.toFixed(1); }, function (v) { return v.toFixed(2); }, 'AUROC');
  })();

  /* ---------- Figure 2, interactive: overview ---------- */
  (function () {
    var host = $('fig2'); if (!host) return;
    var IM = 'static/images/fig2/';
    var INFO = {
      q: ['Question', 'The question, and on some benchmarks an input image. The first retrieval is made with both, so every system starts from the same five records as one-shot RAG.'],
      pol: ['Policy', 'Qwen3-VL with 8B or 4B parameters. It reads the history and picks one action per turn. It is trained with SFT and then GRPO on a reward that adds answer token F1 and recall of the gold records.'],
      mem: ['History', 'Every query, record card, expanded view and crop so far. Each observation also reports the budget that remains.'],
      ret: ['Retrieve', 'The agent writes a query by text, by image or by both. The index returns record cards: identifier, snippet, caption and thumbnail. At most 3 retrievals per question.'],
      insp: ['Inspect', 'The agent names one identifier and gets that record in full, text and image. At most 3 inspections.'],
      crop: ['Crop', 'The agent asks for a closer look at an image. The region is its own box, or it comes from the learned selector. At most 4 crops.'],
      fin: ['Answer', 'The answer ends the episode and cites the records it used. All tools together are limited to 10 calls.'],
      corp: ['Indexed collection', 'A fixed set of image and text records, each with an identifier. It is the only source of evidence for every system. No system uses web search.'],
      sel: ['Learned region selector', 'The agent is frozen. The selector scores each image patch against the agent’s last-token state, and takes regions at the peaks of the attention map: one box, a mask, or N boxes (ViBES-Lens, shown). It is trained from the answer signal, without box labels.'],
      out: ['Output', 'For this question the agent answers that a bell is seen in the arched opening, and cites the image record it used.']
    };
    var LINK = { ret: ['corp'], insp: ['corp'], crop: ['sel'], fin: ['out'], pol: ['mem'], mem: ['pol'] }, ORDER = ['q', 'pol', 'ret', 'corp', 'mem', 'insp', 'crop', 'sel', 'fin', 'out'];
    host.innerHTML =
      '<div class="f2-row top"><div class="f2-b gray" data-k="q"><span class="f2-h"><i class="fas fa-user"></i> Question</span>“What is seen in the arched opening directly above the clock at the Catedral de Cajamarca?”</div><i class="f2-ar fas fa-arrow-right"></i>' +
      '<div class="f2-agent"><span class="f2-cap">Agent</span><div class="f2-b blue" data-k="pol"><span class="f2-h"><i class="fas fa-robot"></i> Policy</span>Qwen3-VL (8B or 4B), one action per turn</div><span class="f2-reads"><i class="fas fa-arrow-left"></i> reads</span><div class="f2-b white" data-k="mem"><span class="f2-h"><i class="fas fa-history"></i> History</span>queries, cards, views, crops</div></div>' +
      '<i class="f2-ar fas fa-arrow-right"></i><div class="f2-b ans" data-k="out"><span class="f2-h"><i class="fas fa-comment-dots"></i> Answer</span>“A bell is seen in the arched opening…”<br><small><i class="fas fa-link"></i> cites img:30205225</small></div></div>' +
      '<div class="f2-loop"><span><i class="fas fa-arrow-down"></i> action</span><b>at most 10 tool calls</b><span>observation <i class="fas fa-arrow-up"></i></span></div>' +
      '<div class="f2-tools"><button type="button" class="f2-t" data-k="ret" style="--c:#12b3a0"><i class="fas fa-search"></i> Retrieve <small>≤ 3</small></button><button type="button" class="f2-t" data-k="insp" style="--c:#f4a81d"><i class="fas fa-eye"></i> Inspect <small>≤ 3</small></button><button type="button" class="f2-t" data-k="crop" style="--c:#e83e8c"><i class="fas fa-crop-alt"></i> Crop <small>≤ 4</small></button><button type="button" class="f2-t" data-k="fin" style="--c:#0077bb"><i class="fas fa-flag-checkered"></i> Answer</button></div>' +
      '<div class="f2-row bottom"><div class="f2-b teal wide" data-k="corp"><span class="f2-h"><i class="fas fa-database"></i> Indexed collection</span><div class="f2-in"><div><small>record cards</small><div class="f2-card"><img src="' + IM + 'full.jpg" alt=""><span>image: “Catedral de Cajamarca”</span></div><div class="f2-card"><i class="fas fa-file-alt"></i><span>“St. Catherine Cathedral, Cajamarca: the main temple …”</span></div></div><div><small>expanded view</small><img class="zoomable nohint f2-big" src="' + IM + 'full.jpg" alt="One record shown in full"></div></div></div>' +
      '<div class="f2-b pink wide" data-k="sel"><span class="f2-h"><i class="fas fa-crosshairs"></i> Learned region selector <small><i class="fas fa-lock"></i> agent frozen</small></span><div class="f2-in sel"><figure><img class="zoomable nohint" src="' + IM + 'grid.jpg" alt="Image patch tokens"><figcaption>patch tokens</figcaption></figure><i class="fas fa-arrow-right"></i><figure><img class="zoomable nohint" src="' + IM + 'attn.jpg" alt="Attention map over the patches"><figcaption>attention map</figcaption></figure><i class="fas fa-arrow-right"></i><figure class="w2"><img class="zoomable nohint" src="' + IM + 'nbox_only_composite.jpg" alt="Regions at the peaks of the attention map"><figcaption>regions at the peaks (N boxes)</figcaption></figure></div></div></div>' +
      '<div class="f2-info" aria-live="polite"><button type="button" class="ep-play" id="f2-play" aria-label="Walk through"><i class="fas fa-play"></i></button><div><b id="f2-it"></b><span id="f2-ix"></span></div></div>';
    var cur = null, timer = null, wi = 0, parts = host.querySelectorAll('[data-k]');
    function pick(k) {
      cur = k; host.classList.add('focus');
      parts.forEach(function (p) { var kk = p.dataset.k; p.classList.toggle('on', kk === k); p.classList.toggle('rel', (LINK[k] || []).indexOf(kk) >= 0); });
      $('f2-it').textContent = INFO[k][0]; $('f2-ix').textContent = INFO[k][1];
    }
    function stop() { clearInterval(timer); timer = null; $('f2-play').innerHTML = '<i class="fas fa-play"></i>'; }
    parts.forEach(function (p) {
      p.setAttribute('tabindex', '0');
      p.addEventListener('click', function (ev) { if (ev.target.tagName === 'IMG') return; stop(); pick(p.dataset.k); });
      p.addEventListener('pointerenter', function (ev) { if (ev.pointerType === 'mouse' && !timer) pick(p.dataset.k); });
      p.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); stop(); pick(p.dataset.k); } });
    });
    $('f2-play').addEventListener('click', function () {
      if (timer) return stop();
      this.innerHTML = '<i class="fas fa-pause"></i>'; pick(ORDER[wi]);
      timer = setInterval(function () { wi = (wi + 1) % ORDER.length; pick(ORDER[wi]); }, 2800);
    });
    pick('pol'); host.classList.remove('focus');
    $('f2-it').textContent = 'How to read this'; $('f2-ix').textContent = 'Hover or click any block or tool to see what it does, or press play for a walk through one episode.';
    autoplay(host, function () { if (!timer) $('f2-play').click(); }, stop);
  })();

  /* ---------- zoomable figures ---------- */
  (function () {
    var lb = h('div', { class: 'lb', role: 'dialog', 'aria-label': 'Figure viewer' }, '<div class="lb-bar"><span class="lb-t"></span><button type="button" data-z="1.4">+</button><button type="button" data-z="0.714">&minus;</button><button type="button" data-z="0">Fit</button><button type="button" class="x" aria-label="Close">&times;</button></div><div class="lb-stage"><img alt=""></div>');
    document.body.appendChild(lb);
    var img = lb.querySelector('img'), stage = lb.querySelector('.lb-stage'), z = 1, tx = 0, ty = 0, drag = null;
    function apply() { img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + z + ')'; }
    function zoom(f) { if (!f) { z = 1; tx = ty = 0; } else { z = Math.max(1, Math.min(8, z * f)); if (z === 1) tx = ty = 0; } apply(); }
    function close() { lb.classList.remove('on'); document.body.style.overflow = ''; }
    document.querySelectorAll('img.zoomable').forEach(function (im) {
      function open() { img.src = im.src; lb.querySelector('.lb-t').textContent = im.alt; img.style.minWidth = im.naturalWidth < 500 ? Math.min(420, im.naturalWidth * 2.5) + 'px' : ''; zoom(0); lb.classList.add('on'); document.body.style.overflow = 'hidden'; }
      im.addEventListener('click', open);
    });
    lb.querySelectorAll('[data-z]').forEach(function (b) { b.addEventListener('click', function () { zoom(parseFloat(b.dataset.z)); }); });
    lb.querySelector('.x').addEventListener('click', close);
    stage.addEventListener('click', function (ev) { if (ev.target === stage) close(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); });
    stage.addEventListener('wheel', function (ev) { ev.preventDefault(); zoom(ev.deltaY < 0 ? 1.15 : .87); }, { passive: false });
    img.addEventListener('dblclick', function () { zoom(z > 1 ? 0 : 2.5); });
    img.addEventListener('pointerdown', function (ev) { drag = [ev.clientX - tx, ev.clientY - ty]; img.setPointerCapture(ev.pointerId); });
    img.addEventListener('pointermove', function (ev) { if (drag && z > 1) { tx = ev.clientX - drag[0]; ty = ev.clientY - drag[1]; apply(); } });
    img.addEventListener('pointerup', function () { drag = null; });
    img.addEventListener('dragstart', function (ev) { ev.preventDefault(); });
  })();

  /* ---------- hero episode ---------- */
  (function () {
    var slots = document.querySelectorAll('#slots .slot'); if (!slots.length) return;
    var reduce = window.__still || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var IC = { r: ['search', 'Retrieve'], i: ['eye', 'Inspect'], c: ['crop-alt', 'Crop'], x: ['ban', 'Rejected'] };
    var RUNS = {
      'ViBES + learned box': { ok: true, ans: 'Downy Mildew', steps: [
        ['r', 'Retrieve with the question and the input photo. A Septoria brown spot entry comes back.'],
        ['r', 'Retrieve again, this time by the input image.'],
        ['i', 'Inspect a Downy Mildew photo: it shows the same yellowish spots.'],
        ['r', 'Retrieve “Soybean - Downy Mildew”. The gold entry is found, and the retrieval limit of 3 is used.'],
        ['i', 'Inspect the Downy Mildew entry.'],
        ['c', 'Crop the input photo to look at the leaf spots. The learned selector picks the region.'],
        ['c', 'Crop again on a second region.'],
        ['c', 'Crop a third region: the crop shows yellowish spots on the leaf.']] },
      'Zero-shot agent': { ok: false, ans: 'Septoria brown spot', steps: [
        ['r', 'Retrieve with the question and the input photo. A Septoria brown spot entry comes back.'],
        ['i', 'Inspect a Septoria photo.'], ['c', 'Crop the input photo.'],
        ['i', 'Inspect another Septoria photo.'], ['c', 'Crop the input photo again.'],
        ['i', 'Inspect a third Septoria photo.'], ['c', 'Crop a third time. No new retrieval so far.'],
        ['r', 'Retrieve “Soybean disease with angular brown spots on leaves”: Septoria and Brown Spot again.'],
        ['x', 'Inspect a Brown Spot photo: rejected, the inspection limit is used up.']] }
    };
    var run = 'ViBES + learned box', n = 0, timer = null, left = $('left'), note = $('epnote'), play = $('ep-play');
    seg($('ep-runs'), Object.keys(RUNS), run, function (o) { run = o; n = 0; paint(); start(); }, 'Which run');
    function paint() {
      var R = RUNS[run], S = R.steps;
      slots.forEach(function (sl, k) {
        if (k < Math.min(n, S.length)) { var st = S[k][0]; sl.className = 'slot on ' + st; sl.innerHTML = '<span><i class="fas fa-' + IC[st][0] + '"></i><em>' + IC[st][1] + '</em></span>'; }
        else { sl.className = 'slot'; sl.innerHTML = '<span class="num">' + (k + 1) + '</span>'; }
        sl.classList.toggle('cur', k === n - 1);
      });
      left.textContent = 10 - Math.min(n, S.length);
      var done = n > S.length;
      note.className = 'ep-note' + (done ? (R.ok ? ' good' : ' bad') : '');
      note.innerHTML = !n ? 'The agent sees the question, the photo and a budget of 10 tool calls. Click any slot to step through.' :
        done ? '<b>Answer: ' + R.ans + '.</b> ' + (R.ok ? 'Correct, with ' + (10 - S.length) + ' calls unused.' : 'Wrong: the agent never searched for another disease.') :
        '<b>Call ' + n + ' of 10.</b> ' + S[n - 1][1];
    }
    function stop() { clearInterval(timer); timer = null; play.innerHTML = '<i class="fas fa-play"></i>'; play.setAttribute('aria-label', 'Play'); }
    function start() { if (reduce) return; clearInterval(timer); play.innerHTML = '<i class="fas fa-pause"></i>'; play.setAttribute('aria-label', 'Pause');
      timer = setInterval(function () { n = n > RUNS[run].steps.length ? 0 : n + 1; paint(); }, 1700); }
    play.addEventListener('click', function () { if (timer) stop(); else start(); });
    slots.forEach(function (sl, k) { sl.addEventListener('click', function () { stop(); n = Math.min(k + 1, RUNS[run].steps.length + 1); if (k >= RUNS[run].steps.length) n = RUNS[run].steps.length + 1; paint(); }); });
    if (reduce) { n = RUNS[run].steps.length + 1; paint(); stop(); } else { paint(); start(); }
  })();

  /* ---------- count-up stats and reveal ---------- */
  (function () {
    var still = window.__still || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var rev = document.querySelectorAll('.reveal');
    if (still || !('IntersectionObserver' in window)) { rev.forEach(function (e) { e.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { threshold: .06 });
    rev.forEach(function (e) { io.observe(e); });
    document.querySelectorAll('.stat .num[data-to]').forEach(function (el) {
      var to = parseFloat(el.dataset.to), pre = el.dataset.pre || '', t0 = null;
      function step(t) { if (!t0) t0 = t; var p = Math.min(1, (t - t0) / 1100), v = to * (1 - Math.pow(1 - p, 3)); el.textContent = pre + v.toFixed(1); if (p < 1) requestAnimationFrame(step); }
      requestAnimationFrame(step);
    });
  })();
})();
