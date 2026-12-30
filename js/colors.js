// Card front colour follows a smooth gradient through the years:
// warm amber/brick for the 1970s -> magenta/purple (80s-90s) -> indigo/blue (2000s)
// -> teal/green for the newest songs. Every point keeps white text at >= 5:1 contrast.
const STOPS = [
  [1970, '#8f4a12'],
  [1977, '#b0361d'],
  [1984, '#a8174f'],
  [1991, '#7b1d96'],
  [1998, '#3a36b0'],
  [2005, '#1259a8'],
  [2012, '#0a7090'],
  [2019, '#0b7a66'],
  [2025, '#2a7a2e'],
];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/** Colour for a release year (years outside 1970-2025 use the end colours). */
export function yearColor(year) {
  const y = Number(year);
  if (!Number.isFinite(y)) return '#495057';
  if (y <= STOPS[0][0]) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) {
    const [y1, c1] = STOPS[i];
    if (y <= y1) {
      const [y0, c0] = STOPS[i - 1];
      const t = (y - y0) / (y1 - y0);
      const a = rgb(c0), b = rgb(c1);
      return hex(a.map((v, k) => v + (b[k] - v) * t));
    }
  }
  return STOPS[STOPS.length - 1][1];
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
