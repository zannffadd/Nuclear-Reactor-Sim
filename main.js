/*!
 * ReaktorSim — main.js
 * Titik masuk aplikasi: membuat model, skema, animasi, grafik, dan UI,
 * lalu menjalankan satu loop requestAnimationFrame untuk semuanya.
 */
(function (root) {
  'use strict';
  var RS = root.RS, doc = root.document, F = RS.fmt;
  function $(id) { return doc.getElementById(id); }

  function start(data) {
    var app = {
      model: new RS.physics.Reactor({ scenario: 'normal' }),
      running: true,
      speed: 1,
      vis: { mimic: true, core: true, charts: true }
    };

    // Pulihkan keadaan bila halaman dimuat ulang oleh editor (hot reload)
    if (data && data.model && app.model.restore(data.model)) {
      app.speed = data.speed || 1;
      app.running = data.running !== false;
    }

    app.schematic = new RS.Schematic($('mimic'), {
      onSelect: function (key, el) { app.ui.openInfo(key, el, false); }
    });
    app.chainSim = new RS.ChainSim();
    app.chainSim.setMacro(app.model.read());
    app.chainView = new RS.ChainView($('coreCanvas'), app.chainSim);
    app.charts = new RS.MonitorCharts({ power: $('chPower'), temp: $('chTemp'), neu: $('chNeu'), flow: $('chFlow') });
    app.ui = new RS.UI(app);

    app.logOp = function (text) { app.ui.log(app.model.s.t, 'op', text); };

    app.start = function () {
      if (app.running) return;
      app.running = true;
      app.ui.setRunning(true);
      app.logOp('Simulasi dijalankan.');
    };
    app.pause = function () {
      if (!app.running) return;
      app.running = false;
      app.ui.setRunning(false);
      app.logOp('Simulasi dijeda.');
    };
    app.reset = function (key) {
      key = key || app.model.scenario;
      app.model.reset(key);
      app.charts.clear();
      app.chainSim.setMacro(app.model.read());
      app.chainSim.seed();
      $('scenarioSel').value = key;
      $('scenarioDesc').textContent = RS.physics.SCENARIOS[key].desc;
      flushEvents();
      app.ui.syncFromModel(app.model.read());
      app.schematic.update(app.model.read(), 0, false, F);
      app.charts.sample(app.model.read());
      app.refreshCharts();
    };
    app.loadScenario = function (key) {
      app.reset(key);
      app.logOp('Skenario diganti: ' + RS.physics.SCENARIOS[key].label + '.');
    };
    app.setSpeed = function (v) {
      app.speed = v;
      app.logOp('Kecepatan simulasi diatur ke ' + v + '×.');
    };
    app.scram = function () {
      if (app.model.scram('manual', 'manual')) { flushEvents(); app.ui.render(app.model.read(), app.running); }
    };
    app.resetTrip = function () {
      var r = app.model.resetTrip();
      flushEvents();
      app.ui.render(app.model.read(), app.running);
      return r;
    };
    app.refreshCharts = function () { app.charts.render(app.model.s.t); };

    function flushEvents() {
      var ev = app.model.drainEvents();
      for (var i = 0; i < ev.length; i++) app.ui.log(ev[i].t, ev[i].kind, ev[i].text);
    }

    // Tampilan hanya digambar bila terlihat di layar (hemat CPU/baterai)
    if ('IntersectionObserver' in root) {
      var watch = function (el, key) {
        var io = new IntersectionObserver(function (en) { app.vis[key] = en[0].isIntersecting; }, { rootMargin: '80px' });
        io.observe(el);
        return io;
      };
      app.obsMimic = watch($('mimic'), 'mimic');
      app.obsCore = watch($('coreCanvas'), 'core');
      app.obsCharts = watch(doc.querySelector('.charts'), 'charts');
    }
    if ('ResizeObserver' in root) {
      app.obsResize = new ResizeObserver(function () { app.chainView.resize(false); app.coreDirty = true; });
      app.obsResize.observe($('coreCanvas'));
    } else {
      root.addEventListener('resize', function () { app.chainView.resize(false); });
    }

    // Keadaan awal UI
    $('scenarioSel').value = app.model.scenario;
    $('scenarioDesc').textContent = RS.physics.SCENARIOS[app.model.scenario].desc;
    var speedSel = $('speedSel');
    speedSel.value = String(app.speed);
    app.ui.setRunning(app.running);
    flushEvents();
    app.logOp('Simulasi dimulai. Geser batang kendali atau aliran pendingin untuk mulai bereksperimen.');
    app.ui.syncFromModel(app.model.read());
    app.schematic.update(app.model.read(), 0, false, F);
    app.charts.sample(app.model.read());
    app.refreshCharts();

    // Loop utama
    var last = performance.now(), acc = { ui: 0, mimic: 0, chart: 0, core: 0 };
    function frame(now) {
      var dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (app.running) {
        app.model.advance(dt * app.speed);
        flushEvents();
      }
      var o = app.model.read();
      if (app.running) app.charts.sample(o);

      acc.core += dt;
      if (app.vis.core && (app.running || app.coreDirty || acc.core > 0.25)) {
        app.chainSim.setMacro(o);
        if (app.running) app.chainSim.update(dt);
        app.chainView.render(dt, app.running);
        app.coreDirty = false; acc.core = 0;
        if (app.running) {
          var r = app.chainSim.rates();
          if ((app.frameN = (app.frameN || 0) + 1) % 12 === 0) {
            $('csN').textContent = app.chainSim.N.length;
            $('csFis').textContent = F.n1(r.fis);
            $('csRod').textContent = F.n1(r.rod);
            $('csLeak').textContent = F.n1(r.loss);
          }
        }
      }
      acc.mimic += dt;
      if (app.vis.mimic && acc.mimic >= 1 / 30) { app.schematic.update(o, acc.mimic, app.running, F); acc.mimic = 0; }
      acc.ui += dt;
      if (acc.ui >= 0.1) { app.ui.render(o, app.running); acc.ui = 0; }
      acc.chart += dt;
      if (acc.chart >= 0.25 && app.vis.charts && app.running) { app.charts.render(o.t); acc.chart = 0; }
      root.requestAnimationFrame(frame);
    }
    root.requestAnimationFrame(frame);

    // Simpan keadaan agar tidak hilang saat halaman diperbarui oleh editor
    try {
      if (root.claude && root.claude.hot && root.claude.hot.snapshot) {
        root.claude.hot.snapshot(function () { return { model: app.model.serialize(), speed: app.speed, running: app.running }; });
      }
    } catch (err) { /* opsional */ }

    RS.app = app;
    return app;
  }

  try {
    if (root.claude && root.claude.hot && root.claude.hot.ready) root.claude.hot.ready(start);
    else start((root.claude && root.claude.hot && root.claude.hot.data) || {});
  } catch (err) {
    start({});
  }
})(typeof self !== 'undefined' ? self : this);
