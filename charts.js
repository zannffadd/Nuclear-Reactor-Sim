/*!
 * ReaktorSim — charts.js
 * Riwayat data simulasi + empat grafik real-time (Chart.js 4).
 * Garis tipis, satu sumbu-y per grafik, label nilai terakhir di ujung kanan, garis ambang trip.
 */
(function (root) {
  'use strict';
  var RS = root.RS = root.RS || {};
  var F = RS.fmt;
  var C = {
    ink: '#e3edf9', ink2: '#a6b6cd', ink3: '#7d8fa9', grid: '#15233a', axis: '#2a3b57',
    s1: '#14aed0', s2: '#e76624', s3: '#9887ef', ref: '#8ea0ba', trip: '#f06061'
  };
  var SANS = "'IBM Plex Sans', system-ui, sans-serif", MONO = "'IBM Plex Mono', ui-monospace, monospace";

  /* ---------------- Riwayat data ---------------- */
  var SERIES = [
    { k: 'pth', label: 'Daya termal', unit: '%', get: function (o) { return o.powerTh; }, d: 1 },
    { k: 'pfis', label: 'Daya fisi', unit: '%', get: function (o) { return o.powerFis; }, d: 1 },
    { k: 'tf', label: 'Suhu bahan bakar', unit: '°C', get: function (o) { return o.Tf; }, d: 0 },
    { k: 'tout', label: 'Suhu keluar pendingin', unit: '°C', get: function (o) { return o.Tout; }, d: 1 },
    { k: 'nabs', label: 'Populasi neutron', unit: 'n/cm³', get: function (o) { return Math.max(o.nAbs, 1e-3); }, sci: true },
    { k: 'flow', label: 'Aliran pendingin', unit: '%', get: function (o) { return o.flowEff; }, d: 1 },
    { k: 'flowSet', label: 'Setpoint aliran', unit: '%', get: function (o) { return o.flowTarget; }, d: 0 },
    { k: 'rho', label: 'Reaktivitas', unit: 'pcm', get: function (o) { return o.rho; }, d: 0 },
    { k: 'rod', label: 'Posisi batang', unit: '%', get: function (o) { return o.rod; }, d: 1 }
  ];

  function History(maxAge) {
    this.maxAge = maxAge; this.d = {}; this.lastT = -1;
    for (var i = 0; i < SERIES.length; i++) this.d[SERIES[i].k] = [];
  }
  History.prototype.push = function (o) {
    if (this.lastT >= 0 && o.t - this.lastT < 0.25 - 1e-9) return false;
    this.lastT = o.t;
    for (var i = 0; i < SERIES.length; i++) {
      var s = SERIES[i], a = this.d[s.k];
      a.push({ x: o.t, y: s.get(o) });
      while (a.length && a[0].x < o.t - this.maxAge) a.shift();
    }
    return true;
  };
  History.prototype.clear = function () {
    for (var k in this.d) this.d[k].length = 0;
    this.lastT = -1;
  };

  /* ---------------- Plugin kecil ---------------- */
  var crosshair = {
    id: 'rsCross',
    afterDraw: function (chart) {
      var tt = chart.tooltip;
      if (!tt || !tt.getActiveElements || !tt.getActiveElements().length) return;
      var a = chart.chartArea, g = chart.ctx, x = tt.caretX;
      g.save(); g.strokeStyle = 'rgba(166,182,205,.5)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, a.top); g.lineTo(x, a.bottom); g.stroke(); g.restore();
    }
  };
  var overlay = {
    id: 'rsOverlay',
    beforeDatasetsDraw: function (chart, args, opts) {
      var y = chart.scales.y, a = chart.chartArea, g = chart.ctx;
      (opts.lines || []).forEach(function (L) {
        if (L.y < y.min || L.y > y.max) return;
        var py = Math.round(y.getPixelForValue(L.y)) + 0.5;
        g.save();
        g.strokeStyle = L.color; g.lineWidth = 1.2; g.setLineDash([5, 4]);
        g.beginPath(); g.moveTo(a.left, py); g.lineTo(a.right, py); g.stroke();
        g.setLineDash([]);
        g.font = '12px ' + SANS; g.fillStyle = C.ink2; g.textBaseline = 'bottom';
        g.fillText(L.label, a.left + 6, py - 3);
        g.restore();
      });
    },
    afterDatasetsDraw: function (chart, args, opts) {
      if (!opts.format) return;
      var a = chart.chartArea, g = chart.ctx, xs = chart.scales.x, ys = chart.scales.y, labels = [];
      chart.data.datasets.forEach(function (ds, i) {
        if (!chart.isDatasetVisible(i) || !ds.data.length) return;
        var last = ds.data[ds.data.length - 1];
        if (last.x < xs.min) return;
        var py = ys.getPixelForValue(last.y);
        if (!isFinite(py)) return;
        labels.push({ y: Math.min(Math.max(py, a.top + 6), a.bottom - 6), text: opts.format(last.y, i), color: ds.borderColor });
      });
      labels.sort(function (p, q) { return p.y - q.y; });
      for (var i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 15) labels[i].y = labels[i - 1].y + 15;
      g.save(); g.font = '500 12px ' + MONO; g.textBaseline = 'middle';
      labels.forEach(function (L) {
        g.fillStyle = L.color; g.beginPath(); g.arc(a.right + 8, L.y, 3.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = C.ink; g.fillText(L.text, a.right + 15, L.y);
      });
      g.restore();
    }
  };

  function baseOptions(o) {
    return {
      animation: false, responsive: true, maintainAspectRatio: false, parsing: false, normalized: true,
      locale: 'id-ID', events: ['mousemove', 'mouseout', 'touchstart', 'touchmove', 'click'],
      interaction: { mode: 'index', intersect: false, axis: 'x' },
      layout: { padding: { right: o.padRight || 70, top: 4 } },
      elements: { line: { borderWidth: 2, tension: 0 }, point: { radius: 0, hoverRadius: 4, hitRadius: 12 } },
      plugins: {
        legend: o.legend ? {
          display: true, position: 'top', align: 'start',
          labels: { color: C.ink2, boxWidth: 18, boxHeight: 2, padding: 12, font: { family: SANS, size: 12.5 } }
        } : { display: false },
        tooltip: {
          backgroundColor: '#0e1a2b', borderColor: '#2a3d5e', borderWidth: 1, padding: 10,
          titleColor: C.ink, bodyColor: C.ink2, titleFont: { family: MONO, size: 12 }, bodyFont: { family: MONO, size: 12 },
          boxWidth: 10, boxHeight: 10, usePointStyle: false,
          callbacks: {
            title: function (items) { return items.length ? 't = ' + F.time(items[0].parsed.x) : ''; },
            label: function (c) { return ' ' + c.dataset.label + ': ' + o.fmt(c.parsed.y); }
          }
        },
        decimation: { enabled: true, algorithm: 'min-max' },
        rsOverlay: { lines: o.lines || [], format: o.short || o.fmt }
      },
      scales: {
        x: {
          type: 'linear', min: 0, max: 180,
          ticks: { color: C.ink3, stepSize: 30, maxTicksLimit: 8, includeBounds: false, maxRotation: 0, autoSkipPadding: 14, font: { family: MONO, size: 11.5 }, callback: function (v) { return F.time(v); } },
          grid: { color: C.grid }, border: { color: C.axis }
        },
        y: Object.assign({
          ticks: { color: C.ink3, font: { family: MONO, size: 11.5 }, maxTicksLimit: 6 },
          grid: { color: C.grid }, border: { color: C.axis },
          title: { display: !!o.yTitle, text: o.yTitle || '', color: C.ink3, font: { family: SANS, size: 12 } }
        }, o.y || {})
      }
    };
  }

  function line(label, data, color, extra) {
    return Object.assign({ label: label, data: data, borderColor: color, backgroundColor: color, fill: false, pointRadius: 0, borderWidth: 2, indexAxis: 'x' }, extra || {});
  }

  /* ---------------- Grafik monitoring ---------------- */
  function MonitorCharts(els) {
    this.hist = new History(620);
    this.win = 180;
    this.charts = [];
    if (typeof Chart === 'undefined') { this.disabled = true; return; }
    var h = this.hist.d;
    var pct1 = function (v) { return F.n1(v) + '%'; };
    var deg = function (v) { return F.n1(v) + ' °C'; };
    var mk = function (canvas, datasets, o) {
      var cfg = { type: 'line', data: { datasets: datasets }, options: baseOptions(o), plugins: [crosshair, overlay] };
      var c = new Chart(canvas.getContext('2d'), cfg);
      return c;
    };
    this.cPower = mk(els.power, [line('Daya termal', h.pth, C.s1), line('Daya fisi', h.pfis, C.s3)], {
      legend: true, fmt: pct1, yTitle: '% daya nominal',
      y: { min: 0, suggestedMax: 110, ticks: { color: C.ink3, font: { family: MONO, size: 11.5 }, callback: function (v) { return F.n0(v); } } },
      lines: [{ y: 110, label: 'Trip fluks 110%', color: C.trip }]
    });
    this.cTemp = mk(els.temp, [line('Bahan bakar (rata-rata)', h.tf, C.s2), line('Pendingin keluar', h.tout, C.s1)], {
      legend: true, fmt: deg, short: function (v) { return F.n0(v) + '°C'; }, padRight: 66, yTitle: '°C',
      y: { suggestedMin: 280, suggestedMax: 850, ticks: { color: C.ink3, font: { family: MONO, size: 11.5 }, callback: function (v) { return F.n0(v); } } },
      lines: [{ y: 340, label: 'Trip pendingin 340 °C', color: C.trip }]
    });
    this.cNeu = mk(els.neu, [line('Populasi neutron', h.nabs, C.s1)], {
      legend: false, fmt: function (v) { return F.sci(v, 2); }, short: function (v) { return F.sciC(v, 1); }, padRight: 76, yTitle: 'n/cm³ (log)',
      y: {
        type: 'logarithmic', min: 1, suggestedMax: 2e8,
        ticks: {
          color: C.ink3, font: { family: MONO, size: 11.5 }, autoSkip: false,
          callback: function (v) { var e = Math.log(v) / Math.LN10; return Math.abs(e - Math.round(e)) < 1e-6 && Math.round(e) % 2 === 0 ? F.pow10(v) : ''; }
        },
        afterBuildTicks: function (axis) {
          var t = [], lo = Math.floor(Math.log(axis.min) / Math.LN10), hi = Math.ceil(Math.log(axis.max) / Math.LN10);
          for (var e = lo; e <= hi; e++) { var v = Math.pow(10, e); if (v >= axis.min * 0.999 && v <= axis.max * 1.001) t.push({ value: v }); }
          axis.ticks = t;
        }
      }
    });
    this.cFlow = mk(els.flow, [line('Aliran aktual', h.flow, C.s1), line('Setpoint', h.flowSet, C.ref, { borderDash: [6, 4], borderWidth: 1.5 })], {
      legend: true, fmt: function (v) { return F.n0(v) + '%'; }, yTitle: '% aliran nominal',
      y: { min: 0, max: 105, ticks: { color: C.ink3, font: { family: MONO, size: 11.5 }, stepSize: 25, callback: function (v) { return F.n0(v); } } }
    });
    this.charts = [this.cPower, this.cTemp, this.cNeu, this.cFlow];
  }

  MonitorCharts.prototype.sample = function (o) { return this.hist.push(o); };

  MonitorCharts.prototype.render = function (tNow) {
    if (this.disabled) return;
    var min = Math.max(0, tNow - this.win), max = Math.max(this.win, tNow);
    for (var i = 0; i < this.charts.length; i++) {
      var c = this.charts[i];
      c.options.scales.x.min = min; c.options.scales.x.max = max;
      c.update('none');
    }
  };

  MonitorCharts.prototype.setWindow = function (sec) {
    this.win = sec;
    var step = sec <= 60 ? 10 : (sec <= 180 ? 30 : 120);
    for (var i = 0; i < this.charts.length; i++) this.charts[i].options.scales.x.ticks.stepSize = step;
  };
  MonitorCharts.prototype.clear = function () { this.hist.clear(); };

  // Ringkasan untuk tabel: nilai terakhir, min, maks dalam jendela waktu
  MonitorCharts.prototype.stats = function (tNow) {
    var out = [], t0 = tNow - this.win;
    for (var i = 0; i < SERIES.length; i++) {
      var s = SERIES[i], a = this.hist.d[s.k], mn = Infinity, mx = -Infinity;
      for (var j = a.length - 1; j >= 0 && a[j].x >= t0; j--) { if (a[j].y < mn) mn = a[j].y; if (a[j].y > mx) mx = a[j].y; }
      out.push({ s: s, last: a.length ? a[a.length - 1].y : NaN, min: mn, max: mx });
    }
    return out;
  };

  // Data lengkap sebagai teks bertab (langsung terpecah ke kolom saat ditempel ke Excel / Google Sheets)
  MonitorCharts.prototype.tsv = function () {
    var d = this.hist.d, head = ['waktu (s)'];
    SERIES.forEach(function (s) { head.push(s.label + ' (' + s.unit + ')'); });
    var rows = [head.join('\t')], n = d.pth.length;
    for (var i = 0; i < n; i++) {
      var r = [F.n2(d.pth[i].x).replace(/\./g, '')];
      for (var k = 0; k < SERIES.length; k++) {
        var s = SERIES[k], v = d[s.k][i].y;
        r.push(s.sci ? v.toExponential(4).replace('.', ',') : (s.d >= 1 ? F.n2(v) : F.n1(v)).replace(/\./g, '').replace('−', '-'));
      }
      rows.push(r.join('\t'));
    }
    return { text: rows.join('\n'), rows: n };
  };

  RS.MonitorCharts = MonitorCharts;
  RS.SERIES = SERIES;
})(typeof self !== 'undefined' ? self : this);
