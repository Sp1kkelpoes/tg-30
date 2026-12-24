// Rebuilds data/cards.json (names, numbers, rarities, artwork links, card text).
// Only needed when cards are added or corrected. Prices live in update-prices.mjs.
import { get, pool, GROUPS, ext, writeJSON } from './lib.mjs';

const TCGDEX = 'https://api.tcgdex.net/v2';
const p3 = (n) => String(n).padStart(3, '0');

// Classic Collection: reprints keep the number of the original printing.
const CLASSIC = {
  '4/102': ['Charizard', 'Base Set', 1999], '58/102': ['Pikachu', 'Base Set', 1999],
  '18/132': ['Misty', 'Gym Heroes', 2000], '69/132': ["Erika's Jigglypuff", 'Gym Challenge', 2000],
  '25/111': ['Sneasel', 'Neo Genesis', 2000], '106/105': ['Shining Celebi', 'Neo Destiny', 2002],
  '149/147': ['Lugia (Crystal Type)', 'Aquapolis', 2003], '5/109': ['Delcatty', 'EX Ruby & Sapphire', 2003],
  '19/109': ['Dark Tyranitar', 'EX Team Rocket Returns', 2004], '108/115': ['Scizor ex', 'EX Unseen Forces', 2005],
  '11/113': ['Metagross δ', 'EX Delta Species', 2005], '106/106': ['Palkia LV.X', 'Great Encounters', 2008],
  '43/146': ['Uxie', 'Legends Awakened', 2008], '47/127': ['Crobat G', 'Platinum', 2009],
  '94/102': ['Gengar Prime', 'HS Triumphant', 2010],
  '99/102': ['Darkrai & Cresselia LEGEND (Top)', 'HS Triumphant', 2010],
  '100/102': ['Darkrai & Cresselia LEGEND (Bottom)', 'HS Triumphant', 2010],
  '101/101': ['N', 'Noble Victories', 2011], '85/124': ['Rayquaza-EX', 'Dragons Exalted', 2012],
  '11/101': ['Genesect-EX', 'Plasma Blast', 2013], '106/160': ['M Gardevoir-EX', 'Primal Clash', 2015],
  '41/122': ['Greninja BREAK', 'BREAKpoint', 2016], '89/149': ['Solgaleo-GX', 'Sun & Moon', 2017],
  '57/111': ['Buzzwole-GX', 'Crimson Invasion', 2017], '33/181': ['Pikachu & Zekrom-GX', 'Team Up', 2019],
  '138/202': ['Zacian V', 'Sword & Shield', 2020], '050/185': ['Raikou', 'Vivid Voltage', 2020],
  '114/264': ['Mew VMAX', 'Fusion Strike', 2021], '123/172': ['Arceus VSTAR', 'Brilliant Stars', 2022],
  '203/193': ['Magikarp', 'Paldea Evolved', 2023],
};
// The Japanese Classic Collection prints the same 30 cards as 136/103 to 165/103, in this order.
const CLASSIC_JP = ['58/102', '4/102', '18/132', '69/132', '25/111', '106/105', '149/147', '5/109', '19/109',
  '108/115', '11/113', '106/106', '43/146', '47/127', '94/102', '99/102', '100/102', '101/101', '85/124', '11/101',
  '106/160', '41/122', '89/149', '57/111', '33/181', '138/202', '050/185', '114/264', '123/172', '203/193'];
const MEP_PRODUCT = {
  94: 'Tech Sticker Collection', 95: 'Tech Sticker Collection', 96: 'Poster Collection', 97: 'Poster Collection',
  98: 'Poster Collection', 99: 'Greninja ex Box / ex Tin', 100: 'Sylveon ex Box / ex Tin', 101: 'Elite Trainer Box',
  102: 'Espeon ex Battle Deck', 103: 'Umbreon ex Battle Deck', 104: 'Figure Collection: Mewtwo',
  105: 'Figure Collection: Mew', 106: 'Ditto Premium Collection', 107: 'Ultra-Premium Collection: Day',
  108: 'Ultra-Premium Collection: Day', 109: 'Ultra-Premium Collection: Night', 110: 'Ultra-Premium Collection: Night',
};
const REGIONS = ['Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unova', 'Kalos', 'Alola', 'Galar', 'Paldea'];

