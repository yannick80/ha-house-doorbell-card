#!/bin/sh
# Renders docs/preview.png (README image) from docs/demo.html with headless Chrome.
set -eu
cd "$(dirname "$0")/.."
CHROME=${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
PROFILE=$(mktemp -d)
python3 -m http.server 8792 --bind 127.0.0.1 >/dev/null 2>&1 &
pid=$!
trap 'kill $pid' EXIT
sleep 1
"$CHROME" --headless=new --user-data-dir="$PROFILE" --hide-scrollbars --window-size=1280,800 \
  --virtual-time-budget=6000 --screenshot=docs/preview.png "http://127.0.0.1:8792/docs/demo.html?dark&ring&lang=en" >/dev/null 2>&1
