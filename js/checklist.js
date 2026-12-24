// Personal marks. Everything stays in this browser's localStorage.
import { db } from './store.js';
const KEY = 'c30.checklist.v1';
export const MARKS = [['owned', 'Owned'], ['missing', 'Missing'], ['graded', 'Graded'], ['favourite', 'Favourite']];
const listeners = new Set();
let marks = read();
export let storageWorks = true;

function read() {
  try { return clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return {}; }
}
/** Keep only known marks, and never owned and missing together. */
function clean(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [id, m] of Object.entries(input)) {
    if (!m || typeof m !== 'object' || !/^[a-z0-9-]{3,40}$/.test(id)) continue;
    const v = {};
    for (const [k] of MARKS) if (m[k] === true) v[k] = true;
    if (v.graded) v.owned = true;
    if (v.owned) delete v.missing;
    if (Object.keys(v).length) out[id] = v;
  }
  return out;
}
function save(id) {
  try { localStorage.setItem(KEY, JSON.stringify(marks)); storageWorks = true; } catch { storageWorks = false; }
  listeners.forEach((f) => f(id));
}
export const onChange = (f) => listeners.add(f);
export const get = (id) => marks[id] || {};
export const count = () => Object.keys(marks).length;

export function toggle(id, mark) {
  const m = { ...get(id) };
  if (m[mark]) { delete m[mark]; if (mark === 'owned') delete m.graded; }
  else {
    m[mark] = true;
    if (mark === 'graded') m.owned = true;
    if (mark === 'missing') { delete m.owned; delete m.graded; }
    if (m.owned) delete m.missing;
  }
  if (Object.keys(m).length) marks[id] = m; else delete marks[id];
  save(id);
}
export function clear() { marks = {}; save(); }

export const exportText = () => JSON.stringify({ app: 'tg-30', version: 1, exported: new Date().toISOString(), marks }, null, 2);
/** Adds a backup to the current marks; where both mark a card, the backup wins. Returns what happened. */
export function importText(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('That file is not valid JSON, so nothing was imported.'); }
  if (data?.app !== 'tg-30' || typeof data.marks !== 'object') throw new Error('That file is not a checklist backup from this site, so nothing was imported.');
  const incoming = clean(data.marks);
  const known = Object.entries(incoming).filter(([id]) => db.byId.has(id));
  marks = { ...marks, ...Object.fromEntries(known) };
  save();
  return { imported: known.length, unknown: Object.keys(incoming).length - known.length };
}
// Keep several open tabs in step.
window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { marks = read(); listeners.forEach((f) => f()); } });
