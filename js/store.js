// Loads the JSON database and holds every rule about how a price may be shown.
export const NO_PRICE = 'No reliable price data available';
export const GRADES = [
  ['psa10', 'PSA 10'], ['psa9', 'PSA 9'], ['psa8', 'PSA 8'],
  ['bgs10', 'BGS 10'], ['bgs95', 'BGS 9.5'], ['cgc10', 'CGC 10'], ['cgc95', 'CGC 9.5'], ['sgc10', 'SGC 10'],
];
/** Grades that always get a row, even when there is no price. */
export const CORE_GRADES = ['psa10', 'psa9', 'psa8', 'bgs10', 'cgc10'];
/** Two PSA 10 sources further apart than this are shown as a range. */
const DISAGREE = 1.5;

export const db = { cards: [], byId: new Map(), categories: [], prices: null, sales: [] };
let historyPromise;

async function json(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

export async function load() {
  const [catalogue, prices, sales] = await Promise.all([json('./data/cards.json'), json('./data/prices.json'), json('./data/sales.json')]);
  Object.assign(db, { cards: catalogue.cards, categories: catalogue.categories, prices, sales: sales.sales });
  for (const c of db.cards) {
    c.price = prices.cards[c.id] || {};
    c.raw = rawPrice(c.price);
    c.psa10 = psa10Price(c.price);
    c.search = fold([c.name, c.number, c.number.replace(/^0+/, ''), c.id.split('-').slice(1).join(' '), c.set, c.variant, c.illustrator].filter(Boolean).join(' '));
    db.byId.set(c.id, c);
  }
}
/** Price history is only needed on card pages, so it loads on first use. */
export const history = (id) => (historyPromise ??= json('./data/history.json').catch((e) => { historyPromise = null; throw e; })).then((h) => h[id] || {});

export const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Ungraded headline in USD: TCGplayer market price, otherwise the Cardmarket trend. Never an asking price. */
function rawPrice(p) {
  if (p.tcgplayer?.market) return { usd: p.tcgplayer.market, source: 'TCGplayer' };
  if (p.cardmarket?.trend) return { usd: p.cardmarket.trend / db.prices.fx.usdToEur, source: 'Cardmarket' };
  return null;
}
/** PSA 10 in USD. `usd` is the figure used for sorting: the lower one when the sources disagree. */
function psa10Price(p) {
  const a = p.graded?.psa10, b = p.graded2?.psa10;
  if (!a && !b) return null;
  if (!a || !b) return { usd: a || b, source: a ? 'TCGscreener' : 'PokemonCardValue' };
  const low = Math.min(a, b), high = Math.max(a, b);
  return high / low > DISAGREE ? { usd: low, high, source: 'both' } : { usd: a, source: 'TCGscreener', other: b };
}

let currency = 'USD';
try { if (localStorage.getItem('c30.currency') === 'EUR') currency = 'EUR'; } catch { /* storage blocked */ }
export const getCurrency = () => currency;
export function setCurrency(c) { currency = c; try { localStorage.setItem('c30.currency', c); } catch { /* storage blocked */ } }
export const inCurrency = (usd) => (currency === 'EUR' ? usd * db.prices.fx.usdToEur : usd);

const formats = {};
/** Format an amount that is already in the given currency. */
export function format(amount, cur = currency) {
  const digits = amount >= 1000 ? 0 : 2;
  return (formats[cur + digits] ??= new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, minimumFractionDigits: digits, maximumFractionDigits: digits })).format(amount);
}
export const money = (usd) => format(inCurrency(usd));
/** A native amount shown in the chosen currency, noting when it was converted. */
export function native(amount, cur) {
  if (cur === currency) return { text: format(amount, cur), converted: false };
  const rate = db.prices.fx.usdToEur;
  return { text: format(cur === 'USD' ? amount * rate : amount / rate), converted: format(amount, cur) };
}
export const psa10Text = (p) => (p.high ? `${money(p.usd)} to ${money(p.high)}` : money(p.usd));
export const date = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list' && typeof v !== 'string') n[k] = v; else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return n;
}
/** Card picture that falls back to the second host, then to a plain text notice. */
export function picture(card, size, props = {}) {
  const img = el('img', { alt: `${card.name}, ${card.number}${card.variant ? `, ${card.variant}` : ''}`, decoding: 'async', width: '252', height: '352', ...props });
  const sources = [card.image[size], card.image.fallback].filter(Boolean);
  let i = 0;
  img.addEventListener('error', () => {
    if (++i < sources.length) img.src = sources[i];
    else img.replaceWith(el('span', { class: 'no-art' }, `${card.name}: artwork could not be loaded`));
  });
  img.src = sources[0];
  return img;
}
