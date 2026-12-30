#!/bin/sh
# Rebuild the ready-to-print PDFs from the LIVE site (so QR codes point to the online player).
# Run after pushing deck changes and waiting for GitHub Pages to update. Needs Google Chrome.
set -e
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
SITE="${SITE:-https://scrptnt.github.io/music-game}"
cd "$(dirname "$0")/.."
build() { # $1 = output file, $2 = extra query
  PROFILE="$(mktemp -d)"   # fresh profile = default deck, no saved edits
  "$CHROME" --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=30000 \
    --user-data-dir="$PROFILE" --print-to-pdf="$1" "$SITE/cards.html?printtest&paper=a4$2"
  rm -rf "$PROFILE"
  echo "Wrote $1"
}
build print/uzmini-nu-cards-A4.pdf ""                              # colour printer
build print/uzmini-nu-cards-paper-A4.pdf "&style=paper&mix=1"      # black ink on coloured paper
