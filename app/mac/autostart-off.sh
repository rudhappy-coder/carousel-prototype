#!/bin/bash
# Выключает автозапуск «Каруселей» и туннеля.
for L in kz.karuseli.app kz.karuseli.tunnel; do
  launchctl bootout "gui/$(id -u)/$L" 2>/dev/null || true
  rm -f "$HOME/Library/LaunchAgents/$L.plist"
done
echo "✓ Автозапуск выключен, сервис остановлен."
