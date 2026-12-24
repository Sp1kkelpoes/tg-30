// Search, filters, sorting and the grid and list layouts.
import { db, el, fold, money, psa10Text, picture, inCurrency, getCurrency, NO_PRICE } from './store.js';
import * as checklist from './checklist.js';

const $ = (id) => document.getElementById(id);
const DEFAULTS = { q: '', region: 'EN', category: '', rarity: '', type: '', price: '', mark: '', sort: 'number', view: 'grid' };
export const state = { ...DEFAULTS };
const FILTERS = ['region', 'category', 'rarity', 'type', 'price', 'mark'];
const RARITY_ORDER = ['Common', 'Rare', 'Pikachu Rare', 'Double Rare', 'Illustration Rare', 'Special Illustration Rare', 'Futuristic Rare', 'RGB Rare', 'Secret (full art)', 'Classic Collection', 'Basic Energy', 'Promo', 'Product Variant', 'No rarity mark'];
const TYPE_ORDER = ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal', 'Fairy', 'Dragon', 'Colorless'];
export let visible = [];
let open = () => {};

export const energy = (t) => el('i', { class: `energy ${t.toLowerCase()}`, title: t, role: 'img', 'aria-label': t });

function readURL() {
  const p = new URLSearchParams(location.search);
  for (const k in DEFAULTS) if (p.has(k)) state[k] = p.get(k);
}
function writeURL() {
  const p = new URLSearchParams();
  for (const k in DEFAULTS) if (state[k] !== DEFAULTS[k]) p.set(k, state[k]);
  const q = p.toString();
  window.history.replaceState(window.history.state, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`);
}

function fillSelect(id, first, options) {
  const s = $(id);
  s.replaceChildren(el('option', { value: '' }, first), ...options.map(([v, label]) => el('option', { value: v }, label)));
  if (state[id] && !options.some(([v]) => v === state[id])) state[id] = '';
  s.value = state[id];
}
/** Offer only the choices that exist for the selected printing. */
function fillOptions() {
  const pool = db.cards.filter((c) => !state.region || c.region === state.region);
  const has = (f) => (v) => pool.some((c) => f(c, v));
  fillSelect('category', 'All categories', db.categories.filter((c) => !state.region || c.region === state.region).map((c) => [c.id, `${c.name} (${pool.filter((x) => x.category === c.id).length})`]));
  fillSelect('rarity', 'All rarities', RARITY_ORDER.filter(has((c, v) => c.rarity === v)).map((v) => [v, v]));
  fillSelect('type', 'All types', [
    ...TYPE_ORDER.filter(has((c, v) => c.kind === 'Pokémon' && c.types.includes(v))).map((v) => [v, v]),
    ...[['Trainer', 'Trainer'], ['Energy', 'Energy card']].filter(([v]) => pool.some((c) => c.kind === v)),
  ]);
}

function matches(c) {
  if (state.region && c.region !== state.region) return false;
  if (state.category && c.category !== state.category) return false;
  if (state.rarity && c.rarity !== state.rarity) return false;
  if (state.type && !(c.kind === state.type || (c.kind === 'Pokémon' && c.types.includes(state.type)))) return false;
  if (state.price === 'none') { if (c.raw) return false; }
  else if (state.price) {
    const [lo, hi] = state.price.split('-');
    if (!c.raw) return false;
    const v = inCurrency(c.raw.usd);
    if (v < Number(lo || 0) || (hi && v >= Number(hi))) return false;
  }
  if (state.mark) {
    const m = checklist.get(c.id);
    if (state.mark === 'unmarked' ? m.owned || m.missing : !m[state.mark]) return false;
  }
  return fold(state.q).split(/\s+/).filter(Boolean).every((w) => {
    const term = w.replace(/^#/, '');
    // A bare number means a card number: "15" finds 015, not every card containing 15.
    if (/^\d+$/.test(term)) return Number(term) === parseInt(c.number, 10);
    if (/^\d+\/\d+$/.test(term)) { const [a, b] = term.split('/').map(Number), [x, y] = c.number.split('/').map(Number); return (a === x && b === y) || c.pikachu === term; }
    return c.search.includes(term);
  });
}
const SORT = {
  number: (a, b) => a.order - b.order,
  name: (a, b) => a.name.localeCompare(b.name, 'en') || a.order - b.order,
  raw: (a, b) => (b.raw?.usd ?? -1) - (a.raw?.usd ?? -1) || a.order - b.order,
  psa10: (a, b) => (b.psa10?.usd ?? -1) - (a.psa10?.usd ?? -1) || a.order - b.order,
};

const PATHS = {
  owned: 'M4 10.5 8.2 15 16 5.5', missing: 'M5 5l10 10M15 5 5 15',
  graded: 'M4 3h12v14H4zM4 7.5h12M8 12.5h4', favourite: 'M10 16.5S3.5 12.6 3.5 8A3.4 3.4 0 0 1 10 6.6 3.4 3.4 0 0 1 16.5 8c0 4.6-6.5 8.5-6.5 8.5z',
};
export function markButtons(card, labels = false) {
  const box = el('div', { class: `marks${labels ? ' labelled' : ''}`, role: 'group', 'aria-label': `Checklist for ${card.name} ${card.number}`, 'data-marks': card.id });
  for (const [k, label] of checklist.MARKS) {
    const b = el('button', { type: 'button', 'data-mark': k, title: label, 'aria-label': label, onclick: (e) => { e.stopPropagation(); checklist.toggle(card.id, k); } });
    b.innerHTML = `<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="${PATHS[k]}"/></svg>`;
    if (labels) b.append(label);
    box.append(b);
  }
  paintMarks(box, card.id);
  return box;
}
function paintMarks(box, id) {
  const m = checklist.get(id);
  for (const b of box.children) b.setAttribute('aria-pressed', String(!!m[b.dataset.mark]));
}
export function refreshMarks(id) {
  document.querySelectorAll(id ? `[data-marks="${id}"]` : '[data-marks]').forEach((b) => paintMarks(b, b.dataset.marks));
  if (state.mark) render();
}

const priceLine = (label, value, cls) => el('div', { class: `price ${cls}` }, el('dt', {}, label), value ? el('dd', {}, value) : el('dd', { class: 'none' }, NO_PRICE));

function tile(c) {
  return el('article', { class: 'tile' },
    el('a', { class: 'tile-art', href: `#card/${c.id}`, 'aria-label': `${c.name} ${c.number}, open details`, onclick: (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(c.id); } }, picture(c, 'small', { loading: 'lazy' })),
    el('div', { class: 'tile-body' },
      el('h3', {}, c.name),
      el('p', { class: 'tile-meta' }, el('span', {}, c.number), el('span', {}, c.variant || c.rarity)),
      el('dl', {}, priceLine('Ungraded', c.raw && money(c.raw.usd), 'raw'), priceLine('PSA 10', c.psa10 && psa10Text(c.psa10), 'psa')),
      markButtons(c)));
}
function table(list) {
  // The roles are spelled out because phones lay rows out as blocks, which can drop the table meaning for screen readers.
  const cell = (v) => (v ? el('td', { class: 'num', role: 'cell' }, v) : el('td', { class: 'num none', role: 'cell', title: NO_PRICE }, 'No data', el('span', { class: 'sr' }, `: ${NO_PRICE}`)));
  return el('div', { class: 'table-wrap' }, el('table', { class: 'list', role: 'table' },
    el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' }, ['Card', 'Number', 'Rarity', 'Type', 'Ungraded', 'PSA 9', 'PSA 10', 'Checklist'].map((h, i) => el('th', { scope: 'col', role: 'columnheader', class: i > 3 && i < 7 ? 'num' : null }, h)))),
    el('tbody', { role: 'rowgroup' }, list.map((c) => el('tr', { role: 'row' },
      el('th', { scope: 'row', role: 'rowheader' }, el('a', { href: `#card/${c.id}`, onclick: (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(c.id); } }, picture(c, 'small', { loading: 'lazy', alt: '' }), el('span', {}, c.name, c.variant ? el('small', {}, c.variant) : null))),
      el('td', { class: 'nowrap', role: 'cell' }, c.number), el('td', { role: 'cell' }, c.rarity),
      el('td', { role: 'cell' }, c.kind === 'Pokémon' ? el('span', { class: 'types' }, c.types.map(energy)) : c.kind),
      cell(c.raw && money(c.raw.usd)), cell(c.price.graded?.psa9 && money(c.price.graded.psa9)), cell(c.psa10 && psa10Text(c.psa10)),
      el('td', { role: 'cell' }, markButtons(c)))))));
}

