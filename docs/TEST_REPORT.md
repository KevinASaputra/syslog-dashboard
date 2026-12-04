# Laporan verifikasi akhir syslog-dashboard

**Keputusan rilis: NO-GO.** Build bersih, migrasi, dan alur inti bekerja di lab. Kredensial lama masih terdapat dalam riwayat Git. Audit lockfile menemukan tujuh advisori. Uji browser masih menemukan layar kosong pada rute perangkat yang mengembalikan `404` dan tidak adanya indikator loading saat navigasi lambat. Aksi edit serta hapus perangkat belum ditemukan di checkout yang diuji.

Verifikasi berlangsung pada 1–2 Desember 2026 WIB di Windows 11. Docker Engine `29.6.1` berjalan dalam mode Linux/amd64 dengan Compose `5.3.0`. Suite akhir memakai Bun `1.3.14` dan PostgreSQL `17.12` di container tmpfs terpisah. E2E memakai stack `syslog-snmp-final-verify` dengan database lab, agen Net-SNMP, dan perangkat sintetis. Verifikasi aplikasi memakai Chrome headless. Pengujian mencakup build image produksi dan satu smoke test web mode produksi yang menggunakan database lab.

## Jumlah pengujian

| Kelompok | Dijalankan | Lulus | Gagal | Dilewati |
| --- | ---: | ---: | ---: | ---: |
| Suite workspace, 20 file | 63 | 63 | 0 | 0 |
| Smoke SNMPv3 final, pemeriksaan `PASS` skrip | 13 | 13 | 0 | 0 |
| Syslog E2E | 7 | 7 | 0 | 0 |
| Restart, pemulihan, dan idempotensi | 6 | 6 | 0 | 0 |
| Validasi aplikasi di Chrome | 13 | 11 | 2 | 2 |
| Backup dan restore PostgreSQL | 1 | 1 | 0 | 0 |
| Smoke server web mode produksi | 1 | 1 | 0 | 0 |
| **Total** | **104** | **102** | **2** | **2** |

Suite workspace mencakup tes unit, integrasi SNMPv3 melalui socket UDP, integrasi lease dan penyimpanan poller, serta integrasi PostgreSQL untuk role, pagination, dan retensi. Jumlah skenario memakai hasil akhir tiap pemeriksaan. Uji ulang skenario yang sama, lint, typecheck, build, dan audit dependensi dicatat terpisah. Harness Chrome melaporkan 12 assertion lulus dan satu gagal. Skenario navigasi lambat dicatat gagal pada tabel karena indikator loading tidak tampil meskipun navigasi selesai.

## Pemeriksaan workspace dan Docker

| Pemeriksaan | Hasil aktual |
| --- | --- |
| Typecheck | Enam workspace lulus, yaitu web, collector, poller, core, database, dan SNMP. |
| Lint | Exit `0` dengan tiga peringatan `noImportantStyles` dalam aturan CSS reduced-motion. |
| Format dan whitespace | `biome format .` dan `git diff --check` keluar `0`. Empat file metadata migrasi telah diformat. |
| Compose dan image | Konfigurasi development, overlay lab, dan production valid. Build `--no-cache` berhasil untuk image development bersama, agen Net-SNMP, serta empat image aplikasi produksi. Image web produksi dibangun ulang setelah perbaikan form. Layanan aplikasi lab kembali memakai satu tag image development bersama. |
| Startup dan jaringan | PostgreSQL serta agen SNMP berstatus `healthy`. Migrasi selesai dengan exit `0`. Web, collector, dan dua poller berjalan pada jaringan proyek. Web dan dua port UDP yang diterbitkan menggunakan loopback host. Database lab tidak membuka port host. |
| Migrasi dan kompatibilitas | Journal lab berisi **7** migrasi dari `0000` sampai `0006`. Menjalankan ulang migrasi berhasil. Suite memverifikasi migrasi in-place pada fixture lama, pagination cursor, hak akses terbatas, dan retensi untuk baris sintetis. |
| Backup dan restore | `pg_dump -Fc` serta `pg_restore --exit-on-error` berhasil. Sumber dan tujuan menghasilkan **7 migrasi, 1 perangkat, 6 log, 2 sampel, dan 3 sesi**. Keduanya database sintetis dalam PostgreSQL sementara. |
| Verifikasi panduan | Smoke PowerShell SNMPv3, probe UDP Windows, contoh Syslog di panduan, dan query journal dijalankan di lab. Contoh Syslog menghasilkan satu baris dengan severity 5 dan MSGID `DEMO`. |

