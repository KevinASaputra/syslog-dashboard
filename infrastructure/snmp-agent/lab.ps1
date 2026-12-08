[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('Init', 'Up', 'Smoke', 'Stop')]
    [string]$Action,
    [ValidatePattern('^syslog-snmp-[a-z0-9-]+$')]
    [string]$Project = 'syslog-snmp-lab',
    [string]$EnvFile = '.env.snmp-lab',
    [ValidateRange(1024, 65535)]
    [int]$WebPort = 13000,
    [switch]$VerifyWindowsEndpoint
)

$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$previousEnvironment = @{}
Push-Location $root
try {
    function New-RandomBytes {
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        return ,$bytes
    }

    function New-HexSecret {
        return ([BitConverter]::ToString((New-RandomBytes))).Replace('-', '').ToLowerInvariant()
    }

    if ($Action -eq 'Init') {
        if ([IO.Path]::GetFileName($EnvFile) -notmatch '^\.env\.(?!example$).+') {
            throw 'Use a Git-ignored lab environment filename beginning with .env.'
        }
        if (Test-Path -LiteralPath $EnvFile) {
            $existing = @(Get-Content -LiteralPath $EnvFile)
            if ($existing -notcontains 'POSTGRES_DB=phase4lab') {
                throw 'Use the environment file generated for the isolated lab.'
            }
            if ($existing -match '^SNMP_LAB_COMMUNITY=') {
                Write-Output 'The existing lab community entry was kept.'
                return
            }
            Add-Content -LiteralPath $EnvFile -Value @('', ('SNMP_LAB_COMMUNITY=' + (New-HexSecret)))
            Write-Output 'Added a community for the existing lab. The other credentials were kept.'
            return
        }
        $settings = @(
            'POSTGRES_DB=phase4lab'
            'POSTGRES_USER=phase4lab'
            ('POSTGRES_PASSWORD=' + (New-HexSecret))
            ('SNMP_CREDENTIAL_KEY=' + [Convert]::ToBase64String((New-RandomBytes)))
            'SNMP_LAB_USERNAME=lab-monitor'
            ('SNMP_LAB_AUTH_PASSPHRASE=' + (New-HexSecret))
            ('SNMP_LAB_PRIV_PASSPHRASE=' + (New-HexSecret))
            ('SNMP_LAB_COMMUNITY=' + (New-HexSecret))
            ('SNMP_LAB_WEB_PORT=' + $WebPort)
            'SNMP_LAB_ADMIN_USERNAME=lab-admin'
            ('SNMP_LAB_ADMIN_PASSWORD=' + (New-HexSecret))
            'POLL_SCAN_INTERVAL_MS=1000'
            'SNMP_TIMEOUT_MS=1000'
            'SNMP_RETRIES=1'
            'SNMP_POLL_TIMEOUT_MS=12000'
        )
        New-Item -ItemType File -Path $EnvFile -Value (($settings -join [Environment]::NewLine) + [Environment]::NewLine) | Out-Null
        Write-Output "Created the local lab environment file $EnvFile."
        return
    }

    $settings = @{}
    foreach ($line in (Get-Content -LiteralPath $EnvFile)) {
        if ($line -match '^([A-Z_]+)=(.*)$') { $settings[$Matches[1]] = $Matches[2] }
    }
    if ($settings['POSTGRES_DB'] -ne 'phase4lab') { throw 'Use the environment file generated for the isolated lab.' }
    foreach ($name in $settings.Keys) {
        $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        [Environment]::SetEnvironmentVariable($name, $settings[$name], 'Process')
    }

    $compose = @('compose', '-p', $Project, '--env-file', $EnvFile,
        '-f', 'compose.yaml', '-f', 'compose.dev.yaml',
        '-f', 'infrastructure/snmp-agent/compose.lab.yaml', '--profile', 'snmp-lab')

    function Invoke-Compose {
        & docker @compose @args
        if ($LASTEXITCODE -ne 0) { throw "Docker Compose $($args[0]) failed with exit code $LASTEXITCODE." }
    }

    if ($Action -ne 'Stop' -and [string]$settings['SNMP_LAB_COMMUNITY'] -cnotmatch '^[a-zA-Z0-9_-]{16,64}\z') {
        throw 'Set a valid SNMP_LAB_COMMUNITY in the lab env file. Run Init to add it to a lab created before SNMPv2c was enabled.'
    }

    if ($Action -eq 'Up') {
        Invoke-Compose config --quiet
        Invoke-Compose up --build -d --wait --wait-timeout 120
        return
    }
    if ($Action -eq 'Stop') {
        Invoke-Compose stop
        return
    }

    $smokeEnv = @()
    foreach ($name in @('SNMP_LAB_ADMIN_USERNAME', 'SNMP_LAB_ADMIN_PASSWORD', 'SNMP_LAB_USERNAME',
        'SNMP_LAB_AUTH_PASSPHRASE', 'SNMP_LAB_PRIV_PASSPHRASE', 'SNMP_LAB_COMMUNITY')) {
        if (-not $settings[$name]) { throw "Missing lab environment variable $name." }
        $smokeEnv += @('-e', $name)
    }
    $webSmoke = Get-Content -Raw (Join-Path $PSScriptRoot 'smoke.mjs')

    function Invoke-WebSmoke([string]$phase) {
        $webSmoke | & docker @compose exec -T -w /app @smokeEnv web bun --no-env-file - $phase
        if ($LASTEXITCODE -ne 0) { throw "Web and database smoke test failed during $phase." }
    }

    # Warm Next.js from Docker so the core smoke test can run without host forwarding.
    $ready = @'
for (let attempt = 0; attempt < 15; attempt++) {
  try {
    const response = await fetch("http://127.0.0.1:3000/login", { signal: AbortSignal.timeout(5000) });
    if (response.ok) process.exit(0);
  } catch {}
  await Bun.sleep(2000);
}
console.error("The lab login page did not become ready inside Docker.");
process.exit(1);
'@
    $ready | & docker @compose exec -T -w /app web bun --no-env-file -
    if ($LASTEXITCODE -ne 0) { throw 'The lab web service did not become ready.' }
    Write-Output 'PASS login page responded inside Docker'

    $agent = 'udp:snmp-agent:161'
    foreach ($protocol in @('v2c', 'v3')) {
        $system = @(Invoke-Compose exec -T snmp-agent snmp-lab-query $protocol get $agent .1.3.6.1.2.1.1.5.0 .1.3.6.1.2.1.1.1.0 .1.3.6.1.2.1.1.3.0)
        if (($system -join ' ') -notmatch 'snmp-agent.*Debian Net-SNMP Docker integration test agent.*Timeticks') {
            throw "snmpget did not return the expected $protocol lab system scalars."
        }
        Write-Output "PASS $protocol snmpget returned sysName, sysDescr and sysUpTime"
        $counters = @(Invoke-Compose exec -T snmp-agent snmp-lab-query $protocol walk $agent .1.3.6.1.2.1.31.1.1.1)
        if (-not ($counters -match '\.31\.1\.1\.1\.6\.\d+ = Counter64:') -or
            -not ($counters -match '\.31\.1\.1\.1\.10\.\d+ = Counter64:')) {
            throw "snmpwalk did not return $protocol Counter64 in both directions."
        }
        Write-Output "PASS $protocol snmpwalk returned ifHCInOctets and ifHCOutOctets"
        $denied = & {
            $ErrorActionPreference = 'Continue'
            & docker @compose exec -T snmp-agent snmp-lab-query $protocol set $agent .1.3.6.1.2.1.1.5.0 s ignored 2>&1
        }
        if ($LASTEXITCODE -eq 0 -or ($denied -join ' ') -notmatch 'noAccess|notWritable|authorizationError') {
            throw "Expected an explicit read-only denial for $protocol."
        }
        Write-Output "PASS $protocol is read-only"
    }
    $v1 = & {
        $ErrorActionPreference = 'Continue'
        & docker @compose exec -T snmp-agent snmp-lab-query v2c get -v 1 -t 1 -r 0 $agent .1.3.6.1.2.1.1.5.0 2>&1
    }
    if ($LASTEXITCODE -eq 0 -or ($v1 -join ' ') -notmatch 'Timeout: No Response') {
        throw 'Expected the lab agent to ignore SNMPv1 requests.'
    }
    Write-Output 'PASS SNMPv1 is disabled'

    $engineOid = '.1.3.6.1.6.3.10.2.1.1.0'
    $bootsOid = '.1.3.6.1.6.3.10.2.1.2.0'
    $engine = (Invoke-Compose exec -T snmp-agent snmp-lab-query get -Oqv $agent $engineOid) -join ''
    $boots = (Invoke-Compose exec -T snmp-agent snmp-lab-query get -Oqv $agent $bootsOid) -join ''
    if ($engine -notmatch '^[0-9A-Fa-f" ]{10,}$' -or $boots -notmatch '^\d+$') {
        throw 'The agent did not supply its Engine ID and boot count.'
    }
    Invoke-Compose exec -T snmp-agent snmp-lab-query state
    Invoke-WebSmoke initial

    Invoke-Compose stop snmp-agent
    try {
        Invoke-WebSmoke down
    } finally {
        Invoke-Compose up -d --force-recreate --wait --wait-timeout 70 snmp-agent
    }

    $recreated = (Invoke-Compose exec -T snmp-agent snmp-lab-query get -Oqv $agent $engineOid) -join ''
    $newBoots = (Invoke-Compose exec -T snmp-agent snmp-lab-query get -Oqv $agent $bootsOid) -join ''
    if ($engine -ne $recreated -or $newBoots -notmatch '^\d+$' -or [int]$newBoots -le [int]$boots) {
        throw 'The agent did not preserve its engine identity and increment its boot count.'
    }
    Invoke-Compose exec -T snmp-agent snmp-lab-query state
    Write-Output "PASS persisted SNMP engine ID and localized user, boots $boots -> $newBoots"
    Invoke-WebSmoke recovered

    if ($VerifyWindowsEndpoint) {
        if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
            throw 'The optional Windows probe requires Bun and the existing workspace dependencies.'
        }
        $probe = @'
import { pollDevice } from "@syslog/snmp/client";
const endpoint = { host: "127.0.0.1", port: 1161 };
for (const credentials of [
  { version: "v2c", community: process.env.SNMP_LAB_COMMUNITY },
  { version: "v3", username: process.env.SNMP_LAB_USERNAME,
    securityLevel: "authPriv", authProtocol: "sha256", privacyProtocol: "aes",
    authKey: process.env.SNMP_LAB_AUTH_PASSPHRASE, privacyKey: process.env.SNMP_LAB_PRIV_PASSPHRASE },
]) {
  const result = await pollDevice({ ...endpoint, ...credentials }, { pollTimeoutMs: 8000 });
  const expected = credentials.version === "v3" ? "authenticated" : "not_applicable";
  if (result.sysName !== "snmp-agent" || result.authenticationStatus !== expected)
    throw new Error("Windows loopback agent did not respond for " + credentials.version);
  console.log("PASS " + credentials.version + " Windows UDP 127.0.0.1:1161 probe");
}
'@
        $probe | & bun --no-env-file -
        if ($LASTEXITCODE -ne 0) { throw 'The optional Windows UDP probe failed.' }
    }
} finally {
    foreach ($name in $previousEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], 'Process')
    }
    Pop-Location
}
