#!/bin/sh
# Rebuild the ready-to-print PDF from the LIVE site (so QR codes point to the online player).
# Run after pushing deck changes and waiting for GitHub Pages to update. Needs Google Chrome.
set -e
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
SITE="${SITE:-https://scrptnt.github.io/music-game}"
PROFILE="$(mktemp -d)"   # fresh profile = default deck, no saved edits
cd "$(dirname "$0")/.."
"$CHROME" --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=30000 \
  --user-data-dir="$PROFILE" --print-to-pdf=print/uzmini-nu-cards-A4.pdf "$SITE/cards.html?printtest&paper=a4"
rm -rf "$PROFILE"
echo "Wrote print/uzmini-nu-cards-A4.pdf"
