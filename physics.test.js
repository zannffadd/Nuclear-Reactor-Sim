/*
 * Uji model fisika ReaktorSim di Node.js:  node tests/physics.test.js
 * Memeriksa kesetimbangan, stabilitas numerik, respons batang/aliran, SCRAM, dan batas parameter.
 */
'use strict';
const assert = require('assert');
const { Reactor, PARAMS, derive, rodIntegral, inhour, decayFraction } = require('../js/physics.js');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log('  ✓ ' + name); }
  catch (e) { failures++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}
function run(r, seconds, onStep) {
  const dt = r.p.dt, steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) { r.step(dt); if (onStep) onStep(r, i); }
}
function trace(r, seconds, every, actions) {
  const rows = [];
  const dt = r.p.dt, steps = Math.round(seconds / dt), k = Math.round(every / dt);
  let peak = { P: 0, Tout: 0, Tf: 0 };
  for (let i = 0; i <= steps; i++) {
    if (actions) actions(r, r.s.t);
    if (i % k === 0) {
      const o = r.read();
      rows.push([o.t.toFixed(0), o.powerFis.toFixed(2), o.powerTh.toFixed(2), o.Tf.toFixed(0), o.Tout.toFixed(1),
        o.rod.toFixed(1), o.flow.toFixed(0), o.rho.toFixed(1), isFinite(o.period) ? o.period.toFixed(1) : 'inf', o.crit,
        o.tripped ? 'TRIP' : '', o.rodBlock ? 'BLOCK' : ''].join('\t'));
    }
    if (i < steps) r.step(dt);
    const o = r.read();
    peak.P = Math.max(peak.P, o.powerFis); peak.Tout = Math.max(peak.Tout, o.Tout); peak.Tf = Math.max(peak.Tf, o.Tf);
  }
  return { rows, peak };
}
function finite(o) {
  for (const k of ['n', 'powerTh', 'Tf', 'Tc', 'Tout', 'rho', 'keff', 'Pe', 'rpm', 'flow']) {
    if (!Number.isFinite(o[k])) throw new Error('nilai tidak hingga: ' + k + '=' + o[k]);
  }
}
const HDR = 't\tPfis%\tPth%\tTf\tTout\trod%\tflow%\trho\tperiod\tcrit';

const d = derive(PARAMS);
console.log('Konstanta turunan: rho0 = %s pcm, nilai batang total = %s pcm, beta = %s pcm',
  d.rho0.toFixed(1), d.rodWorth.toFixed(1), d.betaPcm.toFixed(1));
console.log('Inhour: T=10 s -> %s pcm, T=20 s -> %s pcm, T=60 s -> %s pcm',
  inhour(PARAMS, 10).toFixed(0), inhour(PARAMS, 20).toFixed(0), inhour(PARAMS, 60).toFixed(0));
console.log('Panas peluruhan: 1 s %s%%, 60 s %s%%, 1 jam %s%%',
  (decayFraction(PARAMS, 1) * 100).toFixed(2), (decayFraction(PARAMS, 60) * 100).toFixed(2), (decayFraction(PARAMS, 3600) * 100).toFixed(2));

console.log('\n[1] Kesetimbangan');
test('operasi normal stabil ~70% selama 600 s tanpa perubahan', () => {
  const r = new Reactor({ scenario: 'normal' });
  const P0 = r.read().powerTh;
  run(r, 600);
  const o = r.read(); finite(o);
  assert(Math.abs(P0 - 70.27) < 0.2, 'P0=' + P0);
  assert(Math.abs(o.powerTh - P0) < 0.05, 'drift ' + (o.powerTh - P0));
  assert.strictEqual(o.crit, 'crit');
  assert(!o.tripped);
});
test('daya penuh: 100%, Tout 325 C, ~990 MWe', () => {
  const r = new Reactor({ scenario: 'full' });
  run(r, 120);
  const o = r.read();
  assert(Math.abs(o.powerTh - 100) < 0.1, 'P=' + o.powerTh);
  assert(Math.abs(o.Tout - 325) < 0.3, 'Tout=' + o.Tout);
  assert(Math.abs(o.Pe - 990) < 5, 'Pe=' + o.Pe);
  assert(Math.abs(o.Tf - 807.5) < 1, 'Tf=' + o.Tf);
});
test('start-up: subkritis dengan populasi sumber ~1e-7', () => {
  const r = new Reactor({ scenario: 'startup' });
  run(r, 200);
  const o = r.read(); finite(o);
  assert.strictEqual(o.crit, 'sub');
  assert(o.n > 5e-8 && o.n < 2e-7, 'n=' + o.n);
});

console.log('\n[2] Respons batang kendali');
test('tarik batang 30% -> 0%: daya naik ke ~100%, tanpa trip', () => {
  const r = new Reactor({ scenario: 'normal' });
  const res = trace(r, 240, 10, (rr, t) => { if (t < 0.005) rr.setRodTarget(0); });
  console.log('    ' + HDR + '\n    ' + res.rows.join('\n    '));
  console.log('    puncak daya %s%%', res.peak.P.toFixed(2));
  const o = r.read();
  assert(!o.tripped, 'trip terjadi');
  assert(Math.abs(o.powerTh - 100) < 1.5, 'P akhir ' + o.powerTh);
});
test('sisipkan batang 30% -> 60%: subkritis, daya turun drastis', () => {
  const r = new Reactor({ scenario: 'normal' });
  const res = trace(r, 300, 30, (rr, t) => { if (t < 0.005) rr.setRodTarget(0.6); });
  console.log('    ' + HDR + '\n    ' + res.rows.join('\n    '));
  const o = r.read();
  assert.strictEqual(o.crit, 'sub');
  assert(o.powerFis < 1, 'Pfis ' + o.powerFis);
});
test('nilai batang: kurva-S, kritis panas tanpa daya pada 50%', () => {
  assert(Math.abs(rodIntegral(0.5) - 0.5) < 1e-12);
  const r = new Reactor({ scenario: 'normal' });
  const eq = r.equilibrium(0.5, 1);
  assert(eq.n < 1e-3);
});

