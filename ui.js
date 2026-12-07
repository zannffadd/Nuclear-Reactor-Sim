/*!
 * ReaktorSim — ui.js
 * Menghubungkan model dengan DOM: KPI, panel kontrol, instrumen, panel info komponen,
 * indikator kekritisan, neraca reaktivitas, tabel data, log kejadian, dan gambar Learning Center.
 */
(function (root) {
  'use strict';
  var RS = root.RS = root.RS || {};
  var F = RS.fmt, PH = RS.physics, doc = root.document;
  function $(id) { return doc.getElementById(id); }
  function qsa(sel, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(sel)); }
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function log10(x) { return Math.log(x) / Math.LN10; }

  var STATE = {
    sub: ['Subkritis', 'Populasi neutron berkurang dari generasi ke generasi; daya turun.'],
    crit: ['Kritis', 'Populasi neutron stabil dari generasi ke generasi; daya tetap.'],
    super: ['Superkritis', 'Populasi neutron bertambah setiap generasi; daya naik.'],
    trip: ['Trip (SCRAM)', 'Semua batang kendali masuk; reaksi berantai dihentikan.']
  };
  var KIND_LABEL = { ok: 'normal', info: 'info', warn: 'peringatan', trip: 'trip', op: 'tindakan operator' };

  /* ---------------- Pengukur busur (gauge) ---------------- */
  function arcPath(cx, cy, r, f0, f1) {
    var a0 = Math.PI * (1 - f0), a1 = Math.PI * (1 - f1);
    return 'M' + (cx + r * Math.cos(a0)).toFixed(2) + ' ' + (cy - r * Math.sin(a0)).toFixed(2) +
      ' A' + r + ' ' + r + ' 0 0 1 ' + (cx + r * Math.cos(a1)).toFixed(2) + ' ' + (cy - r * Math.sin(a1)).toFixed(2);
  }
  function Gauge(svg, o) {
    var cx = 100, cy = 102, r = 76, s = '', self = this;
    var f = function (v) { return clamp((v - o.min) / (o.max - o.min), 0, 1); };
    s += '<path d="' + arcPath(cx, cy, r, 0, 1) + '" stroke="#1c2b42" stroke-width="13" fill="none"/>';
    (o.zones || []).forEach(function (z) {
      s += '<path d="' + arcPath(cx, cy, r + 11, f(z.from), f(z.to)) + '" stroke="' + z.color + '" stroke-width="3.5" fill="none"/>';
    });
    o.ticks.forEach(function (v) {
      var a = Math.PI * (1 - f(v)), c = Math.cos(a), sn = Math.sin(a);
      s += '<line x1="' + (cx + (r - 9) * c).toFixed(1) + '" y1="' + (cy - (r - 9) * sn).toFixed(1) + '" x2="' + (cx + (r + 7) * c).toFixed(1) + '" y2="' + (cy - (r + 7) * sn).toFixed(1) + '" stroke="#3a4d6b" stroke-width="1.5"/>';
      s += '<text x="' + (cx + (r - 22) * c).toFixed(1) + '" y="' + (cy - (r - 22) * sn + 4).toFixed(1) + '" text-anchor="middle" font-size="11" fill="#7d8fa9">' + v + '</text>';
    });
    s += '<path class="gv" d="" stroke="#22d3ee" stroke-width="13" fill="none"/>';
    s += '<text class="gval" x="100" y="92" text-anchor="middle" font-size="23" font-weight="500" fill="#e3edf9">--</text>';
    s += '<text x="100" y="112" text-anchor="middle" font-size="12" fill="#7d8fa9">' + o.unit + '</text>';
    svg.innerHTML = s;
    this.v = svg.querySelector('.gv'); this.t = svg.querySelector('.gval');
    this.set = function (val, color) {
      var fr = f(val);
      self.v.setAttribute('d', fr > 0.002 ? arcPath(cx, cy, r, 0, fr) : '');
      self.v.setAttribute('stroke', color || '#22d3ee');
      self.t.textContent = o.fmt(val);
    };
  }

  /* ---------------- UI ---------------- */
  function UI(app) {
    this.app = app;
    var ids = ['topStatus', 'topPower', 'topTime', 'kState', 'kStateText', 'kK', 'kRho', 'kPower', 'kPowerMW', 'kTf', 'kTout', 'kNeu', 'kNeuRel',
      'kFlow', 'kFlowSet', 'kPe', 'kRpm', 'kPeriod', 'kPeriodTxt', 'speedSel', 'scenarioSel', 'scenarioDesc', 'simTime', 'compChips', 'mimicBox',
      'coreOverlay', 'csN', 'csFis', 'csRod', 'csLeak', 'infoPanel', 'ipNum', 'ipTitle', 'ipEn', 'ipFn', 'ipPr', 'ipLive', 'ipClose', 'ipPrev', 'ipNext',
      'ctlMode', 'rodSlider', 'rodOut', 'rodMarker', 'rodActual', 'rodDir', 'rodCurve', 'rodWorth', 'rodDiff', 'flowSlider', 'flowOut', 'flowMarker',
      'flowActual', 'pumpState', 'gPower', 'gPowerSub', 'gTemp', 'toutVal', 'toutBar', 'nBar', 'nVal', 'nRel', 'scramBtn', 'resetTripBtn', 'tripMsg',
      'copyCsv', 'copyStatus', 'csvFallback', 'critNow', 'critAlso', 'rhoBars', 'rhoTotal', 'dataTable', 'tblWin', 'eventLog', 'clearLog',
      'paramTable', 'figGen', 'figScurve', 'figDecay'];
    var e = this.e = {};
    ids.forEach(function (id) { e[id] = $(id); });
    this.infoKey = null; this.infoTrigger = null; this.timers = {}; this.n = 0;
    this.buildChips(); this.buildGauges(); this.buildRodCurve(); this.buildRhoBars(); this.buildTable();
    this.buildParams(); this.buildFigures(); this.bind(); this.scrollSpy();
    this.paint(e.rodSlider); this.paint(e.flowSlider);
  }

  UI.prototype.paint = function (el) { el.style.setProperty('--p', el.value + '%'); };

  UI.prototype.debounce = function (key, ms, fn) {
    clearTimeout(this.timers[key]);
    this.timers[key] = setTimeout(fn, ms);
  };

  UI.prototype.buildChips = function () {
    this.e.compChips.innerHTML = RS.COMPS.map(function (c) {
      return '<button type="button" class="chip" data-comp="' + c.key + '"><b>' + c.num + '</b>' + c.name + '</button>';
    }).join('');
  };

  UI.prototype.buildGauges = function () {
    this.gP = new Gauge(this.e.gPower, {
      min: 0, max: 120, unit: '%', ticks: [0, 50, 100, 120], fmt: function (v) { return F.n1(v); },
      zones: [{ from: 100, to: 110, color: '#fbb315' }, { from: 110, to: 120, color: '#dc3c3d' }]
    });
    this.gT = new Gauge(this.e.gTemp, {
      min: 250, max: 1000, unit: '°C', ticks: [250, 500, 750, 1000], fmt: function (v) { return F.n0(v); }, zones: []
    });
  };

  UI.prototype.buildRodCurve = function () {
    var W = PH.derive(PH.PARAMS).rodWorth, L = 46, R = 290, T = 12, B = 94, s = '';
    var X = function (v) { return L + (R - L) * v / 100; }, Y = function (pcm) { return T + (B - T) * (-pcm) / W; };
    this.rc = { X: X, Y: Y, W: W };
    s += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + B + '" stroke="#2a3b57"/><line x1="' + L + '" y1="' + B + '" x2="' + R + '" y2="' + B + '" stroke="#2a3b57"/>';
    s += '<line x1="' + X(50) + '" y1="' + T + '" x2="' + X(50) + '" y2="' + B + '" stroke="#3a4d6b" stroke-dasharray="3 3"/>';
    var d = '';
    for (var i = 0; i <= 100; i++) d += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(-W * PH.rodIntegral(i / 100)).toFixed(1);
    s += '<path d="' + d + '" fill="none" stroke="#94a3b8" stroke-width="2"/>';
    s += '<text x="' + X(0) + '" y="' + (B + 14) + '" text-anchor="start">0%</text><text x="' + X(50) + '" y="' + (B + 14) + '" text-anchor="middle">50%</text><text x="' + X(100) + '" y="' + (B + 14) + '" text-anchor="end">100%</text>';
    s += '<text x="' + (L - 5) + '" y="' + (T + 4) + '" text-anchor="end">0</text><text x="' + (L - 5) + '" y="' + (B + 2) + '" text-anchor="end">' + F.signed(-Math.round(W), 0) + '</text>';
    s += '<text x="' + (X(50) + 4) + '" y="' + (T + 9) + '">kritis tanpa daya</text>';
    s += '<text x="' + (L + 4) + '" y="' + (B - 6) + '">pcm</text>';
    s += '<circle id="rcTarget" r="5.5" fill="none" stroke="#fde68a" stroke-width="2"/><circle id="rcActual" r="4.5" fill="#22d3ee"/>';
    this.e.rodCurve.innerHTML = s;
    this.rcT = this.e.rodCurve.querySelector('#rcTarget'); this.rcA = this.e.rodCurve.querySelector('#rcActual');
  };

  UI.prototype.buildRhoBars = function () {
    var rows = [['excess', 'Bawaan teras'], ['rod', 'Batang kendali'], ['doppler', 'Doppler (bahan bakar)'], ['moderator', 'Moderator (air)'], ['total', 'Total ρ']];
    this.e.rhoBars.innerHTML = rows.map(function (r) {
      return '<div class="rho-row' + (r[0] === 'total' ? ' total' : '') + '" data-k="' + r[0] + '"><span class="nm">' + r[1] + '</span><div class="rho-track"><i class="rho-fill"></i></div><span class="vv">0 pcm</span></div>';
    }).join('');
    this.rho = {};
    var self = this;
    qsa('.rho-row', this.e.rhoBars).forEach(function (row) {
      self.rho[row.getAttribute('data-k')] = { fill: row.querySelector('.rho-fill'), vv: row.querySelector('.vv') };
    });
  };

  UI.prototype.buildTable = function () {
    var keep = ['pth', 'pfis', 'tf', 'tout', 'nabs', 'flow', 'rho', 'rod'];
    this.tblKeys = keep;
    this.e.dataTable.innerHTML = RS.SERIES.filter(function (s) { return keep.indexOf(s.k) >= 0; }).map(function (s) {
      return '<tr data-k="' + s.k + '"><td>' + s.label + ' <span class="fine">(' + s.unit + ')</span></td><td class="n">--</td><td class="n">--</td><td class="n">--</td></tr>';
    }).join('');
    this.tblRows = {};
    var self = this;
    qsa('tr', this.e.dataTable).forEach(function (tr) { self.tblRows[tr.getAttribute('data-k')] = tr.querySelectorAll('td.n'); });
    qsa('thead th', this.e.dataTable.parentNode).forEach(function (th, i) { if (i > 0) th.classList.add('n'); });
  };

  UI.prototype.buildParams = function () {
    var p = PH.PARAMS, d = PH.derive(p);
    var rows = [
      ['Fraksi neutron tertunda β', F.n2(d.beta * 100) + '% (' + F.n0(d.betaPcm) + ' pcm)', '6 kelompok, data U-235 fisi termal (Keepin)'],
      ['Konstanta peluruhan prekursor λᵢ', '0,0124 … 3,01 s⁻¹', 'waktu paruh ±55 s hingga ±0,2 s'],
      ['Waktu generasi neutron serempak Λ', '2 × 10⁻⁵ s', 'tipikal reaktor air ringan'],
      ['Daya termal nominal', F.n0(p.P_nom) + ' MWt', 'kelas PWR ±1.000 MWe'],
      ['Suhu masuk teras', F.n0(p.T_in) + ' °C', 'dijaga tetap'],
      ['Kenaikan suhu pendingin pada 100%', F.n0(p.dT_core_nom) + ' K', 'suhu keluar 325 °C'],
      ['Selisih suhu bahan bakar–pendingin pada 100%', F.n0(p.dT_fuel_nom) + ' K', 'suhu rata-rata bahan bakar ±808 °C'],
      ['Kapasitas panas bahan bakar / pendingin', F.n0(p.C_fuel) + ' / ' + F.n0(p.C_cool) + ' MJ/K', 'konstanta waktu bahan bakar ±5 s'],
      ['Koefisien Doppler α<sub>D</sub>', F.signed(p.alpha_D, 1) + ' pcm/K', 'negatif: umpan balik menstabilkan'],
      ['Koefisien suhu moderator α<sub>M</sub>', F.signed(p.alpha_M, 0) + ' pcm/K', 'negatif: umpan balik menstabilkan'],
      ['Reaktivitas bawaan teras ρ₀', F.signed(d.rho0, 0) + ' pcm', 'dipilih agar batang keluar penuh = kritis pada 100%'],
      ['Nilai total batang kendali', F.n0(d.rodWorth) + ' pcm', 'kurva-S; kritis panas tanpa daya pada 50%'],
      ['Kecepatan batang', F.n0(p.rodSpeed * 100) + ' %/s; SCRAM ±2 s', 'jatuh bebas saat SCRAM'],
      ['Dinamika pompa', 'naik ' + F.n0(p.pumpTauUp) + ' s; coastdown ±' + F.n0(p.pumpTauDown) + ' s', 'roda gila memperlambat penurunan aliran'],
      ['Sirkulasi alami', '3,5% + 3%·P^(1/3)', 'aliran minimum tanpa pompa'],
      ['Efisiensi listrik', F.n0(p.eta * 100) + '%', 'turbin sinkron 1.500 rpm, 50 Hz'],
      ['Panas peluruhan', '5 kelompok, Σγ = ' + F.n1(d.decaySum * 100) + '%', 'dicocokkan ke kurva Way–Wigner'],
      ['Setpoint SCRAM otomatis', 'fluks 110% · T keluar 340 °C · daya/aliran 1,4', 'sistem proteksi reaktor'],
      ['Interlock rod block', 'periode < 10 s (lepas > 20 s)', 'mencegah kenaikan daya terlalu cepat'],
      ['Integrasi numerik', 'Euler implisit, Δt = 0,01 s', 'stabil untuk persamaan kinetika yang kaku']
    ];
    this.e.paramTable.querySelector('tbody').innerHTML = rows.map(function (r) {
      return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td><td>' + r[2] + '</td></tr>';
    }).join('');
  };

  UI.prototype.buildFigures = function () {
    // Generasi neutron untuk k = 0,5 / 1 / 2
    var rows = [[0.5, [8, 4, 2, 1], '#5b9cf0'], [1, [4, 4, 4, 4], '#22c55e'], [2, [1, 2, 4, 8], '#fbb315']], s = '';
    var cols = [112, 164, 216, 268];
    cols.forEach(function (x, i) { s += '<text class="fl" x="' + x + '" y="14">gen ' + (i + 1) + '</text>'; });
    rows.forEach(function (r, ri) {
      var y = 46 + ri * 48;
      s += '<text class="fl" x="10" y="' + (y + 4) + '" text-anchor="start">k = ' + F.n1(r[0]).replace(',0', '') + '</text>';
      r[1].forEach(function (cnt, ci) {
        for (var k = 0; k < cnt; k++) {
          var row = Math.floor(k / 4), col = k % 4, inRow = Math.min(4, cnt - row * 4);
          var dx = (col - (inRow - 1) / 2) * 9, dy = (row - (Math.ceil(cnt / 4) - 1) / 2) * 9;
          s += '<circle cx="' + (cols[ci] + dx) + '" cy="' + (y + dy) + '" r="3.4" fill="' + r[2] + '"/>';
        }
      });
    });
    this.e.figGen.innerHTML = s;

    // Kurva-S besar
    var W = PH.derive(PH.PARAMS).rodWorth, L = 54, R = 306, T = 22, B = 128;
    var X = function (v) { return L + (R - L) * v / 100; }, Y = function (p) { return T + (B - T) * (-p) / W; };
    s = '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + B + '" stroke="#2a3b57"/><line x1="' + L + '" y1="' + B + '" x2="' + R + '" y2="' + B + '" stroke="#2a3b57"/>';
    [0, 1000, 2000, 3000].forEach(function (v) {
      s += '<line x1="' + L + '" y1="' + Y(-v) + '" x2="' + R + '" y2="' + Y(-v) + '" stroke="#15233a"/><text class="fl" x="' + (L - 6) + '" y="' + (Y(-v) + 4) + '" text-anchor="end">' + (v ? F.signed(-v, 0) : '0') + '</text>';
    });
    [0, 25, 50, 75, 100].forEach(function (v) { s += '<text class="fl" x="' + X(v) + '" y="' + (B + 15) + '">' + v + '</text>'; });
    var d = '';
    for (var i = 0; i <= 100; i++) d += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(-W * PH.rodIntegral(i / 100)).toFixed(1);
    s += '<line x1="' + X(50) + '" y1="' + T + '" x2="' + X(50) + '" y2="' + B + '" stroke="#5b6b85" stroke-dasharray="4 4"/>';
    s += '<path d="' + d + '" fill="none" stroke="#22d3ee" stroke-width="2.5"/>';
    s += '<text class="fl" x="' + (X(50) + 6) + '" y="' + (T + 12) + '" text-anchor="start">kritis tanpa daya</text>';
    s += '<text class="fl" x="' + ((L + R) / 2) + '" y="' + (B + 32) + '">penyisipan batang (%)</text><text class="fl" x="8" y="11" text-anchor="start">pcm</text>';
    this.e.figScurve.setAttribute('viewBox', '0 0 320 166');
    this.e.figScurve.innerHTML = s;

    // Panas peluruhan (log waktu)
    L = 40; R = 306; T = 12; B = 128;
    var tmin = 1, tmax = 14400, lx = function (t) { return L + (R - L) * (log10(t) - log10(tmin)) / (log10(tmax) - log10(tmin)); };
    var ly = function (f) { return B - (B - T) * f / 0.07; };
    s = '';
    [0, 0.02, 0.04, 0.06].forEach(function (v) { s += '<line x1="' + L + '" y1="' + ly(v) + '" x2="' + R + '" y2="' + ly(v) + '" stroke="#15233a"/><text class="fl" x="' + (L - 6) + '" y="' + (ly(v) + 4) + '" text-anchor="end">' + F.n0(v * 100) + '%</text>'; });
    [[1, '1 s'], [10, '10 s'], [60, '1 mnt'], [600, '10 mnt'], [3600, '1 jam'], [14400, '4 jam']].forEach(function (t) {
      s += '<line x1="' + lx(t[0]) + '" y1="' + B + '" x2="' + lx(t[0]) + '" y2="' + (B + 4) + '" stroke="#3a4d6b"/><text class="fl" x="' + lx(t[0]) + '" y="' + (B + 16) + '">' + t[1] + '</text>';
    });
    var dm = '', dr = '';
    for (i = 0; i <= 80; i++) {
      var t = Math.pow(10, log10(tmin) + (log10(tmax) - log10(tmin)) * i / 80);
      dm += (i ? 'L' : 'M') + lx(t).toFixed(1) + ' ' + ly(PH.decayFraction(PH.PARAMS, t)).toFixed(1);
      dr += (i ? 'L' : 'M') + lx(t).toFixed(1) + ' ' + ly(0.066 * Math.pow(t + 1, -0.2)).toFixed(1);
    }
    s += '<line x1="' + L + '" y1="' + B + '" x2="' + R + '" y2="' + B + '" stroke="#2a3b57"/>';
    s += '<path d="' + dr + '" fill="none" stroke="#8ea0ba" stroke-width="1.5" stroke-dasharray="5 4"/>';
    s += '<path d="' + dm + '" fill="none" stroke="#22d3ee" stroke-width="2.5"/>';
    s += '<text class="fl" x="' + lx(14) + '" y="' + (ly(0.052) - 4) + '" text-anchor="start">model simulator</text>';
    s += '<text class="fl" x="' + lx(400) + '" y="' + (ly(0.028) - 6) + '" text-anchor="start">rumus Way–Wigner</text>';
    s += '<text class="fl" x="' + ((L + R) / 2) + '" y="' + (B + 32) + '">waktu setelah shutdown (skala log)</text>';
    this.e.figDecay.setAttribute('viewBox', '0 0 320 166');
    this.e.figDecay.innerHTML = s;
  };

  /* ---------------- Interaksi ---------------- */
  UI.prototype.bind = function () {
    var self = this, app = this.app, e = this.e;
    qsa('.js-start').forEach(function (b) { b.addEventListener('click', function () { app.start(); }); });
    qsa('.js-pause').forEach(function (b) { b.addEventListener('click', function () { app.pause(); }); });
    qsa('.js-reset').forEach(function (b) { b.addEventListener('click', function () { app.reset(); }); });
    e.speedSel.addEventListener('change', function () { app.setSpeed(+e.speedSel.value); });
    e.scenarioSel.addEventListener('change', function () { app.loadScenario(e.scenarioSel.value); });

    e.rodSlider.addEventListener('input', function () {
      var v = +e.rodSlider.value;
      if (!app.model.setRodTarget(v / 100)) return;
      e.rodOut.textContent = v + '%';
      self.paint(e.rodSlider);
      self.debounce('rod', 700, function () { app.logOp('Target batang kendali diubah ke ' + v + '% penyisipan.'); });
    });
    e.flowSlider.addEventListener('input', function () {
      var v = +e.flowSlider.value;
      app.model.setFlowTarget(v / 100);
      e.flowOut.textContent = v + '%';
      self.paint(e.flowSlider);
      self.debounce('flow', 700, function () { app.logOp('Setpoint aliran pendingin diubah ke ' + v + '%.'); });
    });
    e.scramBtn.addEventListener('click', function () { app.scram(); });
    e.resetTripBtn.addEventListener('click', function () {
      var r = app.resetTrip();
      self.tripMessage(r.ok ? '' : r.msg);
    });
    qsa('.seg button').forEach(function (b) {
      b.addEventListener('click', function () {
        qsa('.seg button').forEach(function (x) { x.setAttribute('aria-checked', x === b ? 'true' : 'false'); });
        app.charts.setWindow(+b.getAttribute('data-win'));
        e.tblWin.textContent = b.textContent + ' terakhir';
        app.refreshCharts();
        self.renderTable(app.model.read());
      });
    });
    e.copyCsv.addEventListener('click', function () { self.copyData(); });
    e.clearLog.addEventListener('click', function () { e.eventLog.innerHTML = ''; self.emptyLog(); });
    e.compChips.addEventListener('click', function (ev) {
      var b = ev.target.closest('.chip');
      if (b) self.openInfo(b.getAttribute('data-comp'), b, false);
    });
    qsa('.js-show').forEach(function (b) {
      b.addEventListener('click', function () { self.openInfo(b.getAttribute('data-comp'), b, true); });
    });
    e.ipClose.addEventListener('click', function () { self.closeInfo(); });
    e.ipPrev.addEventListener('click', function () { self.stepInfo(-1); });
    e.ipNext.addEventListener('click', function () { self.stepInfo(1); });
    doc.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && self.infoKey) self.closeInfo(); });
    root.addEventListener('resize', function () { if (self.infoKey) self.placeInfo(); });
    this.emptyLog();
  };

  UI.prototype.scrollSpy = function () {
    if (!('IntersectionObserver' in root)) return;
    var order = ['dashboard', 'visualisasi', 'monitoring', 'komponen', 'belajar', 'kontrol'], on = {};
    var links = {};
    qsa('.nav a').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { on[en.target.id] = en.isIntersecting; });
      var pick = null;
      for (var i = 0; i < order.length; i++) if (on[order[i]]) { pick = order[i]; break; }
      if (!pick) return;
      for (var k in links) links[k].classList.toggle('on', k === pick);
    }, { rootMargin: '-40% 0px -55% 0px' });
    order.forEach(function (id) { var el = $(id); if (el) io.observe(el); });
    this.spy = io;
  };

  /* ---------------- Panel info komponen ---------------- */
  UI.prototype.openInfo = function (key, trigger, scroll) {
    var e = this.e, c = RS.COMPS.filter(function (k) { return k.key === key; })[0], card = $('comp-' + key);
    if (!c || !card) return;
    e.ipNum.textContent = c.num;
    e.ipTitle.textContent = card.querySelector('h3').textContent;
    e.ipEn.textContent = card.querySelector('.en').textContent;
    e.ipFn.textContent = card.querySelector('.fn').textContent;
    e.ipPr.textContent = card.querySelector('.pr').textContent;
    e.infoPanel.classList.toggle('ip-left', c.panel === 'left');
    e.infoPanel.classList.toggle('ip-right', c.panel !== 'left');
    e.infoPanel.hidden = false;
    this.infoKey = key;
    this.infoTrigger = trigger || null;
    this.placeInfo();
    this.app.schematic.setActive(key);
    qsa('.chip', e.compChips).forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-comp') === key); });
    this.updateInfo(this.app.model.read());
    var reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (scroll) $('visualisasi').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    e.ipTitle.setAttribute('tabindex', '-1');
    e.ipTitle.focus({ preventScroll: true });
  };

  UI.prototype.placeInfo = function () {
    var e = this.e, wide = !(root.matchMedia && root.matchMedia('(max-width: 720px)').matches);
    if (wide) {
      e.infoPanel.style.top = (e.mimicBox.offsetTop + 10) + 'px';
      e.infoPanel.style.maxHeight = Math.max(320, e.mimicBox.offsetHeight - 20) + 'px';
    } else { e.infoPanel.style.top = ''; e.infoPanel.style.maxHeight = ''; }
  };

  UI.prototype.closeInfo = function () {
    var e = this.e;
    e.infoPanel.hidden = true;
    this.infoKey = null;
    this.app.schematic.setActive(null);
    qsa('.chip', e.compChips).forEach(function (b) { b.classList.remove('on'); });
    if (this.infoTrigger && this.infoTrigger.focus) this.infoTrigger.focus({ preventScroll: true });
    this.infoTrigger = null;
  };

  UI.prototype.stepInfo = function (d) {
    var list = RS.COMPS, i = 0, self = this;
    list.forEach(function (c, k) { if (c.key === self.infoKey) i = k; });
    var trig = this.infoTrigger;
    this.openInfo(list[(i + d + list.length) % list.length].key, trig, false);
  };

  function rodState(o) {
    if (o.tripped && o.rod < 99.9) return 'jatuh (SCRAM)';
    if (o.tripped) return 'terkunci (trip)';
    return { idle: 'diam', in: 'bergerak masuk', out: 'bergerak keluar', blocked: 'tertahan rod block' }[o.rodDir];
  }
  function pumpState(o) {
    if (o.flowTarget < 0.5 && o.flow < 1) return 'pompa mati · sirkulasi alami';
    if (o.flow > o.flowTarget + 0.5) return 'aliran turun (coastdown)';
    if (o.flow < o.flowTarget - 0.5) return 'pompa mempercepat';
    return 'pompa berjalan';
  }
  function relText(n) {
    if (n >= 0.01) return F.n1(n * 100) + '% dari nominal';
    if (n >= 0.0001) return F.n3(n * 100) + '% dari nominal';
    return F.sci(n, 1) + ' × nominal';
  }

  UI.prototype.liveRows = function (key, o) {
    var Tsat = PH.PARAMS.T_sat;
    switch (key) {
      case 'core': return [['Daya termal', F.n1(o.powerTh) + '% · ' + F.n0(o.powerMW) + ' MWt'], ['Daya fisi', F.n1(o.powerFis) + '%'], ['k efektif', F.n5(o.keff)], ['Reaktivitas', F.signed(o.rho, 0) + ' pcm (' + F.signed(o.rhoDollar, 2) + ' $)'], ['Periode reaktor', F.period(o.period)]];
      case 'fuel': return [['Suhu rata-rata', F.n0(o.Tf) + ' °C'], ['Reaktivitas Doppler', F.signed(o.parts.doppler, 0) + ' pcm'], ['Laju fisi', F.n1(o.powerFis) + '% nominal'], ['Panas peluruhan', F.n2(o.decayHeat) + '% nominal']];
      case 'rods': return [['Posisi aktual', F.n1(o.rod) + '% masuk'], ['Target', F.n0(o.rodTarget) + '%'], ['Reaktivitas batang', F.signed(o.parts.rod, 0) + ' pcm'], ['Nilai diferensial', F.n0(o.rodDiff) + ' pcm per 1%'], ['Status', rodState(o)]];
      case 'moderator': return [['Suhu rata-rata air', F.n1(o.Tc) + ' °C'], ['Reaktivitas moderator', F.signed(o.parts.moderator, 0) + ' pcm'], ['Koefisien suhu', F.signed(PH.PARAMS.alpha_M, 0) + ' pcm/K'], ['Aliran efektif', F.n0(o.flowEff) + '%']];
      case 'coolant': return [['Aliran efektif', F.n1(o.flowEff) + '%' + (o.natCirc ? ' (alami)' : '')], ['Suhu masuk', F.n1(o.Tin) + ' °C'], ['Suhu keluar', F.n1(o.Tout) + ' °C'], ['Kenaikan suhu ΔT', F.n1(o.Tout - o.Tin) + ' K'], ['Margin ke titik didih', F.n1(Tsat - o.Tout) + ' K'], ['Rasio daya/aliran', F.n2(o.n / Math.max(o.flowEff / 100, 1e-3))]];
      case 'sg': return [['Panas dipindahkan', F.n0(o.qout) + ' MW'], ['Laju uap', F.n0(o.steam) + ' kg/s'], ['Uap menuju', o.bypass ? 'bypass ke kondensor' : (o.turbineOnline ? 'turbin' : (o.qout > 30 ? 'turbin (belum sinkron)' : 'tidak ada uap berarti'))]];
      case 'turbine': return [['Putaran', F.n0(o.rpm) + ' rpm'], ['Status', o.tripped ? 'trip, katup uap tertutup' : (o.turbineOnline ? 'sinkron ke jaringan' : (o.rpm > 50 ? 'berputar, belum sinkron' : 'berhenti'))], ['Uap masuk', (o.turbineOnline ? F.n0(o.steam) : '0') + ' kg/s']];
      case 'generator': return [['Daya listrik', F.n0(o.Pe) + ' MWe'], ['Efisiensi saat ini', o.qout > 30 && o.Pe > 1 ? F.n1(o.Pe / o.qout * 100) + '%' : '—'], ['Jaringan', o.turbineOnline ? 'tersambung, 50 Hz' : 'terlepas']];
      case 'pump': return [['Aliran pompa', F.n1(o.flow) + '%'], ['Setpoint', F.n0(o.flowTarget) + '%'], ['Aliran efektif', F.n1(o.flowEff) + '%' + (o.natCirc ? ' (sirkulasi alami)' : '')], ['Status', pumpState(o)]];
      case 'pressurizer': return [['Tekanan sistem', '15,5 MPa (tetap)'], ['Suhu jenuh', F.n1(Tsat) + ' °C'], ['Margin subdingin', F.n1(Tsat - o.Tout) + ' K']];
      case 'condenser': return [['Panas dibuang', F.n0(Math.max(0, o.qout - o.Pe)) + ' MW'], ['Bypass uap', o.bypass ? 'aktif' : 'tidak aktif'], ['Air umpan ke SG', F.n0(o.steam) + ' kg/s']];
    }
    return [];
  };

  UI.prototype.updateInfo = function (o) {
    if (!this.infoKey) return;
    this.e.ipLive.innerHTML = this.liveRows(this.infoKey, o).map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('');
  };

  /* ---------------- Render berkala ---------------- */
  function setPill(el, st) {
    if (el.getAttribute('data-state') !== st) {
      el.setAttribute('data-state', st);
      el.querySelector('span').textContent = STATE[st][0];
    }
  }

  UI.prototype.render = function (o, running) {
    var e = this.e, st = o.tripped ? 'trip' : o.crit;
    var slow = !isFinite(o.period) || Math.abs(o.period) > 300;
    this.n++;
    setPill(e.topStatus, st); setPill(e.kState, st);
    e.kStateText.textContent = (st === 'super' && slow) ? 'k sedikit di atas 1: daya naik sangat lambat sementara umpan balik suhu menyeimbangkan.'
      : (st === 'sub' && slow && o.n > 1e-3) ? 'k sedikit di bawah 1: daya turun sangat lambat.' : STATE[st][1];
    e.kK.textContent = 'k = ' + F.n5(o.keff);
    e.kRho.textContent = 'ρ = ' + F.signed(o.rho, 0) + ' pcm';
    e.topPower.textContent = 'P ' + F.n1(o.powerTh) + '%';
    e.topTime.textContent = F.time(o.t);
    e.simTime.textContent = F.time(o.t);
    e.kPower.textContent = F.n1(o.powerTh);
    e.kPowerMW.textContent = F.n0(o.powerMW) + ' MWt' + (o.decayHeat > 0.3 && o.powerFis < 20 ? ' · peluruhan ' + F.n1(o.decayHeat) + '%' : '');
    e.kTf.textContent = F.n0(o.Tf);
    e.kTout.textContent = 'pendingin keluar ' + F.n1(o.Tout) + ' °C';
    e.kNeu.textContent = F.sciC(o.nAbs, 2);
    e.kNeuRel.textContent = relText(o.n);
    e.kFlow.textContent = F.n0(o.flowEff);
    e.kFlowSet.textContent = o.natCirc ? 'sirkulasi alami · setpoint ' + F.n0(o.flowTarget) + '%' : 'setpoint ' + F.n0(o.flowTarget) + '%';
    e.kPe.textContent = F.n0(o.Pe);
    e.kRpm.textContent = 'turbin ' + F.n0(o.rpm) + ' rpm' + (o.turbineOnline ? ' · sinkron' : (o.tripped ? ' · trip' : ''));
    e.kPeriod.textContent = F.period(o.period);
    e.kPeriodTxt.textContent = !isFinite(o.period) || Math.abs(o.period) > 9999 ? (st === 'crit' ? 'daya tetap' : 'daya hampir tetap') : (o.period > 0 ? 'daya naik ×2,7 tiap ' + F.n0(o.period) + ' s' : 'daya turun');
    this.renderControls(o);
    this.renderCrit(o);
    this.renderRho(o);
    if (this.n % 3 === 0) this.updateInfo(o);
    if (this.n % 5 === 0) this.renderTable(o);
    // Overlay pada animasi inti
    var ov = e.coreOverlay, msg = '';
    if (!running) msg = 'Simulasi dijeda. Tekan Start Simulation untuk melanjutkan.';
    else if (o.tripped) msg = 'SCRAM: batang kendali masuk penuh, reaksi berantai padam.';
    if (ov.textContent !== msg) ov.textContent = msg;
    ov.hidden = !msg;
    ov.classList.toggle('trip', !!(running && o.tripped));
  };

  UI.prototype.renderControls = function (o) {
    var e = this.e;
    // A. Batang kendali
    e.rodSlider.disabled = o.tripped;
    var tv = Math.round(o.rodTarget);
    if (!e.rodSlider.matches(':active') && Math.abs(+e.rodSlider.value - tv) >= 1) { e.rodSlider.value = tv; this.paint(e.rodSlider); }
    e.rodOut.textContent = e.rodSlider.value + '%';
    e.rodActual.textContent = 'Aktual ' + F.n1(o.rod) + '%';
    var dirKey = o.tripped ? (o.rod < 99.9 ? 'in' : 'blocked') : o.rodDir;
    e.rodDir.setAttribute('data-dir', dirKey);
    e.rodDir.textContent = rodState(o);
    var a = clamp(o.rod / 100, 0, 1);
    e.rodMarker.style.left = 'calc(' + (a * 100).toFixed(2) + '% + ' + (12 - 24 * a).toFixed(2) + 'px)';
    e.rodWorth.textContent = 'Nilai batang ' + F.signed(o.parts.rod, 0) + ' pcm';
    e.rodDiff.textContent = 'diferensial ' + F.n0(o.rodDiff) + ' pcm per 1%';
    this.rcA.setAttribute('cx', this.rc.X(o.rod)); this.rcA.setAttribute('cy', this.rc.Y(-this.rc.W * PH.rodIntegral(o.rod / 100)));
    this.rcT.setAttribute('cx', this.rc.X(o.rodTarget)); this.rcT.setAttribute('cy', this.rc.Y(-this.rc.W * PH.rodIntegral(o.rodTarget / 100)));
    // B. Aliran pendingin
    var fv = Math.round(o.flowTarget);
    if (!e.flowSlider.matches(':active') && Math.abs(+e.flowSlider.value - fv) >= 1) { e.flowSlider.value = fv; this.paint(e.flowSlider); }
    e.flowOut.textContent = e.flowSlider.value + '%';
    e.flowActual.textContent = 'Aktual ' + F.n1(o.flow) + '%' + (o.natCirc ? ' + alami' : '');
    var ps = pumpState(o);
    e.pumpState.textContent = ps;
    e.pumpState.setAttribute('data-dir', ps === 'pompa berjalan' ? 'idle' : (o.flowTarget < 0.5 ? 'warn' : 'down'));
    var fa = clamp(o.flow / 100, 0, 1);
    e.flowMarker.style.left = 'calc(' + (fa * 100).toFixed(2) + '% + ' + (12 - 24 * fa).toFixed(2) + 'px)';
    // C, D, E. Instrumen
    this.gP.set(o.powerTh, o.powerFis >= 110 || o.powerTh >= 110 ? '#dc3c3d' : (o.powerTh > 100.5 ? '#fbb315' : '#22d3ee'));
    e.gPowerSub.textContent = F.n0(o.powerMW) + ' MWt';
    this.gT.set(o.Tf, RS.fuelColor(o.Tf));
    e.toutVal.textContent = F.n1(o.Tout) + ' °C';
    var tf = e.toutBar.firstElementChild;
    tf.style.width = (clamp((o.Tout - 280) / 70, 0, 1) * 100).toFixed(1) + '%';
    tf.style.background = o.Tout >= 340 ? '#dc3c3d' : (o.Tout >= 330 ? '#fbb315' : '');
    e.nBar.firstElementChild.style.width = (clamp(log10(Math.max(o.nAbs, 1)) / 9, 0, 1) * 100).toFixed(1) + '%';
    e.nVal.textContent = F.sci(o.nAbs, 2) + ' n/cm³';
    e.nRel.textContent = relText(o.n) + ' · periode ' + F.period(o.period);
    // Proteksi
    e.scramBtn.disabled = o.tripped;
    e.scramBtn.querySelector('b').textContent = o.tripped ? 'TRIP AKTIF' : 'SCRAM';
    e.scramBtn.querySelector('span').textContent = o.tripped ? (o.tripReason === 'manual' ? 'SCRAM manual' : 'Penyebab: ' + o.tripReason) : 'Matikan reaktor darurat';
    e.resetTripBtn.disabled = !o.tripped;
    e.ctlMode.textContent = o.tripped ? 'Trip: batang terkunci' : (o.rodBlock ? 'Rod block aktif' : 'Operasi manual');
    var al = o.alarms || {};
    qsa('.annun li').forEach(function (li) {
      var k = li.getAttribute('data-ann'), on = k === 'turbine' ? !o.turbineOnline : !!al[k];
      var val = on ? (k === 'trip' ? 'trip' : 'warn') : '';
      if ((li.getAttribute('data-on') || '') !== val) { if (val) li.setAttribute('data-on', val); else li.removeAttribute('data-on'); }
    });
    if (!o.tripped && this.e.tripMsg.textContent) this.tripMessage('');
  };

  UI.prototype.tripMessage = function (msg) { this.e.tripMsg.textContent = msg || ''; };

  UI.prototype.renderCrit = function (o) {
    var e = this.e;
    qsa('.crit-list li').forEach(function (li) { li.classList.toggle('on', !o.tripped ? li.getAttribute('data-crit') === o.crit : li.getAttribute('data-crit') === 'sub'); });
    e.critNow.textContent = 'k = ' + F.n5(o.keff) + ' · ρ = ' + F.signed(o.rho, 0) + ' pcm';
    var t = '';
    if (o.tripped) t = 'Reaktor trip: sangat subkritis. Daya termal ' + F.n1(o.powerTh) + '% berasal dari panas peluruhan.';
    else if (o.crit === 'super' && (!isFinite(o.period) || o.period > 300)) t = 'Superkritis sangat ringan (ρ = ' + F.signed(o.rho, 0) + ' pcm): daya hampir tetap karena prekursor neutron tertunda masih menyesuaikan. Umpan balik suhu perlahan membawa reaktor kembali kritis.';
    else if (o.crit === 'super') t = o.rodBlock ? 'Daya naik cepat (periode ' + F.period(o.period) + '); rod block menahan penarikan batang.' : 'Daya naik dengan periode ' + F.period(o.period) + '. Umpan balik suhu akan mengembalikan reaktor ke kritis.';
    else if (o.crit === 'sub' && o.n < 1e-3) t = 'Populasi neutron hanya dipertahankan sumber neutron start-up (subkritis dengan sumber).';
    else if (o.crit === 'sub') t = 'Daya turun dengan periode ' + F.period(o.period) + '.';
    else t = 'Daya stabil pada ' + F.n1(o.powerTh) + '%.';
    if (e.critAlso.textContent !== t) e.critAlso.textContent = t;
  };

  UI.prototype.renderRho = function (o) {
    var p = o.parts, self = this, vals = { excess: p.excess, rod: p.rod, doppler: p.doppler, moderator: p.moderator, total: p.total };
    Object.keys(vals).forEach(function (k) {
      var v = vals[k], r = self.rho[k], fr = clamp(v / 3500, -1, 1);
      r.fill.className = 'rho-fill ' + (v >= 0 ? 'pos' : 'neg');
      r.fill.style.left = (v >= 0 ? 50 : 50 + fr * 50).toFixed(2) + '%';
      r.fill.style.width = (Math.abs(fr) * 50).toFixed(2) + '%';
      r.vv.textContent = F.signed(v, 0) + ' pcm';
    });
    this.e.rhoTotal.textContent = 'ρ = ' + F.signed(p.total, 0) + ' pcm · ' + F.signed(o.rhoDollar, 2) + ' $';
  };

  UI.prototype.renderTable = function (o) {
    var st = this.app.charts.stats(o.t), self = this;
    st.forEach(function (r) {
      var cells = self.tblRows[r.s.k];
      if (!cells) return;
      var f = r.s.sci ? function (v) { return F.sci(v, 2); } : (r.s.k === 'rho' ? function (v) { return F.signed(v, 0); } : (r.s.d ? F.n1 : F.n0));
      cells[0].textContent = isFinite(r.last) ? f(r.last) : '--';
      cells[1].textContent = isFinite(r.min) ? f(r.min) : '--';
      cells[2].textContent = isFinite(r.max) ? f(r.max) : '--';
    });
  };

  /* ---------------- Log kejadian ---------------- */
  UI.prototype.emptyLog = function () {
    if (!this.e.eventLog.children.length) this.e.eventLog.innerHTML = '<li class="empty">Belum ada kejadian.</li>';
  };

  UI.prototype.log = function (t, kind, text) {
    var list = this.e.eventLog, empty = list.querySelector('.empty');
    if (empty) empty.remove();
    var li = doc.createElement('li');
    li.innerHTML = '<time></time><span class="k k-' + kind + '" title="' + (KIND_LABEL[kind] || kind) + '"></span><span></span>';
    li.children[0].textContent = F.time(t);
    li.children[2].textContent = text;
    list.insertBefore(li, list.firstChild);
    while (list.children.length > 80) list.removeChild(list.lastChild);
  };

  UI.prototype.copyData = function () {
    var e = this.e, d = this.app.charts.tsv();
    var say = function (m) { e.copyStatus.textContent = m; };
    if (!d.rows) { say('Belum ada data. Jalankan simulasi terlebih dahulu.'); return; }
    var done = function () { e.csvFallback.hidden = true; say('Tersalin ' + d.rows + ' baris data (dipisah tab, desimal koma). Tempel langsung ke Excel atau Google Sheets.'); };
    var fail = function () {
      e.csvFallback.hidden = false; e.csvFallback.value = d.text;
      e.csvFallback.focus(); e.csvFallback.select();
      say('Browser menolak akses clipboard. Data sudah dipilih di kotak di bawah; tekan Ctrl+C (atau Cmd+C) untuk menyalin.');
    };
    try {
      if (root.navigator.clipboard && root.navigator.clipboard.writeText) root.navigator.clipboard.writeText(d.text).then(done, fail);
      else fail();
    } catch (err) { fail(); }
  };

  UI.prototype.syncFromModel = function (o) {
    var e = this.e;
    e.rodSlider.value = Math.round(o.rodTarget); this.paint(e.rodSlider);
    e.flowSlider.value = Math.round(o.flowTarget); this.paint(e.flowSlider);
    this.tripMessage('');
    this.render(o, this.app.running);
    this.renderTable(o);
  };

  UI.prototype.setRunning = function (running) {
    qsa('.js-start').forEach(function (b) { b.disabled = running; });
    qsa('.js-pause').forEach(function (b) { b.disabled = !running; });
  };

  RS.UI = UI;
})(typeof self !== 'undefined' ? self : this);
