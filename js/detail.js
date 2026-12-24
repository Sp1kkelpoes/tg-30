// The card page: large artwork, every price with its source, history and card text.
import { db, el, money, native, format, psa10Text, picture, date, history, GRADES, CORE_GRADES, NO_PRICE } from './store.js';
import { priceChart } from './chart.js';
import { markButtons, energy, visible } from './gallery.js';

const dialog = document.getElementById('detail');
let current = null, pushed = false;

const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
const ebay = (c, grade) => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent([c.name.replace(/[()]/g, ''), c.number, 'Pokemon 30th Celebration', c.region === 'JP' ? 'Japanese' : '', grade || ''].filter(Boolean).join(' '))}&LH_Sold=1&LH_Complete=1`;
const cardmarket = (p) => `https://www.cardmarket.com/en/Pokemon/Products?idProduct=${p.product}`;

function row(label, value, { source, asOf, note, asking } = {}) {
  return el('tr', { class: asking ? 'asking' : null },
    el('th', { scope: 'row' }, label),
    el('td', { class: value ? 'amount' : 'amount none' }, value ? value.text ?? value : NO_PRICE, value?.converted ? el('small', {}, `converted from ${value.converted}`) : null, note ? el('small', {}, note) : null),
    el('td', { class: 'src' }, value ? source : null, value && asOf ? el('small', {}, date(asOf)) : null));
}
const prices = (caption, tag, rows, cls = '') => el('table', { class: `prices ${cls}` }, el('caption', {}, caption, el('span', { class: 'tag' }, tag)), el('thead', { class: 'sr' }, el('tr', {}, ['Price', 'Amount', 'Source and date'].map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, rows));

function ungraded(c) {
  const t = c.price.tcgplayer, m = c.price.cardmarket;
  return prices('Ungraded, raw Near Mint', 'Based on completed sales', [
    row('TCGplayer market', t?.market && native(t.market, 'USD'), { source: link(c.url, 'TCGplayer'), asOf: t?.asOf }),
    row('Cardmarket trend', m?.trend && native(m.trend, 'EUR'), { source: m && link(cardmarket(m), 'Cardmarket'), asOf: m?.asOf, note: m?.trend ? 'All conditions' : null }),
    m?.avg30 ? row('Cardmarket 30-day average', native(m.avg30, 'EUR'), { source: link(cardmarket(m), 'Cardmarket'), asOf: m.asOf, note: 'All conditions' }) : null,
  ].filter(Boolean), 'is-raw');
}
function graded(c) {
  const g = c.price.graded || {}, g2 = c.price.graded2, p10 = c.psa10;
  const rows = GRADES.filter(([k]) => CORE_GRADES.includes(k) || g[k]).map(([k, label]) => {
    if (k !== 'psa10') return row(label, g[k] && money(g[k]), { source: c.graded && link(c.graded, 'TCGscreener'), asOf: g.asOf });
    const sources = [g.psa10 && link(c.graded, 'TCGscreener'), g2?.psa10 && link(c.graded2, 'PokemonCardValue')].filter(Boolean).flatMap((n, i) => (i ? [' and ', n] : [n]));
    const note = p10?.high ? 'The two sources disagree, usually because few copies have sold' : p10?.other ? `Second source: ${money(p10.other)}` : null;
    return row(label, p10 && psa10Text(p10), { source: el('span', {}, sources), asOf: g.asOf || g2?.asOf, note });
  });
  const inverted = (g.psa8 && g.psa9 && g.psa8 > g.psa9) || (g.psa9 && g.psa10 && g.psa9 > g.psa10);
  return el('div', {}, prices('Graded', 'Estimated from completed sales', rows, 'is-graded'),
    inverted ? el('p', { class: 'caution' }, 'A lower grade is priced above a higher one here. That normally means very few sales, so treat these figures with care.') : null);
}
function asking(c) {
  const t = c.price.tcgplayer, m = c.price.cardmarket;
  if (!t?.low && !m?.low) return null;
  return prices('Lowest ungraded listings', 'Asking prices, not sales', [
    t?.low ? row('TCGplayer', native(t.low, 'USD'), { source: link(c.url, 'See listings'), asOf: t.asOf, asking: true }) : null,
    m?.low ? row('Cardmarket', native(m.low, 'EUR'), { source: link(cardmarket(m), 'See listings'), asOf: m.asOf, asking: true, note: 'Any condition' }) : null,
  ].filter(Boolean), 'is-asking');
}
function sales(c) {
  const list = db.sales.filter((s) => s.card === c.id);
  return el('section', {}, el('h3', {}, 'Recent sales'),
    list.length ? el('ul', { class: 'sales' }, list.map((s) => { const v = native(s.price, s.currency); return el('li', {}, el('b', {}, v.text), ` ${s.grade}, ${s.when}. `, link(s.url, `Reported by ${s.source}`), s.context ? el('small', {}, s.context) : null, v.converted ? el('small', {}, `converted from ${v.converted} at today’s rate`) : null); })) : el('p', { class: 'muted' }, 'No individual sale has been reported by a source we can cite. eBay lists its latest completed sales:'),
    el('p', { class: 'links' }, link(ebay(c), 'Ungraded sold on eBay'), link(ebay(c, 'PSA 10'), 'PSA 10 sold on eBay'), link(ebay(c, 'PSA 9'), 'PSA 9 sold on eBay')));
}
function facts(c) {
  const cat = db.categories.find((x) => x.id === c.category), eng = c.english && db.byId.get(c.english);
  const jp = c.region === 'EN' ? db.cards.filter((x) => x.english === c.id) : [];
  const jump = (x) => el('a', { href: `#card/${x.id}`, onclick: (e) => { e.preventDefault(); show(x.id); } }, `${x.name} ${x.number}`);
  const items = [
    ['Set', `${cat.name}, ${c.region === 'EN' ? 'English' : 'Japanese'}`], ['Rarity', c.rarity], ['Variant', c.variant], ['Found in', c.product],
    ['Pikachu number', c.pikachu], ['Original printing', c.original && `${c.original.set}, ${c.original.year}`],
    ['Card type', c.kind === 'Pokémon' ? [...c.types.flatMap((t) => [energy(t), ` ${t} `]), c.stage || ''] : c.kind], ['HP', c.hp], ['Illustrator', c.illustrator],
    ['Weakness', c.weakness], ['Resistance', c.resistance], ['Retreat cost', c.kind === 'Pokémon' && c.retreat !== null ? String(c.retreat) : null],
    ['English card', eng && jump(eng)], ['Japanese card', jp.length ? jp.flatMap((x, i) => [i ? ', ' : '', jump(x)]) : null],
    ['Regular version', c.base && jump(db.byId.get(c.base))],
  ].filter(([, v]) => v);
  return el('section', {}, el('h3', {}, 'Card details'), el('dl', { class: 'facts' }, items.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
    c.text ? el('p', { class: 'rules' }, c.text) : null,
    c.attacks.map((a) => el('div', { class: 'attack' }, el('p', {}, el('span', { class: 'types' }, a.cost.map(energy)), el('b', {}, a.name), a.damage ? el('span', { class: 'damage' }, a.damage) : null), a.text ? el('p', {}, a.text) : null)));
}

function tilt(frame) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  frame.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = frame.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    frame.style.cssText = `--x:${(x * 100).toFixed(1)}%;--y:${(y * 100).toFixed(1)}%;--rx:${((0.5 - y) * 12).toFixed(2)}deg;--ry:${((x - 0.5) * 14).toFixed(2)}deg;--shine:1`;
  });
  frame.addEventListener('pointerleave', () => { frame.style.cssText = ''; });
}

