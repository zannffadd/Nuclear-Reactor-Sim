/*!
 * ReaktorSim — schematic.js
 * Skema mimik PWR (SVG) yang hidup: batang kendali bergerak, warna pipa mengikuti suhu,
 * aliran beranimasi, turbin berputar. Setiap komponen dapat diklik / difokuskan keyboard.
 */
(function (root) {
  'use strict';
  var RS = root.RS = root.RS || {};
  var NS = 'http://www.w3.org/2000/svg';

  // Daftar komponen: nomor, nama, dan sisi tempat panel info dibuka (agar komponen tetap terlihat)
  var COMPS = [
    { key: 'core', num: 1, name: 'Teras reaktor', panel: 'right' },
    { key: 'fuel', num: 2, name: 'Batang bahan bakar', panel: 'right' },
    { key: 'rods', num: 3, name: 'Batang kendali', panel: 'right' },
    { key: 'moderator', num: 4, name: 'Moderator', panel: 'right' },
    { key: 'coolant', num: 5, name: 'Pendingin', panel: 'right' },
    { key: 'sg', num: 6, name: 'Pembangkit uap', panel: 'right' },
    { key: 'turbine', num: 7, name: 'Turbin', panel: 'left' },
    { key: 'generator', num: 8, name: 'Generator', panel: 'left' },
    { key: 'pump', num: 9, name: 'Pompa pendingin', panel: 'right' },
    { key: 'pressurizer', num: 10, name: 'Pressurizer', panel: 'right' },
    { key: 'condenser', num: 11, name: 'Kondensor', panel: 'left' }
  ];
  RS.COMPS = COMPS;

  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  function lerpStops(stops, t) {
    t = clamp(t, 0, 1);
    for (var i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        var a = stops[i - 1], b = stops[i], u = (t - a[0]) / (b[0] - a[0]);
        var ca = hex(a[1]), cb = hex(b[1]);
        return 'rgb(' + Math.round(ca[0] + (cb[0] - ca[0]) * u) + ',' + Math.round(ca[1] + (cb[1] - ca[1]) * u) + ',' + Math.round(ca[2] + (cb[2] - ca[2]) * u) + ')';
      }
    }
    return stops[stops.length - 1][1];
  }
  var COOL_STOPS = [[0, '#3b82f6'], [0.5, '#eab308'], [1, '#ef4444']];
  var FUEL_STOPS = [[0, '#5b3a29'], [0.5, '#f59e0b'], [1, '#fff1c1']];
  function coolColor(T) { return lerpStops(COOL_STOPS, (T - 285) / 60); }
  function fuelColor(T) { return lerpStops(FUEL_STOPS, (T - 290) / 710); }
  RS.coolColor = coolColor;
  RS.fuelColor = fuelColor;

  var FUEL_X = [104, 117.4, 130.8, 144.2, 157.6, 171, 184.4, 197.8];
  var ROD_X = [127.6, 154.4, 181.2];
  var CORE_TOP = 258, CORE_H = 172;

  function badge(x, y, n) {
    return '<g class="badge" transform="translate(' + x + ' ' + y + ')"><circle r="13"/><text y="5">' + n + '</text></g>';
  }
  function comp(key, inner) {
    var c = COMPS.filter(function (k) { return k.key === key; })[0];
    return '<g class="comp" data-comp="' + key + '" tabindex="0" role="button" aria-label="' + c.num + '. ' + c.name + '"><title>' + c.num + '. ' + c.name + '</title>' + inner + '</g>';
  }

  function build() {
    var s = '';
    s += '<defs>' +
      '<clipPath id="cpVessel"><path d="M84 130 A71 27 0 0 1 226 130 V438 A71 47 0 0 1 84 438 Z"/></clipPath>' +
      '<clipPath id="cpPzr"><path d="M307 98 A18 18 0 0 1 343 98 V168 A18 18 0 0 1 307 168 Z"/></clipPath>' +
      '<radialGradient id="gCore" cx="50%" cy="55%" r="60%"><stop offset="0" stop-color="#ffb347" stop-opacity=".9"/><stop offset="1" stop-color="#ff7a18" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="gTubes" x1="0" x2="1"><stop id="gtHot" offset="0" stop-color="#f08b2a"/><stop id="gtCold" offset="1" stop-color="#3b82f6"/></linearGradient>' +
      '<linearGradient id="gSteel" x1="0" x2="1"><stop offset="0" stop-color="#5b6576"/><stop offset=".5" stop-color="#b4bfcd"/><stop offset="1" stop-color="#5b6576"/></linearGradient>' +
      '</defs>';

    // Gedung pengungkung & tanah
    s += '<path d="M24 588 V120 C24 40 120 14 300 14 C480 14 576 40 576 120 V588" fill="#08111e" stroke="#26395a" stroke-width="3"/>';
    s += '<path d="M8 592 H992" stroke="#1d2c45" stroke-width="2"/>';
    s += '<text class="sub" x="36" y="578">Gedung pengungkung</text>';

    // ---------- Sirkuit sekunder (digambar dulu, di belakang) ----------
    // Saluran uap utama: SG -> turbin
    s += '<path d="M520 110 H650 V185 H680" fill="none" stroke="#9fb3c8" stroke-width="10" stroke-linejoin="round" opacity=".55"/>';
    s += '<path id="fSteam" d="M520 110 H650 V185 H680" fill="none" stroke="#e8f1fb" stroke-width="3" stroke-dasharray="6 12" stroke-linejoin="round"/>';
    // Bypass uap ke kondensor
    s += '<path id="pBypass" d="M610 110 V330 H690" fill="none" stroke="#3a4d6b" stroke-width="6" stroke-linejoin="round"/>';
    s += '<path id="fBypass" d="M610 110 V330 H690" fill="none" stroke="#e8f1fb" stroke-width="2.5" stroke-dasharray="5 11" opacity="0"/>';
    s += '<text id="tBypass" class="sub" x="618" y="262" opacity="0">bypass uap</text>';
    // Air umpan: kondensor -> SG
    s += '<path d="M720 376 V432 H545 V222 H513" fill="none" stroke="#2c5d8f" stroke-width="8" stroke-linejoin="round"/>';
    s += '<path id="fFeed" d="M720 376 V432 H545 V222 H513" fill="none" stroke="#9cc9f5" stroke-width="2.5" stroke-dasharray="5 11" stroke-linejoin="round"/>';
    s += '<circle cx="630" cy="432" r="10" fill="#10223a" stroke="#6b84a6" stroke-width="2.5"/>';
    s += '<text class="sub" x="630" y="458" text-anchor="middle">pompa air umpan</text>';
    // Knalpot turbin -> kondensor
    s += '<path d="M790 232 V300" stroke="#6b7d96" stroke-width="12" fill="none"/>';

    // ---------- Turbin ----------
    s += comp('turbine',
      '<path class="hl" d="M680 158 L830 132 V238 L680 212 Z" fill="#13233b" stroke="#8193ad" stroke-width="3"/>' +
      '<g id="rotor" transform="rotate(0 755 185)"><line x1="755" y1="150" x2="755" y2="220" stroke="#b4c3d6" stroke-width="4"/><line x1="720" y1="185" x2="790" y2="185" stroke="#b4c3d6" stroke-width="4"/><line x1="730" y1="160" x2="780" y2="210" stroke="#7f93ad" stroke-width="3"/><line x1="780" y1="160" x2="730" y2="210" stroke="#7f93ad" stroke-width="3"/><circle cx="755" cy="185" r="8" fill="#22d3ee"/></g>' +
      '<text class="lbl" x="755" y="104" text-anchor="middle">Turbin</text>' +
      '<text id="tRpm" class="val" x="755" y="124" text-anchor="middle">1.500 rpm</text>' +
      badge(672, 238, 7));
    // Poros
    s += '<path d="M830 185 H862" stroke="#8193ad" stroke-width="6"/>';

    // ---------- Generator ----------
    s += comp('generator',
      '<rect class="hl" x="862" y="156" width="88" height="58" rx="10" fill="#13233b" stroke="#8193ad" stroke-width="3"/>' +
      '<path id="genWave" d="M874 185 q8 -14 16 0 t16 0 t16 0 t16 0 t16 0" fill="none" stroke="#22d3ee" stroke-width="3" opacity=".9"/>' +
      '<text class="lbl" x="906" y="140" text-anchor="middle">Generator</text>' +
      '<text id="tPe" class="val" x="906" y="238" text-anchor="middle">-- MWe</text>' +
      badge(862, 156, 8));
    // Saluran ke jaringan + menara
    s += '<path d="M950 185 H970" stroke="#8193ad" stroke-width="3"/>' +
      '<path id="gridLine" d="M970 185 V250" stroke="#22d3ee" stroke-width="2" stroke-dasharray="4 6"/>' +
      '<path d="M970 262 L958 300 M970 262 L982 300 M962 278 H978 M956 266 H984" stroke="#8193ad" stroke-width="2.5" fill="none"/>' +
      '<text class="sub" x="970" y="320" text-anchor="middle">jaringan</text>';

    // ---------- Kondensor ----------
    s += comp('condenser',
      '<rect class="hl" x="690" y="300" width="170" height="76" rx="10" fill="#0f1d31" stroke="#8193ad" stroke-width="3"/>' +
      '<g stroke="#2f6fb3" stroke-width="2.5"><path d="M702 322 H848"/><path d="M702 338 H848"/><path d="M702 354 H848"/></g>' +
      '<path d="M860 318 H905 M905 358 H860" stroke="#2c5d8f" stroke-width="7"/>' +
      '<path id="fCw" d="M905 358 H860 M860 318 H905" stroke="#9cc9f5" stroke-width="2" stroke-dasharray="4 8"/>' +
      '<text class="sub" x="930" y="300" text-anchor="middle">air laut</text>' +
      '<text class="lbl" x="775" y="402" text-anchor="middle">Kondensor</text>' +
      badge(690, 300, 11));

    // ---------- Pressurizer ----------
    s += comp('pressurizer',
      '<path d="M325 188 V205" stroke="#7b8aa3" stroke-width="6"/>' +
      '<g clip-path="url(#cpPzr)"><rect x="300" y="132" width="50" height="60" fill="#1d4f8a"/><rect x="300" y="80" width="50" height="52" fill="#0f2238"/></g>' +
      '<path class="hl" d="M305 98 A20 20 0 0 1 345 98 V168 A20 20 0 0 1 305 168 Z" fill="none" stroke="#8193ad" stroke-width="3"/>' +
      '<path d="M312 176 l4 -6 4 6 4 -6 4 6 4 -6 4 6 4 -6" fill="none" stroke="#f59e0b" stroke-width="2"/>' +
      '<path d="M318 86 h14 M325 86 v8" stroke="#9cc9f5" stroke-width="2"/>' +
      '<text class="lbl" x="325" y="52" text-anchor="middle">Pressurizer</text>' +
      '<text class="val" x="325" y="70" text-anchor="middle">15,5 MPa</text>' +
      badge(352, 96, 10));

    // ---------- Pendingin primer (kaki panas & dingin) ----------
    s += comp('coolant',
      '<path id="pHot" class="hl" d="M235 205 H405 V505 H452 V486" fill="none" stroke="#f08b2a" stroke-width="14" stroke-linejoin="round"/>' +
      '<path id="fHot" d="M235 205 H405 V505 H452 V486" fill="none" stroke="#fff7ed" stroke-width="3" stroke-dasharray="6 12" stroke-linejoin="round" opacity=".85"/>' +
      '<path id="pCold" class="hl" d="M488 486 V548 H268 V245 H235" fill="none" stroke="#3b82f6" stroke-width="14" stroke-linejoin="round"/>' +
      '<path id="fCold" d="M488 486 V548 H268 V245 H235" fill="none" stroke="#e0f2fe" stroke-width="3" stroke-dasharray="6 12" stroke-linejoin="round" opacity=".85"/>' +
      '<text class="sub" x="282" y="228">keluar</text><text id="tTout" class="val hot" x="282" y="246">-- °C</text>' +
      '<text class="sub" x="282" y="300">masuk</text><text id="tTin" class="val" x="282" y="318">290,0 °C</text>' +
      badge(405, 360, 5));

    // ---------- Pompa ----------
    s += comp('pump',
      '<circle class="hl" cx="330" cy="548" r="19" fill="#10223a" stroke="#8193ad" stroke-width="3"/>' +
      '<g id="impeller" transform="rotate(0 330 548)"><path d="M330 536 V560 M318 548 H342 M322 540 L338 556 M338 540 L322 556" stroke="#b4c3d6" stroke-width="2.5"/></g>' +
      '<text x="330" y="586" text-anchor="middle"><tspan class="lbl">Pompa </tspan><tspan id="tFlow" class="val">100%</tspan></text>' +
      badge(300, 524, 9));

    // ---------- Pembangkit uap ----------
    s += comp('sg',
      '<path class="hl" d="M440 462 V252 L419 206 V82 A51 26 0 0 1 521 82 V206 L500 252 V462 A30 24 0 0 1 440 462 Z" fill="#0d1a2c" stroke="#8193ad" stroke-width="3"/>' +
      '<path d="M443 460 V255 L423 208 V196 H517 V208 L497 255 V460 Z" fill="#163a63" opacity=".55"/>' +
      '<g fill="none" stroke="url(#gTubes)" stroke-width="3">' +
        '<path d="M447 462 V300 A23 23 0 0 1 493 300 V462"/><path d="M453 462 V310 A17 17 0 0 1 487 310 V462"/>' +
        '<path d="M459 462 V320 A11 11 0 0 1 481 320 V462"/><path d="M465 462 V330 A5 5 0 0 1 475 330 V462"/></g>' +
      '<g id="bubbles" fill="#dbeafe"></g>' +
      '<text class="lbl" x="470" y="140" text-anchor="middle" style="font-size:15px">Pembangkit</text>' +
      '<text class="lbl" x="470" y="158" text-anchor="middle" style="font-size:15px">uap</text>' +
      '<text id="tSteam" class="val" x="584" y="96">uap -- kg/s</text>' +
      badge(522, 300, 6));

    // ---------- Bejana reaktor ----------
    // Moderator: air di dalam bejana (termasuk di antara batang bahan bakar)
    s += comp('moderator',
      '<path id="water" d="M84 130 A71 27 0 0 1 226 130 V438 A71 47 0 0 1 84 438 Z" fill="#12355c"/>' +
      '<g fill="none" stroke="#9fd8ff" stroke-width="2" stroke-dasharray="5 10" opacity=".55" class="fMod">' +
        '<path d="M91 160 V430"/><path d="M219 262 V430"/><path d="M94 452 Q155 492 216 452"/><path d="M110 246 V150"/><path d="M196 246 V150"/></g>' +
      badge(213, 172, 4));
    // Teras: bejana baja + selubung teras
    s += comp('core',
      '<path class="hl" d="M75 128 A80 34 0 0 1 235 128 V438 A80 56 0 0 1 75 438 Z" fill="none" stroke="#6b7c96" stroke-width="6"/>' +
      '<rect id="coreGlow" x="100" y="252" width="110" height="184" fill="url(#gCore)" opacity=".5" pointer-events="none"/>' +
      '<rect class="hl" x="98" y="250" width="114" height="188" rx="4" fill="none" stroke="#7b8aa3" stroke-width="3"/>' +
      '<text class="lbl" x="155" y="522" text-anchor="middle">Bejana reaktor</text>' +
      '<text id="tPower" class="val" x="155" y="50" text-anchor="middle">Daya --%</text>' +
      badge(76, 340, 1));
    // Bahan bakar
    var fuel = '';
    FUEL_X.forEach(function (x, i) {
      fuel += '<rect class="fuelrod hl" data-i="' + i + '" x="' + x + '" y="' + CORE_TOP + '" width="7" height="' + CORE_H + '" rx="3" fill="#f59e0b" stroke="#3b2a1d" stroke-width="1"/>';
    });
    s += comp('fuel', fuel + badge(155, 458, 2));
    // Batang kendali: penggerak (CRDM) + poros + batang penyerap
    var rods = '';
    ROD_X.forEach(function (x, i) {
      rods += '<rect class="hl" x="' + (x - 5) + '" y="58" width="10" height="44" rx="2" fill="#24344c" stroke="#6b7c96" stroke-width="1.5"/>';
      rods += '<line class="shaft" data-i="' + i + '" x1="' + x + '" y1="100" x2="' + x + '" y2="160" stroke="#8193ad" stroke-width="1.5"/>';
      rods += '<rect class="absorber" data-i="' + i + '" x="' + (x - 2.6) + '" y="86" width="5.2" height="' + CORE_H + '" rx="1.5" fill="url(#gSteel)" stroke="#1f2937" stroke-width=".8" clip-path="url(#cpVessel)"/>';
    });
    s += comp('rods', rods + badge(206, 74, 3));
    s += '<text id="tTrip" class="trip-flag" x="155" y="236" text-anchor="middle" opacity="0">TRIP</text>';
    return s;
  }

  function Schematic(svg, opts) {
    this.svg = svg;
    this.opts = opts || {};
    svg.innerHTML = build();
    var q = function (sel) { return svg.querySelector(sel); };
    this.el = {
      pHot: q('#pHot'), pCold: q('#pCold'), fHot: q('#fHot'), fCold: q('#fCold'),
      fSteam: q('#fSteam'), fBypass: q('#fBypass'), pBypass: q('#pBypass'), tBypass: q('#tBypass'),
      fFeed: q('#fFeed'), fCw: q('#fCw'), gridLine: q('#gridLine'),
      water: q('#water'), coreGlow: q('#coreGlow'), rotor: q('#rotor'), impeller: q('#impeller'),
      genWave: q('#genWave'), bubbles: q('#bubbles'), gtHot: q('#gtHot'), gtCold: q('#gtCold'),
      tPower: q('#tPower'), tTout: q('#tTout'), tTin: q('#tTin'), tFlow: q('#tFlow'), tSteam: q('#tSteam'),
      tRpm: q('#tRpm'), tPe: q('#tPe'), tTrip: q('#tTrip')
    };
    this.fuelRods = Array.prototype.slice.call(svg.querySelectorAll('.fuelrod'));
    this.absorbers = Array.prototype.slice.call(svg.querySelectorAll('.absorber'));
    this.shafts = Array.prototype.slice.call(svg.querySelectorAll('.shaft'));
    this.modFlows = Array.prototype.slice.call(svg.querySelectorAll('.fMod path'));
    this.off = { prim: 0, steam: 0, feed: 0, cw: 0, grid: 0, mod: 0 };
    this.rot = 0; this.imp = 0; this.t = 0;
    this.reduced = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var b = '';
    for (var i = 0; i < 8; i++) b += '<circle r="2.6" cx="470" cy="250" opacity="0"/>';
    this.el.bubbles.innerHTML = b;
    this.bub = Array.prototype.slice.call(this.el.bubbles.children);
    var self = this;
    var pick = function (e) {
      var g = e.target.closest ? e.target.closest('.comp') : null;
      if (g && self.opts.onSelect) self.opts.onSelect(g.getAttribute('data-comp'), g);
    };
    svg.addEventListener('click', pick);
    svg.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); }
    });
  }

  Schematic.prototype.setActive = function (key) {
    Array.prototype.forEach.call(this.svg.querySelectorAll('.comp'), function (g) {
      g.classList.toggle('active', g.getAttribute('data-comp') === key);
    });
  };

  Schematic.prototype.focusComp = function (key) {
    var g = this.svg.querySelector('.comp[data-comp="' + key + '"]');
    if (g && g.focus) g.focus({ preventScroll: true });
  };

  // o = keluaran model (Reactor.read()), dt = detik nyata sejak frame sebelumnya, running = simulasi berjalan
  Schematic.prototype.update = function (o, dt, running, fmt) {
    var el = this.el, k = this.reduced ? 0.35 : 1;
    if (!running) dt = 0;
    this.t += dt;
    // Batang kendali
    var depth = CORE_TOP + (o.rod / 100) * CORE_H;  // ujung bawah batang
    for (var i = 0; i < this.absorbers.length; i++) {
      this.absorbers[i].setAttribute('y', (depth - CORE_H).toFixed(1));
      this.shafts[i].setAttribute('y2', Math.max(100, depth - CORE_H).toFixed(1));
    }
    // Warna bahan bakar & cahaya teras
    var fc = fuelColor(o.Tf);
    for (i = 0; i < this.fuelRods.length; i++) this.fuelRods[i].setAttribute('fill', fc);
    el.coreGlow.setAttribute('opacity', clamp(o.powerTh / 100, 0, 1.2) * 0.6);
    // Warna air & pipa
    el.water.setAttribute('fill', lerpStops([[0, '#12355c'], [1, '#4a2f3c']], (o.Tc - 290) / 45));
    var hot = coolColor(o.Tout), cold = coolColor(o.Tin);
    el.pHot.setAttribute('stroke', hot);
    el.pCold.setAttribute('stroke', cold);
    el.gtHot.setAttribute('stop-color', hot);
    el.gtCold.setAttribute('stop-color', cold);
    // Animasi aliran (kecepatan sebanding laju aliran)
    var fe = o.flowEff / 100;
    this.off.prim -= dt * k * (12 + 150 * fe);
    el.fHot.setAttribute('stroke-dashoffset', this.off.prim.toFixed(1));
    el.fCold.setAttribute('stroke-dashoffset', this.off.prim.toFixed(1));
    this.off.mod -= dt * k * (8 + 90 * fe);
    for (i = 0; i < this.modFlows.length; i++) this.modFlows[i].setAttribute('stroke-dashoffset', this.off.mod.toFixed(1));
    var steamFrac = clamp(o.qout / 3000, 0, 1.2);
    this.off.steam -= dt * k * (steamFrac > 0.005 ? 20 + 160 * steamFrac : 0);
    el.fSteam.setAttribute('stroke-dashoffset', this.off.steam.toFixed(1));
    el.fBypass.setAttribute('stroke-dashoffset', this.off.steam.toFixed(1));
    el.fSteam.setAttribute('opacity', o.bypass ? 0.15 : (steamFrac > 0.005 ? 0.9 : 0.15));
    el.fBypass.setAttribute('opacity', o.bypass ? 0.95 : 0);
    el.tBypass.setAttribute('opacity', o.bypass ? 1 : 0);
    el.pBypass.setAttribute('stroke', o.bypass ? '#7f93ad' : '#3a4d6b');
    this.off.feed -= dt * k * (steamFrac > 0.005 ? 15 + 110 * steamFrac : 0);
    el.fFeed.setAttribute('stroke-dashoffset', this.off.feed.toFixed(1));
    this.off.cw -= dt * k * 60;
    el.fCw.setAttribute('stroke-dashoffset', this.off.cw.toFixed(1));
    this.off.grid -= dt * k * (o.turbineOnline ? 50 : 0);
    el.gridLine.setAttribute('stroke-dashoffset', this.off.grid.toFixed(1));
    el.gridLine.setAttribute('opacity', o.turbineOnline ? 1 : 0.25);
    // Turbin, pompa, generator
    this.rot = (this.rot + dt * k * 600 * (o.rpm / 1500)) % 360;
    el.rotor.setAttribute('transform', 'rotate(' + this.rot.toFixed(1) + ' 755 185)');
    this.imp = (this.imp + dt * k * 720 * clamp(o.flow / 100, 0, 1)) % 360;
    el.impeller.setAttribute('transform', 'rotate(' + this.imp.toFixed(1) + ' 330 548)');
    el.genWave.setAttribute('opacity', (0.15 + 0.85 * clamp(o.Pe / 990, 0, 1)).toFixed(2));
    // Gelembung uap di pembangkit uap
    for (i = 0; i < this.bub.length; i++) {
      var ph = ((this.t * (0.25 + 0.35 * steamFrac) + i / this.bub.length) % 1);
      var bx = 446 + ((i * 37) % 48), by = 255 - ph * 95;
      this.bub[i].setAttribute('cx', bx);
      this.bub[i].setAttribute('cy', by.toFixed(1));
      this.bub[i].setAttribute('opacity', (steamFrac > 0.01 ? (0.75 * Math.sin(ph * Math.PI)) * Math.min(1, steamFrac * 3) : 0).toFixed(2));
    }
    // Label nilai
    el.tPower.textContent = (o.tripped ? 'TRIP ' : 'Daya ') + fmt.n1(o.powerTh) + '%';
    el.tPower.style.fill = o.tripped ? '#fecaca' : '';
    el.tTout.textContent = fmt.n1(o.Tout) + ' °C';
    el.tTin.textContent = fmt.n1(o.Tin) + ' °C';
    el.tFlow.textContent = fmt.n0(o.flowEff) + '%';
    el.tSteam.textContent = 'uap ' + fmt.n0(o.steam) + ' kg/s';
    el.tRpm.textContent = o.tripped ? 'trip · ' + fmt.n0(o.rpm) + ' rpm' : fmt.n0(o.rpm) + ' rpm';
    el.tPe.textContent = fmt.n0(o.Pe) + ' MWe';
    el.tTrip.setAttribute('opacity', o.tripped ? (0.55 + 0.45 * Math.abs(Math.sin(this.t * 3))) : 0);
  };

  RS.Schematic = Schematic;
})(typeof self !== 'undefined' ? self : this);
