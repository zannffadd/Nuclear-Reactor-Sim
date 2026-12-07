#!/usr/bin/env node
/*
 * Menggabungkan proyek menjadi SATU file HTML mandiri (dist/index.html):
 * CSS dan semua JavaScript (termasuk Chart.js) disisipkan langsung ke dalam halaman,
 * sehingga bisa dibuka tanpa folder lain, misalnya untuk dibagikan atau dipresentasikan offline.
 *   node tools/build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
  const css = fs.readFileSync(path.join(root, href), 'utf8');
  return '<style>\n' + css + '\n</style>';
});
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  const js = fs.readFileSync(path.join(root, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  return '<script>\n' + js + '\n</script>';
});
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out = path.join(root, 'dist', 'index.html');
fs.writeFileSync(out, html);
console.log('Ditulis: ' + path.relative(root, out) + ' (' + (Buffer.byteLength(html) / 1024).toFixed(0) + ' KB)');
