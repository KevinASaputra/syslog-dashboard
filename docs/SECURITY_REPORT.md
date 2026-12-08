# Resolusi penghambat rilis dan rotasi kredensial

## Audit dependensi

`bun audit --json` awal mengembalikan satu advisori kritis, tiga tinggi, dan tiga sedang. Setelah memperbarui `bun.lock`, perintah yang sama keluar `0` dan mengembalikan `{}`. Daftar di bawah memakai hasil registry dan jalur dependensi dari lockfile serta `bun why`. Penilaian paparan didasarkan pada jalur kode aplikasi dan penggunaan paket yang ditemukan.

| Paket dan tingkat | Terpasang sebelum → sesudah | Rentang terdampak dan patch | Jenis dan jalur | Paparan pada aplikasi |
| --- | --- | --- | --- | --- |
| `shell-quote` · kritis | `1.9.0` → `1.12.0` | `>=1.8.4 <1.11.0`, patch `1.11.0`. [GHSA-pqg4-j6r4-53mv](https://github.com/advisories/GHSA-pqg4-j6r4-53mv) | Transitive development. Root → `concurrently` → `shell-quote`. | Dipakai untuk perintah pengembangan yang ditetapkan di `package.json`. Tidak ditemukan input HTTP, Syslog, atau SNMP yang diteruskan ke jalur CLI tersebut. |
| `drizzle-orm` · tinggi | `0.45.1` → `0.45.2` | `<0.45.2` pada seri stabil dan `>=1.0.0-beta.2 <1.0.0-beta.20` pada beta, patch `0.45.2` dan `1.0.0-beta.20`. [GHSA-gpj5-g38j-94v9](https://github.com/advisories/GHSA-gpj5-g38j-94v9) | Langsung di `@syslog/database`. | Migrator dan definisi skema memakai Drizzle. Nilai dari form dan filter dashboard masuk sebagai parameter query. Audit kode tidak menemukan penggunaan input pengguna sebagai identifier Drizzle. |
| `nanoid` · tinggi | `3.3.16` → `3.3.18` | `<3.3.18` dan `>=4.0.0 <5.1.6`, patch `3.3.18` dan `5.1.6`. [GHSA-2v37-7h3g-55p8](https://github.com/advisories/GHSA-2v37-7h3g-55p8) | Transitive. Web → Next atau `@tailwindcss/postcss` → `postcss` → `nanoid`. | Dipakai di pipeline CSS. Tidak ditemukan jalur yang memberikan ukuran generator custom dari pengguna aplikasi. |
| `source-map-js` · tinggi | `1.2.1` → `1.2.2` | `>=1.0.0 <1.2.2`, patch `1.2.2`. [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q) | Transitive. Web → Next atau Tailwind → `postcss` atau `@tailwindcss/node` → `source-map-js`. | Kompilasi CSS dapat membaca source map. Aplikasi tidak menyediakan unggahan atau pemrosesan source map melalui endpoint pengguna. |
| `baseline-browser-mapping` · sedang | `2.10.43` → `2.11.0` | `>=2.0.0 <2.11.0`, patch `2.11.0`. [GHSA-w5vr-8v7q-w6rv](https://github.com/advisories/GHSA-w5vr-8v7q-w6rv) | Transitive. Web → Next → `baseline-browser-mapping`. | Pemetaan target browser memakai konfigurasi toolchain. Parameter dari pengguna dashboard tidak diteruskan ke fungsi pemetaan. |
| `postcss` · sedang | `8.5.20` terpengaruh, `8.5.23` juga terpasang → `8.5.26` | `<=8.5.22`, patch `8.5.23`. [GHSA-fxqj-rqcc-2cmp](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp) | Transitive. Web → `@tailwindcss/postcss` atau Next → `postcss`. | Toolchain memproses CSS repo. Aplikasi tidak menerima CSS atau source map arbitrer dari form atau Syslog. |
| `esbuild` · sedang | `0.18.20` terpengaruh, `0.25.12` juga terpasang → `0.25.12` | `<=0.24.2`, patch `0.25.0`. [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) | Transitive development. Database → `drizzle-kit` → `@esbuild-kit/esm-loader` → `@esbuild-kit/core-utils` → `esbuild`. Drizzle Kit juga membawa versi yang lebih baru. | Tooling Drizzle memakai transformasi modul. Server development aplikasi dijalankan Next.js, dan repo tidak menjalankan server bawaan esbuild. |

Override root `shell-quote`, `postcss`, dan `esbuild` mengganti pin atau rentang lama dari upstream. Pertahankan override hingga upstream menerima versi yang sudah dipatch, lalu audit ulang saat melepasnya. Versi paket yang terpasang berubah. Pengaturan audit tetap memakai semua severity.

## Temuan riwayat Git dan konfigurasi

Pemindaian lokal mencakup seluruh ref yang tersedia dan `HEAD` saat audit, sejumlah 20 commit dan 321 blob teks unik. Output hanya mencatat kategori dan path. Hasil berlaku untuk checkout lokal. Administrator masih perlu memeriksa ref di server Git, fork, arsip CI, cache, dan salinan lain.

| Kategori | Temuan |
| --- | --- |
| Sandi PostgreSQL | `.env.dev` historis memuat satu nilai literal. `.env.example` historis memuat nilai berbeda. Contoh collector historis juga memuat URL dengan target loopback. Cocokkan kategori ini dengan inventaris kredensial tanpa menyalin nilainya ke tiket. |
| `SNMP_CREDENTIAL_KEY` | Satu kunci berformat valid ditemukan pada riwayat `.env.dev`. Nilai yang sama pernah muncul di `.env.example`. Perlakukan sebagai bocor bila pernah dipakai. |
| SNMPv2c community, SNMPv3 autentikasi dan privasi | Tidak ditemukan nilai deployment pada riwayat lokal yang diperiksa. Kandidat literal dalam uji SNMP adalah fixture sintetis. |
| Rahasia lain | Pemindaian nama variabel rahasia dan pola umum token provider atau private key tidak menemukan nilai deployment tambahan dalam cakupan lokal. |

`.env`, `.env.*`, dan `.secrets/` diabaikan Git. `.env.example` tetap dapat dilacak sebagai template. Build context utama juga mengecualikan file env dan direktori `.secrets`. Build context agen memakai daftar file yang diizinkan. Web dan poller menerima kunci saat runtime. Community lab berasal dari secret Compose khusus profil development. Jalankan `docker compose config --quiet` saat validasi dan batasi akses ke Docker serta file env.

## Tindakan manual administrator

1. Buka tiket insiden terbatas. Identifikasi environment, backup, dan image yang dibuat sejak nilai historis masuk ke Git. Cocokkan dengan inventaris pengelola rahasia. Periksa alert secret scanning di server Git serta ref, fork, cache, dan arsip yang bisa diakses. Batasi akses salinan yang terekspos dan gunakan proteksi push untuk mencegah kebocoran baru. Perubahan riwayat Git dan pencabutan kredensial memerlukan persetujuan terpisah.
2. Jadwalkan maintenance dan cadangkan database dengan `pg_dump -Fc`. Uji hasil restore pada database terisolasi. Simpan backup terenkripsi. Simpan kunci lama dan baru di pengelola rahasia terpisah dari backup. Pertahankan kunci lama selama backup masih bergantung padanya.
3. Putar kunci SNMP mengikuti prosedur di bawah. Jika backup atau ciphertext mungkin sudah diakses bersama kunci bocor, koordinasikan pemilik perangkat untuk mengganti community dan passphrase read-only yang terdampak setelah mendapat izin. Masukkan pengganti melalui dashboard HTTPS dan konfirmasi polling. Rotasi kunci hanya mengganti enkripsi di database.
4. Rotasi sandi PostgreSQL yang pernah digunakan dengan role administrator lewat prompt privat `psql` `\password nama_role` atau lewat pengelola database. Untuk pergantian tanpa jeda, siapkan login pengganti dengan membership runtime yang sama, perbarui rahasia dan verifikasi koneksi web, poller, collector, serta migrator sesuai role masing-masing. Cabut akses login lama setelah ada persetujuan. Pada pergantian sandi untuk role yang sama, hentikan klien yang terdampak lebih dulu. Mengubah `POSTGRES_PASSWORD` di Compose saja tidak mengubah sandi role pada volume PostgreSQL yang sudah diinisialisasi.

### Menjalankan rotasi kunci SNMP

Jalankan dari root repo di host administrasi yang disetujui. Gunakan role yang berhak membaca dan memperbarui kolom ciphertext dan mengambil lock pada `public.devices`. Pastikan `DATABASE_URL` atau pengaturan PostgreSQL dari pengelola rahasia menuju database yang benar, dan migrasi `0007` sudah terpasang. Kedua file key harus berisi satu kunci 32-byte dalam Base64 atau Base64URL. Ekspor file melalui pengelola rahasia ke lokasi privat di luar repo, gunakan mode `0600` atau `0400` pada Unix, dan batasi ACL Windows ke akun yang menjalankan rotasi. Argumen CLI hanya memuat path file.

```powershell
# Isi dengan nama database dan path file yang sudah disiapkan pengelola rahasia.
$dbName = 'nama-database-yang-disetujui'
$oldKeyFile = 'C:\lokasi-privat\snmp-old.key'
$newKeyFile = 'C:\lokasi-privat\snmp-new.key'
bun run db:rotate-snmp-credentials --database $dbName --old-key-file $oldKeyFile --new-key-file $newKeyFile --dry-run
```

1. Periksa jumlah perangkat dan nilai yang lolos dry-run di salinan database. Ulangi dry-run di target ketika maintenance telah dimulai. Mode default juga dry-run. Kegagalan dekripsi menandakan kunci yang berbeda atau data rusak. Hentikan dan telusuri sumbernya sebelum melanjutkan.
2. Hentikan web, semua poller, dan penulis lain yang bisa mengubah konfigurasi perangkat. Jika collector menulis `last_log_at` ke `devices`, jadwalkan dampak lock atau jeda collector. Siapkan kunci baru untuk semua replica web dan poller. Jalankan apply hanya setelah database dan jumlah dry-run disetujui.

```powershell
bun run db:rotate-snmp-credentials --database $dbName --old-key-file $oldKeyFile --new-key-file $newKeyFile --apply
```

3. Apply mengambil lock untuk memblokir perubahan `devices` selama transaksi, memvalidasi semua ciphertext dengan kunci lama sebelum penulisan, lalu memverifikasi data tersimpan dengan kunci baru sebelum commit. Community, secret autentikasi, secret privasi, dan baris nonaktif dicakup. Nilai `NULL` tetap `NULL`. Output berisi jumlah atau kode galat. `55P03` menunjukkan lock belum didapat, sehingga administrator perlu mengidentifikasi penulis aktif sebelum retry.
4. Setelah apply melaporkan berhasil, pakai dry-run terbalik untuk memastikan kunci baru membaca seluruh data. Atur `SNMP_CREDENTIAL_KEY` baru untuk web dan seluruh poller, lalu mulai kembali layanan. Uji login dan polling SNMPv2c serta SNMPv3 pada perangkat yang mendapat izin. Simpan kedua versi kunci selama periode pemulihan.

```powershell
bun run db:rotate-snmp-credentials --database $dbName --old-key-file $newKeyFile --new-key-file $oldKeyFile --dry-run
```

### Pemulihan dan rollback

- Jika apply gagal sebelum commit, pertahankan konfigurasi kunci yang sebelumnya berlaku. Jalankan dry-run dengan arah lama → baru untuk memastikan ciphertext tetap bisa dibaca.
- Jika koneksi putus saat commit dan hasilnya tidak diketahui, biarkan layanan berhenti. Jalankan dry-run dengan masing-masing arah. Arah yang berhasil menunjukkan kunci yang membaca data. Jika keduanya gagal pada database yang berisi kredensial, periksa identitas database dan pulihkan backup ke salinan terisolasi sebelum memilih tindakan.
- Untuk rollback setelah commit, hentikan kembali penulis, lakukan dry-run terbalik, lalu jalankan `--apply` terbalik. Setelah verifikasi, atur `SNMP_CREDENTIAL_KEY` lama pada semua layanan sebelum restart. Bila kunci lama dianggap bocor, pilih kunci pemulihan baru yang disetujui sebagai tujuan re-enkripsi. Backup harus dipasangkan dengan kunci saat dibuat.

## Validasi pada infrastruktur target

Suite workspace mencatat 77 tes lulus, termasuk rotasi pada data sintetis, rollback setelah kegagalan SQL, dan rotasi balik. Chrome memverifikasi HTTP `404` yang menampilkan pesan serta indikator daftar saat query tertahan. Keempat target image produksi berhasil dibangun secara lokal dan 30 pemeriksaan lab SNMP lulus. [Laporan pengujian](TEST_REPORT.md)

Administrator infrastruktur perlu memverifikasi image rilis dan dependensinya, identitas database, backup dan restore, role database, HTTPS dan cookie sesi, health check serta shutdown layanan, aturan firewall, dan koneksi UDP dari sumber poller. Pemilik jaringan JAPFA perlu mengizinkan satu perangkat pilot, menyetujui IP sumber, dan memvalidasi Counter64 serta dua observasi bandwidth dari perangkat tersebut. Tahap ini memerlukan lingkungan dan izin target. [Panduan deployment](DEPLOYMENT_GUIDE.md) · [Verifikasi perangkat fisik](SNMP_PROTOCOL_MIGRATION.md#verifikasi-perangkat-fisik)
