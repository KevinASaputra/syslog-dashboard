# Pemecahan masalah syslog-dashboard

Contoh menggunakan array `$lab` dari panduan deployment dan proyek development terisolasi. Periksa nama proyek dan konteks Docker sebelum menghentikan atau membuat ulang layanan. [Panduan deployment](DEPLOYMENT_GUIDE.md)

## Stack gagal mulai

| Gejala | Pemeriksaan dan pemulihan |
| --- | --- |
| Docker daemon tidak bisa diakses | Jalankan `docker version` dan `docker context show`. Periksa Docker Desktop dan gunakan mode Linux containers. |
| Compose menolak `!override` atau `!reset` | Periksa versi dengan `docker compose version`. Lab memakai fitur penggabungan overlay yang tersedia mulai Compose v2.24.4. |
| Port sudah dipakai atau ditolak Windows | Pilih port web lab lain melalui `-WebPort` saat membuat env baru. Pastikan UDP `1161` tersedia sebelum memulai agen. Untuk PostgreSQL fixture, gunakan port loopback dinamis dengan `127.0.0.1::5432`. Port statis `55439` ditolak pada host saat verifikasi final. |
| Layanan `migrate` berhenti | `Exited (0)` adalah akhir normal pekerjaan migrasi. Bila kode keluar berbeda, periksa log migrasi, health PostgreSQL, hak migrator, dan lock indeks. |
| Web atau worker berstatus `Up` tetapi permintaan belum berhasil | Status `Up` menunjukkan proses berjalan. Uji `/login`, kirim satu Syslog fixture, dan periksa sampel SNMP. Tunggu kompilasi rute pertama pada Next.js development. |
| Windows menerima respons HTTP kosong dari web lab | Bandingkan akses host dengan `docker @lab exec -T web bun -e "console.log((await fetch('http://127.0.0.1:3000/login')).status)"`. Jika internal mengembalikan `200`, periksa binding TCP host dan forwarding Docker Desktop. Uji akses UDP SNMP secara terpisah dengan opsi `-VerifyWindowsEndpoint`. |
| Ada lebih dari satu image development di Docker Desktop | Compose memakai satu tag lokal bersama bagi `migrate`, web, collector, dan poller. Container yang belum dibuat ulang dapat tetap menunjuk ID image sebelumnya. Cek kolom `IMAGE` pada `docker @lab ps --all`. PostgreSQL dan agen memakai image terpisah. |

```powershell
docker @lab config --quiet
docker @lab ps --all
docker @lab logs --tail 60 migrate postgres
docker @lab exec -T postgres psql -X -U phase4lab -d phase4lab -Atc 'SELECT count(*) FROM drizzle.__drizzle_migrations'
```