const CATEGORIES = [
  { id: 'main', region: 'EN', name: 'Main Set', note: 'Cards 001 to 128 of the English set, all foil.' },
  { id: 'secret', region: 'EN', name: 'Secret Rares', note: 'Cards 129 to 158: 18 Illustration, 10 Special Illustration and 2 Futuristic Rares.' },
  { id: 'rgb', region: 'EN', name: 'RGB Mew', note: 'Three unnumbered Mew by YOSHIROTTEN: R/RGB, G/RGB and B/RGB.' },
  { id: 'classic', region: 'EN', name: 'Classic Collection', note: 'Thirty reprints from 1999 to 2023 with their original numbers and a gold border.' },
  { id: 'energy', region: 'EN', name: 'Basic Energy', note: 'Eight foil Basic Energy by YOSHIROTTEN, numbered 009 to 016 in the MEE series.' },
  { id: 'promo', region: 'EN', name: 'Promos', note: 'Black Star Promos MEP 094 to 110 from the boxes and collections, plus the Pokémon Center Nidorina.' },
  { id: 'variant', region: 'EN', name: 'Product Variants', note: 'Alternate foils and stamps: Battle Deck reverse holos, the cosmos Eevee and the "What\'s Your Favorite?" Mewtwo.' },
  { id: 'jp-main', region: 'JP', name: 'M6a Main Set', note: 'Cards 001 to 103 of the Japanese 30th CELEBRATION set.' },
  { id: 'jp-secret', region: 'JP', name: 'M6a Secret Rares', note: 'Cards 104 to 135: 20 Art, 10 Special Art and 2 Futuristic Rares.' },
  { id: 'jp-rgb', region: 'JP', name: 'M6a RGB Mew', note: 'The Japanese printing of the three RGB Mew.' },
  { id: 'jp-classic', region: 'JP', name: 'M6a Classic Collection', note: 'The same thirty reprints, numbered 136 to 165 in Japan.' },
  { id: 'jp-energy', region: 'JP', name: 'M6a Basic Energy', note: 'Eight foil Basic Energy, marked with a letter code instead of a number.' },
  { id: 'jp-deck', region: 'JP', name: 'Premium Deck Set', note: 'The Espeon & Umbreon deck set (MF): 40 numbered cards, 4 secret rares and 5 Energy.' },
  { id: 'jp-promo', region: 'JP', name: 'M-P Promos', note: 'Japanese promos tied to the anniversary: 27 starters, 2 Futuristic Pikachu ex and 7 product promos.' },
];

const RARITY = {
  'Double rare': 'Double Rare', 'Illustration rare': 'Illustration Rare', 'Special illustration rare': 'Special Illustration Rare',
  'Art Rare': 'Illustration Rare', 'Special Art Rare': 'Special Illustration Rare',
};
const rarity = (r) => (!r || r === 'None' ? 'No rarity mark' : RARITY[r] || r);

const products = {};
await Promise.all(Object.entries(GROUPS).map(async ([key, [cat, g]]) => {
  products[key] = (await get(`https://tcgcsv.com/tcgplayer/${cat}/${g}/products`)).results;
}));

const plain = (s) => s && s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')
  .replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\r/g, '').replace(/\n{2,}/g, '\n').trim();
