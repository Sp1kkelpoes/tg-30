// Refreshes data/prices.json and data/history.json. See README.md, "Updating prices".
//   node scripts/update-prices.mjs            raw prices (TCGplayer, Cardmarket) and exchange rate
//   node scripts/update-prices.mjs --graded   also refresh PSA, BGS and CGC values
// A price that cannot be fetched keeps its previous value and its previous date. Nothing is estimated.
import { get, pool, GROUPS, num, readJSON, writeJSON } from './lib.mjs';

const wantGraded = process.argv.includes('--graded');
const today = new Date().toISOString().slice(0, 10);
const { cards } = readJSON('cards.json');
const old = readJSON('prices.json', { cards: {} });
const history = readJSON('history.json', {});
const problems = [];
const out = { updated: today, gradedUpdated: old.gradedUpdated || null, fx: old.fx || null, cards: {} };
for (const c of cards) out.cards[c.id] = { ...(old.cards[c.id] || {}) };

async function exchangeRate() {
  try {
    const r = await get('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR');
    out.fx = { usdToEur: r.rates.EUR, date: r.date, source: 'European Central Bank via frankfurter.dev' };
  } catch (e) { problems.push(`exchange rate: ${e.message}`); }
}

async function tcgplayer() {
  let asOf = today;
  try { asOf = (await get('https://tcgcsv.com/last-updated.txt', 'text')).slice(0, 10); } catch { /* keep today */ }
  const rows = new Map();
  await Promise.all(Object.values(GROUPS).map(async ([cat, group]) => {
    try {
      for (const r of (await get(`https://tcgcsv.com/tcgplayer/${cat}/${group}/prices`)).results) {
        const best = rows.get(r.productId);
        if (!best || (!best.marketPrice && r.marketPrice)) rows.set(r.productId, r);
      }
    } catch (e) { problems.push(`TCGplayer group ${group}: ${e.message}`); }
  }));
  for (const c of cards) {
    const r = rows.get(c.tcgplayer);
    if (!r) continue;
    out.cards[c.id].tcgplayer = { market: num(r.marketPrice), low: num(r.lowPrice), asOf };
    if (num(r.marketPrice)) addPoint(c.id, 'raw', asOf, num(r.marketPrice));
  }
}

async function cardmarket() {
  const list = cards.filter((c) => c.tcgdex && c.category !== 'variant');
  await pool(list, 10, async (c) => {
    try {
      const [lang, id] = c.tcgdex.split('/');
      const d = await get(`https://api.tcgdex.net/v2/${lang}/cards/${encodeURIComponent(id)}`);
      const all = (d?.variants_detailed || []).filter((v) => v.pricing?.cardmarket);
      // Several printings can share a number, so match on the product id where TCGdex has one.
      const v = all.find((x) => x.thirdParty?.tcgplayer === c.tcgplayer) || (all.length === 1 && !/-pc$/.test(c.id) ? all[0] : null);
      const p = v?.pricing.cardmarket;
      if (p) out.cards[c.id].cardmarket = { trend: num(p.trend), avg7: num(p.avg7), avg30: num(p.avg30), low: num(p.low), asOf: String(p.updated).slice(0, 10), product: p.idProduct };
    } catch (e) { problems.push(`Cardmarket ${c.id}: ${e.message}`); }
  });
}

