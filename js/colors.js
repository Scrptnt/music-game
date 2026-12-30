// One colour per decade, used on card fronts and the player's reveal card.
const DECADES = {
  1950: '#7a5c3e',
  1960: '#d0563b',
  1970: '#c25e0e',
  1980: '#d6336c',
  1990: '#7048e8',
  2000: '#1c7ed6',
  2010: '#2b8a3e',
  2020: '#0b7285',
};
export function decadeColor(year) {
  const d = Math.floor(Number(year) / 10) * 10;
  return DECADES[d] || (d < 1950 ? '#5c4a3a' : '#495057');
}

/** Black or white text, whichever has the higher WCAG contrast on the given hex background. */
export function textOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  const vsWhite = 1.05 / (L + 0.05);
  const vsBlack = (L + 0.05) / 0.05;
  return vsWhite >= vsBlack ? '#fff' : '#111';
}