## SNMPv3 end-to-end

- `snmpget` membaca nama, deskripsi, dan uptime. `snmpwalk` membaca counter masuk dan keluar 64-bit. Opsi `authPriv` memakai SHA-256 dan AES-128. User agen hanya memiliki akses baca. Jalur Windows melalui UDP `127.0.0.1:1161` lulus. Mode `authNoPriv` juga lulus pada suite integrasi socket.
- Pada run lab pertama, dua perangkat uji didaftarkan melalui form web. Uji ulang final memakai kedua fixture yang sama. PostgreSQL menyimpan ciphertext untuk dua passphrase dan poller berhasil memakainya untuk mengambil sampel. Passphrase salah menghasilkan transport `reachable`, autentikasi `failed`, dan metrik `unavailable`.
- Cuplikan persistensi awal memuat **152 sampel sistem** dan **304 sampel dengan kedua counter 64-bit**. Interface `lo` dan `eth0` terpantau. **124 dari 124** sampel laju masuk yang diperiksa cocok dengan delta counter dibagi selang observasi. Pengujian Chrome mengonfirmasi tabel status, counter, bandwidth, dan uptime.
- Pada penghentian agen, poller kemudian mencatat `unreachable` dan `request_timeout`. Setelah recreation, engine ID tetap sama dan boot counter final naik **4 menjadi 5**. Polling pulih dan menyimpan sampel parsial. Empat sampel sistem parsial terlihat pada cuplikan awal. Suite socket juga menguji kehilangan respons dan exception varbind secara terkontrol.

Agen mengukur container Debian dan resource Linux yang terlihat dari container. Metrik fisik Windows memerlukan observasi host tersendiri.

## Syslog dan reliabilitas

Lab menerima dan menyimpan **1.004 dari 1.004 datagram** dalam **20 batch**, termasuk **1.000** pesan burst yang dikirim dalam **866 ms**. Puncak antrean **100 pesan**. Tidak ada retry, drop, atau batch tersisa pada skenario tersebut. RFC 3164 dan RFC 5424 terurai, termasuk MSGID, structured data, dan konversi zona waktu. Timestamp rusak dan structured data tidak lengkap disimpan sebagai `NULL` pada kolom terkait dengan data mentah tetap tersedia. Filter severity dan hostname serta cursor dua arah bekerja pada dashboard.

| Pengujian reliabilitas | Bukti |
| --- | --- |
| Shutdown web | Setelah perbaikan, exit `0` dalam **374 ms**. Halaman login kembali HTTP `200` setelah start. |
| Shutdown collector | **12 pesan tertunda** tercatat di PostgreSQL sebelum exit `0`. Antrean dan batch aktif menjadi nol tanpa drop. |
| Shutdown poller | Event `shutdown_requested` dan `shutdown_completed` muncul sebelum exit `0` dalam **260 ms**. Suite integrasi membuktikan pembatalan request dan pelepasan lease. |
| Restart PostgreSQL | Kedua worker menyambung kembali tanpa restart proses. **6 dari 6** pesan pascapemulihan tersimpan dan sampel SNMP baru muncul dalam **14,8 detik** setelah database sehat. Satu datagram saat outage hilang setelah retry habis. |
| Failover dan polling ganda | Replika kedua menyimpan sampel ketika replika pertama dihentikan. Cuplikan sebelumnya dengan kedua poller aktif berisi **89 poll** dengan timestamp unik. Setelah restart database, cuplikan **5 poll** mempunyai jarak minimum **15,056 detik** pada interval 15 detik. |
| Tulis ulang batch | Dua penulisan bersamaan dan satu retry berurutan dengan ID sama menghasilkan **satu baris**. Datagram UDP baru memiliki ID sendiri meskipun payload identik. |

