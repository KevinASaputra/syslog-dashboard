# Migrasi protokol SNMP

Pembimbing magang JAPFA meminta SNMPv2c menjadi protokol monitoring utama. Perangkat baru kini memilih SNMPv2c secara default. Operator dapat memilih SNMPv3 untuk agen yang menggunakannya. Perangkat yang sudah terdaftar tetap memakai SNMPv3.

## Arsitektur dan perilaku polling

Sebelum perubahan, semua perangkat memakai `net-snmp.createV3Session()`. Sekarang registrasi menyimpan versi per perangkat. Poller membaca versi dan kredensial terenkripsi saat memperoleh lease, mendekripsi kredensial yang sesuai, dan membuka sesi `createSession()` dengan `Version2c` atau sesi `createV3Session()`. Kedua versi memakai alur pengumpulan metrik, perhitungan bandwidth, penjadwalan ulang, lease PostgreSQL, dan penyimpanan historis yang sama.

| Aspek | SNMPv2c | SNMPv3 |
| --- | --- | --- |
| Kredensial | Community read-only | Username, protokol dan secret autentikasi, serta privasi sesuai mode |
| Perlindungan jaringan | Community dan lalu lintas dikirim tanpa enkripsi | `authPriv` memberi autentikasi dan enkripsi. `authNoPriv` memberi autentikasi |
| Status autentikasi | `not_applicable` | `authenticated`, `failed` pada penolakan yang dapat dikonfirmasi, atau `unknown` |
| Counter trafik | Counter64 jika diekspos perangkat | Counter64 jika diekspos perangkat |

