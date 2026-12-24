import { db, load, el, money, picture, date, format, getCurrency, setCurrency } from './store.js';
import * as checklist from './checklist.js';
import * as gallery from './gallery.js';
import * as detail from './detail.js';

const $ = (id) => document.getElementById(id);

function currencyButtons() {
  document.querySelectorAll('[data-currency]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.currency === getCurrency())));
}
function hero() {
  const n = (r) => db.cards.filter((c) => c.region === r).length;
  $('hero-summary').textContent = `${n('EN')} English cards and variants, plus the ${n('JP')}-card Japanese collection. Ungraded and graded prices are kept strictly apart, and you never need an account.`;
  const featured = ['cc-4-102', '30c-r', '30c-150', '30c-g', 'cc-149-147', '30c-b', '30c-158'].map((id) => db.byId.get(id)).filter(Boolean);
  $('fan').replaceChildren(...featured.map((c, i) => el('a', { href: `#card/${c.id}`, style: `--i:${i - (featured.length - 1) / 2}`, 'aria-label': `${c.name} ${c.number}, open details`, onclick: (e) => { e.preventDefault(); detail.show(c.id); } }, picture(c, 'large', { alt: '', fetchpriority: 'high', decoding: 'sync' }))));
}
function progress() {
  const box = (region, title) => {
    const cats = db.categories.filter((c) => c.region === region);
    const owned = db.cards.filter((c) => c.region === region && checklist.get(c.id).owned);
    // Graded copies are left out: their value depends on a grade the checklist does not record.
    const raw = owned.filter((c) => !checklist.get(c.id).graded), priced = raw.filter((c) => c.raw);
    return el('section', { class: 'progress' }, el('h3', {}, title),
      el('p', { class: 'muted' }, owned.length ? `${owned.length} owned. Ungraded market value of ${priced.length} ungraded ${priced.length === 1 ? 'card' : 'cards'}: ${money(priced.reduce((s, c) => s + c.raw.usd, 0))}.` : 'Nothing marked as owned yet.'),
      el('ul', {}, cats.map((cat) => {
        const all = db.cards.filter((c) => c.category === cat.id), have = all.filter((c) => checklist.get(c.id).owned).length;
        return el('li', {}, el('button', { type: 'button', class: 'link', onclick: () => gallery.showCategory(cat.id) }, cat.name), el('progress', { max: all.length, value: have, 'aria-label': `${cat.name}: ${have} of ${all.length} owned` }), el('span', {}, `${have} / ${all.length}`));
      })));
  };
  $('progress').replaceChildren(box('EN', 'English'), box('JP', 'Japanese'));
}
function notes() {
  const { fx, updated, gradedUpdated } = db.prices;
  $('fx-note').textContent = `Prices can be shown in US dollars or euros. Conversions use the European Central Bank rate of ${date(fx.date)}: $1 = ${format(fx.usdToEur, 'EUR').replace(/[\d.]+/, fx.usdToEur.toFixed(4))}. Every price on a card page carries its own date.`;
  $('data-dates').textContent = `Ungraded prices last updated ${date(updated)}. Graded prices last updated ${gradedUpdated ? date(gradedUpdated) : 'never'}.`;
}
function message(text, bad = false) { const m = $('checklist-message'); m.textContent = text; m.classList.toggle('bad', bad); }

function checklistControls() {
  $('export').addEventListener('click', () => {
    if (!checklist.count()) return message('There is nothing to export yet. Mark a card first.');
    const url = URL.createObjectURL(new Blob([checklist.exportText()], { type: 'application/json' }));
    const a = el('a', { href: url, download: `tg-30-checklist-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    message(`Exported marks for ${checklist.count()} ${checklist.count() === 1 ? 'card' : 'cards'}.`);
  });
  $('import').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const r = checklist.importText(await file.text());
      message(`Imported marks for ${r.imported} ${r.imported === 1 ? 'card' : 'cards'}.${r.unknown ? ` ${r.unknown} were skipped because they are not in this collection.` : ''}`);
    } catch (err) { message(err.message, true); }
  });
  $('clear-marks').addEventListener('click', () => {
    const n = checklist.count();
    if (!n) return message('There are no marks to delete.');
    if (confirm(`Delete your marks for ${n} ${n === 1 ? 'card' : 'cards'} from this browser? This cannot be undone.`)) { checklist.clear(); message('All marks deleted.'); }
  });
  checklist.onChange((id) => {
    gallery.refreshMarks(id); progress();
    if (!checklist.storageWorks) message('This browser is blocking storage, so your marks will be lost when you close the page. Export a backup to keep them.', true);
  });
}

try {
  await load();
  hero(); notes(); currencyButtons(); checklistControls(); progress();
  gallery.init(detail.show);
  detail.route();
  document.querySelectorAll('[data-currency]').forEach((b) => b.addEventListener('click', () => {
    setCurrency(b.dataset.currency); currencyButtons(); gallery.render(); progress(); detail.redraw();
  }));
} catch (err) {
  console.error(err);
  $('result').textContent = 'The card data could not be loaded.';
  $('cards').replaceChildren(el('p', { class: 'notice' }, location.protocol === 'file:' ? 'Browsers block data files when a page is opened straight from disk. Start a local server as described in README.md.' : 'Check your connection and reload the page.'));
}
