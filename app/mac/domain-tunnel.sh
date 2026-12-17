#!/bin/bash
# Постоянный адрес на своём домене через Cloudflare Tunnel.
# Пример: app/mac/domain-tunnel.sh karuseli.rudolfomg.com
# Условие: домен уже добавлен в Cloudflare и его DNS-серверы переключены на Cloudflare.
set -e
HOST="$1"
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CF="$(command -v cloudflared || true)"
NAME="karuseli"
DIR="$HOME/.cloudflared"
if [ -z "$HOST" ]; then echo "Укажите адрес, например: $0 karuseli.rudolfomg.com"; exit 1; fi
if [ -z "$CF" ]; then echo "Не найден cloudflared. Установите: brew install cloudflared"; exit 1; fi
mkdir -p "$DIR"

if [ ! -f "$DIR/cert.pem" ]; then
  echo "Сейчас откроется браузер: войдите в Cloudflare и выберите домен ${HOST#*.}."
  "$CF" tunnel login
fi

if ! "$CF" tunnel list 2>/dev/null | grep -q " $NAME "; then
  "$CF" tunnel create "$NAME"
fi
UUID="$("$CF" tunnel list -o json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const t=(JSON.parse(s)||[]).find(x=>x.name==='$NAME');process.stdout.write(t?t.id:'')})")"
if [ -z "$UUID" ] || [ ! -f "$DIR/$UUID.json" ]; then echo "Не удалось найти туннель $NAME или его ключ в $DIR. Пришлите вывод: cloudflared tunnel list"; exit 1; fi

"$CF" tunnel route dns -f "$NAME" "$HOST"

cat > "$DIR/$NAME.yml" <<YML
tunnel: $UUID
credentials-file: $DIR/$UUID.json
ingress:
  - hostname: $HOST
    service: http://localhost:3000
  - service: http_status:404
YML
echo "$HOST" > "$DIR/$NAME-host"
echo "✓ Туннель $NAME настроен на https://$HOST"
"$APP_DIR/mac/autostart-on.sh"
