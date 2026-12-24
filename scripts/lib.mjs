// Shared helpers for the data scripts. No dependencies: Node 18 or newer.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const dataFile = (name) => path.join(ROOT, 'data', name);
export const readJSON = (name, fallback) => {
  try { return JSON.parse(fs.readFileSync(dataFile(name), 'utf8')); }
  catch (e) { if (fallback !== undefined && e.code === 'ENOENT') return fallback; throw e; }
};
export const writeJSON = (name, value) => {
  const tmp = dataFile(name + '.tmp');
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, dataFile(name));
};

// TCGCSV asks for an identifiable user agent. Keep it generic; no personal details.
const HEADERS = { 'User-Agent': 'CardGalleryUpdater/1.0' };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function get(url, as = 'json', tries = 3) {
  for (let t = 1; ; t++) {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(45000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return as === 'json' ? await res.json() : await res.text();
    } catch (e) {
      if (t >= tries) throw new Error(`${url}: ${e.message}`);
      await sleep(1000 * t);
    }
  }
}

/** Run fn over items with a small number of parallel workers and an optional pause per worker. */
export async function pool(items, workers, fn, pause = 0) {
  let i = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (i < items.length) { const item = items[i++]; await fn(item); if (pause) await sleep(pause); }
  }));
}

/** TCGplayer groups that contain 30th Celebration cards: [categoryId, groupId]. */
export const GROUPS = {
  main: [3, 24722], classic: [3, 24837], mep: [3, 24451], mee: [3, 24461],
  deck: [3, 1840], blister: [3, 2289], misc: [3, 2374],
  m6a: [85, 24721], mf: [85, 24856], mp: [85, 24423],
};
export const ext = (p) => Object.fromEntries((p.extendedData || []).map((e) => [e.name, e.value]));
export const num = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null);
