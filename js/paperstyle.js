// "Coloured paper" card style: black-only line art for mono printers.
// The paper supplies the colour; everything not printed shows the paper.
// All drawings are SVG in millimetres on a 63 x 88 card.

const W = 63, H = 88, CX = 31.5, CY = 44;
const WINDOW = { x: 6.5, y: 34.5, w: 50, h: 19, r: 3 }; // clear window that holds the year
let uid = 0;

const f = (n) => +n.toFixed(2);

function frame() {
  return `<rect x="2.5" y="2.5" width="58" height="83" rx="3" fill="none" stroke="#000" stroke-width="0.45"/>
    <rect x="3.7" y="3.7" width="55.6" height="80.6" rx="2.2" fill="none" stroke="#000" stroke-width="0.15"/>`;
}

/** True if a dot would touch the clear gap (1.2 mm) around the rounded year window. */
function inHole(cx, cy, r) {
  const g = 1.2 + r, x0 = WINDOW.x - g, y0 = WINDOW.y - g, x1 = WINDOW.x + WINDOW.w + g, y1 = WINDOW.y + WINDOW.h + g;
  if (cx < x0 || cx > x1 || cy < y0 || cy > y1) return false;
  const rc = WINDOW.r + g;                         // rounded corners
  const nx = Math.min(Math.max(cx, x0 + rc), x1 - rc), ny = Math.min(Math.max(cy, y0 + rc), y1 - rc);
  return Math.hypot(cx - nx, cy - ny) <= rc;
}

/** Halftone dots over the whole card: biggest around the year window, fading to fine dots
 *  at the top and bottom where the artist and title sit. Same on every card, so it gives nothing away.
 *  Drawn once on a 600 dpi canvas and reused as one image: as vectors, ~2300 dots x 144 cards made a 56 MB PDF. */
