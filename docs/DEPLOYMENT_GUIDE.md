# Panduan deployment syslog-dashboard

Panduan ini mencakup Docker Compose pada Windows 11. Status rilis saat verifikasi terakhir adalah **NO-GO**. Langkah produksi di bawah digunakan setelah penghambat rilis diselesaikan. [Laporan pengujian](TEST_REPORT.md)

Untuk upgrade dari instalasi SNMPv3, lihat urutan migrasi, validasi perangkat, dan rollback. [Panduan migrasi protokol SNMP](SNMP_PROTOCOL_MIGRATION.md)

Sebelum rollout, selesaikan pemeriksaan kredensial historis dan rencanakan rotasi kunci bersama DBA. CLI rotasi memakai dry-run sebagai default dan memerlukan `--apply` untuk penulisan. [Audit keamanan dan runbook rotasi](SECURITY_REPORT.md)

## Lab development

Docker Desktop harus memakai Linux containers. Gunakan Compose v2.24.4 atau lebih baru agar overlay lab dapat menggabungkan port dan nama resource. Bun diperlukan untuk pengujian UDP langsung dari Windows dan untuk suite workspace. Utilitas Net-SNMP tersedia di container agen.

```powershell
docker version
docker compose version
bun --version
bun install --frozen-lockfile

$labScript = '.\infrastructure\snmp-agent\lab.ps1'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Init
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Up
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Smoke -VerifyWindowsEndpoint
```

`Init` membuat file env lokal yang diabaikan Git dengan sandi lab, community SNMPv2c, dan kunci kriptografi acak. Pada lab lama, `Init` menambahkan community yang belum ada sambil mempertahankan kredensial semula. Compose memasang community sebagai secret runtime khusus agen. Simpan file env dan volume agar database, ID engine, serta kredensial terlokalisasi tetap konsisten saat lab dihidupkan kembali. Gunakan `-Project` dan `-EnvFile` yang sama untuk setiap perintah. Host UDP `1161` harus tersedia. Web default memakai `http://127.0.0.1:13000/login`. Healthcheck agen menguji SNMPv2c dan SNMPv3. [Rincian lab SNMP](../infrastructure/snmp-agent/README.md)

| Trafik | Endpoint lab |
| --- | --- |
| Poller Docker ke agen | `snmp-agent:161/udp` |
| Windows ke agen | `127.0.0.1:1161/udp` |
| PostgreSQL dari layanan | `postgres:5432/tcp` pada jaringan proyek |
| Syslog dari container pengujian | `collector:5514/udp` |

Agen menggambarkan container Debian dan resource Linux yang terlihat oleh agen. Pengukuran tersebut tidak mewakili CPU, RAM, disk, atau interface fisik Windows. Overlay lab tidak menerbitkan port collector. Untuk uji UDP dari Windows, simpan overlay berikut dalam file lokal terabaikan bernama `.env.lab-udp.compose.yaml`.

```yaml
services:
  collector:
    ports: !override
      - "127.0.0.1:15515:5514/udp"
```

```powershell
$lab = @('compose','-p','syslog-snmp-lab','--env-file','.env.snmp-lab',
  '-f','compose.yaml','-f','compose.dev.yaml',
  '-f','infrastructure/snmp-agent/compose.lab.yaml',
  '-f','.env.lab-udp.compose.yaml','--profile','snmp-lab')
docker @lab config --quiet
docker @lab up -d --no-build --no-deps collector

$udp = [System.Net.Sockets.UdpClient]::new()
try {
  $udp.Connect('127.0.0.1', 15515)
  $packet = [Text.Encoding]::UTF8.GetBytes('<165>1 - e2e-host dashboard - DEMO [meta@32473 test="yes"] test-deployment-guide')
  [void]$udp.Send($packet, $packet.Length)
} finally { $udp.Dispose() }

docker @lab ps --all
docker @lab exec -T postgres psql -X -U phase4lab -d phase4lab -Atc 'SELECT count(*) FROM drizzle.__drizzle_migrations'
docker @lab stats --no-stream
```

