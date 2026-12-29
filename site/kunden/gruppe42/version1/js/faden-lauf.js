/* Gelber Faden, der beim Scrollen durch die Seite läuft. Stationen: [data-hand] Anfang, [data-quer="l|r"] Seitenwechsel an der Oberkante,
   [data-zug] Schritte (der Faden ent-wickelt sich darin), [data-blase] Ende als Rahmen. Nichts wird gespeichert oder gesendet. */
(function () {
'use strict';
var d = document, seite = d.querySelector('main > .v3'), ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!seite || !seite.querySelector('[data-blase],[data-zug]')) return;
var NS = 'http://www.w3.org/2000/svg', svg = d.createElementNS(NS, 'svg'), pfad = d.createElementNS(NS, 'path');
svg.setAttribute('class', 'lauf'); svg.setAttribute('aria-hidden', 'true'); svg.appendChild(pfad); seite.insertBefore(svg, seite.firstChild); seite.classList.add('faden-an');
var laenge = 0, tab = [], gezeigt = 0, laeuft = false;
function k(el) { var r = el.getBoundingClientRect(), s = seite.getBoundingClientRect(); return { l: r.left - s.left, r: r.right - s.left, o: r.top - s.top, u: r.bottom - s.top, b: r.width }; }
function lege() {
  var br = seite.clientWidth, klein = br <= 760, inn = seite.querySelector('.innen'), rand = parseFloat(getComputedStyle(inn).paddingLeft), kante = k(inn).l + rand;
  var m = klein ? 11 : Math.max(16, Math.min(kante / 2, kante - 40)), L = m, R = br - m, griff = seite.querySelector('[data-hand]'), hand = griff ? k(griff) : { l: k(inn).r - rand - 22, o: 0 }, x = R, y = hand.o, p = 'M' + [hand.l, y], h = 40, w = 1;
  // senkrecht, leicht von Hand gezogen
  function nach(yy) {
    var n = Math.max(1, Math.round((yy - y) / 260)), s = (yy - y) / n, a = klein ? 2 : 5;
    if (yy <= y) return;
    for (var i = 0; i < n; i++) { p += 'C' + [x + a * w, y + s / 3, x + a * w, y + s * 2 / 3, x, y + s]; w = -w; y += s; }
  }
  function quer(xx, yy, schlaufe) {
    var hub = Math.max(10, Math.min(klein ? 50 : 96, yy - y)), mx = (x + xx) / 2, r = klein ? 13 : 26, ri = xx > x ? 1 : -1, zug = Math.abs(xx - x) * .3, a = klein ? 4 : 16;
    nach(yy - hub); y = yy;
    // weiche Welle statt gerader Linie, in der Mitte eine kleine Schlaufe
    if (schlaufe) p += 'C' + [x, yy + a, x + ri * zug, yy + a, mx - ri * r, yy] + 'C' + [mx + ri * r * 1.6, yy - a * .8, mx + ri * r * 1.8, yy - r * 2.4, mx, yy - r * 2.4] + 'C' + [mx - ri * r * 1.8, yy - r * 2.4, mx - ri * r * 1.6, yy - a * .8, mx + ri * r, yy] + 'C' + [xx - ri * zug, yy + a, xx, yy - a, xx, yy + hub];
    else p += 'C' + [x, yy + a, x + ri * zug, yy + a, mx, yy] + 'C' + [xx - ri * zug, yy - a, xx, yy - a, xx, yy + hub];
    x = xx; y = yy + hub;
  }
  if (griff) p += 'C' + [(hand.l + R) / 2, y - 26, R, y - 10, R, y + h * 2];
  else p += 'C' + [hand.l + 4, 26, R, 24, R, h * 2]; y += h * 2;
  var reihen = Array.prototype.slice.call(seite.querySelectorAll('[data-quer]'));
  if (klein) reihen.forEach(function (q, i) { quer(q.dataset.quer === 'l' ? L : R, k(q).o - 20, i > 0); });
  else if (reihen.length) {
    // zwischen Fläche und Zeichnung gerade hinunter, in der Lücke zur nächsten Reihe eine Schlaufe
    var KANTE = [[.1, 0], [.36, 5], [.64, -4], [.9, 1]], q = [];
    reihen.forEach(function (el, i) {
      var c = k(el), li = el.dataset.quer === 'l', hoch = c.u - c.o, mi = br / 2;
      if (i) for (var yb = (c.o + k(reihen[i - 1]).u) / 2, n = 0; n <= 8; n++) q.push([mi + (li ? 1 : -1) * (n - 4 - 16 * Math.cos(n * Math.PI / 4)), yb + n - 4 + 16 * Math.sin(n * Math.PI / 4)]);
      KANTE.forEach(function (e) { q.push([mi + (li ? 1 : -1) * (8 + 2 * e[1]), c.o + e[0] * hoch]); });
    });
    var o0 = k(reihen[0]).o, ende = k(reihen[reihen.length - 1]).u;
    var vor = [q[1][0], q[0][1] - 110]; nach(o0 - 110); var ein = q[0][0] + Math.min(170, br * .12); p += 'C' + [R, o0 - 30, R - (R - ein) * .35, o0 - 34, ein, o0 - 22] + 'C' + [ein - (ein - q[0][0]) * .62, o0 - 14, q[0][0], o0 + 4, q[0][0], q[0][1]];
    for (var i = 0; i < q.length - 1; i++) { // weiche Kurve durch alle Punkte
      var a0 = q[i - 1] || vor, a1 = q[i], a2 = q[i + 1], a3 = q[i + 2] || [a2[0] + 2, a2[1] + 90];
      var s = Math.hypot(a2[0] - a1[0], a2[1] - a1[1]) / 3, h1 = s / (Math.hypot(a2[0] - a0[0], a2[1] - a0[1]) || 1), h2 = s / (Math.hypot(a3[0] - a1[0], a3[1] - a1[1]) || 1);
      p += 'C' + [a1[0] + (a2[0] - a0[0]) * h1, a1[1] + (a2[1] - a0[1]) * h1, a2[0] - (a3[0] - a1[0]) * h2, a2[1] - (a3[1] - a1[1]) * h2, a2[0], a2[1]];
    }
    var z = q[q.length - 1]; x = L; y = ende + 130;
    p += 'C' + [z[0] + 4, ende + 44, L + (z[0] - L) * .7, ende + 22, L + (z[0] - L) * .3, ende + 34] + 'C' + [L + 40, ende + 42, L, ende + 70, L, y];
  }
  var we = seite.querySelector('[data-wechsel]'); if (we && !reihen.length) quer(L, k(we).o - (klein ? 16 : 34), false); // Seitenwechsel ohne Reihen
  var zuege = Array.prototype.map.call(seite.querySelectorAll('[data-zug] li > svg'), function (s) { return { k: k(s), d: s.firstElementChild.getAttribute('d') }; });
  var reihe = zuege.length > 1 && Math.abs(zuege[0].k.o - zuege[1].k.o) < 4; seite.classList.toggle('zug-an', reihe);
  if (reihe) {
    var s0 = zuege[0].k, yy = s0.o + 62 * s0.b / 250;
    nach(yy - 60); p += 'C' + [x, yy - 10, x + 20, yy, s0.l, yy];
    zuege.forEach(function (z) { var f = z.k.b / 250, i = 0; p += z.d.replace(/^M[-\d.]+ [-\d.]+/, '').replace(/-?\d+(\.\d+)?/g, function (v) { return (i++ % 2 ? z.k.o : z.k.l) + v * f; }); });
    if (seite.querySelector('[data-blase]')) { x = R; p += 'C' + [R - 20, yy, R, yy + 10, R, yy + 60]; y = yy + 60; }
  }
  var ende2 = seite.querySelector('[data-blase]');
  if (!ende2 && !reihe) nach(k(seite).u);
  if (ende2) {
  var c = k(seite.querySelector('[data-blase]')), e = 28, g = x === R ? -1 : 1, st = g < 0 ? c.r - e - 60 : c.l + e + 60; c.l += 3; c.r -= 3; c.o += 3; c.u -= 3;
  function X(v) { return g > 0 ? v : c.l + c.r - v; }
  nach(c.o - 70);
  p += 'C' + [x, c.o - 20, st - g * 50, c.o, st, c.o] + 'L' + [X(c.r - e), c.o] + 'Q' + [X(c.r), c.o, X(c.r), c.o + e] + 'L' + [X(c.r), c.u - e] + 'Q' + [X(c.r), c.u, X(c.r - e), c.u];
  p += 'L' + [X(c.l + e), c.u] + 'Q' + [X(c.l), c.u, X(c.l), c.u - e] + 'L' + [X(c.l), c.o + e] + 'Q' + [X(c.l), c.o, X(c.l + e), c.o] + 'L' + [st, c.o];
  }
  svg.setAttribute('width', br); svg.setAttribute('height', seite.offsetHeight); pfad.setAttribute('d', p);
  laenge = pfad.getTotalLength(); tab = []; var t = 0;
  for (var n = 0; n <= 400; n++) { t = Math.max(t, pfad.getPointAtLength(laenge * n / 400).y); tab.push(t); }
  if (ruhig) return;
  pfad.style.strokeDasharray = laenge + ' ' + laenge; gezeigt = Math.min(gezeigt, laenge); pfad.style.strokeDashoffset = laenge - gezeigt; los();
}
function ziel() {
  if (innerHeight + scrollY >= d.documentElement.scrollHeight - 4) return laenge;
  var b = innerHeight * .72 - seite.getBoundingClientRect().top, i = 0; while (i < 400 && tab[i + 1] <= b) i++; return laenge * i / 400;
}
function los() { if (laeuft || ruhig) return; laeuft = true; requestAnimationFrame(function s() {
  var r = ziel() - gezeigt; gezeigt += Math.abs(r) < 1 ? r : r * .09; pfad.style.strokeDashoffset = laenge - gezeigt; if (Math.abs(r) >= 1) requestAnimationFrame(s); else laeuft = false; }); }
addEventListener('scroll', los, { passive: true });
new ResizeObserver(lege).observe(seite); if (d.fonts) d.fonts.ready.then(lege); lege();
})();