const accent = (s) => s.replace(/\bPoke Pad\b/, 'Poké Pad').replace(/\bPokemon\b/g, 'Pokémon').replace(/\bPokegear\b/, 'Pokégear');
const cleanName = (s) => accent(s.replace(/\s*\((30th Celebration|Cosmos Holo|Reverse Holo|Pokemon Center Exclusive|What's Your Favorite Stamp|Supporter|Delta Species|Prime|Team Plasma)\)/g, '')
  .replace(/\s+-\s+[\w/-]*\d+[\w/-]*$/, '').replace(/\s+-\s+[RGB]\/RGB$/, '').trim());

const LETTER = { G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting', D: 'Darkness', M: 'Metal', N: 'Dragon', O: 'Dragon', Y: 'Fairy', C: 'Colorless' };
const TYPES = Object.values(LETTER);
const JA_TYPE = { 草: 'Grass', 炎: 'Fire', 水: 'Water', 雷: 'Lightning', 超: 'Psychic', 闘: 'Fighting', 悪: 'Darkness', 鋼: 'Metal', 竜: 'Dragon', ドラゴン: 'Dragon', 無色: 'Colorless', 無: 'Colorless' };
/** "[LC] Thundershock (20)\ntext" or "[Water][Colorless] Hail\ntext" to { cost, name, damage, text }. */
function attack(raw) {
  const [head, ...rest] = raw.split('\n');
  const m = head.match(/^((?:\[[^\]]*\]\s*)*)(.*?)\s*(?:\(([\d+x×-]+)\))?$/);
  const cost = [...m[1].matchAll(/\[([^\]]*)\]/g)].flatMap(([, v]) => (TYPES.includes(v) ? [v] : [...v].map((l) => LETTER[l]).filter(Boolean)));
  return { cost, name: m[2].trim(), damage: m[3] || null, text: rest.join(' ').trim() || null };
}
/** "Fx2", "Fightingx2" and "Metal x2" to "Fighting ×2". */
const modifier = (v) => {
  if (!v || v === 'None') return null;
  const m = v.replace(/[[\]]/g, '').match(/^([A-Za-z]+?)\s*([x×+-]\s*\d+)?$/);
  if (!m) return v;
  const names = TYPES.includes(m[1]) ? m[1] : [...m[1]].map((l) => LETTER[l] || l).join(' / ');
  return m[2] ? `${names} ${m[2].replace(/x/i, '×').replace('-', '−')}` : names;
};

const cards = [];
function add(product, card) {
  const e = ext(product);
  const kindRaw = e['Card Type'] || '';
  const isEnergy = /^Basic .* Energy$/.test(card.name) || /Energy$/.test(card.name) && !e.HP;
  const kind = isEnergy ? 'Energy' : e.HP ? 'Pokémon' : 'Trainer';
  const attacks = Object.keys(e).filter((k) => /^Attack \d/.test(k)).sort().map((k) => attack(plain(e[k])));
  const img = `https://tcgplayer-cdn.tcgplayer.com/product/${product.productId}`;
  cards.push({
    kind,
    types: kind === 'Trainer' ? [] : kindRaw.split(/[;,/\s]+/).map((t) => t.trim()).filter((t) => t && !/energy|trainer|item|supporter/i.test(t)),
    hp: e.HP ? Number(e.HP) : null,
    stage: e.Stage || null,
    text: plain(e.CardText) || null,
    attacks,
    weakness: modifier(e.Weakness),
    resistance: modifier(e.Resistance),
    retreat: e.RetreatCost ? Number(e.RetreatCost) : null,
    illustrator: null, tcgdex: null,
    tcgplayer: product.productId,
    url: product.url,
    image: { small: `${img}_400w.jpg`, large: `${img}_in_1000x1000.jpg` },
    ...card,
  });
}
const byNumber = (list) => list.map((p) => [String(ext(p).Number || ''), p]).filter(([n]) => n);
const is30 = (p) => /30th Celebration/.test(p.name);

// --- English set -----------------------------------------------------------------------------
for (const [n, p] of byNumber(products.main)) {
  const rgb = /^([RGB])\/RGB$/.exec(n);
  const i = parseInt(n, 10);
  const id = rgb ? rgb[1] : p3(i);
  add(p, {
    id: `30c-${id.toLowerCase()}`, name: rgb ? `Mew (${{ R: 'Red', G: 'Green', B: 'Blue' }[rgb[1]]})` : cleanName(p.name),
    number: n, set: '30C', order: rgb ? 1000 + 'RGB'.indexOf(rgb[1]) : i,
    category: rgb ? 'rgb' : i > 128 ? 'secret' : 'main', rarity: rarity(ext(p).Rarity), tcgdex: `en/30th-${id}`,
    ...(i >= 23 && i <= 52 ? { pikachu: `${String(i - 22).padStart(2, '0')}/30` } : {}),
  });
}
for (const [n, p] of byNumber(products.classic)) {
  const [name, from, year] = CLASSIC[n];
  add(p, { id: `cc-${n.replace('/', '-')}`, name, number: n, set: '30C Classic', order: 2000 + CLASSIC_JP.indexOf(n), category: 'classic', rarity: 'Classic Collection', original: { set: from, year } });
}
for (const [n, p] of byNumber(products.mee.filter(is30))) {
  const i = parseInt(n, 10);
  if (i >= 9) add(p, { id: `mee-${p3(i)}`, name: cleanName(p.name), number: p3(i), set: 'MEE', order: 3000 + i, category: 'energy', rarity: 'Basic Energy', tcgdex: `en/mee-${p3(i)}` });
}
for (const [n, p] of byNumber(products.mep.filter(is30))) {
  const i = parseInt(n, 10), pc = /Pokemon Center/.test(p.name);
  add(p, {
    id: `mep-${p3(i)}${pc ? '-pc' : ''}`, name: cleanName(p.name), number: p3(i), set: 'MEP', order: 4000 + i + (pc ? 0.5 : 0),
    category: 'promo', rarity: 'Promo', tcgdex: `en/mep-${p3(i)}`,
    variant: pc ? 'Pokémon Center stamp' : /Cosmos/.test(p.name) ? 'Cosmos holo' : null,
    product: pc ? 'Pokémon Center Elite Trainer Box' : MEP_PRODUCT[i],
  });
}
const variants = [
  ...products.blister.filter(is30).map((p) => [p, 'Cosmos holo', '2-Pack Blister / Knock Out Collection']),
  ...products.misc.filter((p) => p.productId === 717729).map((p) => [p, '"What\'s Your Favorite?" stamp', 'Retailer gift with purchase']),
  ...products.deck.filter(is30).map((p) => [p, /Reverse/.test(p.name) ? 'Reverse holo' : 'Battle Deck print', 'Espeon ex / Umbreon ex Battle Deck']),
  ...products.mee.filter((p) => is30(p) && parseInt(ext(p).Number, 10) < 9).map((p) => [p, 'Battle Deck print', 'Espeon ex / Umbreon ex Battle Deck']),
];
for (const [p, variant, product] of variants) {
  const n = ext(p).Number;
  const inSet = /\/128$/.test(n);
  add(p, {
    id: `var-${p.productId}`, name: cleanName(p.name), number: n, set: inSet ? '30C' : 'Battle Deck',
    order: 5000 + (inSet ? 0 : 500) + parseInt(n, 10), category: 'variant',
    rarity: 'Product Variant', variant, product, ...(inSet ? { tcgdex: `en/30th-${p3(parseInt(n, 10))}`, base: `30c-${p3(parseInt(n, 10))}` } : {}),
  });
}

// --- Japanese set ----------------------------------------------------------------------------
const ENERGY = ['GRA', 'FIR', 'WAT', 'LIG', 'PSY', 'FIG', 'DAR', 'MET'];
for (const [n, p] of byNumber(products.m6a)) {
  const rgb = /^([RGB])\/RGB$/.exec(n), energy = ENERGY.indexOf(n), i = parseInt(n, 10);
  const classic = i >= 136 && i <= 165 ? CLASSIC_JP[i - 136] : null;
  add(p, {
    id: `m6a-${(rgb ? rgb[1] : energy >= 0 ? n : p3(i)).toLowerCase()}`,
    name: rgb ? `Mew (${{ R: 'Red', G: 'Green', B: 'Blue' }[rgb[1]]})` : classic ? CLASSIC[classic][0] : cleanName(p.name),
    number: n, set: 'M6a', order: 10000 + (rgb ? 200 + 'RGB'.indexOf(rgb[1]) : energy >= 0 ? 180 + energy : i),
    category: rgb ? 'jp-rgb' : energy >= 0 ? 'jp-energy' : classic ? 'jp-classic' : i > 103 ? 'jp-secret' : 'jp-main',
    rarity: energy >= 0 ? 'Basic Energy' : classic ? 'Classic Collection' : rarity(ext(p).Rarity),
    tcgdex: `ja/M6a-${rgb ? rgb[1] : energy >= 0 ? n : p3(i)}`,
    ...(classic ? { original: { set: CLASSIC[classic][1], year: CLASSIC[classic][2] } } : {}),
    ...(i >= 17 && i <= 46 ? { pikachu: `${String(i - 16).padStart(2, '0')}/30` } : {}),
  });
}
for (const [n, p] of byNumber(products.mf)) {
  const energy = ENERGY.indexOf(n), i = parseInt(n, 10);
  add(p, {
    id: `mf-${(energy >= 0 ? n : p3(i)).toLowerCase()}`, name: cleanName(p.name), number: n, set: 'MF',
    order: 11000 + (energy >= 0 ? 100 + energy : i), category: 'jp-deck',
    rarity: energy >= 0 ? 'Basic Energy' : i > 40 ? 'Secret (full art)' : 'No rarity mark',
    tcgdex: `ja/MF-${energy >= 0 ? n : p3(i)}`, product: 'Premium Deck Set Espeon & Umbreon',
  });
}
for (const [n, p] of byNumber(products.mp.filter(is30))) {
  const i = parseInt(n, 10);
  add(p, {
    id: `mp-${p3(i)}`, name: cleanName(p.name), number: n, set: 'M-P', order: 12000 + i, category: 'jp-promo',
    rarity: rarity(ext(p).Rarity), tcgdex: `ja/M-P-${p3(i)}`,
    product: i <= 127 ? `30th Celebration Card Set: ${REGIONS[Math.floor((i - 101) / 3)]}` : i <= 132 ? 'Futuristic Box' : null,
  });
}

// --- TCGdex: illustrators, Cardmarket product ids, high-resolution English scans ----------------
const dexById = new Map();
const wanted = new Set(cards.map((c) => c.tcgdex).filter(Boolean));
const classicList = (await get(`${TCGDEX}/en/sets/30th-c`)).cards.map((c) => `en/${c.id}`);
classicList.forEach((id) => wanted.add(id));
await pool([...wanted], 10, async (ref) => {
  const [lang, id] = ref.split('/');
  const card = await get(`${TCGDEX}/${lang}/cards/${encodeURIComponent(id)}`);
  if (card) dexById.set(ref, card);
});
// TCGdex lists a few scans it does not have yet (the RGB Mew at the time of writing), so each one is checked.
const scans = new Map();
await pool([...dexById.values()].filter((d) => d.image).map((d) => `${d.image}/high.webp`), 12, async (u) => {
  scans.set(u, await fetch(u, { method: 'HEAD' }).then((r) => r.ok, () => false));
});
const scanExists = (u) => scans.get(u);
const productsOf = (d) => (d.variants_detailed || []).map((v) => v.thirdParty?.tcgplayer).filter(Boolean);
for (const c of cards) {
  if (c.category === 'classic') c.tcgdex = classicList.find((r) => dexById.has(r) && productsOf(dexById.get(r)).includes(c.tcgplayer)) || null;
  const d = c.tcgdex && dexById.get(c.tcgdex);
  if (!d) { c.tcgdex = null; continue; }
  c.illustrator = d.illustrator || null;
  if (d.localId && c.region !== 'JP' && d.name && /^30c-/.test(c.id) && c.category !== 'rgb') c.name = d.name;
  // TCGplayer leaves type and HP off many Japanese cards. TCGdex has them.
  if (d.hp) { c.kind = 'Pokémon'; c.hp ??= d.hp; }
  if (c.kind === 'Pokémon' && !c.types.length) c.types = (d.types || []).map((t) => JA_TYPE[t] || t).filter((t) => TYPES.includes(t));
  if (c.kind === 'Pokémon' && c.retreat === null && d.retreat !== undefined) c.retreat = d.retreat;
  // TCGdex only has scans of the English set; the TCGplayer photo stays as the fallback.
  if (d.image && c.category !== 'variant' && scanExists(`${d.image}/high.webp`)) c.image = { small: `${d.image}/low.webp`, large: `${d.image}/high.webp`, fallback: c.image.large };
}
const catRegion = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.region]));
cards.forEach((c) => { c.region = catRegion[c.category]; });

