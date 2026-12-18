#!/usr/bin/env bash
# Serves the fine-tuned Qwen3-4B from this Mac and points the deployed Worker at it.
# Stop with Ctrl-C; the Worker falls back to Workers AI when the tunnel is gone.
set -euo pipefail

FT_HOME="${FT_HOME:-$HOME/intentos-ft}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ADAPTER="${ADAPTER:-$HERE/adapters}"
PORT="${PORT:-8088}"
LOG="$(mktemp -t intentos-tunnel)"

"$FT_HOME/.venv/bin/mlx_lm.server" \
  --model "$FT_HOME/models/qwen3-4b-4bit" \
  --adapter-path "$ADAPTER" \
  --host 127.0.0.1 --port "$PORT" --temp 0.2 --max-tokens 1200 &
SERVER=$!

cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$PORT" >"$LOG" 2>&1 &
TUNNEL=$!
trap 'kill $SERVER $TUNNEL 2>/dev/null; cd "$HERE/../worker" && npx wrangler secret delete INTENT_ENDPOINT_URL --force >/dev/null 2>&1 || true' EXIT

URL=""
for _ in $(seq 60); do
  URL="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" | head -1 || true)"
  [ -n "$URL" ] && break
  sleep 1
done
[ -n "$URL" ] || { echo "tunnel did not start; see $LOG"; exit 1; }

cd "$HERE/../worker"
printf '%s' "$URL/v1/chat/completions" | npx wrangler secret put INTENT_ENDPOINT_URL >/dev/null
printf '30000' | npx wrangler secret put INTENT_ENDPOINT_TIMEOUT_MS >/dev/null
echo "Fine-tuned Qwen is live behind $URL. Ctrl-C to stop and fall back to Workers AI."
wait $SERVER