function build(c) {
  const list = visible.includes(c) ? visible : db.cards.filter((x) => x.region === c.region), i = list.indexOf(c);
  const step = (x, label, text) => el('button', { type: 'button', class: 'button', disabled: !x, 'aria-label': x ? `${label}: ${x.name} ${x.number}` : label, onclick: () => show(x.id) }, text);
  const frame = el('div', { class: 'art' }, picture(c, 'large', { width: '600', height: '838' }), el('span', { class: 'foil', 'aria-hidden': 'true' }));
  tilt(frame);
  const chart = el('div', { class: 'chart-slot' }, el('p', { class: 'muted' }, 'Loading price history…'));
  history(c.id).then((h) => { if (current !== c.id) return; const node = priceChart(h, c.name); chart.replaceChildren(node); node.redraw?.(); },
    () => chart.replaceChildren(el('p', { class: 'muted' }, 'The price history could not be loaded. Reload the page to try again.')));
  const headline = (label, value, cls) => el('div', { class: `headline ${cls}` }, el('span', {}, label), value ? el('b', {}, value) : el('b', { class: 'none' }, NO_PRICE));
  return el('div', { class: 'sheet' },
    el('div', { class: 'sheet-bar' }, step(list[i - 1], 'Previous card', '← Previous'), step(list[i + 1], 'Next card', 'Next →'), el('button', { type: 'button', class: 'button close', onclick: close }, 'Close')),
    el('div', { class: 'sheet-art' }, frame),
    el('div', { class: 'sheet-info' },
      el('p', { class: 'eyebrow' }, `${c.number}  ${c.variant || c.rarity}`), el('h2', { id: 'detail-name', tabindex: '-1' }, c.name),
      el('div', { class: 'headlines' }, headline('Ungraded', c.raw && money(c.raw.usd), 'raw'), headline('PSA 10 graded', c.psa10 && psa10Text(c.psa10), 'psa')),
      markButtons(c, true),
      ungraded(c), graded(c), asking(c),
      el('section', {}, el('h3', {}, 'Price history'), chart),
      sales(c), facts(c)));
}

export function show(id, { fromHash = false } = {}) {
  const c = db.byId.get(id);
  if (!c) return;
  current = id;
  if (!fromHash) {
    const url = `${location.pathname}${location.search}#card/${id}`;
    if (dialog.open) window.history.replaceState({ card: true }, '', url); else { window.history.pushState({ card: true }, '', url); pushed = true; }
  }
  if (!dialog.open) { dialog.showModal(); document.documentElement.classList.add('locked'); }
  dialog.replaceChildren(build(c));
  dialog.scrollTop = 0;
  document.getElementById('detail-name').focus({ preventScroll: true });
}
export function close() {
  if (pushed) { pushed = false; shut(); window.history.back(); return; }
  window.history.replaceState(null, '', location.pathname + location.search);
  shut();
}
function shut() { current = null; if (dialog.open) dialog.close(); document.documentElement.classList.remove('locked'); }
export const redraw = () => { if (current) { const y = dialog.scrollTop; dialog.replaceChildren(build(db.byId.get(current))); dialog.scrollTop = y; } };

export function route() {
  const m = location.hash.match(/^#card\/([a-z0-9-]+)$/);
  if (m && db.byId.has(m[1])) { if (m[1] !== current) show(m[1], { fromHash: true }); } else { pushed = false; shut(); }
}
window.addEventListener('popstate', route);
window.addEventListener('hashchange', route);
dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
dialog.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  dialog.querySelectorAll('.sheet-bar .button')[e.key === 'ArrowLeft' ? 0 : 1]?.click();
});