Pada percobaan restart database pertama, agen telah kehilangan endpoint jaringan Docker. Collector pulih, tetapi sampel SNMP baru tertunda. Recreation agen memulihkan DNS dan koneksi poller. Uji restart database diulang setelah polling agen sehat dan lulus.

### Load Syslog tambahan

Benchmark terpisah memakai PostgreSQL 18.4 lokal dengan fixture sintetis.

| Skenario | Dikirim | Tersimpan | Drop antrean | Tersimpan per detik |
| --- | ---: | ---: | ---: | ---: |
| Batch 1 | 12.000 | 10.870 | 1.130 | 868 |
| Batch 256 | 12.000 | 12.000 | 0 | 5.096 |
| Antrean dibatasi 128 saat penulisan sengaja ditahan | 4.000 | 128 | 3.872 | 346 |

Batch 256 memenuhi beban yang diuji tanpa broker. Kapasitas pada beban produksi, durasi outage yang bisa ditoleransi, dan target kehilangan UDP tetap memerlukan pengukuran dengan pola trafik deployment. [Runbook collector](../apps/collector/README.md)

## Validasi aplikasi

- Login benar dan salah, pengalihan pengunjung anonim, logout, invalidasi cookie lama, akses admin, akses operator, dan pembatasan viewer lulus. Operator mendaftarkan perangkat disposable melalui browser dan satu baris terkonfirmasi pada database. IP tidak valid dan IP duplikat menampilkan pesan form. Submit langsung oleh viewer tidak menulis data.
- Daftar perangkat menampilkan **10 + 2** data uji melalui pagination bernomor. Syslog menampilkan **10 + 10** pesan unik melalui cursor. Filter, hasil kosong, serta tabel metrik SNMP lulus.
- Saat latensi browser ditambah, navigasi selesai tanpa indikator loading. Pada rute detail perangkat yang tidak ditemukan, server mengembalikan HTTP `404`, tetapi Chrome development menampilkan layar kosong. Percobaan fallback rute dan fallback tingkat aplikasi tidak memperbaiki repro dan telah dibuang.
- Skenario edit dan hapus perangkat dilewati karena tidak ditemukan aksi atau rute aplikasi yang mendukungnya. Perangkat sintetis dan akun uji tetap terbatas pada database lab.
- Smoke server mode produksi mengonfirmasi GET login `200`, POST login `303`, atribut cookie `Secure`, `HttpOnly`, `SameSite=Lax`, dan dashboard terautentikasi `200`. Respons ID perangkat tidak valid adalah `404`. Markup awalnya juga belum memuat pesan kesalahan yang terlihat. HTTPS melalui reverse proxy dan tampilan browser mode produksi belum diuji.

## Bug yang ditemukan dan diperbaiki

| Bug atau ketidaksesuaian | Perbaikan dan verifikasi |
| --- | --- |
| Wrapper development tidak meneruskan SIGTERM. Web, collector, dan poller keluar `137`. | Compose menjalankan proses langsung dari direktori workspace masing-masing. Uji ulang menghasilkan exit `0` pada ketiganya. [Compose development](../compose.dev.yaml) |
| Viewer, IP invalid, dan IP duplikat menerima HTTP `500` dari aksi registrasi. | Server mengembalikan redirect yang aman. Dashboard menampilkan penolakan akses atau pesan yang sesuai. Ketiga probe HTTP berubah menjadi `303` dan data yang ditolak tidak tersimpan. [Registrasi perangkat](../apps/web/src/app/dashboard/devices/actions.ts) |
| Smoke test web lab mencari impor relatif dari direktori kerja baru yang keliru. | Smoke web dijalankan dengan `-w /app`. Smoke final exit `0`. Panduan akun admin dan jumlah migrasi diperbarui. [Skrip lab SNMPv3](../infrastructure/snmp-agent/lab.ps1) |
| Empat file metadata Drizzle tidak lulus format. | Snapshot `0004`, `0005`, `0006`, dan journal diformat. Suite serta uji migrasi ulang lulus. [Metadata Drizzle](../packages/database/drizzle/meta) |

## Keamanan dan penghambat rilis

