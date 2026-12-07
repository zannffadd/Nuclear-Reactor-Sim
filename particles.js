/*!
 * ReaktorSim — particles.js
 * Animasi partikel reaksi fisi berantai (Canvas API).
 *  - ChainSim : logika partikel (tanpa DOM, dapat diuji di Node.js)
 *  - ChainView: penggambaran ke <canvas>
 * Jumlah neutron yang tampak dikendalikan agar mengikuti populasi neutron model kinetika:
 * skala log pada daya sangat rendah, linear pada rentang daya. Ini ilustrasi, bukan Monte Carlo.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.RS = root.RS || {}; root.RS.ChainSim = api.ChainSim; root.RS.ChainView = api.ChainView; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TAU = Math.PI * 2;
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }

  /* ================================================================
   * ChainSim — logika
   * ================================================================ */
  function ChainSim(opts) {
    opts = opts || {};
    this.rand = opts.rand || Math.random;
    this.W = 0; this.H = 0;
    this.N = [];        // neutron
    this.nuc = [];      // inti U-235
    this.grid = [];
    this.fp = [];       // produk fisi
    this.fx = [];       // kilatan (fisi / serapan)
    this.macro = { n: 0.7, rod: 0.3, flow: 1, Tf: 650, Pth: 0.7, tripped: false };
    this.cap = 0.15; this.nu = 2.43; this.integ = 0; this.regAcc = 0;
    this.t = 0; this.nextId = 1;
    this.ev = { fis: [], rod: [], loss: [] };
    this.resize(opts.W || 640, opts.H || 320);
  }

  ChainSim.prototype.resize = function (W, H) {
    var oldW = this.W, oldH = this.H, i, c, r;
    this.W = W; this.H = H;
    var nc = clamp(Math.round(W / 62), 5, 18);
    this.nc = nc; this.sx = W / nc;
    this.top = 16; this.bot = H - 12;
    this.nr = Math.max(3, Math.round((this.bot - this.top) / 30));
    this.sy = (this.bot - this.top) / this.nr;
    this.colX = [];
    for (c = 0; c < nc; c++) this.colX.push(this.sx * (c + 0.5));
    // Batang kendali di sekitar sepertiga celah antar kolom bahan bakar, tersebar merata
    var count = Math.max(1, Math.round(nc / 3)), gaps = {};
    this.rodX = [];
    for (i = 0; i < count; i++) {
      var g = clamp(Math.round((i + 0.5) * nc / count), 1, nc - 1);
      if (!gaps[g]) { gaps[g] = 1; this.rodX.push(this.sx * g); }
    }
    // Sumber neutron di celah tanpa batang, dekat tengah bawah
    var best = 1, bd = 1e9;
    for (g = 1; g < nc; g++) { if (!gaps[g] && Math.abs(g - nc / 2) < bd) { bd = Math.abs(g - nc / 2); best = g; } }
    this.src = { x: this.sx * best, y: this.bot - this.sy * 0.55 };
    // Inti
    this.nuc = []; this.grid = [];
    for (c = 0; c < nc; c++) {
      this.grid.push([]);
      for (r = 0; r < this.nr; r++) {
        var n = { x: this.colX[c], y: this.top + this.sy * (r + 0.5), on: 1, t: 0, fade: 1, id: this.nextId++ };
        this.grid[c].push(n); this.nuc.push(n);
      }
    }
    if (oldW) {
      var kx = W / oldW, ky = H / oldH;
      for (i = 0; i < this.N.length; i++) { this.N[i].x *= kx; this.N[i].y *= ky; }
      for (i = 0; i < this.fp.length; i++) { this.fp[i].x *= kx; this.fp[i].y *= ky; }
      this.fx.length = 0;
    }
    var s = clamp(Math.min(W, H) / 320, 0.75, 1.3);
    this.vFast = 235 * s; this.vTh = 60 * s;
    this.rHit = 9;
    this.Nmax = clamp(Math.round(W * H / 3000), 36, 170);
    this.capN = Math.round(this.Nmax * 2.2);
  };

  // Jumlah neutron tampak yang diinginkan untuk populasi relatif n (1 = daya nominal)
  ChainSim.prototype.target = function (n) {
    var low = 12 * clamp((Math.log(Math.max(n, 1e-12)) / Math.LN10 + 9) / 6, 0, 1);
    return low + (this.Nmax - 12) * clamp(n, 0, 1.25);
  };

  ChainSim.prototype.setMacro = function (o) {
    var m = this.macro;
    m.n = o.n; m.rod = o.rod / 100; m.flow = o.flowEff / 100; m.Tf = o.Tf; m.Pth = o.powerTh / 100; m.tripped = o.tripped;
  };

  ChainSim.prototype.spawn = function (x, y, fast) {
    if (this.N.length >= this.capN) return;
    var R = this.rand;
    this.N.push({ x: x, y: y, a: R() * TAU, v: fast ? this.vFast * (0.85 + 0.3 * R()) : this.vTh * (0.85 + 0.3 * R()), fast: fast, skip: 0, inRod: false });
  };

  // Isi awal agar tampilan langsung sesuai kondisi (dipakai saat reset / perubahan ukuran besar)
  ChainSim.prototype.seed = function () {
    var R = this.rand, k = Math.round(this.target(this.macro.n));
    this.N.length = 0; this.fp.length = 0; this.fx.length = 0;
    for (var i = 0; i < this.nuc.length; i++) { this.nuc[i].on = 1; this.nuc[i].fade = 1; }
    for (i = 0; i < k; i++) this.spawn(10 + R() * (this.W - 20), this.top + R() * (this.bot - this.top), R() < 0.3);
    this.integ = 0; this.cap = 0.15; this.nu = 2.43;
    this.ev.fis.length = 0; this.ev.rod.length = 0; this.ev.loss.length = 0;
  };

  ChainSim.prototype.kill = function (i, kind) {
    var p = this.N[i];
    if (kind === 'rod') { this.ev.rod.push(this.t); this.fx.push({ x: p.x, y: p.y, age: 0, dur: 0.35, kind: 'rod' }); }
    else if (kind) { this.ev.loss.push(this.t); if (kind === 'cap') this.fx.push({ x: p.x, y: p.y, age: 0, dur: 0.3, kind: 'cap' }); }
    this.N[i] = this.N[this.N.length - 1];
    this.N.pop();
  };

  ChainSim.prototype.fission = function (nu) {
    var R = this.rand;
    nu.on = 0; nu.t = 2.2 + R() * 1.6; nu.fade = 0;
    var a = R() * TAU, sp = 48;
    this.fp.push({ x: nu.x, y: nu.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 4.8, c: 0, life: 1.7, max: 1.7 });
    this.fp.push({ x: nu.x, y: nu.y, vx: -Math.cos(a) * sp * 1.15, vy: -Math.sin(a) * sp * 1.15, r: 4, c: 1, life: 1.7, max: 1.7 });
    this.fx.push({ x: nu.x, y: nu.y, age: 0, dur: 0.45, kind: 'fis' });
    var k = R() < (this.nu - 2) ? 3 : 2;
    for (var j = 0; j < k; j++) this.spawn(nu.x, nu.y, true);
    this.ev.fis.push(this.t);
  };

  ChainSim.prototype.regulate = function (dt) {
    var Nt = this.target(this.macro.n), N = this.N.length;
    var e = (N - Nt) / Math.max(Nt, 4);
    this.integ = clamp(this.integ + e * dt, -4, 4);
    var u = 0.9 * e + 0.45 * this.integ;
    this.cap = clamp(0.1 + u, 0, 3);
    this.nu = clamp(2.43 - 0.45 * u, 2.0, 3.0);
  };

  ChainSim.prototype.rates = function () {
    var t = this.t, w = 2, out = {};
    for (var k in this.ev) {
      var a = this.ev[k];
      while (a.length && a[0] < t - w) a.shift();
      out[k] = a.length / Math.min(w, Math.max(t, 0.5));
    }
    return out;
  };

  ChainSim.prototype.update = function (dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    var R = this.rand, m = this.macro, i, p;
    this.t += dt;
    this.regAcc += dt;
    if (this.regAcc >= 0.2) { this.regulate(this.regAcc); this.regAcc = 0; }
    if (R() < 0.9 * dt) this.spawn(this.src.x, this.src.y - 6, true);   // sumber neutron (mis. Am-Be)

    for (i = 0; i < this.nuc.length; i++) {
      var nu = this.nuc[i];
      if (!nu.on) { nu.t -= dt; if (nu.t <= 0) { nu.on = 1; nu.fade = 0; } }
      else if (nu.fade < 1) nu.fade = Math.min(1, nu.fade + dt * 2);
    }
    for (i = this.fp.length - 1; i >= 0; i--) {
      p = this.fp[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      var d = Math.max(0, 1 - 2.4 * dt); p.vx *= d; p.vy *= d;
      p.life -= dt;
      if (p.life <= 0) this.fp.splice(i, 1);
    }
    for (i = this.fx.length - 1; i >= 0; i--) { this.fx[i].age += dt; if (this.fx[i].age >= this.fx[i].dur) this.fx.splice(i, 1); }

    var W = this.W, H = this.H, tip = this.bot * clamp(m.rod, 0, 1), rw = 6.5, rh2 = this.rHit * this.rHit;
    for (i = this.N.length - 1; i >= 0; i--) {
      p = this.N[i];
      if (p.fast) {
        if (R() < 5.5 * dt) {                       // tumbukan dengan hidrogen: neutron melambat
          p.v *= 0.5 + 0.25 * R();
          p.a += (R() - 0.5) * 2.6;
          if (p.v <= this.vTh * 1.15) { p.fast = false; p.v = this.vTh * (0.85 + 0.3 * R()); }
        }
      } else {
        if (R() < 1.3 * dt) p.a += (R() - 0.5) * 1.8; // difusi termal
        if (R() < this.cap * dt) { this.kill(i, 'cap'); continue; }
      }
      p.x += Math.cos(p.a) * p.v * dt;
      p.y += Math.sin(p.a) * p.v * dt;
      if (p.x < 2 || p.x > W - 2 || p.y < 2 || p.y > H - 2) {
        if (R() < 0.5) {                             // dipantulkan reflektor
          if (p.x < 2 || p.x > W - 2) p.a = Math.PI - p.a;
          if (p.y < 2 || p.y > H - 2) p.a = -p.a;
          p.x = clamp(p.x, 2, W - 2); p.y = clamp(p.y, 2, H - 2);
        } else { this.kill(i, 'leak'); continue; }
      }
      if (p.y < tip) {                               // batang kendali menyerap neutron
        var inRod = false;
        for (var r = 0; r < this.rodX.length; r++) { if (Math.abs(p.x - this.rodX[r]) < rw) { inRod = true; break; } }
        if (inRod && !p.inRod && R() < (p.fast ? 0.35 : 0.9)) { this.kill(i, 'rod'); continue; }
        p.inRod = inRod;
      } else p.inRod = false;
      var c = Math.floor(p.x / this.sx);
      if (c >= 0 && c < this.nc && Math.abs(p.x - this.colX[c]) < this.rHit) {
        var r0 = Math.floor((p.y - this.top) / this.sy), hit = false;
        for (var rr = r0 - 1; rr <= r0 + 1 && !hit; rr++) {
          if (rr < 0 || rr >= this.nr) continue;
          var q = this.grid[c][rr];
          if (!q.on || q.id === p.skip) continue;
          var dx = p.x - q.x, dy = p.y - q.y;
          if (dx * dx + dy * dy < rh2) {
            if (R() < (p.fast ? 0.05 : 0.88)) { this.fission(q); hit = true; }
            else { p.skip = q.id; p.a += (R() - 0.5) * 2.2; }
          }
        }
        if (hit) { this.kill(i, null); continue; }
      }
    }
  };

  /* ================================================================
   * ChainView — penggambaran
   * ================================================================ */
  function makeGlow(dpr, size, color, core) {
    var c = document.createElement('canvas'), s = Math.ceil(size * dpr);
    c.width = c.height = s;
    var g = c.getContext('2d'), h = s / 2;
    var gr = g.createRadialGradient(h, h, 0, h, h, h);
    gr.addColorStop(0, core); gr.addColorStop(0.22, color); gr.addColorStop(0.45, color.replace('1)', '0.35)')); gr.addColorStop(1, color.replace('1)', '0)'));
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    return c;
  }

  function ChainView(canvas, sim, opts) {
    this.cv = canvas; this.ctx = canvas.getContext('2d'); this.sim = sim;
    this.opts = opts || {};
    this.W = 0; this.H = 0; this.dpr = 1; this.streaks = []; this.t = 0;
    this.resize(true);
  }

  ChainView.prototype.resize = function (force) {
    var W = Math.max(200, Math.round(this.cv.clientWidth || 600)), H = Math.max(160, Math.round(this.cv.clientHeight || 300));
    var dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (!force && W === this.W && H === this.H && dpr === this.dpr) return false;
    var first = !this.W;
    this.W = W; this.H = H; this.dpr = dpr;
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
    this.sim.resize(W, H);
    if (first) this.sim.seed();
    this.buildBg();
    this.sprites = {
      fast: makeGlow(dpr, 20, 'rgba(250,204,21,1)', '#fffbe0'),
      mid: makeGlow(dpr, 20, 'rgba(163,230,53,1)', '#f7ffe0'),
      th: makeGlow(dpr, 18, 'rgba(34,211,238,1)', '#e0fbff'),
      src: makeGlow(dpr, 26, 'rgba(167,139,250,1)', '#f3efff')
    };
    var n = Math.round(W * H / 7000);
    this.streaks = [];
    for (var i = 0; i < n; i++) this.streaks.push(this.newStreak(true));
    return true;
  };

  ChainView.prototype.newStreak = function (anywhere) {
    var s = this.sim, g = 1 + Math.floor(Math.random() * (s.nc - 1));
    return { x: s.sx * g + (Math.random() - 0.5) * s.sx * 0.5, y: anywhere ? Math.random() * this.H : this.H + Math.random() * 40, len: 10 + Math.random() * 22, k: 0.7 + Math.random() * 0.6 };
  };

  ChainView.prototype.buildBg = function () {
    var s = this.sim, W = this.W, H = this.H, dpr = this.dpr;
    var c = this.bg = document.createElement('canvas');
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#08203d'); gr.addColorStop(1, '#0b2a4f');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // kisi halus
    g.strokeStyle = 'rgba(120,170,230,0.05)'; g.lineWidth = 1;
    for (var x = 0; x < W; x += 24) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); g.stroke(); }
    // kelongsong batang bahan bakar
    for (var i = 0; i < s.colX.length; i++) {
      var cx = s.colX[i], top = s.top - 8, h = s.bot - s.top + 14;
      g.fillStyle = 'rgba(28,42,62,0.75)';
      roundRect(g, cx - 8, top, 16, h, 7); g.fill();
      g.strokeStyle = 'rgba(148,163,184,0.35)'; g.lineWidth = 1.2;
      roundRect(g, cx - 8, top, 16, h, 7); g.stroke();
    }
    this.steel = this.ctx.createLinearGradient(0, 0, 12, 0);
  };

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  ChainView.prototype.render = function (dt, running) {
    var g = this.ctx, s = this.sim, W = this.W, H = this.H, m = s.macro, i, p;
    if (running) this.t += dt;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.drawImage(this.bg, 0, 0, W, H);

    // Panas: semburat pada air sesuai suhu & daya
    var heat = clamp(m.Pth, 0, 1.2);
    if (heat > 0.01) { g.fillStyle = 'rgba(255,120,40,' + (0.07 * heat).toFixed(3) + ')'; g.fillRect(0, 0, W, H); }

    // Aliran pendingin naik di antara batang bahan bakar
    var v = 10 + 85 * clamp(m.flow, 0, 1.1);
    g.strokeStyle = 'rgba(150,205,255,0.13)'; g.lineWidth = 1.5;
    g.beginPath();
    for (i = 0; i < this.streaks.length; i++) {
      var st = this.streaks[i];
      if (running) { st.y -= v * st.k * dt; if (st.y + st.len < 0) this.streaks[i] = st = this.newStreak(false); }
      g.moveTo(st.x, st.y); g.lineTo(st.x, st.y + st.len);
    }
    g.stroke();

    // Bahan bakar berpijar sesuai suhunya
    var fc = (typeof RS !== 'undefined' && RS.fuelColor) ? RS.fuelColor(m.Tf) : '#f59e0b';
    g.globalAlpha = 0.16 + 0.3 * clamp((m.Tf - 290) / 600, 0, 1);
    g.fillStyle = fc;
    for (i = 0; i < s.colX.length; i++) { roundRect(g, s.colX[i] - 6, s.top - 6, 12, s.bot - s.top + 10, 6); g.fill(); }
    g.globalAlpha = 1;

    // Inti U-235
    for (i = 0; i < s.nuc.length; i++) {
      var q = s.nuc[i];
      if (q.on) {
        g.globalAlpha = q.fade;
        g.fillStyle = '#22a35a'; g.beginPath(); g.arc(q.x, q.y, 6.5, 0, TAU); g.fill();
        g.fillStyle = '#86efac'; g.beginPath(); g.arc(q.x - 1.8, q.y - 1.8, 3, 0, TAU); g.fill();
      } else {
        g.globalAlpha = 0.6; g.strokeStyle = '#2e5a43'; g.lineWidth = 1.2;
        g.beginPath(); g.arc(q.x, q.y, 4, 0, TAU); g.stroke();
      }
    }
    g.globalAlpha = 1;

    // Batang kendali
    var tip = s.bot * clamp(m.rod, 0, 1);
    if (tip > 1) {
      for (i = 0; i < s.rodX.length; i++) {
        var x = s.rodX[i];
        var sg = g.createLinearGradient(x - 5, 0, x + 5, 0);
        sg.addColorStop(0, '#4b5563'); sg.addColorStop(0.5, '#b8c2cf'); sg.addColorStop(1, '#4b5563');
        g.fillStyle = sg; g.fillRect(x - 5, 0, 10, tip);
        g.fillStyle = '#1f2937'; g.fillRect(x - 5, tip - 4, 10, 4);
      }
    }

    // Produk fisi
    for (i = 0; i < s.fp.length; i++) {
      p = s.fp[i];
      g.globalAlpha = clamp(p.life / p.max * 1.4, 0, 1);
      g.fillStyle = p.c ? '#f43f5e' : '#fb923c';
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;

    // Kilatan fisi & serapan
    for (i = 0; i < s.fx.length; i++) {
      var f = s.fx[i], u = f.age / f.dur;
      if (f.kind === 'fis') {
        if (u < 0.3) { g.fillStyle = 'rgba(255,244,214,' + (0.75 * (1 - u / 0.3)).toFixed(3) + ')'; g.beginPath(); g.arc(f.x, f.y, 10, 0, TAU); g.fill(); }
        g.strokeStyle = 'rgba(255,236,190,' + (1 - u).toFixed(3) + ')'; g.lineWidth = 2;
        g.beginPath(); g.arc(f.x, f.y, 5 + 22 * u, 0, TAU); g.stroke();
      } else if (f.kind === 'rod') {
        g.strokeStyle = 'rgba(226,232,240,' + (0.9 * (1 - u)).toFixed(3) + ')'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(f.x, f.y, 3 + 8 * u, 0, TAU); g.stroke();
      } else {
        g.fillStyle = 'rgba(148,163,184,' + (0.5 * (1 - u)).toFixed(3) + ')';
        g.beginPath(); g.arc(f.x, f.y, 2.5, 0, TAU); g.fill();
      }
    }

    // Neutron
    var sp = this.sprites, vt = s.vTh;
    for (i = 0; i < s.N.length; i++) {
      p = s.N[i];
      var spr = !p.fast ? sp.th : (p.v > vt * 2.6 ? sp.fast : sp.mid);
      var sz = p.fast ? 20 : 18;
      g.drawImage(spr, p.x - sz / 2, p.y - sz / 2, sz, sz);
    }

    // Sumber neutron
    var pulse = 0.5 + 0.5 * Math.sin(this.t * 3);
    g.drawImage(sp.src, s.src.x - 13, s.src.y - 13, 26, 26);
    g.strokeStyle = 'rgba(167,139,250,' + (0.25 + 0.35 * pulse).toFixed(3) + ')'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(s.src.x, s.src.y, 8 + 4 * pulse, 0, TAU); g.stroke();
  };

  return { ChainSim: ChainSim, ChainView: ChainView };
});
