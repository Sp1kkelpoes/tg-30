// Checks the database and every local file reference. Add --images to request all artwork as well.
//   node scripts/verify.mjs --images
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, readJSON, pool } from './lib.mjs';

const { cards, categories } = readJSON('cards.json');
const prices = readJSON('prices.json'), history = readJSON('history.json'), { sales } = readJSON('sales.json');
const errors = [];
const check = (ok, text) => { if (!ok) errors.push(text); };
const byId = new Map(cards.map((c) => [c.id, c]));

// 1. Every card that was researched is present, with no gap and no duplicate.
const EXPECTED = { main: 128, secret: 30, rgb: 3, classic: 30, energy: 8, promo: 18, variant: 36, 'jp-main': 103, 'jp-secret': 32, 'jp-rgb': 3, 'jp-classic': 30, 'jp-energy': 8, 'jp-deck': 49, 'jp-promo': 36 };
for (const [cat, n] of Object.entries(EXPECTED)) check(cards.filter((c) => c.category === cat).length === n, `${cat}: expected ${n} cards, found ${cards.filter((c) => c.category === cat).length}`);
check(byId.size === cards.length, 'duplicate card ids');
const run = (prefix, from, to) => { for (let i = from; i <= to; i++) check(byId.has(`${prefix}-${String(i).padStart(3, '0')}`), `missing ${prefix} ${i}`); };
run('30c', 1, 158); run('mee', 9, 16); run('mep', 94, 110); run('m6a', 1, 165); run('mf', 1, 44); run('mp', 101, 127);
for (const x of ['30c-r', '30c-g', '30c-b', 'm6a-r', 'm6a-g', 'm6a-b', 'mep-101-pc', 'mp-131', 'mp-132']) check(byId.has(x), `missing ${x}`);
check(cards.filter((c) => c.region === 'EN' && c.pikachu).length === 30, 'English set needs 30 numbered Pikachu');
const rarities = (cat) => cards.filter((c) => c.category === cat).reduce((o, c) => ({ ...o, [c.rarity]: (o[c.rarity] || 0) + 1 }), {});
check(JSON.stringify(rarities('secret')) === '{"Illustration Rare":18,"Special Illustration Rare":10,"Futuristic Rare":2}', `secret rare split is ${JSON.stringify(rarities('secret'))}`);

// 2. Every entry is complete and consistent.
for (const c of cards) {
  for (const f of ['name', 'number', 'rarity', 'category', 'kind', 'region', 'url']) check(c[f], `${c.id}: no ${f}`);
  check(c.image?.small && c.image?.large, `${c.id}: no artwork`);
  check(categories.some((k) => k.id === c.category), `${c.id}: unknown category`);
  check(c.kind !== 'Pokémon' || (c.types.length && c.hp), `${c.id}: Pokémon without type or HP`);
  check(!c.english || byId.has(c.english), `${c.id}: bad link to English card`);
  check(!c.base || byId.has(c.base), `${c.id}: bad link to regular version`);
  const p = prices.cards[c.id];
  check(p, `${c.id}: no price record`);
  for (const [src, v] of Object.entries(p || {})) for (const [k, n] of Object.entries(v || {})) {
    if (k === 'asOf') check(/^\d{4}-\d\d-\d\d$/.test(n), `${c.id}: bad date in ${src}`); else check(n === null || (typeof n === 'number' && n > 0), `${c.id}: bad value ${src}.${k}`);
  }
  if (p?.graded) check(c.graded, `${c.id}: graded price without a source link`);
  for (const [k, h] of Object.entries(history[c.id] || {})) check(h.every((x, i) => x[1] > 0 && (!i || h[i - 1][0] < x[0])), `${c.id}: ${k} history out of order`);
}
for (const s of sales) check(byId.has(s.card) && s.url.startsWith('https://') && s.price > 0, `bad sale record for ${s.card}`);

// 3. GitHub Pages serves this from a subfolder, so local references must be relative and match the file name exactly.
const exact = (rel) => rel.split('/').reduce((dir, part) => dir && fs.existsSync(dir) && fs.readdirSync(dir).includes(part) && path.join(dir, part), ROOT);
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  if (/^https:/.test(ref)) continue;
  if (ref.startsWith('#')) { check(ids.has(ref.slice(1)), `index.html: ${ref} goes nowhere`); continue; }
  check(ref.startsWith('./'), `index.html: ${ref} is not relative`);
  if (ref !== './') check(exact(ref.slice(2)), `index.html: ${ref} does not exist`);
}
for (const f of fs.readdirSync(path.join(ROOT, 'js'))) {
  const src = fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
  for (const [, ref] of src.matchAll(/from '\.\/([^']+)'/g)) check(exact(`js/${ref}`), `js/${f}: ${ref} does not exist`);
  for (const [, ref] of src.matchAll(/json\('\.\/([^']+)'/g)) check(exact(ref), `js/${f}: ${ref} does not exist`);
  for (const [, id] of src.matchAll(/(?:\$|getElementById)\('([a-z0-9-]+)'\)/g)) check(ids.has(id) || id === 'detail-name', `js/${f}: #${id} is not in index.html`);
}

// 4. Artwork really loads, and is a picture.
if (process.argv.includes('--images')) {
  const urls = [...new Set(cards.flatMap((c) => [c.image.small, c.image.large, c.image.fallback].filter(Boolean)))];
  let ok = 0;
  await pool(urls, 16, async (u) => {
    for (let t = 0; t < 3; t++) {
      const r = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(20000) }).catch(() => null);
      if (r?.ok && /^image\//.test(r.headers.get('content-type') || '') && Number(r.headers.get('content-length') || 9999) > 2000) { ok++; return; }
      if (t === 2) errors.push(`artwork ${r?.status ?? 'no answer'}: ${u}`);
    }
  });
  console.log(`artwork: ${ok}/${urls.length} files load`);
}
console.log(`${cards.length} cards, ${categories.length} categories, ${sales.length} reported sales`);
if (errors.length) { console.error(`${errors.length} error(s)`); errors.slice(0, 40).forEach((e) => console.error(' -', e)); process.exit(1); }
console.log('All checks passed.');
