#!/usr/bin/env python3
"""Resolve a CSV song list (artist,title,year) to Deezer track IDs.

Usage:
    python3 scripts/resolve_deck.py songs/latvian.csv decks/latvian.json [deck name]

If the CSV has a deezer_id column, that track is checked (must exist and have
a preview); otherwise, or if the check fails, Deezer is searched.

The year in the CSV is kept as-is (it should be the ORIGINAL release year).
Deezer is only used to find a track with a 30-second preview. Songs that
cannot be matched are reported and left out of the output.
"""
import csv
import http.client
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.deezer.com/search"
BAD_WORDS = ("live", "karaoke", "instrumental", "acoustic", "remix", "cover",
             "tribute", "sped up", "slowed", "re-recorded", "demo", "8-bit")


def norm(s):
    """Lower-case, strip diacritics (ā -> a) but keep other scripts' letters."""
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = re.sub(r"\(.*?\)|\[.*?\]", " ", s)
    s = re.sub(r"[\W_]+", " ", s)
    return " ".join(s.split())


def has_words(hay, needle):
    """True if `needle` occurs in `hay` as whole words."""
    return bool(re.search(r"(?:^| )" + re.escape(needle) + r"(?: |$)", hay))


def get_json(url):
    """GET a Deezer API URL, retrying on quota errors (code 4) and network errors."""
    req = urllib.request.Request(url, headers={"User-Agent": "music-card-deck/1.0"})
    last = None
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                data = json.load(r)
        except (OSError, http.client.HTTPException, json.JSONDecodeError) as e:
            # OSError covers URLError, socket.timeout, ConnectionError on Python 3.9
            last = e
            time.sleep(2 + attempt * 2)
            continue
        err = data.get("error") if isinstance(data, dict) else None
        if err and err.get("code") == 4:  # quota
            last = RuntimeError("Deezer quota exceeded")
            time.sleep(2 + attempt * 2)
            continue
        if err and err.get("code") != 800:  # 800 = "no data" (track doesn't exist)
            raise RuntimeError(f"Deezer API error for {url}: {err}")
        return data
    raise RuntimeError(f"Deezer request failed after retries: {url} ({last})")


def fetch(params):
    return get_json(API + "?" + urllib.parse.urlencode(params)).get("data", [])


def score(cand, artist, title):
    if not cand.get("preview") or not cand.get("readable", True):
        return None
    ca, ct = norm(cand["artist"]["name"]), norm(cand["title"])
    na, nt = norm(artist), norm(title)
    if not (ca and ct and na and nt):  # e.g. Cyrillic normalises to "" and would match anything
        return None
    # whole-word artist match, either way round ("Air" must not match "Hair";
    # "Prata Vetra" matches "Prata Vetra, Tautumeitas" and vice versa)
    first_artist = na.split(" and ")[0]
    if not (has_words(ca, first_artist) or has_words(na, ca)):
        return None
    # whole-word prefix match only ("ziema" must not match "ziemassvetki")
    if not (ct == nt or ct.startswith(nt + " ") or nt.startswith(ct + " ")):
        return None
    full_title = (cand.get("title", "") + " " + cand.get("title_version", "")).lower()
    for w in BAD_WORDS:
        pat = r"\b" + re.escape(w) + r"\b"
        if re.search(pat, full_title) and not re.search(pat, title.lower()):
            return None
    exact = 1 if ct == nt else 0
    return (exact, cand.get("rank", 0))


def resolve(artist, title):
    queries = [
        {"q": f'artist:"{artist}" track:"{title}"', "limit": 25},
        {"q": f"{artist} {title}", "limit": 25},
    ]
    for q in queries:
        best, best_score = None, None
        for cand in fetch(q):
            sc = score(cand, artist, title)
            if sc is not None and (best_score is None or sc > best_score):
                best, best_score = cand, sc
        if best:
            return best
        time.sleep(0.15)
    return None


def track_ok(tid):
    """Return the track if the ID exists and has a preview; None if it's unusable.
    Network/quota problems raise instead of being mistaken for a bad ID."""
    data = get_json(f"https://api.deezer.com/track/{tid}")
    if "error" in data or not data.get("preview") or data.get("readable") is False:
        return None
    return data


def main(src, dst, name="Deck"):
    with open(src, newline="", encoding="utf-8-sig") as f:  # -sig: accept Excel's BOM
        rows = list(csv.DictReader(f))
    out, missing = [], []
    for i, row in enumerate(rows, 1):
        artist, title, year = row["artist"].strip(), row["title"].strip(), int(row["year"])
        hit = None
        if row.get("deezer_id", "").strip():
            hit = track_ok(row["deezer_id"].strip())
            if not hit:
                print(f"[{i}] given id {row['deezer_id']} unusable, searching", file=sys.stderr)
        if not hit:
            hit = resolve(artist, title)
            if hit and (norm(hit["title"]) != norm(title)):
                print(f"[{i}] CHECK non-exact match: {artist} - {title} -> {hit['artist']['name']} - {hit['title']}", file=sys.stderr)
        if not hit:
            missing.append(f"{artist} - {title}")
            print(f"[{i}/{len(rows)}] MISSING  {artist} - {title}", file=sys.stderr)
            continue
        out.append({
            "id": hit["id"],
            "artist": artist,
            "title": title,
            "year": year,
            "cover": hit["album"].get("cover_medium", ""),
        })
        print(f"[{i}/{len(rows)}] ok  {artist} - {title}  ->  {hit['artist']['name']} - {hit['title']} ({hit['id']})", file=sys.stderr)
        time.sleep(0.15)
    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"name": name, "songs": out}, f, ensure_ascii=False, indent=1)
    print(f"\nResolved {len(out)}/{len(rows)} songs -> {dst}", file=sys.stderr)
    if missing:
        print("Missing:\n  " + "\n  ".join(missing), file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__)
    main(*sys.argv[1:])