Cari `test-deployment-guide` dengan filter source `e2e-host` dan severity **Notice** di **Syslog events**. Journal saat ini memuat tujuh migrasi, dari `0000` sampai `0006`. Setelah selesai, jalankan `docker @lab stop` untuk menghentikan container dan mempertahankan volume. Perintah `config --quiet` memvalidasi konfigurasi tanpa menampilkan nilai env.

## Suite lokal dengan PostgreSQL terpisah

Jalankan dari root setelah dependensi workspace tersedia. Container di bawah memakai database sementara pada tmpfs, port host yang dipilih Docker, serta autentikasi trust untuk fixture pada loopback. Gunakan khusus pada host pengujian privat. Tes retensi mode apply hanya mengenai baris sintetis yang dibuatnya di database tersebut.

```powershell
$fixture = 'syslog-suite-' + [Guid]::NewGuid().ToString('N').Substring(0,8)
docker run --detach --rm --pull never --name $fixture --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=phase6_test_pg17 postgres:17-alpine
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL fixture gagal dibuat' }
try {
  $port = (docker port $fixture 5432/tcp).Split(':')[-1]
  $deadline = [DateTime]::UtcNow.AddSeconds(30)
  do {
    docker exec $fixture pg_isready -h 127.0.0.1 -U postgres -d phase6_test_pg17
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Milliseconds 500
  } while ([DateTime]::UtcNow -lt $deadline)
  if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL fixture belum siap' }
  $env:DATABASE_URL = "postgresql://postgres@127.0.0.1:$port/phase6_test_pg17"
  $env:PHASE6_TEST_DATABASE_URL = $env:DATABASE_URL
  $env:POLL_TEST_DATABASE_URL = "postgresql://postgres@127.0.0.1:$port/postgres"
  bun --no-env-file run --filter '@syslog/database' db:migrate
  if ($LASTEXITCODE -ne 0) { throw 'Migrasi fixture gagal' }
  bun --no-env-file test
  if ($LASTEXITCODE -ne 0) { throw 'Suite pengujian gagal' }
} finally {
  docker stop $fixture
  Remove-Item Env:DATABASE_URL, Env:PHASE6_TEST_DATABASE_URL, Env:POLL_TEST_DATABASE_URL -ErrorAction SilentlyContinue
}
```

Gunakan sesi PowerShell khusus untuk pengujian di atas. Jalankan `bun run typecheck`, `bun run lint`, dan `bunx --no-install biome format .` untuk pemeriksaan workspace. Gunakan `bun audit` untuk audit lockfile melalui registry.

## Produksi setelah persetujuan rilis

