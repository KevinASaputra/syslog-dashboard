# Lab SNMPv3 di Docker untuk Windows 11

Lab Phase 4 menjalankan `snmpd` dan utilitas Net-SNMP di image Debian 13. Poller Docker
menghubungi `snmp-agent:161` melalui jaringan Compose. Windows dapat menghubungi
`127.0.0.1:1161` melalui UDP. Agent hanya aktif dengan override pengembangan dan profil
`snmp-lab`. Overlay lab memberi container, jaringan, dan volume nama terpisah.
Migrasi, web, collector, dan poller memakai satu image lokal `syslog-platform-dev`.
PostgreSQL dan agen SNMP masing-masing memakai image sendiri.

## Mulai dari PowerShell

Jalankan dari root repositori dengan Docker Desktop aktif dalam mode Linux containers.
Gunakan Compose v2.24.4 atau lebih baru untuk dukungan penggabungan file `!override`.
Pemasangan utilitas SNMP di Windows tidak diperlukan.

```powershell
docker version
docker compose version
$labScript = '.\infrastructure\snmp-agent\lab.ps1'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Init
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Up
```

`Init` membuat `.env.snmp-lab` dengan kata sandi database dan admin, dua passphrase
SNMP, dan kunci enkripsi aplikasi yang dihasilkan secara acak. Jalankan sekali per
lab. `Up` membangun stack, menjalankan migrasi Drizzle hingga `0006_history_indexes`,
dan menunggu health check autentikasi agen. Web tersedia di
`http://127.0.0.1:13000/login`. Jika port web sudah terpakai, tentukan `-WebPort` saat
menjalankan `Init`.

Simpan file env dan volume lab di lingkungan pengembangan. Pengguna yang memiliki
akses administrator Docker dapat membaca environment container. Gunakan
`docker compose config --quiet` untuk validasi konfigurasi tanpa mencetak passphrase.
Pertahankan file env yang sama untuk proyek lab yang sama.

## Jalankan smoke test

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Smoke
```

Tes mengirim form login dan registrasi web yang sebenarnya, memakai cookie sesi,
dan memeriksa HTML halaman detail perangkat. Jika fixture sudah ada, tes memverifikasi
datanya dan memakai kembali fixture yang sama. Tes juga menjalankan `snmpget`,
`snmpwalk`, dan pemeriksaan penolakan operasi tulis. Pemeriksaan PostgreSQL memvalidasi
ciphertext, hasil dekripsi, status poller, sampel uptime, interface, dan counter 64-bit.
Skenario kegagalan mencakup passphrase salah dan agen offline. Pembuatan ulang agent
memverifikasi ID engine yang sama, kenaikan jumlah boot, dan pemulihan polling.

Tambahkan `-VerifyWindowsEndpoint` untuk uji autentikasi UDP dari Windows, jika Bun
dan dependensi workspace sudah tersedia.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Smoke -VerifyWindowsEndpoint
```

Saat menjalankan poller langsung di Windows, endpoint untuk agen ini adalah
`127.0.0.1` dan port SNMP adalah `1161`. Gunakan satu poller untuk fixture lab jika
berganti antara jalur Windows dan Docker karena masing-masing memakai endpoint
yang berbeda. Stack pengujian mengakses database dari jaringan Docker.

## Verifikasi manual

Gunakan array berikut untuk perintah Compose. Parameter `-p`, file env, dan overlay
menentukan lab yang sama dengan skrip.

```powershell
$labCompose = @(
  'compose', '-p', 'syslog-snmp-lab', '--env-file', '.env.snmp-lab',
  '-f', 'compose.yaml', '-f', 'compose.dev.yaml',
  '-f', 'infrastructure/snmp-agent/compose.lab.yaml', '--profile', 'snmp-lab'
)
docker @labCompose ps --all
docker @labCompose logs migrate
docker @labCompose port --protocol udp snmp-agent 161
docker @labCompose exec -T snmp-agent snmp-lab-query get udp:snmp-agent:161 .1.3.6.1.2.1.1.5.0 .1.3.6.1.2.1.1.1.0 .1.3.6.1.2.1.1.3.0
docker @labCompose exec -T snmp-agent snmp-lab-query walk udp:snmp-agent:161 .1.3.6.1.2.1.2.2.1
docker @labCompose exec -T snmp-agent snmp-lab-query walk udp:snmp-agent:161 .1.3.6.1.2.1.31.1.1.1
```

Jika smoke test sudah berjalan, login memakai `SNMP_LAB_ADMIN_USERNAME` dan
`SNMP_LAB_ADMIN_PASSWORD` dari file env. Untuk verifikasi manual sebelum smoke,
buat akun terpisah di database lab dengan perintah berikut.