export function render() {
  visible = db.cards.filter(matches).sort(SORT[state.sort] || SORT.number);
  const box = $('cards');
  box.className = state.view === 'list' ? 'as-list' : 'grid';
  box.replaceChildren(...(state.view === 'list' ? (visible.length ? [table(visible)] : []) : visible.map(tile)));
  if (!visible.length) box.append(el('div', { class: 'empty' }, el('p', {}, 'No cards match this search. Try fewer filters, or switch Printing to Both.')));
  const total = db.cards.filter((c) => !state.region || c.region === state.region).length;
  const where = { EN: 'English ', JP: 'Japanese ', '': '' }[state.region] ?? '';
  $('result').textContent = visible.length === total ? `All ${total} ${where}cards and variants` : `${visible.length} of ${total} ${where}cards and variants`;
  const active = FILTERS.filter((k) => state[k] !== DEFAULTS[k]).length;
  $('filters-toggle').textContent = active ? `Filters (${active})` : 'Filters';
  $('reset').hidden = !active && !state.q;
  const note = db.categories.find((c) => c.id === state.category)?.note;
  $('category-note').hidden = !note; $('category-note').textContent = note || '';
  const cur = getCurrency() === 'EUR' ? '€' : '$';
  for (const o of $('price').options) if (/^\d/.test(o.value)) { const [a, b] = o.value.split('-'); o.textContent = !b ? `${cur}${a} and over` : a === '0' ? `Under ${cur}${b}` : `${cur}${a} to ${cur}${b}`; }
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
  writeURL();
}

