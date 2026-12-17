#!/bin/bash
# Текущий HTTPS-адрес туннеля (меняется при каждом перезапуске Mac или туннеля)
U="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$HOME/Library/Logs/karuseli-tunnel.log" 2>/dev/null | tail -1)"
[ -n "$U" ] && echo "$U" || { echo "Адрес туннеля пока не найден" >&2; exit 1; }
