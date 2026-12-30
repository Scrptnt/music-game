#!/bin/sh
# Rebuild the ready-to-print PDFs. Renders this checkout through a local web server, with the QR codes
# pointing at the live player on GitHub Pages. Needs Google Chrome and python3.
set -e
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PLAYER="${PLAYER:-https://scrptnt.github.io/music-game/play.html}"
PORT="${PORT:-8799}"
cd "$(dirname "$0")/.."
python3 -m http.server "$PORT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
build() { # $1 = output file, $2 = extra query
  PROFILE="$(mktemp -d)"   # fresh profile = default deck, no saved edits
  "$CHROME" --headless=new --disable-gpu --no-pdf-header-footer --timeout=10000 \
    --user-data-dir="$PROFILE" --print-to-pdf="$1" \
    "http://localhost:$PORT/cards.html?printtest&paper=a4&player=$PLAYER$2" >/dev/null 2>&1
  rm -rf "$PROFILE"
  echo "Wrote $1"
}
build print/uzmini-nu-cards-A4.pdf ""                              # colour printer
build print/uzmini-nu-cards-paper-A4.pdf "&style=paper&mix=1"      # black ink on coloured paper