console.log('\n[3] Respons aliran pendingin');
test('aliran 100% -> 50% pada daya ~70%: daya turun sendiri (umpan balik negatif), suhu naik', () => {
  const r = new Reactor({ scenario: 'normal' });
  const res = trace(r, 180, 15, (rr, t) => { if (t < 0.005) rr.setFlowTarget(0.5); });
  console.log('    ' + HDR + '\n    ' + res.rows.join('\n    '));
  const o = r.read();
  assert(!o.tripped, 'trip');
  assert(o.powerTh < 70 && o.powerTh > 50, 'P ' + o.powerTh);
  assert(o.Tout > 325 && o.Tout < 340, 'Tout ' + o.Tout);
});
test('aliran 100% -> 50% pada daya penuh: SCRAM otomatis', () => {
  const r = new Reactor({ scenario: 'full' });
  const res = trace(r, 60, 5, (rr, t) => { if (t < 0.005) rr.setFlowTarget(0.5); });
  console.log('    ' + HDR + '\n    ' + res.rows.join('\n    '));
  assert(r.read().tripped);
});

console.log('\n[4] Gangguan & keselamatan');
test('skenario pompa mati: SCRAM otomatis, Tout tetap < suhu jenuh', () => {
  const r = new Reactor({ scenario: 'lof' });
  const res = trace(r, 600, 30);
  console.log('    ' + HDR + '\n    ' + res.rows.join('\n    '));
  console.log('    puncak Tout %s C, puncak Tf %s C', res.peak.Tout.toFixed(1), res.peak.Tf.toFixed(0));
  const o = r.read();
  assert(o.tripped);
  assert(res.peak.Tout < PARAMS.T_sat, 'Tout puncak ' + res.peak.Tout);
  assert(o.decayHeat > 0.5, 'panas peluruhan ' + o.decayHeat);
});
test('SCRAM manual dari 100%: daya fisi < 1% dalam 90 s, panas peluruhan tersisa', () => {
  const r = new Reactor({ scenario: 'full' });
  run(r, 5);
  r.scram('manual', 'operator');
  const res = trace(r, 120, 10);
  console.log('    ' + HDR + '\n    ' + res.rows.join('\n    '));
  const o = r.read();
  assert(o.powerFis < 1, 'Pfis ' + o.powerFis);
  assert(o.powerTh > 1.5, 'Pth ' + o.powerTh);
  assert(!o.turbineOnline);
  const rt = r.resetTrip();
  assert(rt.ok, rt.msg);
});
test('start-up penuh (target batang 0%): rod block bekerja, tidak pernah mendekati kritis serempak', () => {
  const r = new Reactor({ scenario: 'startup' });
  let maxRho = -1e9, blocks = 0, wasBlock = false;
  const res = trace(r, 900, 30, (rr, t) => {
    if (t < 0.005) rr.setRodTarget(0);
    const o = rr.read();
    maxRho = Math.max(maxRho, o.rho);
    if (o.rodBlock && !wasBlock) blocks++;
    wasBlock = o.rodBlock;
  });
  console.log('    ' + HDR + '\n    ' + res.rows.join('\n    '));
  console.log('    rho maks %s pcm (beta = %s), rod block %d kali, puncak daya %s%%', maxRho.toFixed(0), d.betaPcm.toFixed(0), blocks, res.peak.P.toFixed(1));
  assert(maxRho < 0.75 * d.betaPcm, 'rho maks terlalu tinggi ' + maxRho);
});

console.log('\n[5] Stabilitas numerik');
test('3 jam simulasi dengan aksi acak: semua nilai hingga & dalam batas', () => {
  const r = new Reactor({ scenario: 'normal' });
  let seed = 12345;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  let maxP = 0, maxT = 0, trips = 0;
  for (let k = 0; k < 10800 / 15; k++) {
    if (rnd() < 0.5) r.setRodTarget(rnd());
    if (rnd() < 0.3) r.setFlowTarget(rnd());
    if (rnd() < 0.03) r.scram('manual', 'uji');
    if (r.s.tripped && rnd() < 0.5) { if (r.resetTrip().ok) trips++; }
    run(r, 15);
    const o = r.read(); finite(o);
    maxP = Math.max(maxP, o.powerFis); maxT = Math.max(maxT, o.Tout);
  }
  console.log('    daya fisi maks %s%%, Tout maks %s C, reset trip %d kali', maxP.toFixed(1), maxT.toFixed(1), trips);
  assert(maxP < 130, 'daya maks ' + maxP);
  assert(maxT < 350, 'Tout maks ' + maxT);
});
test('konvergensi langkah waktu: dt 0,01 s vs 0,001 s (transien penarikan batang)', () => {
  const a = new Reactor({ scenario: 'normal' });
  const b = new Reactor({ scenario: 'normal', params: { dt: 0.001 } });
  a.setRodTarget(0.15); b.setRodTarget(0.15);
  run(a, 60); run(b, 60);
  const pa = a.read().powerTh, pb = b.read().powerTh;
  console.log('    P(60 s): dt=0,01 -> %s%%, dt=0,001 -> %s%%', pa.toFixed(3), pb.toFixed(3));
  assert(Math.abs(pa - pb) < 0.5);
});

console.log(failures ? `\n${failures} uji GAGAL` : '\nSemua uji lulus');
process.exit(failures ? 1 : 0);
