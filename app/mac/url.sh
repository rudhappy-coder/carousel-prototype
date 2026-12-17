#!/bin/bash
# Текущий адрес сервиса: постоянный (Tailscale Funnel), если настроен, иначе временный trycloudflare
[ -f "$HOME/.cloudflared/karuseli-host" ] && [ -f "$HOME/.cloudflared/karuseli.yml" ] && { echo "https://$(cat "$HOME/.cloudflared/karuseli-host")"; exit 0; }
TS="/Applications/Tailscale.app/Contents/MacOS/Tailscale"
if [ -x "$TS" ]; then U="$("$TS" funnel status 2>/dev/null | grep -o 'https://[a-zA-Z0-9.-]*\.ts\.net' | head -1)"; [ -n "$U" ] && { echo "$U"; exit 0; }; fi
U="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$HOME/Library/Logs/karuseli-tunnel.log" 2>/dev/null | tail -1)"
[ -n "$U" ] && echo "$U" || { echo "Адрес пока не найден" >&2; exit 1; }
