#!/bin/bash
# AIT Space - Start proxy + cloudflare tunnel
export PATH="$HOME/bin:$PATH"
PROXY_JS="$HOME/dev/platform/dev/proxy.js"
LOG_DIR="/tmp"

echo "[$(date)] Starting AIT Space services..."

fuser -k 8888/tcp 2>/dev/null
sleep 1

setsid node "$PROXY_JS" > "$LOG_DIR/proxy.log" 2>&1 &
disown
sleep 2

if curl -s -o /dev/null http://127.0.0.1:8888/config.json 2>/dev/null; then
  echo "[$(date)] Proxy OK"
else
  echo "[$(date)] ERROR: Proxy not responding"
  exit 1
fi

pkill -f "cloudflared tunnel" 2>/dev/null
sleep 1
setsid cloudflared tunnel run ait-space >> "$LOG_DIR/cloudflared.log" 2>&1 &
disown
sleep 5

if curl -s -o /dev/null https://space.aitsoftware.io/config.json 2>/dev/null; then
  echo "[$(date)] Tunnel OK - https://space.aitsoftware.io is live"
else
  echo "[$(date)] WARNING: Tunnel may need more time"
fi
