import { search, encodeCard, getTrack } from './deezer.js';
import { yearColor, textOn } from './colors.js';
import { SILENCE } from './silence.js';
import { paperFrontSvg, paperBackSvg, PREVIEW_TINT } from './paperstyle.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'musicCards.v1';
// Paper size in mm and the CSS @page name.
const PAPER = { a4: [210, 297, 'A4'], letter: [215.9, 279.4, 'letter'] };
const CARD_W = 63, CARD_H = 88, GAP = 2; // mm

const defaultPlayerUrl = new URL('play.html', location.href).href.split('#')[0];

let state = {
  songs: [],
  settings: {
    deckName: 'UZMINI NU',
    playerUrl: '', // '' = automatic (this site's play.html)
    paper: 'a4',
    flip: 'long',
    backColor: '#1b1c3a',
    inkSaver: false,
    style: 'color',        // 'color' = colour printer, 'paper' = black-only design for coloured paper
    mixYears: false,       // shuffle print order so no sheet (= paper colour) hints at the era
    cutLines: true,
  },
};

// ---------- persistence ----------
let storageFailed = false;
let testMode = false; // ?printtest: query overrides apply to this page only and are never saved
function save() {
  if (testMode) return;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    if (storageFailed) { storageFailed = false; renderWarnings(); }
  } catch {
    if (!storageFailed) { storageFailed = true; renderWarnings(); }
  }
}
function loadSaved() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw);
    state.songs = Array.isArray(s.songs) ? s.songs : [];
    state.songsEdited = !!s.songsEdited;
    state.settings = { ...state.settings, ...(s.settings || {}) };
    delete state.settings.groupDecades; // removed option (decade grouping hinted at the era)
    return true;
  } catch { return false; }
}