const GRADES = { 'PSA 8': 'psa8', 'PSA 9': 'psa9', 'PSA 10': 'psa10', 'BGS 9.5': 'bgs95', 'BGS 10': 'bgs10', 'CGC 9.5': 'cgc95', 'CGC 10': 'cgc10', 'SGC 10': 'sgc10' };
export function parseGraded(html, card) {
  const title = (html.match(/<title>([^<]*)/) || [])[1] || '';
  const n = (title.replace(/&#x27;|&#39;/g, "'").match(/#([^\s]+)/) || [])[1] || '';
  const key = (s) => s.split('/')[0].replace(/^0+/, '').toUpperCase();
  if (key(n) !== key(card.number)) throw new Error(`page shows #${n}, expected ${card.number}`);
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const table = (body.match(/Per-grade pricing(.*?)Card details/) || [])[1] || '';
  const prices = {};
  for (const m of table.matchAll(/((?:PSA|BGS|CGC|SGC) [\d.]+) \$([\d,]+(?:\.\d+)?)/g)) {
    if (GRADES[m[1]]) prices[GRADES[m[1]]] = num(Number(m[2].replace(/,/g, '')));
  }
  const series = {};
  const data = html.replace(/\\"/g, '"');
  for (const m of data.matchAll(/"name":"(PSA 9|PSA 10)"[^[\]]*"data":\[([^\]]*)\]/g)) {
    series[GRADES[m[1]]] = [...m[2].matchAll(/"time":"([\d-]+)","value":([\d.]+)/g)].map((x) => [x[1], num(Number(x[2]))]).filter((x) => x[1]);
  }
  return { prices, series };
}

async function graded() {
  const list = cards.filter((c) => c.graded);
  let ok = 0;
  await pool(list, 4, async (c) => {
    try {
      const { prices, series } = parseGraded(await get(c.graded, 'text') || '', c);
      out.cards[c.id].graded = Object.keys(prices).length ? { ...prices, asOf: today } : null;
      for (const [grade, points] of Object.entries(series)) for (const [d, v] of points) addPoint(c.id, grade, d, v);
      ok++;
    } catch (e) { problems.push(`graded ${c.id}: ${e.message}`); }
  }, 150);
  if (ok) out.gradedUpdated = today;
  console.log(`graded pages read: ${ok}/${list.length}`);
}

/** PSA 10 from PokemonCardValue. One page covers every printing of a Pokémon, so each page is read once. */
export function parsePsa10(html, anchor) {
  const from = html.indexOf(`id="${anchor}"`);
  if (from < 0) return undefined;
  const next = html.slice(from + 10).search(/\sid="[a-z0-9-]+-[a-z0-9]+"/);
  const text = html.slice(from, next < 0 ? undefined : from + 10 + next).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  // Columns: Variant, Market, Low, High, 30-day avg, PSA 10
  const cell = '(\\$[\\d,.]+|—)';
  const m = text.match(new RegExp(`PSA 10 [A-Za-z ]+? ${cell} ${cell} ${cell} ${cell} ${cell}`));
  return m && m[5] !== '—' ? num(Number(m[5].replace(/[$,]/g, ''))) : null;
}
async function secondSource() {
  const pages = new Map();
  for (const c of cards.filter((x) => x.graded2)) { const u = c.graded2.split('#')[0]; pages.set(u, [...(pages.get(u) || []), c]); }
  let ok = 0;
  await pool([...pages], 4, async ([url, list]) => {
    try {
      const html = await get(url, 'text') || '';
      for (const c of list) {
        const v = parsePsa10(html, c.graded2.split('#')[1]);
        if (v === undefined) { problems.push(`PSA 10 second source ${c.id}: section not found`); continue; }
        out.cards[c.id].graded2 = v ? { psa10: v, asOf: today } : null; ok++;
      }
    } catch (e) { problems.push(`PSA 10 second source ${url}: ${e.message}`); }
  }, 150);
  console.log(`second source read: ${ok}/${cards.filter((x) => x.graded2).length} cards on ${pages.size} pages`);
}

/** History keeps only the days on which a price changed, plus the most recent day. */
function addPoint(id, series, date, value) {
  const h = ((history[id] ??= {})[series] ??= []);
  const at = h.findIndex((p) => p[0] >= date);
  if (at < 0) h.push([date, value]); else if (h[at][0] === date) h[at][1] = value; else h.splice(at, 0, [date, value]);
}
function compact(h) { return h.filter((p, i) => i === 0 || i === h.length - 1 || p[1] !== h[i - 1][1] || p[1] !== h[i + 1][1]); }

await Promise.all([exchangeRate(), tcgplayer(), cardmarket(), wantGraded ? graded() : null, wantGraded ? secondSource() : null]);
for (const h of Object.values(history)) for (const k of Object.keys(h)) h[k] = compact(h[k]);
if (!out.fx) throw new Error('No exchange rate available, nothing written.');
writeJSON('prices.json', out);
writeJSON('history.json', history);

const have = (f) => Object.values(out.cards).filter(f).length;
console.log(`cards ${cards.length} | TCGplayer market ${have((p) => p.tcgplayer?.market)} | Cardmarket ${have((p) => p.cardmarket?.trend)} | PSA 8 ${have((p) => p.graded?.psa8)} | PSA 9 ${have((p) => p.graded?.psa9)} | PSA 10 ${have((p) => p.graded?.psa10)} | PSA 10 second source ${have((p) => p.graded2?.psa10)} | BGS 10 ${have((p) => p.graded?.bgs10)} | CGC 10 ${have((p) => p.graded?.cgc10)}`);
if (problems.length) { console.warn(`${problems.length} problem(s), previous values kept:`); problems.slice(0, 20).forEach((p) => console.warn(' -', p)); }
if (problems.length > cards.length / 4) process.exitCode = 1;
