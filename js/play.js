import { getTrack, parseCard } from './deezer.js';
import { decadeColor } from './colors.js';
import { SILENCE } from './silence.js';

const $ = (id) => document.getElementById(id);
const audio = $('audio');
const disc = $('disc');
const discIcon = $('discIcon');
const statusEl = $('status');
const progress = $('progress');
const revealBtn = $('revealBtn');
const revealCard = $('revealCard');
const scanBtn = $('scanBtn');
const scanner = $('scanner');
const video = $('video');
const counter = $('counter');

const ICONS = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
  replay: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"/></svg>',
  scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/></svg>',
};

const RING = 2 * Math.PI * 47;
progress.style.strokeDasharray = RING;
progress.style.strokeDashoffset = RING;

let current = null; // { id, year, track, fetchedAt, counted }
let played = 0;
let loadToken = 0;
const PREVIEW_MAX_AGE = 10 * 60 * 1000; // Deezer preview links expire after ~15 min

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

function setIcon(name) {
  discIcon.innerHTML = ICONS[name];
  disc.setAttribute('aria-label', name);
}

function updateCounter() {
  counter.textContent = played ? `${played} song${played === 1 ? '' : 's'} played` : '';
}

// ---- iOS / Safari audio unlock -------------------------------------------
// Audio can only start from a user gesture. When the user taps "Scan card",
// we play a tiny silent clip on the shared <audio> element; after that the
// same element may start playback later (after the QR is detected).


function unlockAudio() {
  if (current?.track && !audio.paused) return;
  audio.src = SILENCE;
  audio.play().catch(() => {});
}

/** After the unlock trick, put the current song back on the audio element. */
function restoreSong() {
  if (current?.track && audio.src === SILENCE) {
    audio.src = current.track.preview;
    resetProgress();
    setIcon('play');
    setStatus('Tap the record to play');
  }
}

const isSilence = () => audio.src === SILENCE;

// ---- Card loading & playback ---------------------------------------------
async function fetchTrack(id) {
  const track = await getTrack(id);
  if (!track || !track.id) throw new Error('This card’s song could not be found.');
  if (!track.preview) throw new Error('This song has no preview available.');
  return track;
}

async function loadCard(card, { autoplay = false } = {}) {
  const token = ++loadToken;
  current = { id: card.id, year: card.year, track: null };
  audio.pause();
  hideReveal();
  resetProgress();
  setIcon('play');
  setStatus('Loading…');
  disc.disabled = true;
  try {
    const track = await fetchTrack(card.id);
    if (token !== loadToken) return;
    current.track = track;
    current.fetchedAt = Date.now();
    audio.src = track.preview;
    disc.disabled = false;
    revealBtn.classList.remove('hidden');
    if (autoplay) {
      try {
        await audio.play();
        return;
      } catch { /* fall through: needs a tap */ }
      if (token !== loadToken) return;
    }
    setStatus('Tap the record to play');
  } catch (err) {
    if (token !== loadToken) return;
    disc.disabled = false;
    // Keep the card so a tap on the record retries.
    setIcon('replay');
    const msg = /network|timed out/i.test(err.message) ? 'Couldn’t reach the music service.' : err.message;
    setStatus(`${msg} Tap the record to try again.`, true);
  }
}

let refreshing = false;

async function togglePlay() {
  if (!current) { openScanner(); return; }
  if (!current.track) { loadCard(current, { autoplay: true }); return; }
  if (!audio.paused) { audio.pause(); return; }
  if (refreshing || document.hidden) return;
  if (isSilence()) restoreSong();
  if (audio.ended || audio.currentTime >= (audio.duration || 30) - 0.2) audio.currentTime = 0;

  // Remember which card this tap was for; a new scan while we await must win.
  const card = current;
  const token = loadToken;
  const stillCurrent = () => current === card && loadToken === token && !document.hidden;

  const stale = Date.now() - (card.fetchedAt || 0) > PREVIEW_MAX_AGE;
  if (!stale) {
    try { await audio.play(); return; } catch (err) {
      // AbortError = playback was interrupted (paused / new card); not a broken link.
      if (err?.name === 'AbortError' || !stillCurrent()) return;
      if (err?.name === 'NotAllowedError') { setStatus('Tap again to play', true); return; }
    }
  }
  // Stale or broken preview link: fetch a new one.
  refreshing = true;
  setStatus('Loading…');
  try {
    const pos = audio.currentTime || 0;
    const track = await fetchTrack(card.id);
    if (!stillCurrent()) return;
    card.track = track;
    card.fetchedAt = Date.now();
    audio.src = track.preview;
    if (pos && pos < 29) audio.currentTime = pos;
    await audio.play();
  } catch (err) {
    if (!stillCurrent() || err?.name === 'AbortError') return;
    setStatus(err?.name === 'NotAllowedError' ? 'Tap again to play' : 'Couldn’t play this song. Tap to try again.', true);
  } finally {
    refreshing = false;
  }
}

function resetProgress() {
  progress.style.strokeDashoffset = RING;
}