- `HEAD` dan commit lama memuat nilai password PostgreSQL dan kunci enkripsi SNMP pada `.env.dev`. Penghapusan file sudah tercatat di Git index, dan template working tree telah mengosongkan nilai kunci. Salinan lama tetap ada di riwayat. Jika nilai pernah digunakan, rotasi kredensial. Pergantian kunci SNMP perlu rencana re-enkripsi atau registrasi ulang agar ciphertext lama tetap dapat dipulihkan sesuai prosedur.
- `bun audit` keluar `1` dengan **1 kritis, 3 tinggi, dan 3 sedang**. Kritis adalah `shell-quote` melalui tooling development `concurrently`. Tinggi mencakup `drizzle-orm`, `nanoid`, serta `source-map-js`. Sedang mencakup `postcss`, `baseline-browser-mapping`, serta `esbuild`. Ini merupakan hasil audit lockfile. Eksploitabilitas pada deployment tertentu belum diuji. [Advisori Drizzle ORM](https://github.com/advisories/GHSA-gpj5-g38j-94v9) · [Advisori shell-quote](https://github.com/advisories/GHSA-pqg4-j6r4-53mv)
- Least privilege terbukti pada tes role PostgreSQL. Compose memakai akun bootstrap jika login terpisah belum diisi. Verifikasi grant, TLS, firewall UDP, dan backup pada target deployment masih diperlukan. Lab hanya menerbitkan port uji ke loopback. Retensi deployment tetap opt-in dengan dry-run sebagai default. [Panduan deployment](DEPLOYMENT_GUIDE.md)
- Saat review, branch `package/snpm-V3-development` berada 10 commit di depan referensi upstream lokal dan workspace belum bersih. File migrasi, lease, skrip lab, serta bagian implementasi lain masih belum terlacak. Build teruji berasal dari workspace ini. Reproduksi dari checkout rilis yang bersih belum dapat dinyatakan lulus.
- Edit dan hapus perangkat, indikator loading, dan tampilan fallback `404` tetap terbuka. Web, collector, dan poller belum memiliki healthcheck aplikasi.

## Konsumsi resource Docker

Snapshot `docker compose stats --no-stream` pada **2 Desember 2026 15:17:56 WIB**, dengan dua poller, agen aktif, dan beban lab ringan. Jumlah RAM enam container berjalan sekitar **454,9 MiB**. Kolom limit Docker menampilkan **7,604 GiB**. Nilai CPU adalah cuplikan sesaat. Network dan block I/O bersifat kumulatif sejak container yang bersangkutan mulai.

| Container | CPU | RAM | Network masuk / keluar | Block baca / tulis | PID |
| --- | ---: | ---: | --- | --- | ---: |
| Web | 0,00% | 346,2 MiB | 70,9 kB / 84,2 kB | 0 B / 249 MB | 59 |
| PostgreSQL | 0,15% | 31,73 MiB | 4,74 MB / 2,46 MB | 49,2 kB / 6,68 MB | 9 |
| Collector | 0,56% | 15,99 MiB | 3,85 kB / 3,06 kB | 0 B / 0 B | 17 |
| Poller 1 | 2,11% | 28,42 MiB | 128 kB / 204 kB | 0 B / 332 kB | 17 |
| Poller 2 | 1,85% | 27,55 MiB | 154 kB / 230 kB | 0 B / 332 kB | 15 |
| Agen SNMP | 0,00% | 5,00 MiB | 69,7 kB / 155 kB | 0 B / 61,4 kB | 1 |

Ukuran yang dilaporkan Docker untuk image development bersama **1,37 GB**, agen **197 MB**, web production **328 MB**, poller production **245 MB**, collector production **244 MB**, dan migrator production **244 MB**. Layer dapat dipakai bersama sehingga ukuran tersebut tidak dapat langsung dijumlahkan menjadi penggunaan disk. Migrator sudah berhenti saat snapshot.

## Pesan commit yang disarankan

```text
fix(docker): deliver SIGTERM to development services
fix(web): show device registration errors without returning 500
fix(snmp-lab): run the web smoke test from the workspace root
chore(database): format Drizzle migration metadata
docs: record end-to-end verification and deployment runbooks
```

Verifikasi berlangsung di lab. Tidak ada commit, push, merge, perubahan perangkat produksi, atau penghapusan volume yang sudah ada.