// Energy cards take their type from the name.
for (const c of cards) if (c.kind === 'Energy') c.types = TYPES.filter((t) => c.name.includes(t));

// Link each Japanese card to its English counterpart, and reuse the English card text where the Japanese record has none.
const english = cards.filter((c) => c.region === 'EN' && c.category !== 'variant');
for (const c of cards.filter((x) => x.region === 'JP')) {
  const same = english.filter((e) => (c.pikachu ? e.pikachu === c.pikachu
    : c.original ? e.name === c.name && e.original?.set === c.original.set
      : c.category === 'jp-energy' ? e.category === 'energy' && e.name === c.name
        : c.category === 'jp-rgb' ? e.number === c.number
          : /^mp-(14[89]|15[0-4])$/.test(c.id) ? e.set === 'MEP' && e.name === c.name && !e.id.endsWith('-pc')
            // Full arts that Japan put in the set or the deck became MEP promos in English.
            : c.id === 'm6a-114' || c.id === 'm6a-121' || (c.set === 'MF' && ['010', '011', '041', '042', '043', '044'].includes(c.number.slice(0, 3))) ? e.set === 'MEP' && e.name === c.name && e.illustrator === c.illustrator && !e.id.endsWith('-pc')
            : c.id === 'm6a-073' ? e.id === '30c-087' : c.id === 'm6a-126' ? e.id === '30c-149' : c.id === 'm6a-127' ? e.id === '30c-150'
            : c.id === 'mp-131' ? e.id === 'mep-107' : c.id === 'mp-132' ? e.id === 'mep-109'
            : c.set !== 'M-P' && e.set !== 'MEP' && e.name === c.name && c.illustrator && e.illustrator === c.illustrator && (c.set === 'MF' || e.rarity === c.rarity || c.rarity === 'No rarity mark')));
  const e = same.length === 1 ? same[0] : null;
  if (!e) continue;
  c.name = e.name;
  c.english = e.id;
  // Same artwork. For M-P 131 and 132 this also corrects TCGdex, whose credit differs from the printed card.
  c.illustrator = c.set === 'M-P' ? e.illustrator : c.illustrator ?? e.illustrator;
  if (e.hp && (!c.hp || c.hp === e.hp)) {
    c.kind = e.kind; c.hp = e.hp; c.stage ??= e.stage; c.weakness ??= e.weakness; c.resistance ??= e.resistance; c.retreat ??= e.retreat;
    if (!c.types.length) c.types = e.types;
    // The Japanese records on TCGplayer contain mistranslated attacks, so the official English text wins.
    if (e.attacks.length) { c.attacks = e.attacks; c.text = e.text; }
  } else if (e.kind === c.kind) c.text ??= e.text;
}
for (const c of cards.filter((x) => x.base)) { const b = cards.find((x) => x.id === c.base); c.illustrator ??= b?.illustrator; }

