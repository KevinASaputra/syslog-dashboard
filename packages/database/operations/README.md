# Operasi PostgreSQL Phase 6

Untuk rotasi kunci kredensial SNMP, gunakan prosedur backup, verifikasi, dan rollback yang dijelaskan di runbook. [Rotasi kredensial SNMP](../../../docs/SECURITY_REPORT.md#menjalankan-rotasi-kunci-snmp)

## Migrasi indeks dan pagination

Migrasi `0006_history_indexes` menambah tiga indeks B-tree. Indeks
`logs_received_cursor_idx` dan `logs_severity_received_cursor_idx` memasok urutan
`(received_at, id)` untuk hasil terbaru dan filter severity. Indeks
`poll_samples_retention_idx` memasok urutan `(sampled_at, id)` untuk maintenance.
Indeks lama dan isi tabel dipertahankan. Indeks waktu sistem dan interface yang sudah
ada tetap melayani query detail perangkat.

Pagination Syslog menggunakan **Newest**, **Newer**, dan **Older**, dengan filter
severity, pencarian fragmen IP/hostname, dan ukuran halaman yang sama. Cursor
menyimpan waktu UTC sampai mikrodetik dan UUID agar timestamp yang sama tidak
menyebabkan baris terlewat. Tautan lama dengan `?page=N` membuka halaman terbaru.
Daftar perangkat tetap memakai pagination bernomor.

Untuk database pengembangan, jalankan `bun run db:migrate` dari root dengan
`.env.dev` yang sesuai. Compose menjalankan migrasi melalui layanan `migrate`.
Migrasi biasa membangun indeks secara transaksional dan dapat menahan penulisan
selama build. Batas tunggu perolehan lock adalah lima detik.

Untuk tabel produksi besar, ukur durasi di hasil restore dan siapkan backup.
DBA dapat membuat indeks berikut terlebih dahulu dengan sesi `psql` autocommit.
Jalankan masing-masing statement di luar transaksi.

```sql
CREATE INDEX CONCURRENTLY logs_received_cursor_idx ON public.logs (received_at, id);
CREATE INDEX CONCURRENTLY logs_severity_received_cursor_idx
  ON public.logs (severity, received_at, id);
CREATE INDEX CONCURRENTLY poll_samples_retention_idx ON public.poll_samples (sampled_at, id);

SELECT c.relname, i.indisvalid, i.indisready, pg_get_indexdef(i.indexrelid)
FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
WHERE i.indexrelid IN ('public.logs_received_cursor_idx'::regclass,
  'public.logs_severity_received_cursor_idx'::regclass,
  'public.poll_samples_retention_idx'::regclass);
```

Periksa bahwa definisi sesuai dan kedua flag bernilai benar. Build concurrent yang
terputus perlu ditinjau dan dibangun ulang oleh DBA sebelum lanjut. Jalankan migrasi
Drizzle setelah ketiga indeks siap untuk mencatat versi `0006` di journal. Tetap
siapkan jendela singkat untuk lock metadata saat Drizzle menjalankan migrasi.

## Role dan kredensial

Gunakan satu login migrasi yang memiliki database aplikasi dan objek yang dikelola
Drizzle. Gunakan login berbeda untuk web, collector, poller, dan maintenance.
File [runtime-grants.sql](runtime-grants.sql) membuat grup `NOLOGIN` dan hanya
memberi hak pada tabel serta kolom yang diperlukan query saat ini. Jalankan file
tersebut setelah migrasi sebagai administrator role yang juga berwenang atas
objek aplikasi. File mencabut hak `CREATE` skema `public` dari `PUBLIC` di
database aplikasi. Tinjau grant eksplisit atau keanggotaan lain yang sudah ada
jika memakai nama role lama.

| Grup | Akses yang diperlukan |
| --- | --- |
| `syslog_web` | Membaca kolom dashboard, autentikasi dan manajemen akun, registrasi perangkat. Kolom ciphertext SNMP bisa ditulis saat registrasi. |
| `syslog_collector` | Menulis log dan memperbarui `devices.last_log_at`. |
| `syslog_poller` | Membaca konfigurasi SNMP, mengelola lease, dan menulis inventaris, sampel, serta event perangkat. |
| `syslog_maintenance` | Membaca ID dan timestamp serta menghapus baris di tiga tabel retensi. |

Buat login baru tanpa atribut superuser atau keanggotaan tambahan. Gunakan
`\password` di `psql` agar kata sandi tidak dimasukkan ke skrip atau riwayat
perintah.

```sql
CREATE ROLE syslog_migrate_login LOGIN;
\password syslog_migrate_login
```

Pada instalasi baru, jadikan login migrasi sebagai owner database aplikasi sebelum
migrasi pertama. Untuk instalasi yang tabelnya sudah dimiliki pengguna bootstrap,
rencanakan pemindahan ownership dalam jendela perubahan tersendiri. Jalankan
perintah berikut di database aplikasi yang sudah diverifikasi. Contoh memakai nama
database `syslog`. File grant dan migrasi tidak melakukan perpindahan ownership.

```sql
BEGIN;
ALTER DATABASE syslog OWNER TO syslog_migrate_login;
ALTER SCHEMA public OWNER TO syslog_migrate_login;
ALTER SCHEMA drizzle OWNER TO syslog_migrate_login;
ALTER TYPE public.device_type OWNER TO syslog_migrate_login;
ALTER TYPE public.user_role OWNER TO syslog_migrate_login;
ALTER TABLE public.devices OWNER TO syslog_migrate_login;
ALTER TABLE public.logs OWNER TO syslog_migrate_login;
ALTER TABLE public.interfaces OWNER TO syslog_migrate_login;
ALTER TABLE public.poll_samples OWNER TO syslog_migrate_login;
ALTER TABLE public.device_events OWNER TO syslog_migrate_login;
ALTER TABLE public.users OWNER TO syslog_migrate_login;
ALTER TABLE public.sessions OWNER TO syslog_migrate_login;
ALTER TABLE drizzle.__drizzle_migrations OWNER TO syslog_migrate_login;
COMMIT;
```

Setelah menjalankan `psql -X -v ON_ERROR_STOP=1 -f packages/database/operations/runtime-grants.sql`,
buat login untuk setiap grup sebagai administrator.

```sql
CREATE ROLE syslog_web_login LOGIN IN ROLE syslog_web;
CREATE ROLE syslog_collector_login LOGIN IN ROLE syslog_collector;
CREATE ROLE syslog_poller_login LOGIN IN ROLE syslog_poller;
CREATE ROLE syslog_maintenance_login LOGIN IN ROLE syslog_maintenance;
\password syslog_web_login
\password syslog_collector_login
\password syslog_poller_login
\password syslog_maintenance_login
```

Jika akses `CONNECT` database sudah ditutup, berikan akses hanya ke login tersebut
dan login migrasi. Konfigurasikan kedua nilai `*_DB_USER` dan `*_DB_PASSWORD` untuk
masing-masing `MIGRATION`, `WEB`, `COLLECTOR`, dan `POLLER` di file runtime Compose.
Konfigurasi lama masih bisa memakai `POSTGRES_*` melalui fallback. Selesaikan
konfigurasi semua pasangan untuk mengaktifkan pemisahan role. Untuk proses yang
berjalan langsung di host, isi `DATABASE_URL` atau `POSTGRES_*` per proses.
Jalankan CLI retensi dengan login maintenance. Setelah setiap perubahan query,
uji grant menggunakan login layanan sebelum rollout.

## Retensi dan sesi kedaluwarsa

Tidak ada jadwal atau layanan retensi yang aktif secara default. Tetapkan kebijakan
yang disetujui per tabel. Angka di bawah adalah contoh untuk **dry-run**.

```powershell
$env:DB_RETENTION_SYSLOG_DAYS = '30'
$env:DB_RETENTION_SNMP_DAYS = '90'
$env:DB_RETENTION_SESSION_DAYS = '7'
$env:DB_RETENTION_BATCH_SIZE = '1000'
$env:DB_RETENTION_MAX_BATCHES = '10'
bun run db:retention --dry-run
```

Nilai kosong menonaktifkan tabel terkait. Syslog memakai `received_at`, SNMP memakai
`sampled_at`, dan sesi memakai `expires_at`. Nilai sesi `0` berarti sesi yang sudah
kedaluwarsa pada saat eksekusi. Riwayat event perangkat memiliki siklus hidup terpisah.
Dry-run mencetak cutoff dan jumlah baris yang memenuhi syarat melalui SELECT.
`bun run db:retention` juga memakai mode dry-run.

Setelah memeriksa hasil dan backup, jalankan `bun run db:retention --apply` hanya
untuk penghapusan yang sudah disetujui. Mode apply memakai satu advisory lock dan
melakukan commit setiap batch. Default membatasi penghapusan hingga 10.000 baris
per tabel per eksekusi. Batch sebelumnya tetap terkomit jika batch berikutnya
gagal. Ulangi dry-run untuk menghitung sisa. PostgreSQL dapat memakai ulang ruang
setelah vacuum. Ukuran file di disk tidak selalu langsung menyusut.

## Pengukuran, pertumbuhan, dan partisi

Fixture berisi 250.000 log dan 300.000 sampel SNMP. Pengukuran memakai PostgreSQL 18.4
lokal pada Windows. Skrip `EXPLAIN (ANALYZE, BUFFERS)` memisahkan query lama dan
keyset sehingga waktu count tidak dijumlahkan dengan waktu halaman.
Migrasi dan tes integrasi Phase 6 juga lulus pada PostgreSQL 17.12 di Docker.

| Query | Hasil pengukuran lokal |
| --- | --- |
| `COUNT(*)` lama | 39,7 ms, membaca seluruh 250.000 entri indeks. |
| Halaman lama dengan `OFFSET 200000` | 166,2 ms, membaca 200.027 entri dari indeks waktu. |
| Halaman keyset pada kedalaman sama | 5,2 ms, memilih 26 kunci dengan Index Only Scan lalu mengambil payload halaman saja. |
| Keyset dengan severity | 4,0 ms dan memakai indeks gabungan severity. |
| 20 sampel sistem per perangkat | 0,15 ms dengan indeks parsial yang sudah ada. |
| 1.000 kandidat retensi SNMP | 55,3 ms sebelum indeks dan 0,19 ms setelahnya. |

Ulangi pengukuran di database lokal kosong bernama `phase6_bench` setelah migrasi.
Gunakan profil data produksi untuk mengukur pencarian fragmen IP/hostname yang
jarang cocok. Pencarian fragmen masih dapat memindai semua baris. Evaluasi
`pg_trgm` bila hasil produksi menunjukkan kebutuhan yang jelas.

```powershell
psql -X -v ON_ERROR_STOP=1 -d phase6_bench -f packages/database/operations/benchmark-fixture.sql
psql -X -v ON_ERROR_STOP=1 -d phase6_bench -f packages/database/operations/explain.sql
```

Untuk menguji grant, cursor, dan retensi dengan PostgreSQL, migrasikan database
lokal kosong bernama `phase6_test` atau `phase6_test_<suffix>`. Gunakan URL database
uji tersebut pada `PHASE6_TEST_DATABASE_URL`, lalu jalankan
`bun test scripts/phase6.integration.test.ts`. Akun uji perlu membuat grup role
dan mengubah role sesi. Tes memasukkan fixture dan menghapus hanya sebagian
baris fixture melalui mode apply. Gunakan database baru untuk pengujian berikutnya.

Ukuran terukur termasuk tabel, indeks, dan TOAST adalah 707,9 byte per log dan
346,2 byte per sampel. Proyeksi mengasumsikan 1 log per detik per perangkat,
1 sampel sistem dan 24 sampel interface setiap 60 detik. Perkiraan penyimpanan
menggunakan contoh 30 hari Syslog dan 90 hari SNMP. Angka ini bukan default retensi.

| Perangkat | Log per hari | Sampel per hari | GiB per hari | GiB dengan retensi contoh |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 864.000 | 360.000 | 0,69 | 27,54 |
| 50 | 4.320.000 | 1.800.000 | 3,43 | 137,68 |
| 100 | 8.640.000 | 3.600.000 | 6,86 | 275,35 |
| 500 | 43.200.000 | 18.000.000 | 34,28 | 1.376,76 |

Ukuran aktual dipengaruhi panjang payload, jumlah interface, tingkat polling,
retensi, dan bloat. Siapkan ruang terpisah untuk WAL, backup, ruang kerja
build indeks, dan lonjakan ingest.

Partisi belum diterapkan. Evaluasi range partition UTC pada `received_at` dan
`sampled_at` ketika volume aktual mendekati skenario 50 perangkat ke atas atau
maintenance menjadi mahal. Partisi mingguan atau harian dapat diuji pada volume
yang lebih besar. Ukur pruning pada query yang memakai rentang waktu, jumlah
partisi yang tersentuh oleh pencarian fragmen, dan latensi insert. PostgreSQL
mensyaratkan kolom partisi disertakan pada primary key atau unique constraint.
Sebelum pindah, desain ulang jaminan unik ID dan `ON CONFLICT (id)` collector
serta lookup payload cursor, uji backfill dan rollback di database bayangan.
Detach partisi untuk arsip hanya setelah prosedur pemulihan diuji.
[Dokumentasi partisi PostgreSQL](https://www.postgresql.org/docs/17/ddl-partitioning.html)

## Backup dan pemulihan

Gunakan alat klien yang kompatibel dengan versi server. Atur `PGHOST`, `PGPORT`,
`PGUSER`, dan `PGPASSFILE` melalui lingkungan yang disetujui. Gunakan akun backup
yang berwenang membaca seluruh objek aplikasi. Untuk server remote, aktifkan
verifikasi TLS sesuai kebijakan lingkungan. Backup berisi data operasional,
hash password, serta ciphertext SNMP, sehingga perlu ruang penyimpanan privat
dan terenkripsi. Simpan `SNMP_CREDENTIAL_KEY` secara terpisah di pengelola rahasia.

Contoh PowerShell memakai file custom format. Gunakan direktori backup yang sudah
disetujui. `pg_dump` menulis file langsung agar stream biner aman di Windows.

```powershell
$source = 'syslog'
$target = 'syslog_restore_drill_' + (Get-Date -Format 'yyyyMMdd_HHmmss')
$backupDir = Resolve-Path -LiteralPath (Read-Host 'Direktori backup privat di luar repositori')
$dump = Join-Path $backupDir ($target + '.dump')
pg_dump -Fc --lock-wait-timeout=5s -d $source -f $dump
if ($LASTEXITCODE -ne 0) { throw 'pg_dump gagal' }
Get-FileHash -Algorithm SHA256 -LiteralPath $dump
pg_restore -l $dump
if ($LASTEXITCODE -ne 0) { throw 'Arsip tidak dapat dibaca' }

createdb $target
if ($LASTEXITCODE -ne 0) { throw 'Database tujuan baru tidak dapat dibuat' }
pg_restore --exit-on-error --single-transaction --no-owner --no-acl -d $target $dump
if ($LASTEXITCODE -ne 0) { throw 'Restore gagal' }
psql -X -v ON_ERROR_STOP=1 -d $target -c 'SELECT (SELECT count(*) FROM logs) AS logs, (SELECT count(*) FROM poll_samples) AS samples, (SELECT count(*) FROM drizzle.__drizzle_migrations) AS migrations;'
```

Gunakan login migrasi atau akun restore yang ditunjuk untuk membuat objek dengan
owner yang benar. Role global dan kredensial dikelola terpisah dari `pg_dump`.
Terapkan ulang grant di hasil restore, jalankan pemeriksaan migrasi, login dengan
akun uji, dan verifikasi daftar Syslog serta sampel perangkat sebelum cutover.
Bandingkan jumlah baris dengan snapshot atau manifest backup jika sumber masih menerima penulisan.
Drill lokal memulihkan 250.000 log, 300.000 sampel, dan tujuh entri journal
dari arsip custom berukuran 37.021.352 byte.
Untuk target pemulihan waktu tertentu, gunakan backup fisik dan arsip WAL yang
dioperasikan terpisah dari dump logis.
[Dokumentasi pg_dump PostgreSQL](https://www.postgresql.org/docs/17/app-pgdump.html)
