/*!
 * ReaktorSim — physics.js
 * Model fisika reaktor air bertekanan (PWR) yang DISEDERHANAKAN untuk edukasi.
 *
 *  - Kinetika titik (point kinetics) dengan 6 kelompok neutron tertunda (U-235 termal)
 *  - Umpan balik reaktivitas: Doppler (suhu bahan bakar) + moderator (suhu pendingin)
 *  - Model termal 2-node: bahan bakar & pendingin teras, suhu masuk teras dijaga tetap
 *  - Inersia pompa, sirkulasi alami minimum, panas peluruhan 5 kelompok
 *  - Sistem proteksi: SCRAM manual/otomatis, interlock "rod block" saat periode pendek
 *
 * SEMUA parameter dan hasil bersifat ILUSTRATIF, bukan data desain atau prediksi
 * operasi reaktor nyata. Modul ini murni (tanpa DOM) sehingga bisa diuji di Node.js.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.RS = root.RS || {}; root.RS.physics = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------
   * 1. PARAMETER (asumsi / nilai ilustratif)
   * ------------------------------------------------------------------ */
  var PARAMS = {
    // Neutronik — data neutron tertunda U-235 fisi termal (Keepin), beta total 0,0065
    beta_i:   [0.0002145, 0.0014235, 0.0012740, 0.0025675, 0.0007475, 0.0002730],
    lambda_i: [0.0124, 0.0305, 0.111, 0.301, 1.14, 3.01],   // 1/s
    Lambda: 2.0e-5,        // s, waktu generasi neutron serempak (prompt)
    source: 8.0e-5,        // sumber neutron start-up (n relatif per s)
    nAbsNominal: 1.0e8,    // n/cm3 pada daya 100% (orde besaran)

    // Batang kendali: posisi = fraksi penyisipan (0 = ditarik penuh, 1 = masuk penuh)
    rodSpeed: 0.02,        // fraksi/s (2 %/s) — penggerak normal
    scramSpeed: 0.5,       // fraksi/s — jatuh bebas karena gravitasi (masuk penuh dalam ~2 s)

    // Termal-hidraulik (kelas PWR 1000 MWe)
    P_nom: 3000,           // MWt daya termal nominal
    T_in: 290,             // degC suhu masuk teras (dijaga tetap oleh pembangkit uap)
    dT_core_nom: 35,       // K kenaikan suhu pendingin pada daya 100% & aliran 100%
    dT_fuel_nom: 500,      // K selisih suhu rata-rata bahan bakar - pendingin pada 100%
    C_fuel: 30,            // MJ/K kapasitas panas bahan bakar
    C_cool: 200,           // MJ/K kapasitas panas pendingin di sekitar teras
    alpha_D: -2.5,         // pcm/K koefisien reaktivitas Doppler (suhu bahan bakar)
    alpha_M: -20,          // pcm/K koefisien reaktivitas suhu moderator
    pumpTauUp: 3.0,        // s konstanta waktu pompa saat dipercepat (motor)
    pumpTauDown: 10.0,     // s coastdown pompa (roda gila): aliran turun ~hiperbolik
    nc0: 0.035, nc1: 0.03, // sirkulasi alami: f_nc = nc0 + nc1 * P^(1/3)
    p_sys: 15.5,           // MPa tekanan sistem primer (informasi)
    T_sat: 344.8,          // degC suhu jenuh air pada 15,5 MPa

    // Konversi energi
    eta: 0.33,             // efisiensi panas -> listrik
    h_steam: 1.8,          // MJ/kg kenaikan entalpi air umpan -> uap jenuh (perkiraan)
    turbineRpm: 1500,      // rpm sinkron (generator 4 kutub, jaringan 50 Hz)
    turbineTau: 12,        // s (dipercepat dibanding kenyataan)
    elecTau: 4,            // s
    steamMin: 0.03,        // fraksi daya minimum agar turbin berputar
    syncOn: 0.10, syncOff: 0.06, // fraksi daya untuk sinkron / lepas dari jaringan

    // Panas peluruhan: 5 kelompok, dicocokkan ke kurva Way-Wigner (operasi lama)
    decay_gamma:  [0.017063, 0.016171, 0.014338, 0.004129, 0.015267],
    decay_lambda: [0.6667, 0.06667, 0.006667, 0.0006667, 0.00004],

    // Sistem proteksi & alarm
    tripFlux: 1.10,        // SCRAM otomatis: fluks neutron >= 110%
    tripTout: 340,         // SCRAM otomatis: suhu keluar pendingin >= 340 degC
    tripRatio: 1.40,       // SCRAM otomatis: rasio fluks/aliran >= 1,40 (Tout tunak akan > 340 degC)
    warnFlux: 1.02, warnTout: 330, warnFlow: 0.30,
    rodBlockOn: 10,        // s: penarikan batang diblokir bila periode < 10 s
    rodBlockOff: 20,       // s: blokir dilepas bila periode > 20 s
    critEnter: 10, critLeave: 20, // pcm: pita status "kritis" (dengan histeresis)

    // Numerik
    dt: 0.01,              // s langkah integrasi tetap
    periodTau: 1.0         // s penghalusan periode reaktor
  };

  var SCENARIOS = {
    normal: {
      label: 'Operasi normal (~70%)', rod: 0.30, flow: 1.0, history: true,
      desc: 'Reaktor kritis dan stabil pada sekitar 70% daya. Batang kendali 30% masuk.'
    },
    full: {
      label: 'Daya penuh (100%)', rod: 0.0, flow: 1.0, history: true,
      desc: 'Batang ditarik penuh, aliran 100%. Reaktor kritis pada daya nominal.'
    },
    startup: {
      label: 'Start-up dari subkritis', rod: 1.0, flow: 1.0, history: false,
      desc: 'Reaktor padam (subkritis), hanya sumber neutron aktif. Tarik batang perlahan untuk mencapai kritis. Gunakan kecepatan 10x-20x.'
    },
    lof: {
      label: 'Gangguan: pompa pendingin mati', rod: 0.0, flow: 1.0, flowTarget: 0.0, history: true,
      desc: 'Berawal dari daya penuh, lalu pompa pendingin utama berhenti. Amati suhu, SCRAM otomatis, dan panas peluruhan.'
    }
  };

  /* ------------------------------------------------------------------
   * 2. FUNGSI BANTU
   * ------------------------------------------------------------------ */
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function sum(arr) { var s = 0; for (var i = 0; i < arr.length; i++) s += arr[i]; return s; }

  // Kurva-S nilai batang (fluks berbentuk kosinus): fraksi nilai total untuk penyisipan x
  function rodIntegral(x) { x = clamp(x, 0, 1); return x - Math.sin(2 * Math.PI * x) / (2 * Math.PI); }
  // Nilai diferensial batang (turunan kurva-S), maksimum 2 di tengah teras
  function rodDifferential(x) { x = clamp(x, 0, 1); return 1 - Math.cos(2 * Math.PI * x); }

  function derive(p) {
    var d = {};
    d.beta = sum(p.beta_i);
    d.betaPcm = d.beta * 1e5;
    d.Wcp = p.P_nom / p.dT_core_nom;            // MW/K  (laju alir massa x cp pada 100%)
    d.UA = p.P_nom / p.dT_fuel_nom;             // MW/K  (perpindahan panas bahan bakar -> pendingin)
    // Defek daya pada 100%: reaktivitas yang "dimakan" oleh kenaikan suhu dari kondisi panas tanpa daya
    d.powerDefect = -(p.alpha_D * (p.dT_core_nom / 2 + p.dT_fuel_nom) + p.alpha_M * p.dT_core_nom / 2);
    // Reaktivitas lebih teras (setelah kompensasi boron) dipilih agar batang ditarik penuh = kritis di 100%
    d.rho0 = d.powerDefect;
    // Nilai total batang dipilih agar pada kondisi panas tanpa daya, reaktor kritis saat batang 50% masuk
    d.rodWorth = 2 * d.rho0;
    d.decaySum = sum(p.decay_gamma);
    return d;
  }

  // Persamaan inhour: reaktivitas (pcm) yang menghasilkan periode stabil T (s)
  function inhour(p, T) {
    var w = 1 / T, r = w * p.Lambda;
    for (var i = 0; i < p.beta_i.length; i++) r += p.beta_i[i] * w / (w + p.lambda_i[i]);
    return r * 1e5;
  }

  // Fraksi panas peluruhan t detik setelah shutdown (setelah operasi lama pada daya penuh)
  function decayFraction(p, t) {
    var f = 0;
    for (var j = 0; j < p.decay_gamma.length; j++) f += p.decay_gamma[j] * Math.exp(-p.decay_lambda[j] * t);
    return f;
  }

  /* ------------------------------------------------------------------
   * 3. MODEL REAKTOR
   * ------------------------------------------------------------------ */
  function Reactor(opts) {
    opts = opts || {};
    this.p = Object.assign({}, PARAMS, opts.params || {});
    this.d = derive(this.p);
    this.events = [];
    this.reset(opts.scenario || 'normal');
  }

  Reactor.prototype.natCirc = function (Pth) {
    return this.p.nc0 + this.p.nc1 * Math.cbrt(Math.max(Pth, 0));
  };

  // Daya kesetimbangan untuk posisi batang & aliran tertentu (dipakai saat inisialisasi)
  Reactor.prototype.equilibrium = function (rod, flow) {
    var p = this.p, d = this.d;
    var rhoExt = d.rho0 - d.rodWorth * rodIntegral(rod);   // pcm pada suhu referensi
    if (rhoExt <= 0.5) {
      var nSub = p.source * p.Lambda / Math.max(-rhoExt * 1e-5, 2e-5);
      return { n: Math.min(nSub, 1e-3), Tf: p.T_in, Tc: p.T_in, fe: Math.max(flow, this.natCirc(0)) };
    }
    var P = 0.5, fe = flow;
    for (var k = 0; k < 60; k++) {
      fe = Math.max(flow, this.natCirc(P));
      var perUnit = -(p.alpha_D * (p.P_nom / (2 * fe * d.Wcp) + p.P_nom / d.UA) + p.alpha_M * p.P_nom / (2 * fe * d.Wcp));
      P = rhoExt / perUnit;
    }
    var Tc = p.T_in + P * p.P_nom / (2 * fe * d.Wcp);
    return { n: P, Tf: Tc + P * p.P_nom / d.UA, Tc: Tc, fe: fe };
  };

  Reactor.prototype.reset = function (key) {
    var p = this.p;
    if (!SCENARIOS[key]) key = 'normal';
    var sc = SCENARIOS[key];
    this.scenario = key;
    var eq = this.equilibrium(sc.rod, sc.flow);
    var s = this.s = {
      t: 0, n: eq.n, C: [], D: [], Tf: eq.Tf, Tc: eq.Tc,
      rod: sc.rod, rodTarget: sc.rod,
      flow: sc.flow, flowTarget: (sc.flowTarget != null ? sc.flowTarget : sc.flow),
      omega: 0, rodBlock: false, tripped: false, tripReason: '', crit: null,
      turbineOnline: false, rpm: 0, Pe: 0, qout: 0, alarms: {}
    };
    var i;
    for (i = 0; i < p.beta_i.length; i++) s.C[i] = p.beta_i[i] * s.n / (p.Lambda * p.lambda_i[i]);
    for (i = 0; i < p.decay_gamma.length; i++) s.D[i] = sc.history ? p.decay_gamma[i] * s.n : 0;
    var Pth = this.thermalPower();
    s.qout = 2 * eq.fe * this.d.Wcp * (s.Tc - p.T_in);
    s.turbineOnline = Pth >= p.syncOn;
    s.rpm = Pth >= p.steamMin ? p.turbineRpm : 0;
    s.Pe = s.turbineOnline ? p.eta * s.qout : 0;
    this._acc = 0;
    this._last = {};
    this.events.length = 0;
    this.classify(this.reactivityParts().total);
    this.updateAlarms(true);
    this.log('info', 'Skenario dimuat: ' + sc.label + '.');
    if (sc.flowTarget != null && sc.flowTarget !== sc.flow) {
      this.log('warn', 'Pompa pendingin utama berhenti. Aliran pendingin mulai turun.');
    }
  };

  Reactor.prototype.thermalPower = function () {
    var s = this.s;
    return (1 - this.d.decaySum) * s.n + sum(s.D);
  };

  Reactor.prototype.reactivityParts = function () {
    var p = this.p, d = this.d, s = this.s;
    var parts = {
      excess: d.rho0,
      rod: -d.rodWorth * rodIntegral(s.rod),
      doppler: p.alpha_D * (s.Tf - p.T_in),
      moderator: p.alpha_M * (s.Tc - p.T_in)
    };
    parts.total = parts.excess + parts.rod + parts.doppler + parts.moderator;
    return parts;
  };

  Reactor.prototype.log = function (kind, text) {
    this.events.push({ t: this.s ? this.s.t : 0, kind: kind, text: text });
    if (this.events.length > 200) this.events.shift();
  };

  Reactor.prototype.drainEvents = function () {
    var e = this.events.slice();
    this.events.length = 0;
    return e;
  };

  /* Satu langkah integrasi sebesar dt (detik simulasi) */
  Reactor.prototype.step = function (dt) {
    var p = this.p, d = this.d, s = this.s, i;

    // 1) Gerak batang kendali (dibatasi kecepatan penggerak; SCRAM = jatuh cepat)
    var v = s.tripped ? p.scramSpeed : p.rodSpeed;
    if (s.rodTarget > s.rod) s.rod = Math.min(s.rodTarget, s.rod + v * dt);
    else if (s.rodTarget < s.rod && !s.rodBlock && !s.tripped) s.rod = Math.max(s.rodTarget, s.rod - v * dt);

    // 2) Pompa pendingin: naik orde-1 (motor), turun ala coastdown roda gila + sirkulasi alami
    if (s.flowTarget >= s.flow) s.flow += (s.flowTarget - s.flow) * (1 - Math.exp(-dt / p.pumpTauUp));
    else s.flow = Math.max(s.flowTarget, s.flow - dt * (s.flow - s.flowTarget) * Math.max(s.flow, 0.15) / p.pumpTauDown);
    var Pth = this.thermalPower();
    var fe = Math.max(s.flow, this.natCirc(Pth));

    // 3) Reaktivitas total (pcm)
    var rho = this.reactivityParts().total;

    // 4) Kinetika titik — Euler implisit (stabil untuk sistem kaku), skalar tertutup
    var rhoA = rho * 1e-5, L = p.Lambda;
    var num = s.n + dt * p.source, den = 1 - dt * (rhoA - d.beta) / L;
    for (i = 0; i < p.lambda_i.length; i++) {
      var a = 1 + dt * p.lambda_i[i];
      num += dt * p.lambda_i[i] * s.C[i] / a;
      den -= dt * dt * p.lambda_i[i] * p.beta_i[i] / (L * a);
    }
    var nNew = num / den;
    if (!(nNew > 1e-14) || !isFinite(nNew)) nNew = 1e-14;
    nNew = Math.min(nNew, 20);
    for (i = 0; i < p.lambda_i.length; i++) {
      s.C[i] = (s.C[i] + dt * p.beta_i[i] / L * nNew) / (1 + dt * p.lambda_i[i]);
    }
    var wInst = Math.log(nNew / s.n) / dt;
    s.omega += (wInst - s.omega) * (1 - Math.exp(-dt / p.periodTau));
    s.n = nNew;

    // 5) Panas peluruhan (produk fisi radioaktif)
    for (i = 0; i < p.decay_gamma.length; i++) {
      var target = p.decay_gamma[i] * s.n;
      s.D[i] = target + (s.D[i] - target) * Math.exp(-p.decay_lambda[i] * dt);
    }

    // 6) Termal: bahan bakar -> pendingin -> pembangkit uap
    Pth = this.thermalPower();
    var qfc = d.UA * (s.Tf - s.Tc);
    var qout = 2 * fe * d.Wcp * (s.Tc - p.T_in);
    s.Tf += dt * (Pth * p.P_nom - qfc) / p.C_fuel;
    s.Tc += dt * (qfc - qout) / p.C_cool;
    s.Tf = Math.min(s.Tf, 3000);
    s.qout = Math.max(qout, 0);

    // 7) Turbin & generator (turbin ikut trip bila reaktor trip)
    var frac = s.qout / p.P_nom;
    var rolling = !s.tripped && frac >= p.steamMin;
    s.rpm += ((rolling ? p.turbineRpm : 0) - s.rpm) * (1 - Math.exp(-dt / p.turbineTau));
    if (s.turbineOnline && (s.tripped || frac < p.syncOff)) {
      s.turbineOnline = false;
      this.log(s.tripped ? 'warn' : 'info', s.tripped
        ? 'Turbin trip mengikuti reaktor. Generator lepas dari jaringan; uap dialihkan ke kondensor.'
        : 'Daya terlalu rendah: generator dilepas dari jaringan.');
    } else if (!s.turbineOnline && !s.tripped && frac >= p.syncOn && s.rpm >= p.turbineRpm * 0.98) {
      s.turbineOnline = true;
      this.log('ok', 'Generator tersinkron ke jaringan 50 Hz (1500 rpm).');
    }
    s.Pe += ((s.turbineOnline ? p.eta * s.qout : 0) - s.Pe) * (1 - Math.exp(-dt / p.elecTau));

    s.t += dt;

    // 8) Sistem proteksi, interlock, alarm, status kekritisan
    this.protect();
  };

  Reactor.prototype.toutNow = function () { return 2 * this.s.Tc - this.p.T_in; };

  Reactor.prototype.protect = function () {
    var p = this.p, s = this.s;
    if (!s.tripped) {
      var fe = Math.max(s.flow, this.natCirc(this.thermalPower()));
      if (s.n >= p.tripFlux) this.scram('auto', 'fluks neutron >= 110% (daya lebih)');
      else if (this.toutNow() >= p.tripTout) this.scram('auto', 'suhu keluar pendingin >= 340 °C');
      else if (s.n / fe >= p.tripRatio) this.scram('auto', 'rasio daya/aliran terlalu tinggi (aliran tidak cukup untuk daya ini)');
    }
    var w = s.omega;
    if (!s.rodBlock && !s.tripped && w > 1 / p.rodBlockOn) {
      s.rodBlock = true;
      this.logLimited('rb-on', 30, 'warn', 'Rod block aktif: periode < 10 s, penarikan batang dihentikan otomatis.');
    } else if (s.rodBlock && (s.tripped || w < 1 / p.rodBlockOff)) {
      s.rodBlock = false;
      this.logLimited('rb-off', 30, 'info', 'Rod block dilepas: periode kembali > 20 s.');
    }
    this.updateAlarms(false);
    this.classify(this.reactivityParts().total);
  };

  // Catat kejadian, tetapi tidak lebih sering dari minGap detik simulasi (hindari log berulang)
  Reactor.prototype.logLimited = function (key, minGap, kind, text) {
    var last = this._last || (this._last = {});
    if (last[key] != null && this.s.t - last[key] < minGap) return;
    last[key] = this.s.t;
    this.log(kind, text);
  };

  // Alarm dengan histeresis agar tidak berkedip di sekitar ambang
  Reactor.prototype.updateAlarms = function (silent) {
    var p = this.p, s = this.s, Pth = this.thermalPower(), a = s.alarms || {};
    var Tout = this.toutNow();
    var now = {
      flux: a.flux ? s.n >= p.warnFlux - 0.02 : s.n >= p.warnFlux,
      tout: a.tout ? Tout >= p.warnTout - 2 : Tout >= p.warnTout,
      flow: Pth > 0.02 && (a.flow ? s.flow < p.warnFlow + 0.02 : s.flow < p.warnFlow),
      rodblock: s.rodBlock,
      trip: s.tripped
    };
    var text = {
      flux: ['Alarm: daya tinggi (fluks >= 102%).', 'Fluks neutron kembali normal.'],
      tout: ['Alarm: suhu keluar pendingin >= 330 °C.', 'Suhu keluar pendingin kembali normal.'],
      flow: ['Alarm: aliran pendingin rendah (< 30%) padahal teras masih menghasilkan panas.', 'Aliran pendingin kembali memadai.']
    };
    if (!silent) {
      for (var k in text) {
        if (now[k] && !a[k]) this.logLimited(k + '-on', 10, 'warn', text[k][0]);
        else if (!now[k] && a[k]) this.logLimited(k + '-off', 10, 'info', text[k][1]);
      }
    }
    s.alarms = now;
  };

  Reactor.prototype.classify = function (rho) {
    var p = this.p, s = this.s, prev = s.crit, c = prev;
    if (c === 'crit') {
      if (rho > p.critLeave) c = 'super';
      else if (rho < -p.critLeave) c = 'sub';
    } else {
      if (Math.abs(rho) < p.critEnter) c = 'crit';
      else c = rho > 0 ? 'super' : 'sub';
    }
    if (c !== prev) {
      s.crit = c;
      if (prev) {
        var name = { sub: 'SUBKRITIS', crit: 'KRITIS', super: 'SUPERKRITIS' }[c];
        this.log(c === 'super' ? 'warn' : (c === 'crit' ? 'ok' : 'info'),
          'Reaktor menjadi ' + name + ' (ρ = ' + (rho >= 0 ? '+' : '') + rho.toFixed(0) + ' pcm).');
      }
    }
  };

  /* Majukan waktu simulasi (detik) dengan langkah tetap; mengembalikan jumlah langkah */
  Reactor.prototype.advance = function (simSeconds, maxSteps) {
    var dt = this.p.dt, steps = 0, cap = maxSteps || 4000;
    this._acc += simSeconds;
    while (this._acc >= dt && steps < cap) { this.step(dt); this._acc -= dt; steps++; }
    if (steps >= cap) this._acc = 0;
    return steps;
  };

  /* ------------------------------------------------------------------
   * 4. AKSI OPERATOR
   * ------------------------------------------------------------------ */
  Reactor.prototype.setRodTarget = function (x) {
    if (this.s.tripped) return false;
    this.s.rodTarget = clamp(x, 0, 1);
    return true;
  };

  Reactor.prototype.setFlowTarget = function (f) {
    this.s.flowTarget = clamp(f, 0, 1);
  };

  Reactor.prototype.scram = function (kind, reason) {
    var s = this.s;
    if (s.tripped) return false;
    s.tripped = true;
    s.tripReason = reason;
    s.rodTarget = 1;
    s.rodBlock = false;
    this.log('trip', (kind === 'manual' ? 'SCRAM manual' : 'SCRAM otomatis: ' + reason) +
      '. Semua batang kendali dijatuhkan ke teras.');
    this.updateAlarms(true);
    return true;
  };

  Reactor.prototype.resetTrip = function () {
    var s = this.s, p = this.p;
    if (!s.tripped) return { ok: false, msg: 'Tidak ada trip yang aktif.' };
    if (s.rod < 0.999) return { ok: false, msg: 'Tunggu sampai semua batang masuk penuh.' };
    if (s.n >= 0.05) return { ok: false, msg: 'Fluks neutron masih di atas 5%. Tunggu sebentar.' };
    if (this.toutNow() >= p.tripTout - 5) return { ok: false, msg: 'Suhu keluar pendingin masih tinggi (harus < 335 °C).' };
    s.tripped = false;
    s.tripReason = '';
    this.log('ok', 'Trip direset. Batang kendali dapat ditarik kembali secara bertahap.');
    this.updateAlarms(true);
    return { ok: true, msg: 'Trip direset.' };
  };

  /* ------------------------------------------------------------------
   * 5. KELUARAN UNTUK ANTARMUKA
   * ------------------------------------------------------------------ */
  Reactor.prototype.read = function () {
    var p = this.p, d = this.d, s = this.s;
    var Pth = this.thermalPower();
    var parts = this.reactivityParts();
    var rho = parts.total;
    var w = s.omega;
    var fnc = this.natCirc(Pth);
    var dir = 'idle';
    if (Math.abs(s.rodTarget - s.rod) > 1e-6) {
      if (s.rodTarget > s.rod) dir = 'in';
      else dir = (s.rodBlock || s.tripped) ? 'blocked' : 'out';
    }
    return {
      t: s.t,
      n: s.n,
      nAbs: s.n * p.nAbsNominal,
      powerFis: s.n * 100,
      powerTh: Pth * 100,
      powerMW: Pth * p.P_nom,
      decayHeat: Math.max(0, Pth - (1 - d.decaySum) * s.n) * 100,
      Tf: s.Tf, Tc: s.Tc, Tout: this.toutNow(), Tin: p.T_in,
      rod: s.rod * 100, rodTarget: s.rodTarget * 100, rodDir: dir,
      rodDiff: d.rodWorth * rodDifferential(s.rod) / 100,
      flow: s.flow * 100, flowTarget: s.flowTarget * 100,
      flowEff: Math.max(s.flow, fnc) * 100, natCirc: s.flow < fnc,
      rho: rho, rhoDollar: rho / d.betaPcm, keff: 1 / (1 - rho * 1e-5), parts: parts,
      period: Math.abs(w) < 1 / 3000 ? Infinity : 1 / w,
      crit: s.crit,
      tripped: s.tripped, tripReason: s.tripReason, rodBlock: s.rodBlock,
      alarms: s.alarms,
      qout: s.qout, steam: s.qout / p.h_steam, Pe: s.Pe, rpm: s.rpm,
      turbineOnline: s.turbineOnline, bypass: !s.turbineOnline && s.qout > 0.005 * p.P_nom
    };
  };

  Reactor.prototype.serialize = function () {
    return { scenario: this.scenario, s: JSON.parse(JSON.stringify(this.s)) };
  };

  Reactor.prototype.restore = function (o) {
    if (!o || !o.s || typeof o.s.n !== 'number' || !isFinite(o.s.n)) return false;
    this.scenario = SCENARIOS[o.scenario] ? o.scenario : 'normal';
    this.s = Object.assign(this.s, o.s);
    this._acc = 0;
    return true;
  };

  return {
    PARAMS: PARAMS,
    SCENARIOS: SCENARIOS,
    Reactor: Reactor,
    derive: derive,
    rodIntegral: rodIntegral,
    rodDifferential: rodDifferential,
    inhour: inhour,
    decayFraction: decayFraction
  };
});
