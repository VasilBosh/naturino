/* ❄️ СНЕГОВАЛЕЖ за kids.naturinokids.bg — спира САМ след 01.03.2027 г.
   Изключване веднага: изтрийте реда със /snow/snow.js от index.html.
   Не пипа текстове и не участва в поръчката; при формата за поръчка не вали. */
window.NK_SNOW = {
  end: '2027-03-02T00:00:00+02:00',
  targets: [
    'header + div .bg-amber-400.rounded-full',            // жълтият надпис горе
    '.backdrop-blur-md.shadow-2xl',                       // картата с продукта и „Какво се забелязва“
    '.btn-cta-primary', '.btn-cta-secondary',
    '.from-amber-300.rounded-2xl', '.from-blue-50.rounded-2xl',
    '[class*="min-h-[72px]"]', '.card-hover', '[class*="rounded-[28px]"]',
    '[id^="paketi-"] .container-custom > .grid > div',
    '.rounded-3xl.shadow-xl', '.rounded-3xl.to-orange-50', '.from-emerald-600.to-teal-600'
  ].join(','),
  skip: '#checkout',
  product: '.rounded-2xl.backdrop-blur-md.shadow-2xl',    // тук мечката идва първо
  badge: ':scope > .-top-5.whitespace-nowrap',
  quiet: '#order-form',
  bear: '/snow/bear.webp',
  fox: '/snow/fox.webp',
  squ: '/snow/squirrel.webp',
  cards: '[id^="paketi-"] .container-custom > .grid > div',
  // катеричката спира само на пакета от 3 опаковки; при последните пакети, до самата форма за поръчка, не идва
  stop: '#paketi-gore .container-custom > .grid > div:nth-child(2), #paketi-sredata .container-custom > .grid > div:nth-child(2)',
  // [животно, най-рано (мс), пауза след предишното (мс), къде] — тръгва само ако мястото е на екрана
  plan: [
    ['bear', 1200, 0, 'header + div .bg-amber-400.rounded-full, .rounded-2xl.backdrop-blur-md.shadow-2xl'],
    ['fox', 8000, 5000, '[class*="min-h-[72px]"]'],
    ['fox', 12000, 8000, '.card-hover'],
    ['bear', 30000, 4000, '']
  ],
  z: 40, zPile: 25,
  test: window.NK_SNOW_TEST
};
/* Снеговалеж: вали, трупа се по избрани елементи, с мишка/пръст става на топка и пада. Спира сам на END. */
(function () {
  var C = window.NK_SNOW || {};
  var END = C.end || '2027-03-02T00:00:00+02:00';
  var SEL = C.targets || '[data-snow]';
  if (window.__nkSnow || Date.now() >= Date.parse(END)) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (navigator.webdriver && !C.test || /HeadlessChrome|bot|crawl|spider/i.test(navigator.userAgent) && !C.test) return;
  window.__nkSnow = { frames: 0, ms: 0 };
  function start() {
    var S = window.__nkSnow, W, H, D = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.25 : 2), STEP = 3, MAX = 20, PAD = 62;
    var cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:' + (C.z || 40) + '';
    document.body.appendChild(cv);
    var flakes = [], piles = [], balls = [], px = null, py = null, raf = 0, last = 0, tick = 0;
    function rnd(a, b) { return a + Math.random() * (b - a); }
    /* естествен сняг: меки неправилни парцали от слепени кристали, в три дълбочини */
    function blob(c, x, y, r, col, a) { var q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(' + col + ',' + a + ')'); q.addColorStop(.45, 'rgba(' + col + ',' + a * .8 + ')'); q.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = q; c.fillRect(x - r, y - r, r * 2, r * 2); }
    var SP = [0, 1, 2, 3, 4, 5, 6, 7].map(function () {
      var s = document.createElement('canvas'), c = s.getContext('2d'), n = 5 + Math.floor(Math.random() * 5), o = [], i, a, d; s.width = s.height = 64;
      for (i = 0; i < n; i++) { a = rnd(0, 6.3); d = rnd(0, 12); o.push([32 + Math.cos(a) * d * 1.15, 32 + Math.sin(a) * d * .85, rnd(8, 15)]); }
      o.forEach(function (b) { blob(c, b[0], b[1] + 2, b[2] * 1.3, '96,136,184', .4); });
      o.forEach(function (b) { blob(c, b[0], b[1], b[2], '224,236,249', .95); });
      return s; });
    function flake(f, top) { f.x = rnd(-20, W + 20); f.y = top ? rnd(-60, -5) : rnd(-H, H); var z = Math.random(); f.r = z < .5 ? rnd(2, 3.4) : z < .9 ? rnd(3.4, 6) : rnd(5.5, 7.5); f.v = 20 + f.r * 4.6 + rnd(-4, 6); f.s = SP[Math.floor(Math.random() * 8)]; f.o = z < .5 ? .88 : 1; f.q = rnd(-.35, .35); f.p = rnd(0, 6.3); f.w = rnd(5, 20); return f; }
    function size() {
      if (cv.width && window.innerWidth === W && window.innerHeight <= H) return;
      W = window.innerWidth; H = window.innerHeight; cv.style.height = H + 'px'; cv.width = W * D; cv.height = H * D; g.setTransform(D, 0, 0, D, 0, 0);
      var n = C.flakes || (W < 768 ? 30 : 85); while (flakes.length < n) flakes.push(flake({}, false)); flakes.length = n;
    }
    var quiet = false, seen = [], io = C.quiet && window.IntersectionObserver ? new IntersectionObserver(function (es) {
      es.forEach(function (e) { quiet = e.isIntersecting; }); cv.style.opacity = quiet ? 0 : 1; wake(); }, { rootMargin: '-20% 0px -20% 0px' }) : null;
    cv.style.transition = 'opacity .5s';
    function place(near) {
      if (io) { var qe = document.querySelector(C.quiet); if (qe && seen[0] !== qe) { io.disconnect(); seen = [qe]; io.observe(qe); } }
      var all = !near, sy = window.pageYOffset;
      if (all) { var els = [].slice.call(document.querySelectorAll(SEL)).filter(function (e) { return !(C.skip && e.closest(C.skip)) && !(W < 768 && e.id === 'mainSlider') && !fixed(e); }).slice(0, 80);
        piles = piles.filter(function (p) { if (els.indexOf(p.el) < 0) { p.c.remove(); return false; } return true; });
        els.forEach(function (el) { if (piles.some(function (q) { return q.el === el; })) return;
          var p = { el: el, c: document.createElement('canvas'), w: 0, max: MAX, sd: rnd(0, 99), rad: 0 }; p.c.setAttribute('aria-hidden', 'true');
          p.c.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;transition:opacity .3s;z-index:' + (C.zPile || 25); p.inn = !!(C.product && el.matches(C.product)); if (p.inn) { p.c.style.zIndex = 0; el.insertBefore(p.c, el.firstChild); } else document.body.appendChild(p.c); piles.push(p); }); }
      piles.forEach(function (p) {
        var el = p.el, r = el.getBoundingClientRect(), w = Math.round(r.width), i, n;
        p.x = r.left + window.pageXOffset; p.y = r.top + sy; p.near = w > 0 && r.top > -H && r.top < H * 2;
        var o = p.near ? visible(el) : 1; p.on = w > 0 && o > .5; p.vis = p.on && r.top > -60 && r.top < H + 60;
        if (!p.near) { if (w !== p.w && p.c.width > 1) { p.c.width = p.c.height = 1; p.w = 0; } p.c.style.display = 'none'; return; }
        if (w !== p.w) { p.w = w; p.max = room(el, r); n = Math.max(2, Math.ceil(w / STEP) + 1); var old = p.h; p.h = new Float32Array(n);
          p.rad = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, 30, w / 2, r.height / 2);
          for (i = 0; i < n; i++) p.h[i] = old ? old[Math.floor(i * old.length / n)] : cap(p, i * STEP) * (.68 + .17 * Math.sin(i / 7 + p.sd) + .12 * Math.sin(i / 2.9 + p.sd * 2)); /* вече натрупан сняг */
          p.c.width = Math.max(1, w) * D; p.c.height = PAD * D; p.c.style.width = w + 'px'; p.c.style.height = PAD + 'px'; p.fresh = p.dirty = true; }
        if (C.badge) { var bd = el.querySelector(C.badge), br = bd && bd.getBoundingClientRect(), bu = br && br.top < r.top - 2 && br.width ? { a: Math.round(br.left - r.left), b: Math.round(br.right - r.left), h: Math.round(Math.min(26, r.top - br.top)) } : null;
          if (JSON.stringify(bu) !== JSON.stringify(p.bump || null)) { p.bump = bu; p.dirty = true; } }
        p.c.style.transform = p.inn ? 'translate(' + -el.clientLeft + 'px,' + (-el.clientTop - PAD + 14) + 'px)' : 'translate(' + p.x + 'px,' + (p.y - PAD + 14) + 'px)'; p.c.style.display = ''; p.c.style.opacity = p.on ? 1 : 0; if (p.fresh) { p.fresh = false; draw(p); }
      });
    }
    function fixed(e) { for (; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return true; return false; }
    function visible(e) { var o = 1, k = 0; for (; e && e !== document.body && k < 5; e = e.parentElement, k++) o = Math.min(o, +getComputedStyle(e).opacity); return o; }
    /* колко място има над елемента, за да не закрива снегът текста над него */
    function room(el, r) { var m = MAX, e = el, k = 0; for (; e && e.parentElement && k < 3 && e.tagName !== 'SECTION'; e = e.parentElement, k++) [].forEach.call(e.parentElement.children, function (q) {
        if (q === e || getComputedStyle(q).position === 'absolute') return; var b = q.getBoundingClientRect(); if (b.width && b.height && b.bottom <= r.top + 1 && b.right > r.left + 8 && b.left < r.right - 8) m = Math.min(m, r.top - b.bottom - 1); }); return Math.max(6, m); }
    /* горният ръб на елемента, с отчитане на заоблените ъгли */
    function edge(p, x) { var u = p.bump; if (u && x > u.a && x < u.b) { var q = Math.min(x - u.a, u.b - x), z = u.h; return -(q < z ? Math.sqrt(z * z - (z - q) * (z - q)) : z); } var r = p.rad, d = x < r ? r - x : x > p.w - r ? x - (p.w - r) : 0; return d ? r - Math.sqrt(Math.max(0, r * r - d * d)) : 0; }
    function cap(p, x) { return p.max * (W < 768 ? .85 : 1) * (.82 + .18 * Math.sin(x / 31 + p.w)) * Math.min(1, .15 + Math.min(x, p.w - x) / 34); }
    function add(p, x, a) { var c = x / STEP, s = 4, i; for (i = Math.max(0, Math.floor(c - 10)); i <= Math.min(p.h.length - 1, c + 10); i++)
        p.h[i] = Math.min(cap(p, i * STEP), p.h[i] + a * Math.exp(-(i - c) * (i - c) / (2 * s * s))); p.dirty = true; }
    function settle(p) { for (var i = 1; i < p.h.length; i++) { var d = p.h[i] - p.h[i - 1]; if (Math.abs(d) > 2.4) { var m = (Math.abs(d) - 2.4) / 2 * (d > 0 ? 1 : -1); p.h[i] -= m; p.h[i - 1] += m; p.dirty = true; } } }
    function draw(p) {
      p.dirty = false; var c = p.c.getContext('2d'), b = PAD - 14, i, n = p.h.length, x; c.setTransform(D, 0, 0, D, 0, 0); c.clearRect(0, 0, p.w, PAD);
      c.beginPath(); c.moveTo(0, b + edge(p, 0) + 1);
      for (i = 0; i < n; i++) { x = Math.min(i * STEP, p.w); c.lineTo(x, b + edge(p, x) - p.h[i]); }
      for (i = n - 1; i >= 0; i--) { x = Math.min(i * STEP, p.w); c.lineTo(x, b + edge(p, x) + Math.min(3, p.h[i] * .3)); }
      c.closePath(); var q = c.createLinearGradient(0, b - MAX, 0, b + 5); q.addColorStop(0, '#fff'); q.addColorStop(1, '#cfe0f2'); c.fillStyle = q; c.fill();
      c.strokeStyle = 'rgba(130,164,202,.7)'; c.lineWidth = 1; c.stroke();
    }
    /* една топка на елемент: расте до нормален размер, после само обира, и пада чак от ръба */
    function rad(m) { return 15 * (1 - Math.exp(-Math.sqrt(m) / 14)) + 2; }
    function roll(p, to) {
      var b = p.b, x0 = b.lx, x1 = Math.max(0, Math.min(p.w, to)), i, e = Math.min(p.h.length - 1, Math.ceil((Math.max(x0, x1) + 11) / STEP));
      for (i = Math.max(0, Math.floor((Math.min(x0, x1) - 11) / STEP)); i <= e; i++) { b.m += p.h[i] * STEP; p.h[i] = 0; }
      p.dirty = true; if (to !== x0) b.dir = to > x0 ? 1 : -1; b.a += (x1 - x0) / rad(b.m); b.lx = x1;
      if (to <= 1 || to >= p.w - 1) { var R = rad(b.m); balls.push({ m: b.m, a: b.a, x: p.x - window.pageXOffset + x1 + b.dir * R * .5, y: p.y - window.pageYOffset + edge(p, x1) - R, vx: b.dir * 55, vy: 0 }); p.b = null; }
    }
    function free() { piles.forEach(function (p) { if (p.b) p.b.held = false; }); }
    function move(x, y) {
      var ox = px === null ? x : px, oy = py === null ? y : py; px = x; py = y;
      piles.forEach(function (p) {
        if (!p.vis || !p.h) return;
        var l = p.x - window.pageXOffset, t = p.y - window.pageYOffset, a = ox - l, b = x - l, B = p.b;
        if (B && B.held) { if (y < t - 75 || y > t + 45) B.held = false; else roll(p, b); return; }
        var n = Math.min(40, Math.ceil(Math.max(Math.abs(b - a), Math.abs(y - oy)) / 6) || 1), k, lx, ly, i;
        for (k = 0; k <= n; k++) { lx = a + (b - a) * k / n; ly = oy + (y - oy) * k / n - t; if (lx < 0 || lx > p.w) continue;
          if (B) { var R = rad(B.m); if (Math.abs(lx - B.lx) < R + 10 && ly > -2 * R - 8 && ly < 14) { B.held = true; roll(p, b); return; } continue; }
          i = Math.min(p.h.length - 1, Math.round(lx / STEP)); if (ly < -p.h[i] - 8 || ly > 12 || p.h[i] < 1.5) continue;
          p.b = { m: 0, a: 0, lx: lx, dir: b < a ? -1 : 1, held: true }; roll(p, b); return; }
      });
      wake();
    }
    /* бялата мечка: влиза отстрани, пързаля се по корем по реда карти и избутва снега */
    var mark = 0, slow = 0, born = 0, shot = null, again = 0, free2 = 0, sY = -1, sT = 0,
      /* [животно, най-рано (мс), пауза след предишното, къде] — тръгва само ако мястото е на екрана и човек е спрял да превърта */
      PLAN = C.plan.slice(), bear = null, bits = [], next = 0, IMG = new Image(); IMG.src = C.bear || 'bear.webp';
    function avg(p) { var q = 0, i; for (i = 0; i < p.h.length; i++) q += p.h[i]; return q / p.h.length; }
    function send(force, only) {
      if (bear || run || !IMG.complete || !IMG.naturalWidth) return false; var sy = window.pageYOffset, best = null, sc = force ? -1 : (C.bearSnow || 2.5), a = document.activeElement;
      if (!force && a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return false;
      piles.forEach(function (p) { if (!p.vis || !p.h) return; var y = p.y - sy, v = avg(p); if (only ? p !== only : false) return; if (p.w > 120 && y > 70 && y < H - 30 && v > sc) { sc = v; best = p; } });
      if (!best) return false;
      var row = piles.filter(function (p) { return p.vis && p.h && p.w > 120 && Math.abs(p.y - best.y) < (W < 768 ? 24 : 90); }).sort(function (a, b) { return a.x - b.x; }), L = W < 768 ? 122 : 156;
      bear = { row: row, k: 0, L: L, v: W < 768 ? 150 : 210, x: window.pageXOffset - L, y: row[0].y - 40, a: 0, t: 0 }; hop(row[0]); return true;
    }
    function hop(p) { var b = bear, x1 = p.x + Math.min(b.L * .4, p.w / 2), d = Math.max(30, x1 - b.x); b.m = 'hop'; b.t = 0; b.T = d / (b.v * (1 + d / 600)); b.x0 = b.x; b.y0 = b.y; b.x1 = x1; b.y1 = p.y + 2; b.up = Math.min(34, 8 + d * .07); }
    function spray(x, y, m, v) { for (var n = Math.min(7, Math.ceil(m / 16)); n-- && bits.length < 130;) bits.push({ x: x + rnd(-6, 8), y: y - rnd(0, 12), vx: v * rnd(.75, 1.7), vy: -rnd(30, 210), r: rnd(2.5, 7), s: SP[Math.floor(Math.random() * 8)], a: rnd(0, 6) }); }
    function bearStep(dt, sx, sy, t) {
      var b = bear, p = b.row[b.k], oy = b.y, i, e, m = 0; b.t += dt;
      if (b.m === 'hop') { var u = Math.min(1, b.t / b.T); b.x = b.x0 + (b.x1 - b.x0) * u; b.y = b.y0 + (b.y1 - b.y0) * u - b.up * 4 * u * (1 - u); b.a = Math.atan2((b.y1 - b.y0) - b.up * 4 * (1 - 2 * u), b.x1 - b.x0) * .8;
        if (u === 1) { b.m = 'slide'; b.y = b.y1; } }
      else if (b.m === 'slide') { b.x += b.v * dt; b.a *= .8; b.y += (p.y + 2 - b.y) * Math.min(1, dt * 7);
        var nx = b.row[b.k + 1], gap = nx ? nx.x - p.x - p.w : 0; /* карти една до друга: плъзга се, без да подскача */
        if (nx && gap < 110) { if (b.x > p.x + p.w + gap / 2 - b.L * .3) b.k++; }
        else if (b.x > p.x + p.w - b.L * .05) { if (b.row[++b.k]) hop(b.row[b.k]); else { b.m = 'fall'; b.vy = -60; } } }
      else { b.x += b.v * .8 * dt; b.vy += 900 * dt; b.y += b.vy * dt; b.a = Math.min(1.1, b.a + dt * 1.7); }
      if (b.m === 'slide') b.row.forEach(function (p, n) { var f = b.x + b.L * .46 - p.x, m = 0, i, e; if (f < 0 || n > b.k + 1 || n < b.k - 1) return;
        e = Math.min(p.h.length - 1, Math.floor(f / STEP)); for (i = 0; i <= e; i++) { m += p.h[i] * STEP; p.h[i] = 0; } if (m > 0) { p.dirty = true; spray(p.x + Math.min(f, p.w), p.y, m, b.v); }
        if (p.b && p.b.lx < f + 12) { balls.push({ m: p.b.m, a: p.b.a, x: p.x + p.b.lx - sx, y: p.y - sy - 20, vx: b.v * 1.3, vy: -230 }); p.b = null; } });
      if (b.y - sy > H + 90 || b.x - sx > W + b.L) { bear = null; return; }
      var k = b.L / 228; g.save(); g.translate(b.x - sx, b.y - sy); g.rotate(b.a); g.scale(k, k); g.translate(-114, -88); g.drawImage(IMG, 0, 0, 228, 93);
      /* краят на шала се вее */
      g.beginPath(); for (i = 0; i <= 10; i++) g.lineTo(137 - i * 5.6, 36 - i * 1.7 + Math.sin(t / 75 - i * .6) * i * .7);
      g.lineJoin = 'round'; g.lineCap = 'butt'; g.strokeStyle = '#7d0f19'; g.lineWidth = 12.5; g.stroke(); g.strokeStyle = '#c41c29'; g.lineWidth = 11; g.stroke(); g.setLineDash([1.3, 2.2]); g.strokeStyle = 'rgba(110,8,18,.5)'; g.lineWidth = 10; g.stroke(); g.restore();
    }
    /* лисичка и катеричка: тичат покрай картите, без да чистят снега */
    var run = null, prints = [], KIND = { fox: { n: 8, fw: 282, fh: 157, w: 168, wm: 124, v: 300, vm: 215, fps: 15, foot: 12 }, squ: { n: 8, fw: 234, fh: 127, w: 122, wm: 100, v: 290, vm: 190, fps: 15, foot: 10 } };
    Object.keys(KIND).forEach(function (k) { KIND[k].img = new Image(); if (C[k]) KIND[k].img.src = C[k]; });
    function go(kind, only) {
      var K = KIND[kind]; if (run || bear || !K.img.naturalWidth) return false; var sy = window.pageYOffset, best = null, sc = 1e9;
      piles.forEach(function (p) { var y = p.y - sy; if (!p.vis || !p.h || p.w < 150 || y < 70 || y > H * .96) return; var d = Math.abs(y - H * .4) - (p.el.matches(C.cards) ? 900 : 0); if (d < sc) { sc = d; best = p; } });
      if (only) best = only; if (!best) return false;
      var row = piles.filter(function (p) { return p.vis && p.h && p.w >= 120 && Math.abs(p.y - best.y) < (W < 768 ? 24 : 90); }).sort(function (a, b) { return a.x - b.x; });
      var m = W < 768, w = m ? K.wm : K.w, under = kind === 'fox' && !m && best.el.matches(C.cards), dir = kind === 'fox' ? -1 : 1, gy = 0;
      if (under) row.forEach(function (p) { gy = Math.max(gy, p.el.getBoundingClientRect().bottom + sy); });
      run = { K: K, row: row, w: w, v: m ? K.vm : K.v, dir: dir, x: window.pageXOffset + (dir > 0 ? -w : W + w), ground: under ? gy + w * .56 * .62 : 0, y: null, t: 0, st: 0, a: 0, stops: kind === 'squ' && C.stop ? row.filter(function (p) { return p.el.matches(C.stop); }) : [], wait: 0, all: 1 }; return true;
    }
    function level(R, x) { /* височина на повърхността под животното; между картите и отстрани — дъга */
      if (R.ground) return R.ground; var i, p, l = null, n = null;
      for (i = 0; i < R.row.length; i++) { p = R.row[i]; if (x >= p.x && x <= p.x + p.w) { var q = Math.max(0, Math.min(p.w, x - p.x)); return p.y + edge(p, Math.max(p.rad, Math.min(p.w - p.rad, q))) - p.h[Math.min(p.h.length - 1, Math.round(q / STEP))] * .6; } if (p.x + p.w < x) l = p; else if (!n) n = p; }
      if (l && n) { var g = n.x - l.x - l.w, u = (x - l.x - l.w) / g; return l.y + (n.y - l.y) * u - Math.min(30, g * .35) * 4 * u * (1 - u) * .6; }
      var e = n || l, d = n ? n.x - x : x - l.x - l.w; return e.y - 34 * Math.sin(Math.min(1, d / 260) * Math.PI) + Math.max(0, d - 130) * .35;
    }
    function runStep(dt, sx, sy, t) {
      var R = run, K = R.K; R.t += dt;
      if (R.stops.length && !(R.wait > 0)) { var sx0 = R.stops[0].x + R.stops[0].w / 2; if (Math.abs(R.x - sx0) < R.v * dt + 1) { R.x = sx0; R.wait = R.all = 1.6; R.stops.shift(); } }
      var still = R.wait > 0; if (still) R.wait -= dt; else R.x += R.dir * R.v * dt; var y = level(R, R.x); if (R.y === null) R.y = y; var py = R.y; R.y += (y - R.y) * Math.min(1, dt * 14);
      var sl = Math.max(-.5, Math.min(.5, Math.atan2(R.y - py, R.v * dt))); R.a += (sl - R.a) * .2;
      if (still) R.a = 0; else R.st += R.v * dt; if (R.st > R.w * .3) { R.st = 0; var over = R.ground || R.row.some(function (p) { return R.x > p.x + 8 && R.x < p.x + p.w - 8; });
        if (over) { if (R.ground) prints.push({ x: R.x - R.dir * R.w * .1, y: R.y + (prints.length % 2 ? 1 : -3), l: 5, r: 3.2 }); for (var n = 3; n--;) bits.push({ x: R.x - R.dir * R.w * .3, y: R.y - 3, vx: -R.dir * rnd(20, 90), vy: -rnd(40, 130), r: rnd(1.6, 3.6), s: SP[Math.floor(Math.random() * 8)], a: 0 }); } }
      if (R.dir > 0 ? R.x - sx > W + R.w : R.x - sx < -R.w) { run = null; return; }
      var h = R.w * K.fh / K.fw, f = still ? (R.wait > R.all - .2 || R.wait < .2 ? 8 : R.wait > R.all - .34 || R.wait < .34 ? 9 : 10) : Math.floor(R.t * K.fps) % K.n; g.save(); g.translate(R.x - sx, R.y - sy);
      g.fillStyle = 'rgba(40,62,84,.13)'; g.beginPath(); g.ellipse(0, 1, R.w * .3, 4, 0, 0, 6.3); g.fill();
      g.rotate(R.a * R.dir); g.scale(R.dir, 1); g.drawImage(K.img, f * K.fw, 0, K.fw, K.fh, -R.w * .5, -h + K.foot * R.w / K.fw, R.w, h); g.restore();
    }
    function drawPrints(dt, sx, sy) { for (var i = prints.length - 1; i >= 0; i--) { var q = prints[i]; q.l -= dt; if (q.l <= 0) { prints.splice(i, 1); continue; } g.fillStyle = 'rgba(120,150,184,' + Math.min(.4, q.l * .2) + ')'; g.beginPath(); g.ellipse(q.x - sx, q.y - sy, q.r * 1.3, q.r * .7, 0, 0, 6.3); g.fill(); } }
    function ball(b) { var R = rad(b.m), q = g.createRadialGradient(b.x - R * .35, b.y - R * .4, R * .1, b.x, b.y, R); q.addColorStop(0, '#fff'); q.addColorStop(.7, '#eaf2fa'); q.addColorStop(1, '#b9cfe5');
      g.fillStyle = q; g.beginPath(); g.arc(b.x, b.y, R, 0, 6.3); g.fill(); g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.strokeStyle = 'rgba(140,172,206,.55)'; g.lineWidth = 1.2;
      g.beginPath(); g.arc(0, 0, R * .72, .3, 1.5); g.stroke(); g.beginPath(); g.arc(0, 0, R * .62, 4.9, 5.7); g.stroke(); g.beginPath(); g.arc(0, 0, R * .35, 3.2, 4.6); g.stroke(); g.restore(); }
    function frame(t) {
      raf = 0; if (document.hidden || quiet) return; if (W < 768 && !bear && !run && !prints.length && !bits.length && !balls.length && !piles.some(function (p) { return p.b; }) && t - last < 30) return wake(); var t0 = performance.now(), dt = Math.min(.05, (t - last) / 1000 || .016), i, j; last = t; tick++;
      g.clearRect(0, 0, W, H); var gust = Math.sin(t / 7000) + .5 * Math.sin(t / 2900); var sx = window.pageXOffset, sy = window.pageYOffset;
      for (i = 0; i < flakes.length; i++) { var f = flakes[i], oy = f.y; f.y += f.v * dt; f.p += dt * .8; f.x += gust * f.v * .22 * dt; if (f.x > W + 30) f.x = -25; else if (f.x < -30) f.x = W + 25; var x = f.x + Math.sin(f.p) * f.w + Math.sin(f.p * 2.3) * f.w * .25;
        for (j = 0; j < piles.length; j++) { var p = piles[j]; if (!p.vis) continue; var lx = x - p.x + sx; if (lx < 2 || lx > p.w - 2) continue;
          var top = p.y - sy + edge(p, lx) - p.h[Math.round(lx / STEP)]; if (oy <= top && f.y >= top && Math.random() < .5) { add(p, lx, f.r * (W < 768 ? .5 : .6)); flake(f, true); break; } }
        if (f.y > H + 6) flake(f, true); var ca = Math.cos(f.p * f.q) * D, sa = Math.sin(f.p * f.q) * D; g.globalAlpha = f.o; g.setTransform(ca, sa, -sa, ca, x * D, f.y * D); g.drawImage(f.s, -f.r, -f.r, f.r * 2, f.r * 2); }
      g.globalAlpha = 1; g.setTransform(D, 0, 0, D, 0, 0);
      for (j = 0; j < piles.length; j++) { var q = piles[j]; if (q.b && !q.b.held) roll(q, q.b.lx + q.b.dir * 130 * dt);
        if (q.b) { var z = rad(q.b.m); ball({ m: q.b.m, a: q.b.a, x: q.x - sx + q.b.lx, y: q.y - sy + edge(q, q.b.lx) - z + 1 }); } }
      for (i = balls.length - 1; i >= 0; i--) { var b = balls[i]; b.vy += 1100 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.vx * dt / 14; if (b.y > H + 40) balls.splice(i, 1); else ball(b); }
      for (i = bits.length - 1; i >= 0; i--) { var c = bits[i]; c.vy += 620 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .992; if (c.y - sy > H + 20) { bits.splice(i, 1); continue; } g.drawImage(c.s, c.x - sx - c.r * 1.5, c.y - sy - c.r * 1.5, c.r * 3, c.r * 3); }
      if (prints.length) drawPrints(dt, sx, sy);
      if (bear) bearStep(dt, sx, sy, t); else if (run) runStep(dt, sx, sy, t);
      if (shot) { shot[1]++; var ay = bear ? bear.y : run ? run.y : null; if (ay !== null && ay - sy > 50 && ay - sy < H - 40) { shot[2]++; shot[3] = 0; } else if (ay !== null && ++shot[3] > 25) { bear = run = null; } /* човекът е превъртял нататък */
        if (!bear && !run) { if (shot[2] < shot[1] * .55) { if (shot[0][0] === 'squ') shot[4].forEach(function (e) { e.nkSq = 0; }); else if (again++ < 3) PLAN.unshift(shot[0]); } shot = null; free2 = t; } } /* ако не е видяно, идва пак */
      if (sy !== sY) { sY = sy; sT = t; }
      if (!born) born = t;
      if (!bear && !run && tick % 6 === 0 && t - born > 2500 && (!free2 || t - free2 > 300)) { /* катеричката: щом се видят пакети, спира на всеки от тях */
        var pk = piles.filter(function (o) { var y = o.y - sy; return o.vis && o.h && !o.el.nkSq && o.el.matches(C.stop) && y > (W < 768 ? 70 : 100) && y < H * (W < 768 ? .78 : .85); }).sort(function (a, b) { return Math.abs(a.y - sy - H * .4) - Math.abs(b.y - sy - H * .4); })[0];
        if (pk && go('squ', pk)) { var cs = run.stops.map(function (o) { o.el.nkSq = 1; return o.el; }); shot = [['squ'], 0, 0, 0, cs]; } }
      if (!bear && !run && tick % 10 === 0 && PLAN.length) {
        if (t - sT > 200) for (i = 0; i < PLAN.length; i++) { var pl = PLAN[i]; if (t - born < pl[1] || free2 && t - free2 < pl[2]) continue;
          var at = piles.filter(function (o) { var y = o.y - sy; return o.vis && o.h && o.w > 120 && y > 70 && y < H * .76 && (!pl[3] || o.el.matches(pl[3])); }).sort(function (a, b) { return pl[0] === 'fox' ? a.y - b.y : Math.abs(a.y - sy - H * .4) - Math.abs(b.y - sy - H * .4); })[0];
          if (at && (pl[0] === 'bear' ? send(true, at) : go(pl[0], at))) { PLAN.splice(i, 1); shot = [pl, 0, 0, 0]; break; } } }
      if (tick % 6 === 0) for (i = 0; i < piles.length; i++) if (piles[i].near && piles[i].h) { settle(piles[i]); if (piles[i].dirty && (W >= 768 || tick % 18 === 0 || bear || piles[i].b)) draw(piles[i]); }
      if (tick % 90 === 0) { var el = t - mark; mark = t; if (tick > 180 && el > 90000 / 15 && el < 20000 && ++slow > 1) { slow = 0; flakes.length = flakes.length > 25 ? flakes.length >> 1 : 0; } }
      if (tick % 90 === 0) place(); else if (tick % 10 === 0) place(true);
      if (tick % 60 === 0) piles.forEach(function (p) { if (p.h && !p.vis && avg(p) < p.max * .6) { for (var z = 0; z < p.h.length; z++) p.h[z] = Math.min(cap(p, z * STEP), p.h[z] + .5); p.dirty = true; } });
      S.frames++; S.ms += performance.now() - t0; wake();
    }
    function wake() { if (!raf && !document.hidden && !quiet) raf = requestAnimationFrame(frame); }
    size(); place(); S.bear = function () { return !run && send(true); }; S.go = go; S.run = function () { return run; }; S.state = function () { return bear; }; S.piles = function () { return piles; }; S.fill = function (v) { piles.forEach(function (p) { if (!p.h) return; for (var i = 0; i < p.h.length; i++) p.h[i] = Math.min(cap(p, i * STEP), v + Math.sin(i / 9) * 2); p.dirty = true; }); };
    window.addEventListener('resize', function () { size(); place(); });
    document.addEventListener('visibilitychange', wake);
    /* топка се прави само с мишка: на телефон превъртането с пръст не чисти снега */
    if (!window.matchMedia || matchMedia('(hover: hover) and (pointer: fine)').matches)
      window.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') move(e.clientX, e.clientY); }, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(function () { place(); }).observe(document.body);
    wake();
  }
  /* тръгва чак когато страницата е напълно заредена */
  function later() { setTimeout(function () { window.requestIdleCallback ? requestIdleCallback(start, { timeout: 2000 }) : start(); }, 1200); }
  document.readyState === 'complete' ? later() : window.addEventListener('load', later);
})();
