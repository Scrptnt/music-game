<img src="assets/icon.svg" width="64" height="64" alt="">

# Music cards

A printable music-guessing card game. Each card has:

- **Front:** artist (top), release year (big, middle), song title (bottom), coloured along an old-to-new colour gradient.
- **Back:** a QR code. Scanning it plays a 30-second preview of the song without showing what it is.

There are no rules built in. Use the cards however you like.

## Pages

| Page | What it does |
| --- | --- |
| `index.html` | Landing page |
| `play.html` | The player. Open it from a card's QR code with the phone camera, or tap **Scan card** to use the built-in scanner (handy for playing card after card without opening new tabs). Shows a spinning record with a 30-second progress ring, plus an optional **Reveal** button. |
| `cards.html` | Card maker. Edit the song list, search Deezer to add songs, set the deck name and player URL, preview cards, then **Print** (A4 or Letter, 9 cards per sheet, with backs mirrored for duplex printing). |

## How it works

- Audio comes from the **Deezer public API** (free 30-second previews, no login or API key). Preview links expire, so cards store only the Deezer track ID. The player fetches a fresh preview link each time a card is scanned.
- QR codes encode `<player URL>#c=<id>-<year>`. The year is lightly scrambled so the address bar doesn't give it away.
- It's a static site with no build step or server code. The libraries are in `vendor/`: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4 and [jsQR](https://github.com/cozmo/jsQR) 1.4.0.

## The deck

- `songs/latvian.csv` is the source list (`artist,title,year,deezer_id,…`). The year is the **original** release year. Deezer's dates are often for reissues, so they aren't used.
- `decks/latvian.json` is the deck the card maker loads. To rebuild it after editing the CSV, run:

  ```sh
  python3 scripts/resolve_deck.py songs/latvian.csv decks/latvian.json "UZMINI NU"
  ```

  The script checks that every Deezer ID still has a preview. If one doesn't, it searches Deezer for a replacement.

## Hosting (required before printing)

The QR codes must point at a public **https** address. Phones can't open `localhost`, and the in-page camera scanner only works over https. The easiest option is GitHub Pages:

1. Push this repo to GitHub.
2. Go to **Settings → Pages → Deploy from branch → `main` / root**.
3. Open `https://<user>.github.io/<repo>/cards.html`. The player URL fills in automatically from the address you opened the page at.

To develop locally, run `python3 -m http.server 8000` and open http://localhost:8000. ES modules don't load over `file://`.

## Ready-to-print PDF

`print/uzmini-nu-cards-A4.pdf` contains all cards of the standard deck (A4, fronts and mirrored backs) for a colour printer.

`print/uzmini-nu-cards-paper-A4.pdf` is the **coloured-paper** version for black-only (laser) printers: every card front has the same black halftone-dot fade, the backs have record grooves, and the paper supplies the colour. Use **light/pastel** paper (the QR codes need contrast; test-scan one sheet first). The PDF is in year order, so use one paper colour for the whole deck. To use several colours, print from the card maker with *Print style → Coloured paper* and *Mix years across sheets*: every sheet then gets an even spread of years, so the colour gives nothing away.

Both are linked from the card maker. After changing the deck, run `scripts/make_pdf.sh` (renders locally, QR codes point to the live player) and commit the new PDFs.

## Printing tips

- Print at **100% / actual size**, with **no margins** and **background graphics** on.
- Print double-sided, flipping on the edge set in the card maker (long edge by default).
- Print one test sheet first and hold it up to the light to check the backs line up.
- The card size is 63 × 88 mm (standard playing card), so standard sleeves fit.