// --- TCGscreener: address of each English card's graded price page -------------------------------
const slugs = {};
await Promise.all([['30th-celebration', 7], ['30th-celebration-classic-collection', 2]].map(async ([set, pages]) => {
  slugs[set] = new Set();
  for (let p = 1; p <= pages; p++) {
    const html = await get(`https://tcgscreener.com/pokemon/${set}?page=${p}`, 'text');
    for (const m of (html || '').matchAll(new RegExp(`/pokemon/${set}/([a-z0-9-]+)`, 'g'))) slugs[set].add(m[1]);
  }
}));
const slugify = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’♀♂.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
for (const c of cards) {
  const set = c.category === 'classic' ? '30th-celebration-classic-collection' : ['main', 'secret', 'rgb'].includes(c.category) ? '30th-celebration' : null;
  c.graded = null;
  if (!set) continue;
  const n = c.category === 'rgb' ? c.number[0].toLowerCase() : String(parseInt(c.number, 10));
  const first = slugify(c.name).split('-')[0];
  const hits = [...slugs[set]].filter((s) => s.split('-')[0] === first && new RegExp(`-${n}(-\\d)?$`).test(s));
  if (!hits.length && c.name === 'Poké Pad') hits.push('pok-pad-126');
  if (hits.length === 1) c.graded = `https://tcgscreener.com/pokemon/${set}/${hits[0]}`;
  else console.warn('graded page unclear:', c.id, c.name, hits);
}

