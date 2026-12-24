# TG-30

A static website for the whole Pokémon TCG 30th Celebration collection: 514 cards and variants, ungraded and graded prices, price history and a checklist that needs no account. It has no backend, no build step, no API keys and no dependencies.

## Run it on your computer

Browsers block data files on pages opened straight from disk, so start a small local server in this folder:

```
python -m http.server 8130
```

Then open <http://localhost:8130>.

## Publish it on GitHub Pages

1. Create a new **public** repository on GitHub, for example `tg-30`. Leave it empty.
2. In this folder, run these commands with your own user name and repository name:

   ```
   git init -b main
   git add .
   git commit -m "Add TG-30"
   git remote add origin https://github.com/YOUR-NAME/tg-30.git
   git push -u origin main
   ```

3. On GitHub, open **Settings → Pages**. Under *Build and deployment* choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
4. After a minute or two the site is live at `https://YOUR-NAME.github.io/tg-30/`.

All local paths are relative, so any repository name works.

## What is in the database

| Category | Cards | Numbers |
|---|---:|---|
| Main Set | 128 | 001 to 128, including the 30 Pikachu (023 to 052) |
| Secret Rares | 30 | 129 to 158: 18 Illustration, 10 Special Illustration, 2 Futuristic |
| RGB Mew | 3 | R/RGB, G/RGB, B/RGB |
| Classic Collection | 30 | Original numbers, such as 4/102 |
| Basic Energy | 8 | MEE 009 to 016 |
| **English set** | **199** | |
| Promos | 18 | MEP 094 to 110, plus the Pokémon Center Nidorina 101 |
| Product Variants | 36 | Battle Deck printings, cosmos Eevee, "What's Your Favorite?" Mewtwo |
| **Japanese set M6a** | **176** | 001 to 165, 8 Energy, 3 RGB Mew |
| Premium Deck Set MF | 49 | 001 to 044 and 5 Energy |
| M-P Promos | 36 | 101 to 127, 131, 132, 148 to 154 |

Sites report different totals because they count differently. 128 is the printed set size, 158 adds the secret rares, 161 adds the RGB Mew, and 199 adds the Classic Collection and Energy. Promos and variants are counted separately everywhere.

The list was compared across TCGplayer, TCGdex, Bulbapedia, Bill's Archive, TCGscreener and PokemonCardValue. The official Pokémon gallery blocks automated reading, so it was not checked directly; TCGscreener's list states that it was taken from it.

Things to know:

- TCGplayer files the Basic Energy under "Futuristic Rare". This site lists them as "Basic Energy", so that the Futuristic Rare filter shows the real ones.
- 27 of the 36 Product Variants are Battle Deck cards that carry another set's number.
- M-P 128 to 130 are not listed as anniversary cards by any source used here, so they are left out.
- Japanese cards that match an English card show the English card text, because the Japanese records contain errors.
- "No rarity mark" is used for Japanese cards that have none in the source data.

## Where prices come from

| Price | Source | What it is |
|---|---|---|
| Ungraded, main figure | TCGplayer market price, through [TCGCSV](https://tcgcsv.com/) | Calculated by TCGplayer from recent completed sales |
| Ungraded, Europe | Cardmarket trend and 30-day average, through [TCGdex](https://tcgdex.dev/) | Based on sales, all conditions, in euros |
| PSA 8, 9, 10, BGS 10, CGC 10 | [TCGscreener](https://tcgscreener.com/pokemon/30th-celebration) card pages | Market estimate from sales data |
| PSA 10, second source | [PokemonCardValue](https://www.pokemoncardvalue.com/set/30th-celebration/) | Only graded source for English promos |
| Lowest listings | TCGplayer, Cardmarket | **Asking prices**, labelled as such, never used for sorting |
| Individual sales | `data/sales.json` | Completed sales reported by a named publication |
| Exchange rate | European Central Bank, through frankfurter.dev | Used for the USD and EUR switch |

Rules the site follows:

- A missing price is shown as "No reliable price data available". Nothing is estimated or filled in.
- When the two PSA 10 sources differ by more than 1.5 times, both ends are shown as a range and sorting uses the lower one.
- When a lower grade costs more than a higher grade, the card page warns that few copies have probably sold.
- Neither graded source covers Japanese cards, so those have no graded prices.

PriceCharting is not used, because it blocks automated access.

## Updating prices

You need [Node.js](https://nodejs.org/) 18 or newer. There is nothing to install.

```
node scripts/update-prices.mjs --graded
node scripts/verify.mjs
```

Leave out `--graded` to refresh only ungraded prices and the exchange rate. Each run also adds a point to the price history. If a source is down, the old price stays with its old date. Afterwards commit and push the `data` folder.

**Automatic updates.** Once the project is on GitHub, `.github/workflows/update-prices.yml` does this every day at 22:17 UTC, with graded prices on Mondays. If the run cannot push, open **Settings → Actions → General → Workflow permissions** and choose *Read and write permissions*. GitHub pauses scheduled runs after 60 days without repository activity; the Actions tab has a button to resume.

**Graded prices are the fragile part.** They are read from web pages rather than an API, so a redesign of those sites can break them. The script then reports the problem and keeps the old values. To change the source, edit `parseGraded` or `parsePsa10` in `scripts/update-prices.mjs`.

**Adding a reported sale.** Add an entry to `data/sales.json` with the card id (the last part of a card page's address), grade, price, date and a link to the report.

**Adding or correcting cards.** Edit `scripts/build-catalogue.mjs`, run it, then run `update-prices.mjs --graded` and `verify.mjs --images`. If the number of cards changes, update `EXPECTED` in `verify.mjs` too.

## Files

```
index.html                 page structure
css/style.css              all styling
js/app.js                  start-up, header, checklist controls
js/store.js                loads data; price, currency and image rules
js/gallery.js              search, filters, sorting, grid and list
js/detail.js               card page
js/chart.js                price history chart
js/checklist.js            localStorage, export and import
data/cards.json            card database
data/prices.json           current prices with source dates
data/history.json          price history since 16 September 2026
data/sales.json            individually reported sales
scripts/                   catalogue builder, price updater, checks
assets/                    icon and the Archivo font (SIL Open Font License)
```

## Checklist data

Marks are kept in the visitor's own browser with `localStorage`. They are not sent anywhere and do not move between devices. **Export backup** saves them to a file and **Import backup** adds them again, on any device.

## Artwork and trademarks

Card images are loaded from TCGdex and TCGplayer and are not stored in this repository. Pokémon and all card artwork belong to Nintendo, Creatures Inc., GAME FREAK inc. and The Pokémon Company. This is an unofficial fan project and is not endorsed by them.
