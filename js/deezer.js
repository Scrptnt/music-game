// Minimal Deezer public API client. Deezer does not send CORS headers,
// so we use its JSONP mode (output=jsonp&callback=...).
// Preview MP3 URLs are signed and expire after a while, so cards only store
// the track ID and the player fetches a fresh preview URL at play time.

let seq = 0;

export function jsonp(url, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const cb = `__dz_cb_${Date.now()}_${seq++}`;
    const script = document.createElement('script');
    const cleanup = () => {
      clearTimeout(timer);
      delete window[cb];
      script.remove();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Deezer request timed out'));
    }, timeoutMs);
    window[cb] = (data) => {
      cleanup();
      if (data && data.error) reject(new Error(data.error.message || 'Deezer error'));
      else resolve(data);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error('Network error talking to Deezer'));
    };
    const sep = url.includes('?') ? '&' : '?';
    script.src = `https://api.deezer.com${url}${sep}output=jsonp&callback=${cb}`;
    document.head.appendChild(script);
  });
}

export const getTrack = (id) => jsonp(`/track/${encodeURIComponent(id)}`);

export async function search(query, limit = 20) {
  const res = await jsonp(`/search?q=${encodeURIComponent(query)}&limit=${limit}`);
  return (res.data || []).filter((t) => t.preview && t.readable !== false);
}

/*
 * Card payload. The QR encodes  <playerUrl>#c=<id36>-<year36>
 * The year is lightly scrambled so it isn't readable in the address bar.
 */
export function encodeCard(id, year) {
  const y = year ? ((Number(year) - 1900 + 37) * 3).toString(36) : '';
  return Number(id).toString(36) + (y ? '-' + y : '');
}

/** Parse a scanned QR payload / URL / bare number -> { id, year } or null. */
export function parseCard(text) {
  if (!text) return null;
  const s = String(text).trim();
  let m = s.match(/[#?&]c=([0-9a-z]+)(?:-([0-9a-z]+))?/i);
  if (m) {
    const id = String(parseInt(m[1], 36));
    let year = null;
    if (m[2]) {
      const n = parseInt(m[2], 36);
      if (n % 3 === 0) year = n / 3 - 37 + 1900;
    }
    return { id, year };
  }
  m = s.match(/[#?&]t=(\d+)/) || s.match(/deezer\.com\/(?:[a-z]{2}\/)?track\/(\d+)/i);
  if (m) return { id: m[1], year: null };
  if (/^\d{3,}$/.test(s)) return { id: s, year: null };
  return null;
}
