/*!
 * ReaktorSim — format.js
 * Format angka bergaya Indonesia (desimal koma, ribuan titik) untuk seluruh antarmuka.
 */
(function (root) {
  'use strict';
  var RS = root.RS = root.RS || {};
  var cache = {};
  function nf(d) {
    if (!cache[d]) cache[d] = new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
    return cache[d];
  }
  var SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  function sup(e) { return String(e).split('').map(function (c) { return SUP[c] || c; }).join(''); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function num(v, d) { return isFinite(v) ? nf(d).format(Math.abs(v) < Math.pow(10, -d) / 2 ? 0 : v).replace('-', '−') : '--'; }

  RS.fmt = {
    n0: function (v) { return num(v, 0); },
    n1: function (v) { return num(v, 1); },
    n2: function (v) { return num(v, 2); },
    n3: function (v) { return num(v, 3); },
    n5: function (v) { return num(v, 5); },
    // Angka bertanda: +12, −340, ±0
    signed: function (v, d) {
      d = d || 0;
      var r = Math.round(v * Math.pow(10, d)) / Math.pow(10, d);
      if (r === 0) return '±0';
      return (r > 0 ? '+' : '−') + nf(d).format(Math.abs(r));
    },
    sup: sup,
    // Notasi ilmiah: 7,03 × 10⁷
    sci: function (v, d) {
      if (!(v > 0) || !isFinite(v)) return '0';
      d = d == null ? 2 : d;
      var e = Math.floor(Math.log(v) / Math.LN10), m = v / Math.pow(10, e);
      if (m >= 9.995) { m /= 10; e += 1; }
      return nf(d).format(m) + ' × 10' + sup(e);
    },
    sciC: function (v, d) { return RS.fmt.sci(v, d).replace(' \u00D7 ', '\u00D7'); },
    pow10: function (v) { return '10' + sup(Math.round(Math.log(v) / Math.LN10)); },
    time: function (t) {
      t = Math.max(0, Math.floor(t));
      var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
      return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(s);
    },
    period: function (T) {
      if (!isFinite(T) || Math.abs(T) > 9999) return '∞';
      return (T > 0 ? '+' : '−') + nf(Math.abs(T) < 100 ? 1 : 0).format(Math.abs(T)) + ' s';
    }
  };
})(typeof self !== 'undefined' ? self : this);