// --- PokemonCardValue: second source for PSA 10, and the only one for English promos ---------------
const anchors = new Map();
await Promise.all(['30th-celebration', '30th-celebration-classic-collection', 'mega-evolution-promos'].map(async (set) => {
  const html = await get(`https://www.pokemoncardvalue.com/set/${set}/`, 'text');
  for (const m of (html || '').matchAll(new RegExp(`href="(/pokemon/[^"#]+)#(${set}-([a-z0-9]+)-[a-z0-9]+)"`, 'gi'))) anchors.set(`${set}|${m[3].toLowerCase().replace(/^0+/, '')}`, `https://www.pokemoncardvalue.com${m[1]}#${m[2]}`);
}));
for (const c of cards) {
  const set = { main: '30th-celebration', secret: '30th-celebration', rgb: '30th-celebration', classic: '30th-celebration-classic-collection', promo: 'mega-evolution-promos' }[c.category];
  c.graded2 = (set && !c.id.endsWith('-pc') && anchors.get(`${set}|${c.number.split('/')[0].toLowerCase().replace(/^0+/, '')}`)) || null;
  if (set && !c.graded2 && !c.id.endsWith('-pc')) console.warn('no second source:', c.id, c.name);
}

cards.sort((a, b) => a.order - b.order);
cards.forEach((c, i) => { c.order = i; });
writeJSON('cards.json', { built: new Date().toISOString().slice(0, 10), categories: CATEGORIES, cards });
const count = {};
cards.forEach((c) => { count[c.category] = (count[c.category] || 0) + 1; });
console.log(cards.length, 'cards', count);