1. Dari template `.env.example`, siapkan konfigurasi produksi di file yang tidak dilacak dan dengan ACL terbatas. Ambil password, kunci enkripsi SNMP, dan sandi login PostgreSQL dari penyimpanan rahasia. Tetapkan `SNMP_CREDENTIAL_KEY` yang sama pada web dan poller. Simpan salinan terproteksi kunci bersama prosedur pemulihan database.
2. Gunakan `compose.yaml`. Container, jaringan, serta volume produksi mempunyai nama tetap. Verifikasi konteks Docker, server, dan volume sebelum menjalankan migrasi. Jalankan backup dengan format custom `pg_dump -Fc` dan uji `pg_restore --exit-on-error` ke database terisolasi. Simpan backup secara terenkripsi. [Prosedur backup dan restore PostgreSQL](../packages/database/operations/README.md#backup-dan-pemulihan)
3. Buat pemilik migrasi dan login runtime terpisah untuk web, collector, serta poller. Terapkan grant setelah objek tersedia dan isi pasangan variabel `*_DB_USER` dan `*_DB_PASSWORD`. Tanpa pasangan tersebut, Compose memakai pengguna bootstrap. Pada upgrade database besar, uji waktu build indeks `0006` di hasil restore dan pertimbangkan build indeks concurrent yang dijelaskan di runbook. [Prosedur role dan migrasi](../packages/database/operations/README.md)
4. Pertahankan web di bind lokal yang dapat dijangkau reverse proxy dan gunakan HTTPS untuk browser, agar cookie sesi `Secure` bekerja pada deployment produksi. Batasi sumber Syslog UDP di firewall atau jaringan manajemen dan akses keluar poller ke target yang disetujui. PostgreSQL produksi hanya tersedia pada jaringan Compose secara default. Biarkan profil agen development tidak aktif.
5. Validasi Compose, bangun image, jalankan migrasi, dan periksa exit code sebelum memulai layanan. Pada upgrade protokol, terapkan `0007` dan `0008` serta grant runtime sebelum memperbarui web dan semua poller. Uji satu perangkat lama yang sudah disetujui sebelum mendaftarkan perangkat SNMPv2c. Sesuaikan nama host dan file env dengan inventaris deployment yang disetujui.

```powershell
$prod = @('compose', '--env-file', '.env.prod', '-f', 'compose.yaml')
docker @prod config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Konfigurasi Compose gagal' }
docker @prod build --no-cache
if ($LASTEXITCODE -ne 0) { throw 'Build image gagal' }
docker @prod up -d --wait postgres
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL gagal menjadi healthy' }
docker @prod up --no-build --no-deps --exit-code-from migrate migrate
if ($LASTEXITCODE -ne 0) { throw 'Migrasi gagal. Periksa log sebelum melanjutkan.' }
# Terapkan dan periksa grant runtime setelah migrasi sebelum memulai aplikasi.
docker @prod up -d --wait web collector poller
docker @prod ps --all
docker @prod logs --tail 50 migrate collector poller web
```

Untuk deployment pertama tanpa akun, gunakan `bun --no-env-file apps/web/scripts/create-admin.ts` dari root workspace pada host administratif. Gunakan koneksi database yang disetujui dan `DATABASE_URL` dari pengelola rahasia. Image web standalone hanya berisi runtime hasil build. Gunakan input interaktif admin di terminal privat tanpa perekaman karena skrip dapat menggema input. Setelah rollout, verifikasi login melalui HTTPS, pengiriman log dari sumber yang diizinkan, serta satu poll SNMP dari perangkat yang sudah disetujui.

### Akses SNMPv2c

SNMPv2c mengirim community string tanpa enkripsi melalui jaringan. Konfigurasikan community dengan hak baca saja dan batasi tampilan MIB sesuai kebutuhan monitoring. Jalankan polling di VLAN manajemen terisolasi. Batasi ACL agen ke alamat sumber poller yang terlihat oleh perangkat. Izinkan UDP `161` atau port agen yang dikonfigurasi hanya dari poller ke perangkat yang disetujui. Jika diperlukan enkripsi transport SNMP, pilih SNMPv3 `authPriv` pada perangkat dan dashboard.

Masukkan community melalui dashboard HTTPS dan konfirmasikan pengaturan read-only saat registrasi. Web dan poller menggunakan `SNMP_CREDENTIAL_KEY` untuk mengenkripsi dan mendekripsi community. Simpan kunci di pengelola rahasia dan berikan saat runtime. Jaga community dan kunci tetap di luar Git, log, serta argumen build Docker. Setelah migrasi `0007_snmp_protocol_version` dan `0008_device_credential_presence`, terapkan ulang grant runtime. Role web bisa mengetahui apakah kredensial tersimpan dan menulis penggantinya tanpa akses baca ke ciphertext.

Buka detail perangkat dan pilih **Edit device** untuk mengubah pengaturan polling. Biarkan kolom sandi kosong untuk menyimpan pengaturan dengan kredensial saat ini. Jika versi diubah ketika polling aktif, masukkan kredensial yang sesuai dengan versi baru.

Retensi default nonaktif. Gunakan `bun run db:retention --dry-run` dengan login maintenance dan kebijakan yang disetujui sebelum menjadwalkan perubahan. Uji rollback dengan image versi sebelumnya dan database hasil restore dalam lingkungan terisolasi. Kesesuaian skema dengan versi aplikasi lama perlu diverifikasi sebelum rollback produksi.
