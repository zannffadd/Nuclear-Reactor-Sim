# ReaktorSim PWR — Simulator Reaktor Nuklir Edukatif

Website interaktif yang mensimulasikan reaktor air bertekanan (PWR) secara sederhana untuk pembelajaran:
reaksi fisi berantai, batang kendali, pendingin, umpan balik suhu, sistem proteksi (SCRAM), dan
konversi panas menjadi listrik.

> **Penting:** semua parameter, konstanta, dan hasil bersifat **ilustratif**. Simulator ini bukan alat
> desain, analisis keselamatan, atau prediksi operasi reaktor nyata.

## Cara menjalankan

1. Buka file `index.html` langsung di browser modern (Chrome, Edge, Firefox, atau Safari).
2. Tidak perlu server maupun instalasi. Tanpa internet pun tetap berjalan (font akan memakai font sistem).

Ingin satu file saja untuk dibagikan? Jalankan `node tools/build.js`, lalu bagikan `dist/index.html`.

## Fitur

| Bagian | Isi |
|---|---|
| Dashboard | Kondisi reaktor (subkritis/kritis/superkritis/trip), k-eff, reaktivitas, daya, suhu, populasi neutron, aliran, daya listrik, periode |
| Visualisasi | Skema PWR hidup (SVG) dengan 11 komponen yang dapat diklik, serta animasi partikel reaksi berantai (Canvas) |
| Panel kontrol | Slider batang kendali dan aliran pendingin, instrumen daya/suhu/neutron, tombol SCRAM dan reset trip, annunciator |
| Live monitoring | 4 grafik real-time (Chart.js), indikator kondisi, neraca reaktivitas, tabel data, log kejadian, salin data ke Excel |
| Komponen reaktor | Fungsi dan prinsip kerja 8 komponen utama + 3 pendukung, terhubung ke skema |
| Learning center | Fisi, reaksi berantai, moderator, neutron tertunda, umpan balik, kurva-S, panas peluruhan, eksperimen, persamaan & asumsi |

Skenario siap pakai: operasi normal (~70%), daya penuh, start-up dari subkritis, dan gangguan pompa pendingin mati.

## Struktur proyek

```
reaktor-sim/
├── index.html              Struktur halaman + semua teks (komponen, learning center)
├── css/style.css           Tema gelap, tata letak responsif
├── js/
│   ├── physics.js          Model fisika (murni, tanpa DOM): kinetika titik, termal, proteksi
│   ├── format.js           Format angka gaya Indonesia
│   ├── schematic.js        Skema PWR (SVG) yang beranimasi dan dapat diklik
│   ├── particles.js        Animasi partikel reaksi berantai (logika + penggambaran)
│   ├── charts.js           Riwayat data dan grafik Chart.js
│   ├── ui.js               Penghubung DOM: kontrol, instrumen, panel info, tabel, log
│   ├── main.js             Titik masuk dan loop requestAnimationFrame
│   └── vendor/chart.umd.min.js   Chart.js 4.4.1 (lisensi MIT)
├── tests/physics.test.js   Uji otomatis model fisika (Node.js)
├── tools/build.js          Penggabung menjadi satu file HTML
└── package.json            Skrip `npm test` dan `npm run build`
```

## Model fisika (ringkas)

- **Kinetika titik** dengan 6 kelompok neutron tertunda (data U-235 termal, β = 0,0065, Λ = 2×10⁻⁵ s),
  diintegrasikan dengan Euler implisit (Δt = 0,01 s) sehingga stabil untuk sistem yang kaku.
- **Reaktivitas** = reaktivitas bawaan − nilai batang (kurva-S) + umpan balik Doppler (−2,5 pcm/K)
  + umpan balik moderator (−20 pcm/K).
- **Termal 2 simpul**: bahan bakar dan pendingin teras; suhu masuk 290 °C dijaga tetap.
- **Pompa** dengan inersia (coastdown roda gila) dan **sirkulasi alami** minimum.
- **Panas peluruhan** 5 kelompok (pendekatan kurva Way–Wigner).
- **Proteksi**: SCRAM otomatis (fluks ≥110%, suhu keluar ≥340 °C, rasio daya/aliran ≥1,4) dan
  interlock rod block (periode < 10 s). Turbin ikut trip saat reaktor trip.

Semua parameter ada di objek `PARAMS` pada `js/physics.js`; skenario ada di `SCENARIOS`.

## Pengujian

```
node tests/physics.test.js      (atau: npm test)
```

Uji mencakup kesetimbangan 70% dan 100%, respons batang dan aliran, SCRAM, start-up dengan rod block,
skenario pompa mati (suhu tetap di bawah titik jenuh), 3 jam aksi acak tanpa nilai tak hingga, dan
konvergensi langkah waktu (Δt 0,01 s vs 0,001 s).

## Mengembangkan lebih lanjut

- **Menambah skenario**: tambahkan entri di `SCENARIOS` (`js/physics.js`) dan `<option>` di `#scenarioSel` (`index.html`).
- **Mengubah parameter reaktor**: ubah `PARAMS`; reaktivitas bawaan dan nilai batang dihitung ulang otomatis di `derive()`.
- **Menambah komponen**: tambahkan kartu di bagian Komponen (`index.html`), entri di `COMPS`, dan bentuknya di `build()` pada `js/schematic.js`, lalu baris data langsung di `liveRows()` (`js/ui.js`).

## Batasan model

Reaktor dianggap satu titik (tanpa distribusi ruang); tidak ada xenon/samarium, boron, atau deplesi bahan
bakar; tekanan dan suhu masuk tetap; tidak ada pendidihan; turbin dan generator disederhanakan; animasi
partikel adalah ilustrasi, bukan simulasi Monte Carlo transport neutron.
