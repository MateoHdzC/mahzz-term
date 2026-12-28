param([string]$Json)
$ErrorActionPreference = "Stop"
if (-not $Json) {
    $Json = (Get-ChildItem "$HOME\Downloads\client_secret_*.json" | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
}
if (-not $Json -or -not (Test-Path $Json)) { throw "No encontré el JSON del cliente en Descargas" }
$web = (Get-Content $Json -Raw | ConvertFrom-Json).web
if (-not $web.client_id -or -not $web.client_secret) { throw "Ese JSON no es de un cliente 'Aplicación web'" }
$contenido = "GOOGLE_CLIENT_ID=$($web.client_id)`nGOOGLE_CLIENT_SECRET=$($web.client_secret)`nBASE_URL=https://mahzzterm.dev"
$remoto = @'
sudo sh -c '
set -eu
D=/srv/apps/mahzz-api
mkdir -p $D
T=$(mktemp $D/.env.XXXXXX)
trap rm\ -f\ $T EXIT
trap exit\ 1 HUP INT TERM
chmod 600 $T
tr -d \\r\\357\\273\\277 | grep = > $T
grep -q ^GOOGLE_CLIENT_ID=. $T
grep -q ^GOOGLE_CLIENT_SECRET=. $T
grep -qx BASE_URL=https://mahzzterm.dev $T
if [ -e $D/.env ]; then
  sed -e /^GOOGLE_CLIENT_ID=/d -e /^GOOGLE_CLIENT_SECRET=/d -e /^BASE_URL=/d $D/.env >> $T
fi
mv -f $T $D/.env
echo .env actualizado
grep -q ^CLAVE_INTERNA=. $D/.env || echo Aviso: falta CLAVE_INTERNA, el login web queda apagado
'
'@
$contenido | ssh hrdzz-claude $remoto.Replace("`r", "")
if ($LASTEXITCODE -ne 0) { throw "No se pudo subir a la VPS" }
Remove-Item $Json
Write-Host "Listo. Borré el JSON de Descargas para que no quede dando vueltas." -ForegroundColor Green