export function init(onOpen) {
  open = onOpen;
  readURL();
  if (!SORT[state.sort]) state.sort = 'number';
  const sync = () => { fillOptions(); $('q').value = state.q; for (const k of ['region', 'price', 'mark', 'sort']) { $(k).value = state[k]; if ($(k).selectedIndex < 0) { state[k] = DEFAULTS[k]; $(k).value = state[k]; } } };
  sync();
  let timer;
  $('q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { state.q = e.target.value.trim(); render(); }, 120); });
  for (const k of [...FILTERS, 'sort']) $(k).addEventListener('change', (e) => { state[k] = e.target.value; if (k === 'region') fillOptions(); render(); });
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { state.view = b.dataset.view; render(); }));
  $('reset').addEventListener('click', () => { Object.assign(state, DEFAULTS, { sort: state.sort, view: state.view }); sync(); render(); });
  $('filters-toggle').addEventListener('click', (e) => { const on = $('toolbar').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(on)); });
  render();
}
/** Jump to one category, used by the checklist progress links. */
export function showCategory(id) {
  const cat = db.categories.find((c) => c.id === id);
  Object.assign(state, DEFAULTS, { sort: state.sort, view: state.view, region: cat.region, category: id });
  fillOptions(); $('q').value = ''; for (const k of ['region', 'price', 'mark']) $(k).value = state[k];
  render(); $('gallery').scrollIntoView();
}
