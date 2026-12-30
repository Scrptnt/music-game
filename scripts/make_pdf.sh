#!/bin/sh
# Rebuild the ready-to-print PDFs (cards in year order). Renders this checkout through a local
# web server, with the QR codes pointing at the live player. Needs Google Chrome and python3.
set -e
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PLAYER="${PLAYER:-https://scrptnt.github.io/music-game/play.html}"
cd "$(dirname "$0")/.."

# Free port on loopback, and a server we know is ours.
PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
TMP="$(mktemp -d)"
trap 'kill $SERVER 2>/dev/null; rm -rf "$TMP"' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do
  curl -sf "http://127.0.0.1:$PORT/decks/latvian.json" >/dev/null && break
  [ "$i" = 10 ] && { echo "Local server did not start" >&2; exit 1; }
  sleep 0.5
done
SONGS=$(python3 -c 'import json; print(len(json.load(open("decks/latvian.json"))["songs"]))')
PAGES=$(( (SONGS + 8) / 9 * 2 ))
PLAYER_Q=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$PLAYER")

build() { # $1 = output file, $2 = extra query
  OUT="$TMP/$(basename "$1")"
  "$CHROME" --headless=new --disable-gpu --no-pdf-header-footer --timeout=10000 \
    --user-data-dir="$TMP/profile-$(basename "$1")" --print-to-pdf="$OUT" \
    "http://127.0.0.1:$PORT/cards.html?printtest&paper=a4&player=$PLAYER_Q$2" >/dev/null 2>&1 || true
  GOT=$(python3 -c 'import re,sys; d=open(sys.argv[1],"rb").read(); print(len(re.findall(rb"/Type\s*/Page[^s]", d)))' "$OUT" 2>/dev/null || echo 0)
  if [ "$GOT" != "$PAGES" ]; then echo "FAILED $1: got $GOT pages, expected $PAGES (kept the old file)" >&2; exit 1; fi
  mv "$OUT" "$1"
  echo "Wrote $1 ($PAGES pages, $(du -h "$1" | cut -f1))"
}
build print/uzmini-nu-cards-A4.pdf ""                              # colour printer
build print/uzmini-nu-cards-paper-A4.pdf "&style=paper&mix=0"      # black ink on coloured paper
