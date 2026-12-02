param([switch]$Publicar, [switch]$SinCompilar, [string]$Mac)

$ErrorActionPreference = "Stop"
$raiz = Split-Path $PSScriptRoot -Parent
Set-Location $raiz

if ($Publicar -and -not $Mac) {
    throw "Faltan los archivos de macOS. Publicá con GitHub (Actions -> Release) o pasá su carpeta con -Mac: sin ellos se cortan la descarga y las actualizaciones de Mac."
}

$version = (Get-Content "src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json).version
Write-Host "MahzzTerm $version" -ForegroundColor Magenta

if (-not $SinCompilar) {
$clave = Join-Path $env:USERPROFILE ".tauri\mahzzterm.key"
if (-not (Test-Path $clave)) { throw "Falta la clave de firma en $clave" }

$exe = Join-Path $raiz "src-tauri\target\release\MahzzTerm.exe"
if (Test-Path $exe) {
    try {
        [IO.File]::Open($exe, 'Open', 'ReadWrite', 'None').Close()
    } catch {
        Move-Item -LiteralPath $exe -Destination ($exe -replace '\.exe$', "-en-uso-$(Get-Date -Format HHmmss).exe")
        Write-Host "El .exe estaba abierto: lo renombré sin cerrarlo."
    }
}

$env:TAURI_SIGNING_PRIVATE_KEY = [IO.File]::ReadAllText($clave)
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = '""'
try {
    pnpm tauri build
    if ($LASTEXITCODE -ne 0) { throw "Falló la compilación" }
} finally {
    Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY, Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
}
}

$nsis = "src-tauri\target\release\bundle\nsis"
$instalador = Get-Item "$nsis\MahzzTerm_${version}_x64-setup.exe"
$firma = (Get-Content "$($instalador.FullName).sig" -Raw).Trim()

$salida = "src-tauri\target\release\publicar"
if (Test-Path $salida) { Remove-Item $salida -Recurse -Force }
New-Item -ItemType Directory $salida | Out-Null
Copy-Item $instalador.FullName "$salida\$($instalador.Name)"
Copy-Item $instalador.FullName "$salida\MahzzTerm-setup.exe"

$changelog = Get-Content "CHANGELOG.md" -Raw
$seccion = [regex]::Match($changelog, "(?s)## \[$([regex]::Escape($version))\][^\n]*\n(.*?)(?=\n## \[|\z)")
$notas = if ($seccion.Success) { $seccion.Groups[1].Value.Trim() } else { "MahzzTerm $version" }
Set-Content "$salida\notas.md" $notas -Encoding utf8

$ultimo = [ordered]@{
    version   = $version
    notes     = "MahzzTerm $version"
    pub_date  = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    platforms = [ordered]@{
        "windows-x86_64" = [ordered]@{
            signature = $firma
            url       = "https://github.com/MateoHdzC/mahzz-term/releases/download/v$version/$($instalador.Name)"
        }
    }
}
if ($Mac) {
    $paquete = "MahzzTerm_${version}_universal.app.tar.gz"
    Copy-Item (Join-Path $Mac "MahzzTerm.app.tar.gz") "$salida\$paquete"
    Copy-Item (Join-Path $Mac "MahzzTerm.dmg") "$salida\MahzzTerm_${version}_universal.dmg"
    Copy-Item (Join-Path $Mac "MahzzTerm.dmg") "$salida\MahzzTerm.dmg"
    $actualizacion = [ordered]@{
        signature = (Get-Content (Join-Path $Mac "MahzzTerm.app.tar.gz.sig") -Raw).Trim()
        url       = "https://github.com/MateoHdzC/mahzz-term/releases/download/v$version/$paquete"
    }
    $ultimo.platforms["darwin-aarch64"] = $actualizacion
    $ultimo.platforms["darwin-x86_64"] = $actualizacion
}
$ultimo | ConvertTo-Json -Depth 5 | Set-Content "$salida\latest.json" -Encoding utf8

Write-Host "Archivos listos en $salida" -ForegroundColor Green
Get-ChildItem $salida | Format-Table Name, @{ n = "MB"; e = { [math]::Round($_.Length / 1MB, 1) } } -AutoSize

if ($Publicar) {
    $archivos = Get-ChildItem $salida -File | Where-Object Name -ne "notas.md" | ForEach-Object FullName
    gh release create "v$version" @archivos `
        --repo MateoHdzC/mahzz-term --title "MahzzTerm $version" --notes-file "$salida\notas.md"
    if ($LASTEXITCODE -ne 0) { throw "No se pudo crear el release" }
    Write-Host "Release v$version publicado." -ForegroundColor Green
}