Timeout dapat berarti community salah, agen offline, atau paket hilang atau terblokir. Balasan dengan versi atau community yang berbeda dicatat sebagai `response` dengan transport `unknown`. Galat dari PDU yang diterima mengonfirmasi transport `reachable`. Poller menyimpan metrik valid ketika sebagian permintaan gagal dan mencatat `partial`. Perangkat dipoll sesuai versi yang tersimpan, termasuk saat retry. [Pemecahan masalah SNMP](TROUBLESHOOTING.md#agen-snmp-sehat-tetapi-poller-gagal)

## Migrasi PostgreSQL dan deployment

- `0007_snmp_protocol_version` memberi semua baris lama versi `v3`, lalu menetapkan default insert `v2c` dan menambah kolom community terenkripsi. Community wajib untuk SNMPv2c dengan polling aktif. Migrasi mempertahankan kredensial SNMPv3, identitas perangkat, riwayat antarmuka, metrik, dan Syslog. [Migrasi 0007](../packages/database/drizzle/0007_snmp_protocol_version.sql)
- `0008_device_credential_presence` memberi formulir edit indikator keberadaan kredensial melalui view PostgreSQL. Role web tetap tidak memiliki akses baca ciphertext. [Migrasi 0008](../packages/database/drizzle/0008_device_credential_presence.sql)

Cadangkan database dan uji pemulihannya pada database terisolasi. Simpan kunci enkripsi secara terpisah. Hentikan perubahan perangkat sebelum rollout. Jalankan migrasi dengan role migrator, terapkan `packages/database/operations/runtime-grants.sql` dengan role administrator jika login runtime dipisah, lalu rilis web dan semua poller sebelum mendaftarkan perangkat SNMPv2c. Periksa satu perangkat SNMPv3 yang telah disetujui terlebih dahulu. [Panduan deployment](DEPLOYMENT_GUIDE.md) · [Backup dan pemulihan PostgreSQL](../packages/database/operations/README.md#backup-dan-pemulihan)

```sql
SELECT snmp_version, snmp_enabled, count(*)
FROM devices GROUP BY snmp_version, snmp_enabled
ORDER BY snmp_version, snmp_enabled;
```

## Pengamanan

Gunakan community unik, kuat, dan read-only serta batasi view MIB sesuai kebutuhan. Tempatkan agen dan poller di VLAN atau jaringan manajemen terisolasi. Batasi UDP port agen di ACL dan firewall ke IP sumber poller yang terlihat oleh perangkat. Gunakan HTTPS untuk dashboard dan SNMPv3 `authPriv` untuk jaringan yang membutuhkan enkripsi SNMP.

Web dan poller berbagi `SNMP_CREDENTIAL_KEY` untuk mengenkripsi dan mendekripsi kredensial. Berikan kunci saat runtime lewat pengelola rahasia. Pertahankan kunci untuk backup yang masih dipakai. Jaga kunci dan kredensial di luar Git, log, URL, dan argumen build Docker. Biarkan kolom rahasia kosong saat mengedit pengaturan biasa agar ciphertext tetap tersimpan.

## Docker dan PowerShell pada Windows

Jalankan dari root repo dengan Docker Desktop pada mode Linux containers. `Init` membuat file env lab terabaikan Git dan menambahkan community pada lab lama tanpa mengganti rahasia yang ada. Gunakan kembali nama proyek, file env, dan volume lab yang sama.

```powershell
$labScript = '.\infrastructure\snmp-agent\lab.ps1'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Init
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Up
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Smoke -VerifyWindowsEndpoint
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Stop
```

Profil `snmp-lab` memakai `snmp-agent:161/udp` dari Docker dan `127.0.0.1:1161/udp` untuk probe Windows. `Smoke` menguji kedua versi, mendaftarkan fixture, dan membuat ulang agen untuk menguji pemulihan. `Stop` mempertahankan volume. Compose produksi mengecualikan agen uji. [Lab SNMP Windows 11](../infrastructure/snmp-agent/README.md)

## Registrasi perangkat

1. Masuk sebagai operator atau admin. Buka **Devices** lalu **Register device**. Masukkan nama, IP inventaris, interval, dan port UDP. Isi **SNMP host or IP** jika endpoint polling berbeda dari IP inventaris.
2. Untuk SNMPv2c, masukkan community dan konfirmasikan bahwa community tersebut read-only. Untuk SNMPv3, isi username, tingkat keamanan, autentikasi, dan opsi privasi jika memilih `authPriv`.
3. Aktifkan polling lalu simpan. Di halaman detail, periksa versi, status, uptime, antarmuka, dan trafik. Bandwidth muncul setelah dua observasi counter yang sebanding. Gunakan **Edit device** untuk perubahan berikutnya. Pergantian versi untuk perangkat aktif memerlukan kredensial versi baru.

## Verifikasi perangkat fisik

1. Gunakan perangkat uji atau perangkat dengan izin eksplisit dari pemilik. Catat IP manajemen, UDP port, protokol, sumber poller, dan antarmuka yang diharapkan. Tinjau agen, view MIB, ACL, dan firewall sebelum polling.
2. Dari jaringan manajemen poller, jalankan `snmpget` untuk `sysName.0`, `sysDescr.0`, dan `sysUpTime.0`, lalu `snmpwalk` untuk IF-MIB dan IF-MIB extension. Muat kredensial melalui konfigurasi dengan izin terbatas. Hindari nilai komunitas atau passphrase dalam argumen CLI dan riwayat terminal.
3. Daftarkan perangkat melalui dashboard. Cocokkan nama, uptime agen, dan status antarmuka dengan inventaris. Verifikasi `ifHCInOctets` dan `ifHCOutOctets` bila didukung. Tunggu dua observasi untuk menilai bandwidth. Simulasikan timeout dan pemulihan pada perangkat uji.

Agen Docker mengukur sistem Linux yang terlihat dari container. Metrik fisik perlu diverifikasi pada perangkat yang bersangkutan.

## Rollback

1. Hentikan web dan seluruh poller saat pergantian versi aplikasi. Catat versi image dan ID perangkat yang aktif, cadangkan database, dan pertahankan `SNMP_CREDENTIAL_KEY`.
2. Utamakan versi sebelumnya yang mendukung skema aditif `0007` dan `0008`. Jika harus memakai poller lama yang hanya mendukung SNMPv3, catat ID SNMPv2c aktif dan nonaktifkan polling pada baris tersebut lewat role berwenang dengan filter `snmp_version='v2c' AND snmp_enabled`. Riwayat dan ciphertext tetap tersimpan. Bekukan registrasi pada web lama sampai default insert `v3` ditetapkan oleh migrator. Web lama mengandalkan default insert, sedangkan skema baru memakai `v2c`.
3. Jika rollback memerlukan skema lama, pulihkan backup sebelum migrasi ke database terisolasi dan uji aplikasi lama terhadap salinan tersebut. Rekonsiliasi semua perubahan sejak backup sebelum mengalihkan layanan. Hindari menghapus kolom atau volume database aktif.
4. Saat kembali ke versi baru, pastikan skema, default `v2c`, grant runtime, dan kunci enkripsi sesuai. Aktifkan kembali perangkat yang dicatat setelah seluruh worker mendukung kedua versi, lalu periksa sampel baru.