```powershell
docker @labCompose exec web bun scripts/create-admin.ts
Start-Process 'http://127.0.0.1:13000/login'
```

Buka **Devices → Register a device** dan isi form berikut.

| Kolom | Nilai |
| --- | --- |
| Device name | `SNMP Lab Agent` |
| IP address | `192.0.2.161` sebagai identitas inventaris fixture |
| Device type | Linux server |
| Polling interval | `15` detik |
| Enable SNMPv3 polling | Aktif |
| SNMP host | `snmp-agent` |
| SNMP UDP port | `161` |
| Security username | `SNMP_LAB_USERNAME` |
| Security level | Authentication + privacy |
| Authentication protocol | SHA-256 |
| Authentication secret | `SNMP_LAB_AUTH_PASSPHRASE` |
| Privacy protocol | AES |
| Privacy secret | `SNMP_LAB_PRIV_PASSPHRASE` |

IP inventaris merupakan alamat dokumentasi. Poller memakai **SNMP host** dan
**SNMP UDP port** ketika kolom tersebut diisi. Perangkat yang sudah terdaftar
menggunakan IP asalnya dan port UDP 161 secara default.

Setelah polling berhasil, halaman detail menampilkan status **Online**, nama agen
`snmp-agent`, deskripsi Debian, uptime, dan interface Linux. Kecepatan trafik
memerlukan dua pembacaan counter yang dapat dibandingkan. Tabel sampel menyimpan
counter 64-bit dan waktu observasi setiap arah.

Gunakan query berikut untuk memeriksa penyimpanan tanpa menampilkan ciphertext
atau kredensial.

```powershell
$sql = @'
SELECT name, snmp_host, snmp_port, status, snmp_transport_status,
       snmp_authentication_status, snmp_metric_status, poll_failure_code,
       snmp_auth_secret_encrypted LIKE 'v1.%' AS auth_encrypted,
       snmp_privacy_secret_encrypted LIKE 'v1.%' AS privacy_encrypted
FROM devices WHERE ip_address IN ('192.0.2.161', '192.0.2.162');

SELECT i.name, s.sampled_at, s.in_counter_bits, s.out_counter_bits,
       s.in_octets, s.out_octets
FROM poll_samples s JOIN interfaces i ON i.id = s.interface_id
JOIN devices d ON d.id = s.device_id
WHERE d.ip_address = '192.0.2.161'
ORDER BY s.sampled_at DESC LIMIT 8;
'@
docker @labCompose exec -T postgres psql -U phase4lab -d phase4lab -v ON_ERROR_STOP=1 -c $sql
```

Untuk simulasi offline, hentikan agen dan tunggu status `down`. Mulai kembali
agen dan tunggu status `up` beserta sampel baru.

```powershell
docker @labCompose stop snmp-agent
docker @labCompose logs --tail 40 poller
docker @labCompose up -d --force-recreate --wait snmp-agent
docker @labCompose logs --tail 40 poller
```

Passphrase yang salah biasanya ditolak tanpa balasan autentikasi. Bila engine
sempat menjawab discovery, hasil dapat berupa transport `reachable` dan
autentikasi `unknown` karena timeout. Penolakan autentikasi eksplisit menghasilkan
`failed`. Skenario offline menghasilkan transport `unreachable`.

## Status agen, data, dan penghentian

`snmpd` menyimpan Engine ID, jumlah boot dan kunci USM yang sudah dilokalisasi ke
volume `<project>_snmp_agent_state`. File persisten dilindungi mode `0600` dalam
direktori mode `0700`. Passphrase konfigurasi bootstrap dan utilitas klien berada
di tmpfs. Pembuatan ulang container mempertahankan state. Untuk kredensial baru,
buat file env dan proyek lab baru. Hentikan proyek pertama sebelum menjalankan
yang baru karena kedua proyek memakai UDP loopback 1161.

`sysName`, `sysDescr`, dan uptime agen berasal dari layanan di container.
`eth0`, `lo`, dan counter trafik menunjukkan namespace jaringan Linux container.
Beberapa nilai HOST-RESOURCES, seperti CPU, RAM, dan uptime Linux, dapat mengikuti
VM Linux Docker Desktop atau batas cgroup. Pengukuran perangkat keras Windows
memerlukan agen yang berjalan pada host fisik.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $labScript -Action Stop
```

Perintah tersebut menghentikan container lab dan mempertahankan kedua volume.
Deployment normal yang hanya menggunakan `compose.yaml` berisi layanan aplikasi
tanpa agen uji. Override pengembangan juga membutuhkan profil `snmp-lab` untuk
memulai agen.