audio.addEventListener('play', () => {
  if (isSilence() || !current?.track) return;
  disc.classList.add('spinning');
  setIcon('pause');
  setStatus('Playing…');
});
audio.addEventListener('playing', () => {
  if (isSilence() || !current?.track) return;
  if (!current.counted) {
    current.counted = true;
    played++;
    updateCounter();
  }
});
audio.addEventListener('pause', () => {
  disc.classList.remove('spinning');
  if (isSilence() || !current?.track) return;
  setIcon(audio.ended ? 'replay' : 'play');
  if (!audio.ended) setStatus('Paused');
});
audio.addEventListener('ended', () => {
  if (isSilence() || !current?.track) return;
  setIcon('replay');
  setStatus('Time’s up! Make your guess.');
});
audio.addEventListener('timeupdate', () => {
  if (isSilence()) return;
  const d = audio.duration || 30;
  progress.style.strokeDashoffset = RING * (1 - Math.min(audio.currentTime / d, 1));
});

disc.addEventListener('click', togglePlay);

// Stop when the tab is hidden (screen lock, or a new card opened in another tab).
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !audio.paused) audio.pause();
});

// ---- Reveal ----------------------------------------------------------------
function hideReveal() {
  revealCard.classList.add('hidden');
  $('discWrap').classList.remove('hidden');
  revealBtn.classList.add('hidden');
  revealBtn.textContent = 'Reveal';
}

revealBtn.addEventListener('click', () => {
  if (!current || !current.track) return;
  const showing = !revealCard.classList.contains('hidden');
  if (showing) {
    revealCard.classList.add('hidden');
    $('discWrap').classList.remove('hidden');
    revealBtn.textContent = 'Reveal';
    return;
  }
  const t = current.track;
  const year = current.year || (t.release_date || t.album?.release_date || '').slice(0, 4) || '?';
  $('rArtist').textContent = t.artist?.name || '';
  $('rTitle').textContent = t.title || '';
  $('rYear').textContent = year;
  revealCard.style.setProperty('--card-bg', decadeColor(year));
  revealCard.classList.remove('hidden');
  $('discWrap').classList.add('hidden');
  revealBtn.textContent = 'Hide';
});

// ---- QR scanner -------------------------------------------------------------
let stream = null;
let scanning = false;
let scanSession = 0;
let detector = null;
let detectorFailures = 0;
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

async function openScanner() {
  if (!scanner.classList.contains('hidden')) return; // already open
  unlockAudio();
  if (!navigator.mediaDevices?.getUserMedia) {
    restoreSong();
    setStatus('No camera access here (the page must be opened over https). You can scan cards with the phone’s camera app instead.', true);
    return;
  }
  const session = ++scanSession;
  scanner.classList.remove('hidden');
  $('scanMsg').textContent = 'Starting camera…';
  let s;
  try {
    s = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (err) {
    if (session !== scanSession) return;
    closeScanner();
    restoreSong();
    const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
    setStatus(denied
      ? 'Camera permission denied. Allow it in the browser settings, or scan cards with the phone’s camera app.'
      : 'Couldn’t start the camera. You can scan cards with the phone’s camera app instead.', true);
    return;
  }
  if (session !== scanSession) { s.getTracks().forEach((t) => t.stop()); return; }
  stream = s;
  video.srcObject = stream;
  try {
    await video.play();
  } catch (err) {
    if (session !== scanSession) return;
    closeScanner();
    restoreSong();
    setStatus('Couldn’t show the camera preview. Try again, or scan with the phone’s camera app.', true);
    return;
  }
  if (session !== scanSession) return;
  if (!detector && 'BarcodeDetector' in window && detectorFailures < 3) {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.includes('qr_code')) detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    } catch { detector = null; }
  }
  if (session !== scanSession) return;
  $('scanMsg').textContent = 'Point the camera at the QR code';
  scanning = true;
  scanLoop(session);
}

function closeScanner() {
  scanSession++;
  scanning = false;
  scanner.classList.add('hidden');
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
}

async function detect() {
  if (video.readyState < 2) return null;
  if (detector) {
    try {
      const codes = await detector.detect(video);
      detectorFailures = 0;
      return codes[0]?.rawValue || null;
    } catch (err) {
      // Some Android builds expose BarcodeDetector but it always fails: fall back to jsQR.
      if (++detectorFailures >= 3) detector = null;
      return null;
    }
  }
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) return null;
  const scale = Math.min(1, 640 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
  return code?.data || null;
}

async function scanLoop(session) {
  while (scanning && session === scanSession) {
    let text = null;
    try { text = await detect(); } catch { /* keep trying */ }
    if (!scanning || session !== scanSession) return;
    if (text) {
      const card = parseCard(text);
      if (card) {
        closeScanner();
        if (navigator.vibrate) navigator.vibrate(60);
        if (/#c=/.test(text)) history.replaceState(null, '', '#' + text.split('#')[1]);
        loadCard(card, { autoplay: true });
        return;
      }
      $('scanMsg').textContent = 'That QR code isn’t one of our cards';
    }
    await new Promise((r) => setTimeout(r, 120));
  }
}

scanBtn.addEventListener('click', openScanner);
$('cancelScan').addEventListener('click', () => {
  closeScanner();
  restoreSong();
});

// ---- Opened from a QR link (phone camera app) -------------------------------
function fromLocation() {
  const card = parseCard(location.hash) || parseCard(location.search);
  if (card) loadCard(card);
}
window.addEventListener('hashchange', fromLocation);
setIcon('scan');
fromLocation();