const DPI = 600, PX = DPI / 25.4;
let dotUrl = null;
export function dotFadeImage() {
  if (dotUrl) return dotUrl;
  const c = document.createElement('canvas');
  c.width = Math.round(W * PX); c.height = Math.round(H * PX);
  const g = c.getContext('2d');
  g.scale(PX, PX);
  roundRect(g, 3.7, 3.7, W - 7.4, H - 7.4, 2.2); g.clip();
  g.fillStyle = '#000';
  const top = 3.7, bottom = H - 3.7, left = 3.7, right = W - 3.7;
  const near = WINDOW.h / 2 + 1.2;                 // centre line -> window edge
  const far = CY - top;                            // centre line -> inner frame
  const step = 1.4, rMax = 0.6, rMin = 0.1;
  g.beginPath();
  for (let row = 0, yy = top + step / 2; yy < bottom; yy += step, row++) {
    const t = Math.min(1, Math.max(0, (Math.abs(yy - CY) - near) / (far - near))); // 0 at window, 1 at edge
    const r = rMin + (rMax - rMin) * Math.pow(1 - t, 1.5);
    for (let xx = left + (row % 2 ? step : step / 2); xx < right; xx += step) {
      if (inHole(xx, yy, r)) continue;
      g.moveTo(xx + r, yy); g.arc(xx, yy, r, 0, 2 * Math.PI);
    }
  }
  g.fill();
  return (dotUrl = c.toDataURL('image/png'));
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  addRoundRect(g, x, y, w, h, r);
}
function addRoundRect(g, x, y, w, h, r) {
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** Background art for a card front (the text is HTML on top). */
export function paperFrontSvg() {
  const win = WINDOW;
  return `<img class="cardart" src="${dotFadeImage()}" alt="">
  <svg class="cardart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    ${frame()}
    <rect x="${win.x}" y="${win.y}" width="${win.w}" height="${win.h}" rx="${win.r}" fill="none" stroke="#000" stroke-width="0.35"/>
  </svg>`;
}

const QR_BOX = { x: 11.5, y: 13, s: 40 };          // QR incl. 4-module quiet zone
const HOLE = { x: QR_BOX.x - 1.2, y: QR_BOX.y - 1.2, s: QR_BOX.s + 2.4 };
const PILL = { x: 9.5, y: 61, w: 44, h: 10 };

/** Record grooves for the back, drawn once at 600 dpi and shared by every card (as vectors Chrome
 *  writes each circle as dozens of curves, which made the PDF huge). Gaps for the QR and the name. */
let grooveUrl = null;
function grooveImage() {
  if (grooveUrl) return grooveUrl;
  const c = document.createElement('canvas');
  c.width = Math.round(W * PX); c.height = Math.round(H * PX);
  const g = c.getContext('2d');
  g.scale(PX, PX);
  g.beginPath();
  addRoundRect(g, 3.7, 3.7, W - 7.4, H - 7.4, 2.2);
  addRoundRect(g, HOLE.x, HOLE.y, HOLE.s, HOLE.s, 3);
  addRoundRect(g, PILL.x - 1.5, PILL.y - 1.5, PILL.w + 3, PILL.h + 3, PILL.h / 2 + 1.5);
  g.clip('evenodd');
  g.strokeStyle = '#000'; g.lineWidth = 0.16;
  g.beginPath();
  for (let r = 3; r < 56; r += 1.05) { g.moveTo(CX + r, CY); g.arc(CX, CY, r, 0, 2 * Math.PI); }
  g.stroke();
  return (grooveUrl = c.toDataURL('image/png'));
}

const NAME_FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const fitCache = new Map();
/** Font size (mm) and letter spacing so the deck name fits maxW mm; 4.1 mm when it already fits. */
function fitName(name, maxW) {
  if (fitCache.has(name)) return fitCache.get(name);
  const g = document.createElement('canvas').getContext('2d');
  g.font = `800 100px ${NAME_FONT}`;
  const n = [...name].length;
  const width = (size, spacing) => (g.measureText(name).width / 100) * size + spacing * Math.max(0, n - 1);
  let size = 4.1, spacing = 0.9;
  if (width(size, spacing) > maxW) { spacing = 0.3; size = Math.max(2.2, (maxW - spacing * Math.max(0, n - 1)) / (g.measureText(name).width / 100)); size = Math.min(size, 4.1); }
  const out = { size: f(size), spacing, squeeze: width(size, spacing) > maxW };
  fitCache.set(name, out);
  return out;
}

/** Complete card back: record grooves, QR on clear paper, deck name in a black pill.
 *  The name is drawn in the "halo" colour: white = unprinted paper. */
export function paperBackSvg(qr, deckName) {
  const q = QR_BOX, hole = HOLE, pill = PILL;
  const name = String(deckName || '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const n = qr.n + 8;
  // Long deck names: shrink to fit the pill (white text outside it would be invisible on paper).
  const { size, spacing, squeeze } = fitName(String(deckName || ''), pill.w - pill.h); // keep clear of the round ends
  return `<img class="cardart" src="${grooveImage()}" alt="">
  <svg class="cardart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    ${frame()}
    <rect x="${hole.x}" y="${hole.y}" width="${hole.s}" height="${hole.s}" rx="3" fill="none" stroke="#000" stroke-width="0.35"/>
    <svg x="${q.x}" y="${q.y}" width="${q.s}" height="${q.s}" viewBox="-4 -4 ${n} ${n}" shape-rendering="crispEdges"><path d="${qr.d}" fill="#000"/></svg>
    <rect x="${pill.x}" y="${pill.y}" width="${pill.w}" height="${pill.h}" rx="${pill.h / 2}" fill="#000"/>
    <text x="${CX}" y="${pill.y + pill.h / 2}" text-anchor="middle" dominant-baseline="central"
      font-family="${NAME_FONT}"
      font-weight="800" font-size="${size}" letter-spacing="${spacing}" style="fill: var(--halo, #fff)"${squeeze ? ` textLength="${pill.w - pill.h}" lengthAdjust="spacingAndGlyphs"` : ''}>${name}</text>
  </svg>`;
}

// Tint used only for the on-screen preview of the paper style.
export const PREVIEW_TINT = '#f6e7a1';
