$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$mongo = Get-Command mongod.exe -ErrorAction SilentlyContinue
if ($mongo) { $binary = $mongo.Source }
else {
  $binary = Get-ChildItem (Join-Path $root '.local-tools') -Recurse -Filter mongod.exe -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty FullName
}
if (-not $binary) { throw 'Install MongoDB Community Server or place mongod.exe under .local-tools.' }
$data = Join-Path $root '.mongo-data'
$logs = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $data, $logs | Out-Null
$listener = Get-NetTCPConnection -LocalPort 27017 -State Listen -ErrorAction SilentlyContinue
if (-not $listener) {
  $log = Join-Path $logs 'mongod.log'
  Start-Process -FilePath $binary -ArgumentList @('--dbpath', ('"' + $data + '"'), '--bind_ip', '127.0.0.1',
    '--port', '27017', '--replSet', 'campusfind-rs', '--logpath', ('"' + $log + '"')) -WindowStyle Hidden
  Start-Sleep -Seconds 4
}
Push-Location $root
try { node scripts/init-local-mongo.js; if ($LASTEXITCODE -ne 0) { throw 'MongoDB initialization failed.' } }
finally { Pop-Location }
