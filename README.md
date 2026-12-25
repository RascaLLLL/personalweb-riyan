# HeyRiyan's Planet 🪐

Portfolio 3D berbentuk planet mini. Pengunjung jalan-jalan di planet, mampir ke tiap bangunan buat lihat profil.

Ada dua halaman:

- `/` – versi 3D (planet). Kalau browser nggak support WebGL, otomatis dilempar ke versi classic.
- `/classic.html` – versi biasa: portfolio 1 halaman yang rapi, cepat, ramah HP & SEO. Ditautkan dari intro, tombol **2D** di HUD, dan peta.

## Jalanin

```bash
npm install
npm run dev      # buka http://localhost:5173
npm run build    # hasil di folder dist/ (siap deploy ke Vercel)
```

## Kontrol

| Aksi | Laptop | HP |
| --- | --- | --- |
| Jalan / lari | WASD atau panah / tahan Shift | joystick |
| Lompat | Space | tombol Jump |
| Lihat sekeliling | drag | drag |
| Buka tempat | E, Enter, atau klik bangunannya | tap |
| Zoom | scroll | cubit |
| **Lihat seluruh planet** | scroll mundur terus, G, atau tombol Globe | cubit terus, atau tombol Globe |
| Di mode globe | drag = putar, klik tanah = mendarat, klik bangunan = ke sana | sama |
| Siang / sunset / malam | T atau tombol Day | tombol Day |
| Peta | M | tombol Map |

Ada 12 bintang emas tersembunyi. Progress disimpan selama tab masih dibuka.

## Deploy

Project Vercel: `heyriyan` → https://heyriyan.vercel.app

```bash
npx vercel          # preview dulu
npx vercel --prod   # langsung ke domain utama
```

## Ganti isi profil

Semua teks diambil dari [`data/profile.json`](data/profile.json). Edit file itu aja, nggak perlu ubah kode.
Gambar project ada di `public/images/` (field `image`), foto di field `photo`. Gambar preview saat link di-share: `public/og.jpg`.
Isi `url` tiap project biar tombol **View project** aktif. Kedua versi (3D & classic) baca file yang sama.

## Peta planet

| Tempat | Isi | Lokasi |
| --- | --- | --- |
| 🚀 Landing pad | titik mulai | kutub utara |
| 🏠 About Me (rumah) | about, pendidikan, statistik | utara |
| 🌳 Skill Tree | core skill (buah), tech stack (kubus) | utara |
| 🏢 Career HQ | pengalaman kerja | utara |
| ⛰️🚗🛡️📡🍔 | 5 project, tiap project punya objek sendiri | sepanjang khatulistiwa |
| 🏆 Hall of Fame | sertifikat | selatan |
| 📮 Let's Connect | kontak & sosmed | selatan |
| ✨ ??? | rahasia 🤫 | kutub selatan |
| 🏞️ Sungai & danau | sungai melingkar di utara (3 jembatan), 2 danau di selatan | — |

## Struktur kode

- `src/main.js` – renderer, loading model, kamera (jalan & globe), gesture, loop, klik/travel
- `src/assets.js` – daftar & loader model KayKit (`place()` buat naruh model dengan ukuran tertentu)
- `src/planet.js` – bentuk planet, region warna (`BIOMES`), jalan setapak, sungai & danau (air nggak bisa diseberangi kecuali lewat jembatan)
- `src/nature.js` – pohon, semak, bunga, jamur, ilalang, teratai, jembatan, lentera, pelangi, awan, kunang-kunang
- `src/sky.js` – warna langit & cahaya siang/sunset/malam
- `src/quest.js` – bintang emas & confetti
- `src/life.js` – hewan: domba, kelinci, ayam, bebek, ikan, kupu-kupu, burung, balon udara (klik hewan = lompat + ❤)
- `src/stations.js` – posisi & model semua bangunan
- `src/player.js` – karakter Rogue + animasi + jalan di permukaan bola
- `src/ui.js` – panel info, peta quick travel, progress, toast
- `src/input.js` – keyboard + joystick HP
- `src/classic.js` / `src/classic.css` – versi classic
- `public/models/kaykit/` – model 3D (format `.gltf` dengan data biner di dalamnya)
- `scripts/pack_models.py` – jalankan setelah nambah model baru: masukin isi `.bin`/`.glb` ke dalam `.gltf`.
  Ini penting karena ekstensi download manager (mis. IDM di Brave/Chrome) suka nyegat file `.bin`, bikin modelnya gagal dimuat.

## Kredit

Model 3D: [KayKit](https://kaylousberg.com/game-assets) oleh Kay Lousberg – lisensi CC0 (bebas dipakai, kredit opsional, file `LICENSE.txt` ada di tiap folder).
