/* Ghumao: hand-written WebGL2 scene. Real pack fronts and backs on a soft pouch shape,
   plus grains you can push. No library. Falls back to plain pictures if WebGL2 is missing. */
(function () {
  'use strict';
  var root = document.documentElement, pin = document.querySelector('.pin'), stage = document.querySelector('.stage');
  var canvas = pin.querySelector('canvas'), slot = pin.querySelector('.slot');
  var panels = [].slice.call(pin.querySelectorAll('.panel')), tabs = [].slice.call(pin.querySelectorAll('.tabs a'));
  var backBtn = pin.querySelector('.turn');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)');
  var N = panels.length;
  root.classList.add('js');

  // Each stop: ground colour, grain type, text tone, and the packs it can show.
  var STOPS = [
    { c: [0.478, 0.722, 0.592], grain: 0, dark: false, packs: { rr: 'rr_sabudana', sm: 'sm_sabudana' } },
    { c: [0.580, 0.776, 0.902], grain: 1, dark: false, packs: { sm: 'sm_poha' } },
    { c: [0.318, 0.122, 0.224], grain: 2, dark: true, packs: { rr: 'rr_mordhan', sm: 'sm_mordhan' } },
    { c: [0.404, 0.251, 0.153], grain: 3, dark: true, packs: { sm: 'sm_coconut' } }
  ];
  var chosen = ['rr', 'sm', 'sm', 'sm'];
  var active = -1;

  /* ---------- page state, works with or without WebGL ---------- */
  function setActive(k) {
    if (k === active) return;
    active = k;
    panels.forEach(function (p, i) { p.classList.toggle('on', i === k); if ('inert' in p) p.inert = i !== k; });
    tabs.forEach(function (t, i) { if (i === k) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
    pin.classList.toggle('dark', STOPS[k].dark);
    pin.style.backgroundColor = 'rgb(' + STOPS[k].c.map(function (v) { return Math.round(v * 255); }).join(',') + ')';
    userGoal = 0; setBack(false);
    if (scene) scene.stop(k);
  }
  function range() { var r = stage.getBoundingClientRect(); return { top: r.top + scrollY, len: stage.offsetHeight - pin.offsetHeight }; }
  function progress() { var g = range(); if (!(g.len > 0)) return 0; return Math.max(0, Math.min(1, (scrollY - g.top) / g.len)) * (N - 1); }
  function go(k, brand) {
    if (brand) choose(k, brand);
    var g = range();
    scrollTo({ top: g.top + g.len * k / (N - 1) + (k ? 0 : 0), behavior: reduce.matches ? 'auto' : 'smooth' });
  }
  function choose(k, brand) {
    if (!STOPS[k].packs[brand]) return;
    var was = chosen[k]; chosen[k] = brand;
    var p = panels[k];
    p.dataset.brand = brand;
    p.querySelectorAll('[data-pick]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.pick === brand)); });
    if (was !== brand && scene && k === active) scene.swap();
  }
  panels.forEach(function (p, k) {
    p.querySelectorAll('[data-pick]').forEach(function (b) { b.addEventListener('click', function () { choose(k, b.dataset.pick); }); });
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-go]'); if (!a) return;
    e.preventDefault(); var d = a.dataset.go.split(':'); go(+d[0], d[1]);
    var h = panels[+d[0]].querySelector('h1,h2'); if (h) setTimeout(function () { h.focus({ preventScroll: true }); }, reduce.matches ? 0 : 700);
  });

  var userAngle = 0, userGoal = 0, dragging = false, showingBack = false;
  function setBack(v) { showingBack = v; backBtn.setAttribute('aria-pressed', String(v)); }
  backBtn.addEventListener('click', function () { setBack(!showingBack); userGoal = Math.round((userAngle + (showingBack ? Math.PI : -Math.PI)) / Math.PI) * Math.PI; if (scene) scene.wake(); });

  var scene = null;
  onScroll();
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  function onScroll() { setActive(Math.round(progress())); if (scene) scene.scrolled(); }

  /* ---------- WebGL ---------- */
  var gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' });
  if (!gl) { backBtn.hidden = true; return; }

  var TAU = Math.PI * 2, D = 1500;
  var small = innerWidth < 760;
  var MAXN = small ? 560 : 1200;
  // radius, squash (x,y,z), colour, how many, friction
  var U = small ? 0.74 : 1;
  var TYPES = [
    { r: 13.5 * U, s: [1, 0.97, 0.95], j: 0.17, col: [0.95, 0.945, 0.92], n: small ? 190 : 360, f: 0.955, flat: 0 },
    { r: 19 * U, s: [1.12, 0.72, 0.05], j: 0.34, col: [0.985, 0.955, 0.87], n: small ? 190 : 380, f: 0.90, flat: 1, rough: 1 },
    { r: 6.6 * U, s: [1.05, 0.92, 0.88], j: 0.16, col: [0.93, 0.80, 0.50], n: small ? 460 : 950, f: 0.94, flat: 0 },
    { r: 5.4 * U, s: [1.15, 0.62, 0.34], j: 0.62, col: [1, 0.985, 0.95], n: small ? 560 : 1200, f: 0.86, flat: 1, rough: 1.5 }
  ];

  function prog(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (a) {
      var s = gl.createShader(a[0]); gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + a[1]); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.bindAttribLocation(p, 0, 'aP'); gl.bindAttribLocation(p, 1, 'aB');
    gl.bindAttribLocation(p, 2, 'iPos'); gl.bindAttribLocation(p, 3, 'iScl'); gl.bindAttribLocation(p, 4, 'iQ'); gl.bindAttribLocation(p, 5, 'iCol');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}; for (var i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p: p, u: u };
  }
  var PROJ = 'uniform vec2 uHalf;const float D=1500.;vec4 proj(vec3 p){float d=D-p.z;return vec4(p.x*D/uHalf.x,p.y*D/uHalf.y,(3000.*d-2.*3000.*200.)/(2800.)*1.0-0.*d,d);}';
  // depth: near 200, far 3000
  PROJ = 'uniform vec2 uHalf;const float D=1500.;vec4 proj(vec3 p){float d=D-p.z;return vec4(p.x*D/uHalf.x,p.y*D/uHalf.y,(3200.*d-1200000.)/2800.,d);}';
  var PACKSH = 'uniform vec4 uPack;uniform float uPackA;float packShadow(vec2 q){vec2 e=abs(q-uPack.xy)-uPack.zw;float d=length(max(e,0.))+min(max(e.x,e.y),0.);return uPackA*(1.-smoothstep(-70.,95.,d));}';

  var pGround = prog(
    'in vec2 aP;uniform vec2 uHalf;out vec2 vQ;void main(){vQ=aP*uHalf;gl_Position=vec4(aP,.999,1.);}',
    'in vec2 vQ;out vec4 o;uniform vec3 uC;uniform vec2 uHalf;' + PACKSH +
    'float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}' +
    'void main(){vec2 k=(vQ-vec2(-.35,.45)*uHalf)/max(uHalf.x,uHalf.y);float l=exp(-dot(k,k)*.9);' +
    'vec3 c=uC*(.80+.30*l);c*=1.-.62*packShadow(vQ);c+=(h(gl_FragCoord.xy)-.5)*.018;o=vec4(c,1.);}');

  var ROT = 'vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}';
  var pShadow = prog(
    'in vec3 aP;in vec3 iPos;in vec3 iScl;in vec4 iQ;' + PROJ + ROT +
    'out vec2 vU;out float vA;void main(){float h=max(iPos.z,0.);vec3 ax=rot(iQ,vec3(1,0,0));vec2 a=length(ax.xy)>.2?normalize(ax.xy):vec2(1,0);' +
    'float g=1.75+h*.012;vec2 s=iScl.xy*g+h*.10;vec2 q=aP.xy;vec2 p=iPos.xy+vec2(.42,-.55)*(h+iScl.z*.55)+a*q.x*s.x+vec2(-a.y,a.x)*q.y*s.y;' +
    'vU=q;vA=.52/(1.+h*.03)*step(.01,iScl.x);gl_Position=proj(vec3(p,.5));}',
    'in vec2 vU;in float vA;out vec4 o;void main(){float d=length(vU);float a=vA*pow(max(0.,1.-d),1.35);o=vec4(vec3(.05,.035,.05)*a,a);}');

  var pGrain = prog(
    'in vec3 aP;in vec3 iPos;in vec3 iScl;in vec4 iQ;in vec4 iCol;uniform float uRo;' + PROJ + ROT +
    'out vec3 vN;out vec4 vC;out vec2 vW;void main(){float s=iCol.w*37.;float th=atan(aP.y,aP.x);float l=1.+.018*sin(aP.x*4.+s)*sin(aP.y*5.+s*1.7)+uRo*(.10*sin(th*2.+s)+.07*sin(th*5.+s*2.1)+.04*sin(th*9.+s*3.7));' +
    'vec3 p=aP*iScl*l;p.z+=uRo*iScl.y*.16*sin(aP.x*2.6+s)*(1.-.4*aP.y*aP.y);p=rot(iQ,p);vec3 bn=normalize(aP/max(iScl,vec3(.01)));bn=normalize(bn+uRo*vec3(-.34*cos(aP.x*2.6+s),.16*sin(aP.y*7.+s),0.));vN=rot(iQ,bn);vC=iCol;vec3 w=iPos+p;vW=w.xy;gl_Position=proj(w);}',
    'in vec3 vN;in vec4 vC;in vec2 vW;out vec4 o;uniform vec3 uC;uniform float uGl;' + PACKSH +
    'void main(){vec3 n=normalize(vN);vec3 l=normalize(vec3(-.48,.62,.70));float w=clamp((dot(n,l)+.55)/1.55,0.,1.);w=mix(w,smoothstep(0.,1.,w),.35);' +
    'float ao=mix(.72,1.,smoothstep(-.15,.7,n.z));vec3 b=vC.rgb;float rim=1.-max(n.z,0.);vec3 c=b*ao*(.40+.66*w*vec3(1.,.99,.965));c=mix(c,c*(.55+.75*uC),.42*rim*(1.-w*.6));' +
    'c+=b*.10*rim*rim*w;vec3 hv=normalize(l+vec3(0,0,1));c+=pow(max(dot(n,hv),0.),34.)*.10*uGl;c*=mix(vec3(1.),vec3(.60,.60,.64),packShadow(vW+vec2(-20.,25.)));' +
    'o=vec4(c,1.);}');

  var pPack = prog(
    'in vec3 aP;in vec2 aB;uniform vec4 uC4;uniform vec3 uS;uniform vec2 uR;' + PROJ +
    'out vec2 vT;out vec3 vN;out vec3 vN0;out vec3 vP;vec3 ry(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);}' +
    'vec3 rx(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x,c*v.y-s*v.z,s*v.y+c*v.z);}' +
    'void main(){float side=uS.z>0.?1.:-1.;float dep=abs(uS.z);vec3 p=vec3(aP.x*uS.x*side,aP.y*uS.y,aP.z*dep*side);' +
    'vec3 n=normalize(vec3(-aB.x*dep/uS.x*side,-aB.y*dep/uS.y,side));vT=vec2(aP.x*.5+.5,.5-aP.y*.5);' +
    'vN0=n*vec3(side,1.,side);vN=rx(ry(n,uR.x),uR.y);vec3 w=rx(ry(p,uR.x),uR.y)+uC4.xyz;vP=w;gl_Position=proj(w);}',
    'in vec2 vT;in vec3 vN;in vec3 vN0;in vec3 vP;out vec4 o;uniform sampler2D uT;void main(){vec4 t=texture(uT,vT,-.6);if(t.a<.02)discard;vec3 n=normalize(vN),m=normalize(vN0);' +
    'vec3 l=normalize(vec3(-.48,.62,.70));vec3 h=normalize(l+vec3(0,0,1)),h2=normalize(vec3(.8,.15,.75)+vec3(0,0,1));' +
    // At rest n equals m, so the printed pack is shown exactly as photographed.
    'float s=1.+.62*(dot(n,l)-dot(m,l));float g=(pow(max(dot(n,h),0.),22.)-pow(max(dot(m,h),0.),22.))*.34+(pow(max(dot(n,h2),0.),30.)-pow(max(dot(m,h2),0.),30.))*.26;' +
    's=clamp(s,.30,1.25);vec3 c=gl_FrontFacing?t.rgb*s+max(g,0.)*t.a:t.rgb*.32;o=vec4(c,t.a);}');

  /* geometry */
  function vao(setup) { var v = gl.createVertexArray(); gl.bindVertexArray(v); setup(); gl.bindVertexArray(null); return v; }
  function buf(data, loc, size) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); if (loc != null) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); } return b; }
  function ibuf(a) { var b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(a), gl.STATIC_DRAW); return a.length; }

  var STR = 14, inst = new Float32Array(MAXN * STR), instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
  function instAttrs() {
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    [[2, 3, 0], [3, 3, 3], [4, 4, 6], [5, 4, 10]].forEach(function (a) { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, STR * 4, a[2] * 4); gl.vertexAttribDivisor(a[0], 1); });
  }
  function ico(div) {
    var t = (1 + Math.sqrt(5)) / 2, v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    var f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    function nrm(a) { var l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; }
    v = v.map(nrm);
    for (var d = 0; d < div; d++) {
      var c = {}, g = []; var mid = function (a, b) { var k = a < b ? a + '_' + b : b + '_' + a; if (c[k] == null) { c[k] = v.length; v.push(nrm([(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2])); } return c[k]; };
      f.forEach(function (q) { var a = mid(q[0], q[1]), b = mid(q[1], q[2]), e = mid(q[2], q[0]); g.push([q[0], a, e], [q[1], b, a], [q[2], e, b], [a, b, e]); }); f = g;
    }
    return { v: new Float32Array([].concat.apply([], v)), i: [].concat.apply([], f) };
  }
  var nQuad = 6, nIco = 0, nPack = 0;
  var vGround = vao(function () { buf(new Float32Array([-1, -1, 3, -1, -1, 3]), 0, 2); });
  var vShadow = vao(function () { buf(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 0, 3); instAttrs(); });
  var vGrain = vao(function () { var g = ico(2); buf(g.v, 0, 3); nIco = ibuf(g.i); instAttrs(); });
  // Pouch: full in the middle, flat at the sealed ends. Its edge follows the photographed outline of each face.
  function pouch(im) {
    var nx = 36, ny = 56, p = [], b = [], ix = [], x, y, cw = 200, ch = ny * 3, c = document.createElement('canvas'), g; c.width = cw; c.height = ch;
    g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, cw, ch); var d = g.getImageData(0, 0, cw, ch).data;
    function z(u, v) { var a = Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), c = Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(v) / 0.93), 3.2)); return Math.pow(a, 0.62) * Math.pow(c, 0.75); }
    for (y = 0; y <= ny; y++) {
      var v = (y / ny - 0.5) * 2, row = (0.5 - v / 2) * ch, L = cw, Rr = -1;
      for (var k = Math.max(0, Math.floor(row) - 3); k <= Math.min(ch - 1, Math.ceil(row) + 3); k++) for (x = 0; x < cw; x++) if (d[(k * cw + x) * 4 + 3] > 24) { if (x < L) L = x; if (x > Rr) Rr = x; }
      if (Rr < 0) { L = 0; Rr = cw - 1; }
      var x0 = L / cw * 2 - 1, x1 = (Rr + 1) / cw * 2 - 1, m = (x0 + x1) / 2, w = (x1 - x0) / 2, e = 0.02;
      for (x = 0; x <= nx; x++) {
        var u = Math.sin((x / nx - 0.5) * Math.PI), cu = Math.max(-0.97, Math.min(0.97, u)), cv = Math.max(-0.97, Math.min(0.97, v));
        p.push(m + u * w, v, z(u, v)); b.push((z(cu + e, v) - z(cu - e, v)) / (2 * e) / w, (z(u, cv + e) - z(u, cv - e)) / (2 * e));
      }
    }
    for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) { var q = y * (nx + 1) + x; ix.push(q, q + 1, q + nx + 2, q, q + nx + 2, q + nx + 1); }
    return vao(function () { buf(new Float32Array(p), 0, 3); buf(new Float32Array(b), 1, 2); nPack = ibuf(ix); });
  }

  /* textures: loaded one pack at a time from small script files, so it also works from a folder */
  var tex = {}, aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  function need(name, cb) {
    if (tex[name]) { if (tex[name].ready) cb && cb(); else cb && tex[name].wait.push(cb); return; }
    var t = tex[name] = { ready: false, wait: cb ? [cb] : [] };
    var s = document.createElement('script'); s.src = 'tex/' + name + '.js'; s.async = true;
    s.onload = function () {
      var src = window.RRTEX[name], left = 2;
      ['f', 'b'].forEach(function (k) {
        var im = new Image(); im.onload = function () {
          var g = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, g);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
          t[k] = g; t[k + 'a'] = im.width / im.height; t[k + 'm'] = pouch(im);
          if (!--left) { delete window.RRTEX[name]; t.ready = true; t.wait.forEach(function (f) { f(); }); t.wait = []; wake(); }
        }; im.src = src[k];
      });
    };
    document.head.appendChild(s);
  }

  /* ---------- grains ---------- */
  var px = new Float32Array(MAXN), py = new Float32Array(MAXN), pz = new Float32Array(MAXN), vx = new Float32Array(MAXN), vy = new Float32Array(MAXN), vz = new Float32Array(MAXN);
  var q = new Float32Array(MAXN * 4), sc = new Float32Array(MAXN), sg = new Float32Array(MAXN), rnd = new Float32Array(MAXN), rnd2 = new Float32Array(MAXN), kind = new Int8Array(MAXN), next = new Int8Array(MAXN), delay = new Float32Array(MAXN), rad = new Float32Array(MAXN), yaw = new Float32Array(MAXN);
  var seed = 7; function R() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (var i = 0; i < MAXN; i++) { rnd[i] = R(); rnd2[i] = R(); kind[i] = -1; next[i] = -1; yaw[i] = R() * TAU; q[i * 4 + 3] = 1; }

  var W = 0, H = 0, dpr = 1, S = { x: 0, y: 0, h: 400 }, blocks = [];
  function rel(el, pad) { var c = pin.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x0: r.left - c.left - W / 2 - pad, x1: r.right - c.left - W / 2 + pad, y1: H / 2 - (r.top - c.top) + pad, y0: H / 2 - (r.bottom - c.top) - pad }; }
  function measure() {
    W = pin.clientWidth; H = pin.clientHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    var cw = Math.round(W * dpr), ch = Math.round(H * dpr); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    var r = rel(slot, 0); S.x = (r.x0 + r.x1) / 2; S.y = (r.y0 + r.y1) / 2; S.h = r.y1 - r.y0;
    layoutBlocks();
  }
  function layoutBlocks() {
    if (active < 0) return;
    blocks = [rel(panels[active].querySelector('.copy'), small ? 10 : 22), rel(pin.querySelector('.tabs'), 4), rel(backBtn, 8)];
    var head = document.querySelector('.top'); blocks.push({ x0: -W, x1: W, y0: H / 2 - head.offsetHeight, y1: H });
  }
  function inBlock(x, y, r) { for (var b = 0; b < blocks.length; b++) { var k = blocks[b]; if (x > k.x0 - r && x < k.x1 + r && y > k.y0 - r && y < k.y1 + r) return k; } return null; }
  function gauss() { return (R() + R() + R() - 1.5) / 1.5; }
  function home(i, t) {
    var x, y, n = 0, r = TYPES[t].r;
    do {
      if (rnd2[i] < 0.62) { // a loose drift lying around the pack
        var a = R() * TAU, m = 0.42 + 0.30 * Math.abs(gauss()) + 0.05 * R(); x = S.x + Math.cos(a) * S.h * m * 0.98; y = S.y - S.h * 0.10 + Math.sin(a) * S.h * m * 0.92;
      } else { var w = R(); x = -W / 2 + w * W; y = (0.5 - w) * H * 0.7 + gauss() * H * 0.62; }
      n++;
    } while (n < 14 && (inBlock(x, y, r) || Math.abs(x) > W / 2 + 10 || Math.abs(y) > H / 2 + 10));
    px[i] = x; py[i] = y; if (n >= 14 && inBlock(x, y, r)) { px[i] = S.x + gauss() * S.h * 0.4; py[i] = S.y + gauss() * S.h * 0.5; }
  }
  function setType(t, instant) {
    for (var i = 0; i < MAXN; i++) {
      var want = i < TYPES[t].n ? t : -1; next[i] = want; delay[i] = instant ? 0 : R() * 0.5;
      if (instant) { kind[i] = want; if (want >= 0) { born(i, want); pz[i] = rad[i]; sc[i] = 1; vz[i] = 0; } else sc[i] = 0; }
    }
  }
  function born(i, t) {
    var T = TYPES[t]; sg[i] = 1 + (rnd[i] - 0.5) * 2 * T.j; rad[i] = T.r * sg[i]; home(i, t);
    pz[i] = reduce.matches ? rad[i] : 60 + R() * 130; vx[i] = (R() - 0.5) * 90; vy[i] = (R() - 0.5) * 90; vz[i] = -R() * 120;
    var a = R() * TAU, s = Math.sin(R() * 3); q[i * 4] = s * Math.cos(a); q[i * 4 + 1] = s * Math.sin(a); q[i * 4 + 2] = 0; q[i * 4 + 3] = Math.sqrt(Math.max(0, 1 - s * s));
  }
  var ptr = { x: 0, y: 0, vx: 0, vy: 0, on: 0, t: 0 };
  var head = new Int32Array(1), nxt = new Int32Array(MAXN), gw = 0, gh = 0;
  function step(dt) {
    var i, j, moving = 0, cell = 0, n = 0;
    for (i = 0; i < MAXN; i++) {
      if (kind[i] !== next[i]) {
        delay[i] -= dt; moving = 1;
        if (delay[i] <= 0) { sc[i] -= dt * 7; if (kind[i] < 0 || sc[i] <= 0) { kind[i] = next[i]; sc[i] = 0.01; if (kind[i] >= 0) born(i, kind[i]); else sc[i] = 0; } }
      } else if (kind[i] >= 0 && sc[i] < 1) { sc[i] = Math.min(1, sc[i] + dt * 5); moving = 1; }
      if (kind[i] >= 0) { n = i + 1; if (rad[i] > cell) cell = rad[i]; }
    }
    if (ptr.on > 0) {
      ptr.on -= dt; var PR = (small ? 46 : 62) + Math.min(46, Math.hypot(ptr.vx, ptr.vy) * 0.03);
      for (i = 0; i < n; i++) if (kind[i] >= 0) {
        var dx = px[i] - ptr.x, dy = py[i] - ptr.y, d2 = dx * dx + dy * dy, rr = PR + rad[i];
        if (d2 < rr * rr && pz[i] < 120) {
          var d = Math.sqrt(d2) || 1, k = 1 - d / rr, p = 900 * k * dt * 9;
          vx[i] += dx / d * p + ptr.vx * k * 0.10; vy[i] += dy / d * p + ptr.vy * k * 0.10;
          if (pz[i] < rad[i] * 1.6) vz[i] += Math.min(240, Math.hypot(ptr.vx, ptr.vy) * 0.10 + 24) * k * (0.35 + rnd[i]);
        }
      }
    }
    for (i = 0; i < n; i++) {
      if (kind[i] < 0) continue; var T = TYPES[kind[i]], g = T.flat ? T.r * T.s[2] * 1.1 + rnd2[i] * T.r * 0.16 : rad[i] * T.s[2], ground = pz[i] <= g + 0.5;
      vz[i] -= 1700 * dt; pz[i] += vz[i] * dt;
      if (pz[i] < g) { pz[i] = g; vz[i] = vz[i] < -90 ? -vz[i] * (T.flat ? 0.18 : 0.42) : 0; }
      var fr = Math.pow(ground ? T.f : 0.995, dt * 60); vx[i] *= fr; vy[i] *= fr;
      var sp = Math.abs(vx[i]) + Math.abs(vy[i]); if (sp > 2600) { vx[i] *= 2600 / sp; vy[i] *= 2600 / sp; }
      if (sp < 2.5 && ground) { vx[i] = vy[i] = 0; } else moving = 1;
      px[i] += vx[i] * dt; py[i] += vy[i] * dt;
      var ex = W / 2 - 2, ey = H / 2 - 2;
      if (px[i] > ex) { px[i] = ex; vx[i] *= -0.5; } else if (px[i] < -ex) { px[i] = -ex; vx[i] *= -0.5; }
      if (py[i] > ey) { py[i] = ey; vy[i] *= -0.5; } else if (py[i] < -ey) { py[i] = -ey; vy[i] *= -0.5; }
      var b = inBlock(px[i], py[i], rad[i] * 0.8);
      if (b) {
        var m = rad[i] * 0.8, l = px[i] - (b.x0 - m), r = b.x1 + m - px[i], bt = py[i] - (b.y0 - m), tp = b.y1 + m - py[i];
        if (b.x0 - m < -ex) l = 1e9; if (b.x1 + m > ex) r = 1e9; if (b.y0 - m < -ey) bt = 1e9; if (b.y1 + m > ey) tp = 1e9;
        var mn = Math.min(l, r, bt, tp), sl = Math.min(mn, 520 * dt);
        if (mn < 1e8) { if (mn === l) { px[i] -= sl; if (vx[i] > 0) vx[i] *= -0.35; } else if (mn === r) { px[i] += sl; if (vx[i] < 0) vx[i] *= -0.35; } else if (mn === bt) { py[i] -= sl; if (vy[i] > 0) vy[i] *= -0.35; } else { py[i] += sl; if (vy[i] < 0) vy[i] *= -0.35; } if (mn > 1) moving = 1; }
      }
      roll(i, T, dt, ground, sp);
    }
    // keep neighbours apart
    cell = Math.max(8, cell * 2); gw = Math.ceil(W / cell) + 2; gh = Math.ceil(H / cell) + 2;
    if (head.length < gw * gh) head = new Int32Array(gw * gh); head.fill(-1);
    for (i = 0; i < n; i++) { if (kind[i] < 0) continue; var cx = Math.max(0, Math.min(gw - 1, ((px[i] + W / 2) / cell | 0) + 1)), cy = Math.max(0, Math.min(gh - 1, ((py[i] + H / 2) / cell | 0) + 1)), c = cy * gw + cx; nxt[i] = head[c]; head[c] = i; }
    for (cy = 0; cy < gh; cy++) for (cx = 0; cx < gw; cx++) for (i = head[cy * gw + cx]; i >= 0; i = nxt[i])
      for (var oy = 0; oy <= 1; oy++) for (var ox = oy ? -1 : 0; ox <= 1; ox++) {
        var X = cx + ox, Y = cy + oy; if (X < 0 || X >= gw || Y >= gh) continue;
        for (j = (ox || oy) ? head[Y * gw + X] : nxt[i]; j >= 0; j = nxt[j]) {
          var a = px[j] - px[i], e = py[j] - py[i], f = TYPES[kind[i]].flat ? 0.55 : 0.97, s = (rad[i] * sc[i] + rad[j] * sc[j]) * f, dd = a * a + e * e;
          if (dd >= s * s || Math.abs(pz[i] - pz[j]) > s) continue;
          var dl = Math.sqrt(dd) || 0.01, o2 = (s - dl) * 0.42; a /= dl; e /= dl;
          px[i] -= a * o2; py[i] -= e * o2; px[j] += a * o2; py[j] += e * o2;
          var rv = (vx[j] - vx[i]) * a + (vy[j] - vy[i]) * e; if (rv < 0) { rv *= 0.62; vx[i] += a * rv; vy[i] += e * rv; vx[j] -= a * rv; vy[j] -= e * rv; }
          if (o2 > 0.6) moving = 1;
        }
      }
    count = n; return moving;
  }
  var count = 0;
  function roll(i, T, dt, ground, sp) {
    var k = i * 4, a = q[k], b = q[k + 1], c = q[k + 2], d = q[k + 3], wx, wy, wz = 0;
    if (T.flat && ground) { // flakes settle flat, with a little tilt
      yaw[i] += (vx[i] * 0.006 + vy[i] * 0.004) * dt; var ti = (rnd2[i] - 0.5) * 0.55, ty = Math.sin(yaw[i] / 2), cy = Math.cos(yaw[i] / 2), st = Math.sin(ti / 2), ct = Math.cos(ti / 2);
      var X = st * cy, Y = st * ty, Z = ct * ty, w = ct * cy; if (a * X + b * Y + c * Z + d * w < 0) { X = -X; Y = -Y; Z = -Z; w = -w; } var m = Math.min(1, dt * 12);
      a += (X - a) * m; b += (Y - b) * m; c += (Z - c) * m; d += (w - d) * m;
    } else {
      if (sp < 2.5 && ground) return; wx = -vy[i] / rad[i]; wy = vx[i] / rad[i]; if (!ground) { wx = wx * 0.4 + 4 * (rnd[i] - 0.5); wy = wy * 0.4 + 4 * (rnd2[i] - 0.5); }
      var h = dt * 0.5, na = a + h * (wx * d + wy * c - wz * b), nb = b + h * (wy * d + wz * a - wx * c), nc = c + h * (wz * d + wx * b - wy * a), nd = d - h * (wx * a + wy * b + wz * c); a = na; b = nb; c = nc; d = nd;
    }
    var L = Math.hypot(a, b, c, d) || 1; q[k] = a / L; q[k + 1] = b / L; q[k + 2] = c / L; q[k + 3] = d / L;
  }

  /* ---------- pack angle ---------- */
  var shown = 0, target = 0, idleAt = 0, cur = STOPS[0].c.slice(), intro = reduce.matches ? 0 : 1, swapA = 0, swapFrom = null, tilt = { x: 0, y: 0, gx: 0, gy: 0 };
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function packName(k) { return STOPS[k].packs[chosen[k]]; }
  function pose() {
    var k = Math.min(N - 2, Math.floor(shown)), t = ease((shown - k - 0.12) / 0.76), a = t * TAU, name = t < 0.75 ? packName(k) : packName(k + 1);
    if (reduce.matches) { a = 0; name = packName(active); }
    if (intro > 0) a += Math.pow(intro, 2) * Math.PI * 1.15;
    if (swapA > 0) { var e = ease(1 - swapA) * TAU; a += e; if (e < Math.PI * 1.5 && swapFrom) name = swapFrom; }
    return { a: a + userAngle, name: name };
  }

  /* ---------- frame ---------- */
  var raf = 0, last = 0, acc = 0, still = 0, visible = true;
  function wake() { still = 0; if (!raf && visible) { last = 0; raf = requestAnimationFrame(frame); } }
  function frame(ts) {
    raf = 0; var dt = last ? Math.min(0.05, (ts - last) / 1000) : 1 / 60; last = ts; var busy = 0, i;
    // if scrolling stops mid-turn, let the pack finish turning to the nearest front
    target = progress(); if (ts - idleAt > 260) target = Math.round(target);
    var d = target - shown; if (Math.abs(d) > 0.0008) { shown += d * (1 - Math.exp(-dt * 7)); busy = 1; } else shown = target;
    if (ts - idleAt < 320) busy = 1;
    if (intro > 0 && ready()) { intro = Math.max(0, intro - dt / 1.5); busy = 1; }
    if (swapA > 0) { swapA = Math.max(0, swapA - dt / 0.9); busy = 1; if (!swapA) swapFrom = null; }
    if (!dragging) { d = userGoal - userAngle; if (Math.abs(d) > 0.002) { userAngle += d * (1 - Math.exp(-dt * 6)); busy = 1; } else userAngle = userGoal; } else busy = 1;
    tilt.x += (tilt.gx - tilt.x) * (1 - Math.exp(-dt * 6)); tilt.y += (tilt.gy - tilt.y) * (1 - Math.exp(-dt * 6)); if (Math.abs(tilt.gx - tilt.x) + Math.abs(tilt.gy - tilt.y) > 0.001) busy = 1;
    var c = STOPS[active].c; for (i = 0; i < 3; i++) { d = c[i] - cur[i]; if (Math.abs(d) > 0.002) { cur[i] += reduce.matches ? d : d * (1 - Math.exp(-dt * 5)); busy = 1; } }
    acc = Math.min(acc + dt, 0.05); while (acc >= 1 / 60) { if (step(1 / 60)) busy = 1; acc -= 1 / 60; ptr.vx *= 0.8; ptr.vy *= 0.8; }
    draw();
    still = busy ? 0 : still + 1; if (still < 20 && visible) raf = requestAnimationFrame(frame);
  }
  function ready() { var t = tex[packName(0)]; return t && t.ready; }
  function draw() {
    var i, k, o, hw = W / 2, hh = H / 2, p = pose(), t = tex[p.name], big = S.h;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.DEPTH_BUFFER_BIT);
    for (i = 0, o = 0; i < count; i++, o += STR) {
      if (kind[i] < 0) { inst[o + 3] = inst[o + 4] = inst[o + 5] = 0; continue; }
      var T = TYPES[kind[i]], s = T.r * sg[i] * sc[i];
      inst[o] = px[i]; inst[o + 1] = py[i]; inst[o + 2] = pz[i]; inst[o + 3] = T.s[0] * s; inst[o + 4] = T.s[1] * s * (T.flat ? 0.8 + 0.4 * rnd2[i] : 1); inst[o + 5] = T.s[2] * s;
      for (k = 0; k < 4; k++) inst[o + 6 + k] = q[i * 4 + k]; inst[o + 10] = T.col[0]; inst[o + 11] = T.col[1]; inst[o + 12] = T.col[2]; inst[o + 13] = rnd[i];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst.subarray(0, count * STR));
    // The pack floats above the grains. Its size is set so the front matches the slot on the page.
    var zc = big * 0.36, k3 = (D - zc) / D, half = big * k3 / 2, dep = big * 0.085, asp = t && t.ready ? t.fa : 0.75, cx = S.x * k3, cy = S.y * k3;
    var shW = Math.max(0.12, Math.abs(Math.cos(p.a))) * half * asp, sh = [cx + zc * 0.26, cy - zc * 0.36, shW * 0.86, half * 0.88], shA = t && t.ready ? 0.78 : 0;
    function common(P) { gl.useProgram(P.p); gl.uniform2f(P.u.uHalf, hw, hh); if (P.u.uC) gl.uniform3fv(P.u.uC, cur); if (P.u.uPack) { gl.uniform4fv(P.u.uPack, sh); gl.uniform1f(P.u.uPackA, shA); } }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); common(pGround); gl.bindVertexArray(vGround); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (count) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); common(pShadow); gl.bindVertexArray(vShadow); gl.drawArraysInstanced(gl.TRIANGLES, 0, nQuad, count);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); common(pGrain); gl.uniform1f(pGrain.u.uGl, active === 0 ? 1 : 0.2); gl.uniform1f(pGrain.u.uRo, kind[0] >= 0 ? TYPES[kind[0]].rough || 0 : 0); gl.bindVertexArray(vGrain); gl.drawElementsInstanced(gl.TRIANGLES, nIco, gl.UNSIGNED_SHORT, 0, count);
    }
    if (t && t.ready) {
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); common(pPack);
      gl.uniform4f(pPack.u.uC4, cx, cy, zc, 0); gl.uniform2f(pPack.u.uR, p.a + tilt.x, tilt.y);
      var front = Math.cos(p.a + tilt.x) >= 0; gl.enable(gl.POLYGON_OFFSET_FILL);
      (front ? ['b', 'f'] : ['f', 'b']).forEach(function (f, far) {
        gl.polygonOffset(far ? 0 : 3, far ? 0 : 12); // keeps the two flat seals from flickering
        gl.bindVertexArray(t[f + 'm']); gl.bindTexture(gl.TEXTURE_2D, t[f]);
        gl.uniform3f(pPack.u.uS, half * t[f + 'a'], half, f === 'f' ? dep : -dep); gl.drawElements(gl.TRIANGLES, nPack, gl.UNSIGNED_SHORT, 0);
      });
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.bindVertexArray(null);
  }

  /* ---------- wiring ---------- */
  scene = {
    wake: wake,
    stop: function (k) { layoutBlocks(); setType(STOPS[k].grain, reduce.matches); need(packName(k)); if (k + 1 < N) need(packName(k + 1)); if (k) need(packName(k - 1)); wake(); },
    swap: function () { var k = active, prev = STOPS[k].packs[chosen[k] === 'rr' ? 'sm' : 'rr']; need(packName(k), function () { layoutBlocks(); if (!reduce.matches) { swapFrom = prev; swapA = 1; } userGoal = userAngle = 0; setBack(false); wake(); }); },
    scrolled: function () { idleAt = performance.now(); wake(); }
  };
  measure(); cur = STOPS[active].c.slice(); shown = Math.round(progress()); if (shown) intro = 0;
  need(packName(active), function () { root.classList.add('gl'); wake(); });
  setTimeout(function () { need(packName(Math.min(N - 1, active + 1))); }, 900);
  document.fonts && document.fonts.ready.then(function () { measure(); setType(STOPS[active].grain, reduce.matches); wake(); });
  if (window.ResizeObserver) new ResizeObserver(function () { measure(); wake(); }).observe(pin);
  new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) wake(); else if (raf) { cancelAnimationFrame(raf); raf = 0; } }).observe(pin);

  function move(x, y, t) {
    var r = pin.getBoundingClientRect(), X = x - r.left - W / 2, Y = H / 2 - (y - r.top), d = Math.max(8, t - ptr.t);
    if (d < 120) { ptr.vx = (X - ptr.x) / d * 1000; ptr.vy = (Y - ptr.y) / d * 1000; } else { ptr.vx = ptr.vy = 0; }
    ptr.x = X; ptr.y = Y; ptr.t = t; ptr.on = 0.06; wake();
  }
  pin.addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') { move(e.clientX, e.clientY, e.timeStamp); if (!reduce.matches && !showingBack) { tilt.gx = (e.clientX / W - 0.5) * 0.26; tilt.gy = (e.clientY / H - 0.5) * 0.12; } } }, { passive: true });
  pin.addEventListener('pointerleave', function () { tilt.gx = tilt.gy = 0; wake(); });
  pin.addEventListener('touchstart', function (e) { var t = e.touches[0]; ptr.t = 0; move(t.clientX, t.clientY, e.timeStamp); }, { passive: true });
  pin.addEventListener('touchmove', function (e) { var t = e.touches[0]; move(t.clientX, t.clientY, e.timeStamp); }, { passive: true });

  // drag the pack to turn it; it settles on the front or the back
  var sx = 0, sa = 0, lx = 0, lv = 0;
  slot.addEventListener('pointerdown', function (e) { dragging = true; sx = lx = e.clientX; sa = userAngle; lv = 0; slot.setPointerCapture(e.pointerId); wake(); });
  slot.addEventListener('pointermove', function (e) { if (!dragging) return; lv = lv * 0.6 + (e.clientX - lx) * 0.4; lx = e.clientX; userAngle = sa + (e.clientX - sx) / Math.max(180, S.h * 0.75) * Math.PI; wake(); });
  function drop() { if (!dragging) return; dragging = false; userGoal = Math.round((userAngle + lv * 0.05) / Math.PI) * Math.PI; setBack(Math.abs(Math.round(userGoal / Math.PI)) % 2 === 1); wake(); }
  slot.addEventListener('pointerup', drop); slot.addEventListener('pointercancel', drop);
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); root.classList.remove('gl'); visible = false; backBtn.hidden = true; });
  window.__ghumao = { state: function () { return { shown: shown, active: active, raf: !!raf, count: count, gl: root.classList.contains('gl') }; } };
})();