Periksa database dan role tujuan sebelum mencoba ulang migrasi. Migrasi `0006` membuat indeks secara transaksional. Untuk tabel besar, ikuti opsi build concurrent dan verifikasi indeks yang dijelaskan di runbook PostgreSQL. [Operasi PostgreSQL](../packages/database/operations/README.md#migrasi-indeks-dan-pagination)

## Agen SNMP sehat tetapi poller gagal

Tes internal agen memakai endpoint lokal sehingga status sehat agen bisa tetap muncul ketika koneksi Docker ke poller terputus. Gejala ini teramati setelah restart Docker Desktop. Periksa IP dan alias jaringan di proyek yang tepat, lalu buat ulang container agen bila endpoint hilang.

```powershell
$labProject = 'syslog-snmp-lab'
docker network inspect "${labProject}_syslog_network" --format '{{range .Containers}}{{println .Name}}{{end}}'
docker @lab port --protocol udp snmp-agent 161
docker @lab exec -T snmp-agent snmp-lab-query v2c get udp:snmp-agent:161 .1.3.6.1.2.1.1.5.0
docker @lab exec -T snmp-agent snmp-lab-query v3 get udp:snmp-agent:161 .1.3.6.1.2.1.1.5.0
docker @lab up -d --no-build --force-recreate --wait snmp-agent
```

Gunakan nama proyek yang sama dengan nilai `-p` saat mengisi `$labProject`. Endpoint poller di Docker adalah `snmp-agent:161/udp`. Endpoint Windows adalah `127.0.0.1:1161/udp`. Setelah agen hidup, tunggu `next_poll_at` perangkat. Retry memakai backoff sehingga waktu pulih dapat melebihi interval polling biasa. Recreation memakai volume agen yang sama untuk mempertahankan ID engine dan kredensial terlokalisasi.

| Status atau gejala | Arti dan pemeriksaan |
| --- | --- |
| `reachable` dan autentikasi `failed` | Agen SNMPv3 menjawab dengan penolakan yang dapat dikonfirmasi. Periksa security name, security level, protokol, passphrase, dan user terlokalisasi. |
| `request_timeout` atau `poll_timeout` dan autentikasi `not_applicable` | SNMPv2c belum mendapat balasan yang dapat dipakai. Community salah, agen offline, atau UDP terblokir dapat memberi gejala yang sama. Bandingkan dengan probe read-only dari jaringan poller sebelum mengganti community. |
| `unreachable` dengan `network` | Periksa DNS, alias Docker, port UDP, firewall, dan rute ke agen. |
| `response` | Transport `reachable` menunjukkan PDU yang diterima tetapi permintaannya bermasalah. Transport `unknown` pada SNMPv2c dapat berarti versi, community, atau tipe PDU balasan tidak sesuai. Cocokkan konfigurasi agen dan versi yang tersimpan. |
| `partial` | Poller menerima sebagian metrik atau informasi antarmuka. Periksa dukungan MIB, read view, timeout, dan exception varbind. Sampel valid tetap disimpan. |
| `SNMP_LAB_COMMUNITY` kosong atau ditolak | Jalankan `Init` dengan file env lab lama untuk menambahkan community yang belum ada. Nilai yang disediakan harus sepanjang 16–64 karakter ASCII berupa huruf, angka, garis bawah, atau tanda hubung. Gunakan file env dan proyek yang sama saat `Up`. |
| Counter ada, laju belum muncul | Bandwidth memerlukan dua observasi yang sebanding. Restart, reset counter, dan perubahan state interface dapat membuat laju sementara kosong. |
| Uptime/aktivitas berbeda dari Task Manager | Agen mengukur resource Linux yang terlihat dari container. Gunakan alat pemantauan Windows untuk resource fisik host. |

Skrip web smoke perlu bekerja dari `/app` karena import fixture relatif terhadap root workspace. Gunakan `lab.ps1 -Action Smoke` versi saat ini. Untuk akun admin lab yang dibuat manual, jalankan `docker @lab exec web bun scripts/create-admin.ts` dari terminal privat.

## Datagram Syslog atau sampel tidak masuk

1. Konfirmasi port dengan `docker @lab port --protocol udp collector 5514`. Overlay lab standar menghapus publish collector. Tambahkan overlay loopback dari panduan untuk mengirim dari Windows.
2. Periksa `ingestion_metrics` pada collector. Bandingkan `received`, `accepted`, `persisted`, `droppedQueueFull`, `droppedDatabase`, dan `droppedShutdown`. `received` menghitung pesan yang sudah mencapai aplikasi. Bandingkan dengan jumlah yang dikirim untuk melihat kemungkinan packet loss sebelumnya.
3. Saat PostgreSQL sedang pulih, kirim fixture baru dan tinjau `batch_unconfirmed` serta `poll_cycle_failed`. Pada uji penghentian database, satu datagram saat outage tetap hilang setelah retry habis. Sesudah database sehat, collector dan poller menyambung lagi tanpa restart worker.
4. Jika timestamp pengirim kosong, periksa format payload. Timestamp rusak dipertahankan sebagai `NULL` dengan pesan mentah tetap tersimpan. RFC 3164 memakai tahun terdekat dan `SYSLOG_RFC3164_OFFSET_MINUTES`. Syslog dashboard mengurutkan berdasarkan waktu diterima.
5. Saat deployment ulang, lihat event `shutdown_requested` dan `shutdown_completed` di worker. Kode keluar `137` setelah tenggat menunjukkan proses dihentikan paksa. Compose development menjalankan proses aplikasi langsung agar menerima `SIGTERM`.

Deduplikasi menyasar retry batch dengan ID baris yang sama. Dua kiriman UDP dengan isi identik mendapat ID masing-masing. Untuk SNMP, lease dan token pemilik mengendalikan perolehan dan penulisan dari worker yang bersaing.

## Login, izin, dan tampilan dashboard

- Di produksi gunakan URL HTTPS yang menuju reverse proxy. Cookie sesi mode produksi memakai atribut `Secure`. Bila logout, sesi di server juga dicabut.
- Jika viewer membuka form registrasi, dashboard memberi tahu bahwa akses operator diperlukan. Aksi tulis di server memeriksa role secara terpisah.
- Jika form registrasi kembali ke halaman yang sama, baca pesan di atas form. Periksa IP duplikat, rentang interval, dan parameter SNMP. Input rahasia serta nilai yang diketik tidak disertakan dalam URL redirect.
- Jika halaman **Edit device** gagal setelah upgrade, periksa migrasi `0008` dan akses baca view `device_credential_presence` untuk role web. Biarkan kolom sandi kosong saat hanya mengganti pengaturan biasa. [Panduan migrasi protokol SNMP](SNMP_PROTOCOL_MIGRATION.md)
- Jika daftar Syslog kosong, bersihkan filter dan buka **Newest**. Pada halaman perangkat, periksa kata pencarian, status polling, dan waktu sampel terbaru.
- URL perangkat yang tidak ditemukan mengembalikan HTTP `404` dengan pesan **Device not found** dan tautan ke daftar. Daftar perangkat menampilkan **Loading devices…** saat query tertahan. Jika masih terlihat layar kosong, periksa versi image web yang dijalankan. [Laporan pengujian](TEST_REPORT.md)

## Rahasia dan artefak uji

Gunakan `docker compose config --quiet`. Saat membagikan diagnosis, kirim nama event atau kode status yang diperlukan. File env, output konfigurasi lengkap, cookie, kredensial, dump, serta isi Syslog mentah dapat memuat data sensitif. Jika kredensial dari riwayat Git pernah dipakai, gunakan prosedur rotasi dan pemulihan yang menjaga data dan kunci backup. [Runbook keamanan](SECURITY_REPORT.md)
