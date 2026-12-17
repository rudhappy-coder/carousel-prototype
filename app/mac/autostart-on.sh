#!/bin/bash
# Включает автозапуск «Каруселей» (и HTTPS-туннеля, если установлен cloudflared) при входе в macOS.
set -e
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
NODE="$(command -v node || true)"
CF="$(command -v cloudflared || true)"
LA="$HOME/Library/LaunchAgents"; LOGS="$HOME/Library/Logs"
UIDN="$(id -u)"
PATHS="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

if [ -z "$NODE" ]; then echo "Не найден Node.js. Установите LTS с nodejs.org и запустите скрипт снова."; exit 1; fi
if [ ! -f "$APP_DIR/.env" ]; then echo "Нет файла $APP_DIR/.env — сначала создайте его с ключами (cp .env.example .env)."; exit 1; fi
if [ ! -d "$APP_DIR/node_modules" ]; then echo "Сначала выполните в папке app: npm install && npx playwright install chromium"; exit 1; fi
mkdir -p "$LA" "$LOGS"

write_agent() { # label, log, program args...
  local label="$1" log="$2"; shift 2
  local args=""; for a in "$@"; do args="$args<string>$a</string>"; done
  cat > "$LA/$label.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>Label</key><string>$label</string>
 <key>ProgramArguments</key><array>$args</array>
 <key>WorkingDirectory</key><string>$APP_DIR</string>
 <key>EnvironmentVariables</key><dict><key>PATH</key><string>$PATHS</string></dict>
 <key>RunAtLoad</key><true/>
 <key>KeepAlive</key><true/>
 <key>ThrottleInterval</key><integer>10</integer>
 <key>StandardOutPath</key><string>$log</string>
 <key>StandardErrorPath</key><string>$log</string>
</dict></plist>
PL
  launchctl bootout "gui/$UIDN/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$UIDN" "$LA/$label.plist"
}

# caffeinate -s не даёт Mac уснуть, пока он подключён к зарядке и сервис работает
write_agent kz.karuseli.app "$LOGS/karuseli.log" /usr/bin/caffeinate -s "$NODE" --env-file=.env server.js
echo "✓ Сервис запущен и будет стартовать при входе в macOS. Лог: $LOGS/karuseli.log"

if [ -n "$CF" ]; then
  : > "$LOGS/karuseli-tunnel.log"
  write_agent kz.karuseli.tunnel "$LOGS/karuseli-tunnel.log" "$CF" tunnel --no-autoupdate --url http://localhost:3000
  echo "Жду адрес туннеля…"
  for i in $(seq 1 30); do sleep 1; U="$("$APP_DIR/mac/url.sh" 2>/dev/null || true)"; [ -n "$U" ] && break; done
  if [ -n "$U" ]; then echo "✓ Адрес для телефона: $U/?k=ВАШ_ACCESS_TOKEN"; else echo "Туннель запускается. Адрес покажет команда: app/mac/url.sh"; fi
else
  echo "cloudflared не установлен — сервис доступен только в домашней сети. Для HTTPS: brew install cloudflared и запустите скрипт снова."
fi
