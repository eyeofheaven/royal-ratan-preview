/* Safar: the hero pulls back from the factory photo to the fields, then a truck follows the road.
   Native scrolling only. Moves transforms and opacity. */
(function () {
  'use strict';
  var root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('js'); if (calm) root.classList.add('calm');
  var land = document.querySelector('.land'), svg = document.querySelector('.road'), truck = document.querySelector('.truck');
  var hero = document.querySelector('.hero'), pin = hero.querySelector('.pin'), plot = hero.querySelector('.plot'), ground = hero.querySelector('.ground'), say = hero.querySelector('.say'), shade = hero.querySelector('.shade');
  var kit = document.querySelector('.kitchen'), kpin = kit.querySelector('.pin'), kplot = kit.querySelector('.plot'), ksay = kit.querySelector('.say'), kground = kit.querySelector('.ground');
  var stops = [].slice.call(document.querySelectorAll('.stop')), paths = [].slice.call(svg.querySelectorAll('path')), main = paths[0];
  var table = [], total = 0, landTop = 0, vh = 0, vw = 0, hTop = 0, hLen = 1, kTop = 0, kLen = 1, S0 = 0.34, dusk = document.querySelector('.beam');

  function clamp(v) { return Math.max(0, Math.min(1, v)); }
  function ease(t) { return t * t * (3 - 2 * t); }
  function topOf(el) { return el.getBoundingClientRect().top + scrollY; }

  function layout() {
    vh = pin.offsetHeight; vw = document.documentElement.clientWidth; landTop = topOf(land);
    hTop = topOf(hero); hLen = Math.max(1, hero.offsetHeight - vh); kTop = topOf(kit); kLen = Math.max(1, kit.offsetHeight - vh);
    var W = land.clientWidth, H = land.offsetHeight, phone = vw < 860;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.style.height = H + 'px';
    S0 = phone ? 0.5 : 0.36;
    // The road leaves the factory gate, passes beside every stop and ends at the kitchen door.
    var y0 = hero.offsetTop + hero.offsetHeight - vh / 2 + vh * S0 / 2 - 6, y1 = kit.offsetTop + vh / 2 - vh * S0 / 2 + 6;
    if (calm) { y0 = hero.offsetTop + hero.offsetHeight - 8; y1 = kit.offsetTop + 8; }
    var pts = [[W / 2, y0]];
    stops.forEach(function (s) {
      var r = s.dataset.side === 'l', t = s.offsetTop, h = s.offsetHeight, x = phone ? (r ? W - 34 : 34) : (r ? W * 0.855 : W * 0.145), inset = Math.min(phone ? 30 : 110, h * 0.2);
      pts.push([x, t + inset]); if (h - inset * 2 > 120) { if (!phone) pts.push([x + (r ? -1 : 1) * W * 0.022, t + h / 2]); pts.push([x, t + h - inset]); }
    });
    pts.push([W / 2, y1]);
    var d = 'M' + pts[0].join(' ');
    for (var i = 1; i < pts.length; i++) { var a = pts[i - 1], b = pts[i], k = (b[1] - a[1]) * 0.5; d += 'C' + a[0] + ' ' + (a[1] + k) + ' ' + b[0] + ' ' + (b[1] - k) + ' ' + b[0] + ' ' + b[1]; }
    paths.forEach(function (p) { p.setAttribute('d', d); });
    total = main.getTotalLength(); table = []; var n = Math.ceil(total / 24);
    for (i = 0; i <= n; i++) { var q = main.getPointAtLength(total * i / n); table.push([q.y, q.x]); }
    ground.style.setProperty('--by', -(hero.offsetTop + hero.offsetHeight - vh) + 'px'); kground.style.setProperty('--by', -kit.offsetTop + 'px'); land.style.setProperty('--k', (kit.offsetTop / H * 100).toFixed(2) + '%');
    draw();
  }
  function onRoad(y) { // point and heading at a given height
    var lo = 0, hi = table.length - 1; if (y <= table[0][0]) return [table[0][1], table[0][0], 0]; if (y >= table[hi][0]) return [table[hi][1], table[hi][0], 0];
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (table[m][0] < y) lo = m; else hi = m; }
    var a = table[lo], b = table[hi], t = (y - a[0]) / ((b[0] - a[0]) || 1), p = table[Math.max(0, lo - 2)], q = table[Math.min(table.length - 1, hi + 2)];
    return [a[1] + (b[1] - a[1]) * t, y, Math.atan2(q[1] - p[1], q[0] - p[0])];
  }
  var tick = 0;
  function draw() {
    tick = 0; var y = scrollY, t, s;
    if (!calm) {
      t = clamp((y - hTop) / hLen);
      if (y < hTop + hLen + vh) {
        s = 1 - (1 - S0) * ease(clamp((t - 0.06) / 0.88)); plot.style.transform = 'scale(' + s.toFixed(4) + ')';
        ground.style.transform = 'scale(' + (1 + (s - S0) * 1.5).toFixed(4) + ')'; say.style.opacity = clamp(1 - (t - 0.04) / 0.2).toFixed(3); say.style.visibility = t > 0.26 ? 'hidden' : 'visible'; shade.style.opacity = (1 - 0.8 * clamp(t / 0.3)).toFixed(3);
        hero.classList.toggle('far', t > 0.9);
      }
      t = clamp((y - kTop) / kLen);
      if (y > kTop - vh * 1.2) {
        s = S0 + (1 - S0) * ease(clamp(t / 0.72)); kplot.style.transform = 'scale(' + s.toFixed(4) + ')'; kground.style.transform = 'scale(' + (1 + (s - S0) * 1.5).toFixed(4) + ')';
        ksay.style.opacity = clamp((t - 0.62) / 0.2).toFixed(3); ksay.style.visibility = t < 0.62 ? 'hidden' : 'visible';
      }
    }
    var ph = vw < 860, end = table[table.length - 1][0], start = table[0][0], len = ph ? 66 : 104;
    // parked just outside the factory gate at the start, and at the kitchen door at the end
    var at = Math.max(start + len, Math.min(end - len, y - landTop + vh * 0.56)), p = onRoad(at), off = !calm && !hero.classList.contains('far');
    truck.style.opacity = off ? 0 : 1;
    truck.style.transform = 'translate3d(' + p[0].toFixed(1) + 'px,' + p[1].toFixed(1) + 'px,0) rotate(' + (-p[2] * 180 / Math.PI + 180).toFixed(2) + 'deg)' + (ph ? ' scale(.62)' : '');
    dusk.style.opacity = clamp((at / Math.max(1, end) - 0.52) / 0.25).toFixed(2);
  }
  function ask() { if (!tick) tick = requestAnimationFrame(draw); }
  addEventListener('scroll', ask, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(layout).observe(land); addEventListener('resize', layout);
  document.fonts && document.fonts.ready.then(layout); addEventListener('load', layout); layout();
})();