async function loadDefaultDeck() {
  const res = await fetch('decks/latvian.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('Could not load decks/latvian.json');
  const deck = await res.json();
  state.songs = deck.songs.map(normSong);
  if (deck.name && !state.settings.deckNameEdited) state.settings.deckName = deck.name;
}

/** Accept a bare ID or a pasted Deezer track URL; return digits only ('' if invalid). */
function cleanId(v) {
  const t = String(v ?? '').trim();
  const m = t.match(/track\/(\d+)/) || t.match(/^(\d+)$/);
  return m ? m[1] : '';
}
const validId = (id) => /^[1-9]\d*$/.test(String(id)) && Number.isSafeInteger(Number(id));
const validYear = (y) => Number.isInteger(Number(y)) && Number(y) >= 1900 && Number(y) <= 2100;
const validSong = (s) => validId(s.id) && validYear(s.year) && s.artist && s.title;

const unFormula = (v) => String(v ?? '').trim().replace(/^'(?=[=+\-@])/, '');

function normSong(s) {
  return {
    id: cleanId(s.id ?? s.deezer_id),
    artist: unFormula(s.artist),
    title: unFormula(s.title),
    year: validYear(s.year) ? Number(s.year) : '',
    cover: s.cover || '',
  };
}

// ---------- CSV ----------
function parseCsv(text) {
  text = text.replace(/^\ufeff/, '');
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  if (!rows.length) return [];
  const header = rows.shift().map((h) => h.trim().toLowerCase());
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}
const csvCell = (v) => {
  let t = String(v);
  if (/^[=+\-@\t\r]/.test(t) && !/^-?\d/.test(t)) t = "'" + t; // stop spreadsheets running it as a formula
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
function toCsv() {
  const lines = ['artist,title,year,deezer_id'];
  for (const s of state.songs) lines.push([s.artist, s.title, s.year, s.id].map(csvCell).join(','));
  return '\ufeff' + lines.join('\n') + '\n'; // BOM so Excel reads Latvian letters correctly
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- audio preview in the editor ----------
const audio = $('audio');
let playingBtn = null;
let previewGen = 0;
async function previewToggle(btn, id) {
  if (playingBtn === btn && !audio.paused && !audio.src.startsWith('blob:')) { audio.pause(); return; }
  const gen = ++previewGen;
  if (playingBtn) playingBtn.textContent = '▶';
  playingBtn = btn;
  btn.textContent = '…';
  // Stop the old song and play silence inside the tap, so Safari allows the real play() later.
  audio.pause();
  audio.src = SILENCE;
  audio.play().catch(() => {});
  let t;
  try {
    t = await getTrack(id);
  } catch {
    if (gen !== previewGen) return;
    btn.textContent = '!';
    btn.title = 'Could not reach Deezer, try again';
    return;
  }
  if (gen !== previewGen) return;
  if (!t.preview) {
    btn.textContent = '✕';
    btn.title = 'No preview available for this ID';
    return;
  }
  audio.src = t.preview;
  try {
    await audio.play();
    if (gen === previewGen) btn.textContent = '❚❚';
  } catch {
    if (gen === previewGen) { btn.textContent = '▶'; btn.title = 'Tap again to play'; }
  }
}
audio.addEventListener('pause', () => { if (playingBtn && playingBtn.textContent === '❚❚') playingBtn.textContent = '▶'; });

// ---------- rendering ----------
function renderSongs() {
  state.songs.sort((a, b) => (Number(a.year) || 9999) - (Number(b.year) || 9999) || a.artist.localeCompare(b.artist));
  const tbody = $('songs');
  tbody.innerHTML = '';
  state.songs.forEach((s) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><button class="btn small" data-act="play" title="Preview">▶</button></td>
      <td class="year"><input data-f="year" inputmode="numeric" value="${s.year}"></td>
      <td><input data-f="artist"></td>
      <td><input data-f="title"></td>
      <td><input data-f="id" style="width:120px"></td>
      <td><button class="btn small" data-act="del" title="Remove">✕</button></td>`;
    tr.querySelector('[data-f=artist]').value = s.artist;
    tr.querySelector('[data-f=title]').value = s.title;
    tr.querySelector('[data-f=id]').value = s.id;
    tr.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('change', () => {
        const f = inp.dataset.f;
        if (f === 'year') s.year = validYear(inp.value) ? Number(inp.value) : '';
        else if (f === 'id') { s.id = cleanId(inp.value); inp.value = s.id; }
        else s[f] = inp.value.trim();
        state.songsEdited = true;
        save();
        renderCount();
        renderPreview();
        renderWarnings();
      });
    });
    tr.querySelector('[data-act=del]').onclick = () => {
      state.songs.splice(state.songs.indexOf(s), 1);
      state.songsEdited = true;
      save();
      renderAll();
    };
    tr.querySelector('[data-act=play]').onclick = (e) => previewToggle(e.currentTarget, s.id);
    tbody.appendChild(tr);
  });
  renderCount();
}

const printable = () => state.songs.filter(validSong);

function renderCount() {
  const ok = printable();
  const years = ok.map((s) => Number(s.year));
  const skipped = state.songs.length - ok.length;
  $('count').textContent = state.songs.length
    ? `· ${ok.length} cards${years.length ? ` · ${Math.min(...years)}–${Math.max(...years)}` : ''} · ${Math.ceil(ok.length / 9)} sheets` +
      (skipped ? ` · ${skipped} incomplete (won’t print)` : '')
    : '· empty';
}

function renderWarnings() {
  const seen = new Map();
  const problems = [];
  for (const s of state.songs) {
    const name = s.title || s.artist || s.id || '(empty row)';
    if (!validId(s.id)) problems.push(`“${name}” has no valid Deezer ID`);
    if (!validYear(s.year)) problems.push(`“${name}” needs a 4-digit year`);
    if (!s.artist || !s.title) problems.push(`“${name}” is missing the artist or title`);
    if (s.artist.length > 60 || s.title.length > 70) problems.push(`“${name}” has very long text that may not fit on the card`);
    if (s.id && seen.has(s.id)) problems.push(`“${s.title}” is in the deck twice`);
    seen.set(s.id, true);
  }
  if (storageFailed) problems.unshift('⚠ This browser isn’t saving your changes (storage blocked or full). Export the deck so you don’t lose it.');
  const el = $('dupWarn');
  el.classList.toggle('hidden', !problems.length);
  el.textContent = problems.join(' · ');

  const url = playerBase();
  const uw = $('urlWarn');
  let msg = '';
  if (!/^https:\/\//.test(url)) msg = 'The player URL should be a public https:// address (e.g. GitHub Pages). Phones can’t open file:// or localhost links, and the in-app camera needs https.';
  else if (/localhost|127\.0\.0\.1|192\.168\.|10\.\d+\.\d+\.\d+/.test(url)) msg = 'This player URL only works on your own network. Host the site publicly before printing.';
  else if (!/play\.html$/.test(url)) msg = 'The player URL should end in play.html, e.g. https://you.github.io/music-game/play.html';
  uw.classList.toggle('hidden', !msg);
  uw.textContent = msg;
}

function qrData(text) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return { n, d };
}

function qrSvg(text) {
  const { n, d } = qrData(text);
  // 4-module white quiet zone (QR spec) is part of the SVG, whatever the code size.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><rect x="-4" y="-4" width="${n + 8}" height="${n + 8}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

function playerBase() {
  return (state.settings.playerUrl.trim() || defaultPlayerUrl).split('#')[0];
}

function cardUrl(s) {
  return `${playerBase()}#c=${encodeCard(s.id, s.year)}`;
}

const isPaper = () => state.settings.style === 'paper';

function frontEl(s) {
  const el = document.createElement('div');
  if (isPaper()) {
    el.className = 'pcard front paper';
    el.style.setProperty('--paper-tint', PREVIEW_TINT);
    el.innerHTML = paperFrontSvg();
  } else {
    el.className = 'pcard front' + (state.settings.inkSaver ? ' ink-saver' : '');
    el.style.setProperty('--card-bg', yearColor(s.year));
  }
  const a = document.createElement('div');
  a.className = 'artist' + (s.artist.length > 28 ? ' long' : '');
  a.textContent = s.artist;
  const y = document.createElement('div');
  y.className = 'year';
  y.textContent = s.year;
  const t = document.createElement('div');
  t.className = 'title' + (s.title.length > 34 ? ' long' : '');
  t.textContent = s.title;
  el.append(a, y, t);
  return el;
}

function backEl(s) {
  const el = document.createElement('div');
  if (isPaper()) {
    el.className = 'pcard back paper';
    el.style.setProperty('--paper-tint', PREVIEW_TINT);
    el.innerHTML = paperBackSvg(qrData(cardUrl(s)), state.settings.deckName);
    return el;
  }
  el.className = 'pcard back';
  el.style.setProperty('--back-bg', state.settings.backColor);
  el.style.setProperty('--back-fg', textOn(state.settings.backColor));
  const q = document.createElement('div');
  q.className = 'qr';
  q.innerHTML = qrSvg(cardUrl(s));
  const n = document.createElement('div');
  n.className = 'deck';
  n.textContent = state.settings.deckName;
  el.append(q, n);
  return el;
}

const blank = () => Object.assign(document.createElement('div'), { className: 'pcard' });

function renderPreview() {
  const strip = $('preview');
  strip.innerHTML = '';
  state.songs.slice(0, 3).forEach((s) => strip.append(frontEl(s), backEl(s)));
}

let lastPrintKey = '';
function buildPrint() {
  // Unchanged since the last build (e.g. Print button, then beforeprint): keep the decoded images.
  const key = JSON.stringify([state.settings, state.songs, defaultPlayerUrl]);
  if (key === lastPrintKey && $('print-root').childElementCount) return printable().length;
  lastPrintKey = key;
  const { paper, flip, cutLines } = state.settings;
  const [w, h, size] = PAPER[paper] || PAPER.a4;
  // Centre the 3x3 block with page margins (0.5 mm slack so rounding can't overflow).
  const blockW = 3 * CARD_W + 2 * GAP, blockH = 3 * CARD_H + 2 * GAP;
  let mx = ((w - blockW) / 2 - 0.5).toFixed(2), my = ((h - blockH) / 2 - 0.5).toFixed(2);
  const forced = new URLSearchParams(location.search).get('pagemargin'); // test hook: simulate browser margins
  if (forced) mx = my = forced;
  $('page-size').textContent = `@page { size: ${size}; margin: ${my}mm ${mx}mm; background: #fff; } :root { --card-gap: ${GAP}mm; }`;
  const root = $('print-root');
  root.innerHTML = '';
  const songs = state.settings.mixYears ? mixed(printable()) : printable();
  for (let i = 0; i < songs.length; i += 9) {
    const page = songs.slice(i, i + 9);
    const cells = Array.from({ length: 9 }, (_, k) => page[k] || null);

    const front = document.createElement('div');
    front.className = 'sheet' + (cutLines ? ' cutlines' : '');
    cells.forEach((s) => front.append(s ? frontEl(s) : blank()));

    // Backs are mirrored so each QR lands behind its own front after duplex printing.
    let order;
    if (flip === 'short') order = [6, 7, 8, 3, 4, 5, 0, 1, 2];
    else order = [2, 1, 0, 5, 4, 3, 8, 7, 6];
    const back = document.createElement('div');
    back.className = 'sheet' + (cutLines ? ' cutlines' : '');
    order.forEach((k) => back.append(cells[k] ? backEl(cells[k]) : blank()));

    root.append(front, back);
  }
  return songs.length;
}

/** Spread the years evenly: sorted by year, card i goes to sheet i % sheets, so every sheet
 *  gets one card from each ninth of the timeline (no sheet is "the old one"). Stable output. */
function mixed(songs) {
  const sorted = [...songs].sort((a, b) => a.year - b.year);
  const sheets = Math.ceil(sorted.length / 9);
  const out = [];
  for (let k = 0; k < sheets; k++) for (let i = k; i < sorted.length; i += sheets) out.push(sorted[i]);
  return out;
}

function renderSettings() {
  const s = state.settings;
  $('deckName').value = s.deckName;
  $('playerUrl').value = s.playerUrl;
  $('playerUrl').placeholder = defaultPlayerUrl;
  $('paper').value = s.paper;
  $('flip').value = s.flip;
  $('backColor').value = s.backColor;
  $('inkSaver').checked = s.inkSaver;
  $('style').value = s.style;
  $('mixYears').checked = s.mixYears;
  $('cutLines').checked = s.cutLines;
}

function renderAll() {
  renderSongs();
  renderWarnings();
  renderPreview();
}

// ---------- events ----------
for (const [id, key, prop] of [
  ['deckName', 'deckName', 'value'], ['playerUrl', 'playerUrl', 'value'], ['paper', 'paper', 'value'],
  ['flip', 'flip', 'value'], ['backColor', 'backColor', 'value'], ['inkSaver', 'inkSaver', 'checked'],
  ['style', 'style', 'value'], ['mixYears', 'mixYears', 'checked'],
  ['cutLines', 'cutLines', 'checked'],
]) {
  $(id).addEventListener('input', () => {
    state.settings[key] = $(id)[prop];
    if (key === 'deckName') state.settings.deckNameEdited = true;
    save();
    if (key === 'style' && $(id).value === 'paper' && !state.settings.mixYears) {
      state.settings.mixYears = true; // so a sheet's paper colour never hints at the era
      $('mixYears').checked = true;
      save();
    }
    renderWarnings();
    renderPreview();
    if (key === 'mixYears' || key === 'style') buildPrint();
  });
}

$('loadDefault').onclick = async () => {
  if (state.songs.length && !confirm('Replace the current list with the Latvian deck?')) return;
  try { await loadDefaultDeck(); state.songsEdited = false; save(); renderAll(); } catch (e) { alert(e.message); }
};
$('clearDeck').onclick = () => {
  if (!confirm('Remove all songs?')) return;
  state.songs = [];
  state.songsEdited = true;
  save();
  renderAll();
};
$('exportCsv').onclick = () => download('deck.csv', toCsv(), 'text/csv');
$('exportJson').onclick = () =>
  download('deck.json', JSON.stringify({ name: state.settings.deckName, songs: state.songs }, null, 1), 'application/json');
$('importFile').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  try {
    const isJson = file.name.toLowerCase().endsWith('.json');
    const parsed = isJson ? JSON.parse(text) : null;
    const list = isJson ? (Array.isArray(parsed) ? parsed : parsed.songs || []) : parseCsv(text);
    const songs = list.map(normSong).filter((s) => s.id || s.title);
    if (!songs.length) {
      alert('No songs found in that file. Expected columns: artist, title, year, deezer_id.');
      e.target.value = '';
      return;
    }
    const replace = !state.songs.length || confirm(`Import ${songs.length} songs. OK = replace current list, Cancel = add to it.`);
    state.songs = replace ? songs : state.songs.concat(songs);
    state.songsEdited = true;
    if (replace && parsed?.name) {
      state.settings.deckName = String(parsed.name);
      state.settings.deckNameEdited = true;
      renderSettings();
    }
    save();
    renderAll();
  } catch (err) {
    alert('Could not read file: ' + err.message);
  }
  e.target.value = '';
};

const pendingAdds = new Set();

async function doSearch() {
  const q = $('q').value.trim();
  if (!q) return;
  const box = $('results');
  box.textContent = 'Searching…';
  try {
    const tracks = await search(q, 15);
    box.innerHTML = '';
    if (!tracks.length) box.textContent = 'No results with a preview.';
    for (const t of tracks) {
      const row = document.createElement('div');
      row.className = 'result';
      row.innerHTML = `<img alt="" loading="lazy"><div class="meta"><b></b><span></span></div>
        <div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn small">▶</button><button class="btn small primary">Add</button></div>`;
      row.querySelector('img').src = t.album?.cover_small || '';
      row.querySelector('b').textContent = t.title;
      row.querySelector('span').textContent = `${t.artist.name} · ${t.album?.title || ''}`;
      const [playB, addB] = row.querySelectorAll('button');
      playB.onclick = () => previewToggle(playB, t.id);
      addB.onclick = async () => {
        const id = String(t.id);
        if (addB.disabled || pendingAdds.has(id)) return;
        addB.disabled = true;
        if (state.songs.some((s) => s.id === id)) { addB.textContent = 'Added'; return; }
        pendingAdds.add(id);
        addB.textContent = '…';
        let year = '';
        try {
          const full = await getTrack(t.id);
          year = Number((full.release_date || full.album?.release_date || '').slice(0, 4)) || '';
        } catch { /* leave blank */ }
        pendingAdds.delete(id);
        if (state.songs.some((s) => s.id === id)) { addB.textContent = 'Added'; return; }
        state.songsEdited = true;
        state.songs.push({ id, artist: t.artist.name, title: t.title_short || t.title, year, cover: t.album?.cover_medium || '' });
        save();
        renderAll();
        addB.textContent = 'Added';
      };
      box.appendChild(row);
    }
  } catch (err) {
    box.textContent = 'Search failed: ' + err.message;
  }
}
$('searchBtn').onclick = doSearch;
$('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });

$('printBtn').onclick = async () => {
  document.activeElement?.blur?.();
  const n = buildPrint();
  if (!n) { alert('No printable songs (each needs a Deezer ID and a year).'); return; }
  const skipped = state.songs.length - n;
  if (skipped && !confirm(`${skipped} song(s) are missing a Deezer ID or year and will be left out. Print the other ${n}?`)) return;
  // Paper style uses images: make sure they are decoded so the print never misses the artwork.
  await Promise.all([...$('print-root').querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  window.print();
};
// Also cover the browser's own Print command (Cmd/Ctrl+P).
window.addEventListener('beforeprint', () => {
  document.activeElement?.blur?.(); // commit a half-typed edit (fires its change handler)
  buildPrint();
});
$('testQr').onclick = () => {
  const s = printable()[0];
  if (s) window.open(cardUrl(s), '_blank');
};

// ---------- init ----------
(async function init() {
  // Use the published deck unless this browser holds a list the user changed,
  // so deck updates (new songs, corrected years) show up automatically.
  if (!loadSaved() || !state.songsEdited) {
    try { await loadDefaultDeck(); save(); } catch { /* deck file missing: keep what we have */ }
  }
  // Saves from before the deck was named keep the old default; switch them over.
  if (!state.settings.deckNameEdited && state.settings.deckName === 'Dziesmu laiks') state.settings.deckName = 'UZMINI NU';
  // Older saves stored the automatic URL; treat that as "automatic" again.
  if (state.settings.playerUrl === defaultPlayerUrl) state.settings.playerUrl = '';
  renderSettings();
  renderAll();
  // ?printtest&paper=letter&flip=short... lets automated print builds pick settings (not saved).
  const qs = new URLSearchParams(location.search);
  if (!qs.has('printtest')) return;
  testMode = true;
  if (qs.has('paper')) state.settings.paper = qs.get('paper');
  if (qs.has('flip')) state.settings.flip = qs.get('flip');
  if (qs.has('style')) state.settings.style = qs.get('style');
  if (qs.has('mix')) state.settings.mixYears = qs.get('mix') === '1';
  if (qs.has('player')) state.settings.playerUrl = qs.get('player');
  renderSettings();
  renderAll();
  buildPrint();
  document.body.dataset.ready = '1';
})();
