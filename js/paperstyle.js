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
 *  at the top and bottom where the artist and title sit. Same on every card, so it gives nothing away. */
function dotFade() {
  const top = 3.7, bottom = H - 3.7, left = 3.7, right = W - 3.7;
  const near = WINDOW.h / 2 + 1.2;                 // distance from the centre line to the window edge
  const far = CY - top;                            // distance to the inner frame
  const step = 1.4, rMax = 0.6, rMin = 0.1;
  let out = '';
  for (let row = 0, yy = top + step / 2; yy < bottom; yy += step, row++) {
    const t = Math.min(1, Math.max(0, (Math.abs(yy - CY) - near) / (far - near))); // 0 at window, 1 at edge
    const r = rMin + (rMax - rMin) * Math.pow(1 - t, 1.5);
    for (let xx = left + (row % 2 ? step : step / 2); xx < right; xx += step) {
      if (inHole(xx, yy, r)) continue;
      out += `<circle cx="${f(xx)}" cy="${f(yy)}" r="${f(r)}"/>`;
    }
  }
  return out;
}

/** Background art for a card front (the text is HTML on top). */
export function paperFrontSvg() {
  const id = `pf${++uid}`;
  const win = WINDOW;
  return `<svg class="cardart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <defs>
      <clipPath id="${id}c"><rect x="3.7" y="3.7" width="55.6" height="80.6" rx="2.2"/></clipPath>
    </defs>
    ${frame()}
    <g clip-path="url(#${id}c)" fill="#000">${dotFade()}</g>
    <rect x="${win.x}" y="${win.y}" width="${win.w}" height="${win.h}" rx="${win.r}" fill="none" stroke="#000" stroke-width="0.35"/>
  </svg>`;
}

/** Complete card back: record grooves, QR on clear paper, knocked-out deck name. */
export function paperBackSvg(qr, deckName) {
  const id = `pb${++uid}`;
  const q = { x: 11.5, y: 13, s: 40 };            // QR incl. 4-module quiet zone
  const hole = { x: q.x - 1.2, y: q.y - 1.2, s: q.s + 2.4 };
  const pill = { x: 9.5, y: 61, w: 44, h: 10 };
  let grooves = '';
  for (let r = 3; r < 56; r += 1.05) grooves += `<circle cx="${CX}" cy="${CY}" r="${f(r)}"/>`;
  const name = String(deckName || '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const n = qr.n + 8;
  return `<svg class="cardart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <defs>
      <clipPath id="${id}c"><rect x="3.7" y="3.7" width="55.6" height="80.6" rx="2.2"/></clipPath>
      <mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="#fff"/>
        <rect x="${hole.x}" y="${hole.y}" width="${hole.s}" height="${hole.s}" rx="3" fill="#000"/>
        <rect x="${pill.x - 1.5}" y="${pill.y - 1.5}" width="${pill.w + 3}" height="${pill.h + 3}" rx="${pill.h / 2 + 1.5}" fill="#000"/>
      </mask>
      <mask id="${id}t" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="#000"/>
        <rect x="${pill.x}" y="${pill.y}" width="${pill.w}" height="${pill.h}" rx="${pill.h / 2}" fill="#fff"/>
        <text x="${CX}" y="${pill.y + pill.h / 2}" text-anchor="middle" dominant-baseline="central"
          font-family="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
          font-weight="800" font-size="4.1" letter-spacing="0.9" fill="#000">${name}</text>
      </mask>
    </defs>
    ${frame()}
    <g clip-path="url(#${id}c)" mask="url(#${id}m)" fill="none" stroke="#000" stroke-width="0.16">${grooves}</g>
    <rect x="${hole.x}" y="${hole.y}" width="${hole.s}" height="${hole.s}" rx="3" fill="none" stroke="#000" stroke-width="0.35"/>
    <svg x="${q.x}" y="${q.y}" width="${q.s}" height="${q.s}" viewBox="-4 -4 ${n} ${n}" shape-rendering="crispEdges"><path d="${qr.d}" fill="#000"/></svg>
    <rect x="${pill.x}" y="${pill.y}" width="${pill.w}" height="${pill.h}" rx="${pill.h / 2}" fill="#000" mask="url(#${id}t)"/>
  </svg>`;
}

// Tint used only for the on-screen preview of the paper style.
export const PREVIEW_TINT = '#f6e7a1';
