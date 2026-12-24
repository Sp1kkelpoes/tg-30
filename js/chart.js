// Price history: one series at a time, because ungraded and graded prices differ by orders of magnitude.
import { el, money, inCurrency, format, date } from './store.js';
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); n.append(...kids); return n; };
const day = (iso) => Date.parse(`${iso}T00:00:00Z`);
const SERIES = [['raw', 'Ungraded', 'TCGplayer market price, weekly until 23 December 2026 and at each update since'], ['psa9', 'PSA 9', 'TCGscreener estimate'], ['psa10', 'PSA 10', 'TCGscreener estimate']];

function ticks(max) {
  const step0 = max / 3, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= step0);
  const out = []; for (let v = 0; v < max + step * 0.999; v += step) out.push(v);
  return out;
}

export function priceChart(history, cardName) {
  const available = SERIES.filter(([k]) => (history[k] || []).length >= 2);
  if (!available.length) return el('p', { class: 'muted' }, 'No price history has been recorded for this card yet.');
  const box = el('div', { class: 'chart' });
  const tabs = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Price history series' });
  const plot = el('div', { class: 'plot' });
  const caption = el('p', { class: 'muted small' });
  const table = el('details', { class: 'chart-table' });
  let current = available[0][0];
  for (const [k, label] of available) tabs.append(el('button', { type: 'button', 'aria-pressed': String(k === current), onclick: (e) => {
    current = k; for (const b of tabs.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); draw();
  } }, label));
  box.append(tabs, plot, caption, table);

  function draw() {
    const [, label, note] = SERIES.find(([k]) => k === current);
    const pts = history[current].map(([d, v]) => ({ d, t: day(d), v: inCurrency(v), usd: v }));
    const W = Math.max(280, Math.round(plot.clientWidth || 520)), H = 200, L = 56, R = 14, T = 12, B = 26;
    const t0 = pts[0].t, t1 = pts.at(-1).t, y = ticks(Math.max(...pts.map((p) => p.v))), top = y.at(-1);
    const X = (t) => L + (t - t0) / Math.max(1, t1 - t0) * (W - L - R), Y = (v) => T + (1 - v / top) * (H - T - B);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', tabindex: 0, 'aria-label': `${label} price of ${cardName} from ${date(pts[0].d)} (${money(pts[0].usd)}) to ${date(pts.at(-1).d)} (${money(pts.at(-1).usd)}). Use the arrow keys to read each point.` });
    for (const v of y) {
      svg.append(s('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'gridline' }));
      const t = s('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }); t.textContent = v === 0 ? '0' : format(v).replace(/\.00$/, ''); svg.append(t);
    }
    const shown = W < 420 ? 2 : 4;
    for (let i = 0; i < shown; i++) {
      const t = t0 + (t1 - t0) * i / (shown - 1);
      const n = s('text', { x: X(t), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === shown - 1 ? 'end' : 'middle' });
      n.textContent = new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); svg.append(n);
    }
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}`).join('');
    svg.append(s('path', { d: path, class: 'line' }));
    const cross = s('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
    const dot = s('circle', { r: 4.5, class: 'dot', cx: X(t1), cy: Y(pts.at(-1).v) });
    svg.append(cross, dot);
    const tip = el('div', { class: 'tip', hidden: true });
    let at = pts.length - 1;
    const show = (i) => {
      at = i; const p = pts[i], x = X(p.t);
      cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', x); dot.setAttribute('cy', Y(p.v));
      tip.hidden = false; tip.replaceChildren(el('b', {}, money(p.usd)), ` ${date(p.d)}`);
      const half = tip.offsetWidth / 2; tip.style.left = `${Math.min(W - half, Math.max(half, x))}px`;
    };
    const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('cx', X(t1)); dot.setAttribute('cy', Y(pts.at(-1).v)); };
    svg.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect(), t = t0 + ((e.clientX - r.left) * W / r.width - L) / (W - L - R) * (t1 - t0);
      show(pts.reduce((b, p, i) => (Math.abs(p.t - t) < Math.abs(pts[b].t - t) ? i : b), 0));
    });
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return;
      e.preventDefault(); e.stopPropagation(); show(tip.hidden ? pts.length - 1 : Math.min(pts.length - 1, Math.max(0, at + d)));
    });
    plot.replaceChildren(svg, tip);
    caption.textContent = `${label === 'Ungraded' ? 'Ungraded cards only' : `${label} copies only`}. ${note}.`;
    table.replaceChildren(el('summary', {}, 'Show as a table'), el('table', {}, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Date'), el('th', { scope: 'col' }, `${label} price`))),
      el('tbody', {}, [...pts].reverse().map((p) => el('tr', {}, el('td', {}, date(p.d)), el('td', {}, money(p.usd)))))));
  }
  box.redraw = draw;
  return box;
}
