#!/bin/bash
# Install script untuk monitor.js di Armbian

set -e

INSTALL_DIR="/root/router-monitor"
SERVICE_NAME="router-monitor"

echo "📦  Masuk ke direktori $INSTALL_DIR..."
cd "$INSTALL_DIR"

echo "📦  Install dependencies..."
npm init -y > /dev/null
npm install puppeteer-core

echo "🔧  Memasang systemd service..."
cp router-monitor.service /etc/systemd/system/router-monitor.service

echo "🔄  Reload systemd & enable service..."
systemctl daemon-reload
systemctl enable "$SERVICE_NAME"
systemctl start "$SERVICE_NAME"

echo ""
echo "✅  Instalasi selesai!"
echo ""
echo "Perintah berguna:"
echo "  systemctl status $SERVICE_NAME     → cek status"
echo "  journalctl -u $SERVICE_NAME -f     → lihat log realtime"
echo "  systemctl stop $SERVICE_NAME       → stop service"
echo "  systemctl restart $SERVICE_NAME    → restart service"