# Recycler App

## Tech stack used

- Node.js
- TypeScript
- React
- Next.js
- Tailwind CSS
- Mapbox
- Docker
- PostgreSQL

## Getting Started

### Prerequisites

- Node.js
- npm
- Docker

We recommend using [NVM (Node Version Manager)](https://github.com/nvm-sh/nvm?tab=readme-ov-file#installing-and-updating) to manage Node.js versions.

### Set upt env variables

Create .env from .env.example and insert the variables there (e.g. NEXT_PUBLIC_MAPBOX_TOKEN=)

```bash
cp .env.example .env
```

Install dependencies

```bash
npm install
```

Launch local services

```bash
docker compose up
```

Run migrations

```bash
npm run migrate
```

### Category And Map Icons

Use-case filters show the configured location types and multiple-choice fields using their saved names. Options without an explicitly configured icon appear as plain checkbox selections; recycling icons, colors, and material-name translations are not inferred from option names. Optional icons and colors can be selected in the field editor, including recycling icons for recycling use cases. Clearing an icon restores the plain selection. The legacy material-code selector retains its material icons and translations.

The Map tab of the use-case settings accepts a PNG marker image up to 1 MB; uploaded images are fitted to a fixed marker size, and the default recycling marker can be restored.

Run the focused icon-settings and filter-rendering regression checks with `npx tsx --tsconfig scripts/tsconfig.json --test scripts/icon-settings.test.ts`.

### Material category names

The packaging categories are displayed as Kartonkipakkaukset / Carton packaging, Muovipakkaukset / Plastic packaging, and Lasipakkaukset / Glass packaging. Aaltopahvi / Corrugated cardboard remains a separate category. Other categories are Vaatekeräys / Clothing collection (usable clothing for reuse, separate from Poistotekstiili / Discarded textile), Suurikokoinen sekajäte / Bulky mixed waste (such as unusable furniture and mattresses), and Ajoneuvoakut / Vehicle batteries (including electric bicycle batteries, subject to point-specific acceptance). Renaming vehicle batteries does not certify that existing lead-acid collection points accept other chemistries; users must verify acceptance with the recipient.

Shared material translations recognize previous Finnish and English names, including Pahvi / Cardboard, Isot pahvipakkaukset / Large cardboard packaging, Tekstiili / Textile, Muu jäte / Other waste, and Ajoneuvoakut (lyijy) / Vehicle batteries (lead-acid), so existing saved choices continue to work without rewriting stored values or changing material codes.

Run the focused localization regression checks with `npx tsx --test scripts/material-translations.test.ts`.

### Clearing map filters

The FI/EN filter selector includes a Clear filters button in both the chat and manual-selection tabs. It clears material, field-choice, and location-type selections without resetting the chat or moving the map. The button is disabled when no filters are selected. Apply the cleared selection using the existing Show locations action or by closing the map's filter drawer.

### Location details

Map popups and chat location details use the selected FI/EN locale for the additional-details controls, opening-status labels, and structured weekdays. Opening-status calculations are unchanged.

Collection-spot addresses and structured address fields include a Copy address button when an address is available. It copies the street address and available postal code and city; success and failure notifications follow the selected locale. Clipboard access requires a secure context (HTTPS or localhost) and browser permission. If copying is blocked, the address remains visible for manual copying.

Run the focused location-details regression checks with `npx tsx --tsconfig scripts/tsconfig.json --test scripts/location-details.test.tsx`.

### Use-case usage analytics

The use-case administration Usage statistics page collects map views, configured map-filter selections, and coarse AI chat topic counts after the usage-events migration has been applied. Run `npm run migrate` whenever deploying schema changes. Analytics does not store chat text, images, or free-form search terms; see [the usage analytics architecture](../docs/architecture/usage_analytics.md) for the event model, privacy boundaries, access checks, and current retention limitations. New deployments start with empty usage statistics; existing analytics are not backfilled.

### AI chat evals

The AI chat (`/api/chat`, code in `src/lib/chat-agent/`) is a tool-calling agent, so its answers vary from run to run and cannot be covered by ordinary tests. The evals in `evals/chat/` run a set of test questions against the real OpenAI API and score the results. Run them locally before and after changing the chat prompt, tools or model.

Requires `OPENAI_API_KEY` in `.env`. No database or dev server is needed: the evals use fixed use cases from `evals/chat/fixtures.ts`, a recycling station that mirrors the real setup and a repair network with two location types and fields unrelated to the recycling categories. A full run takes about a minute and makes real, billed API calls.

```bash
npm run eval:chat                                    # all cases, 3 runs each
npm run eval:chat -- --case basic-fi-glass --repeat 1  # one case
npm run eval:chat -- --model gpt-5.4-mini            # evaluate another model
npm run eval:chat -- --compare evals/chat/results/<previous>.json  # diff against an earlier run
```

Each case is run several times (`--repeat`, default 3) and the table shows per case:

- **pass**: share of runs that met every expectation
- **recall / prec**: expected selections found / selections that were expected
- **grounded**: share of runs where the reply only states facts the tools returned, judged by a stronger model (`EVAL_JUDGE_MODEL`, default `gpt-6-luna`)
- **steps, tokens, sec**: agent loop length, token use and latency

Full results, including every reply and tool call, are saved to `evals/chat/results/` (git-ignored).

To add a case, append it to `evals/chat/cases.ts` (set `useCase` to run it against the repair network). A good habit is to turn every bad answer found in use into a case before fixing it. Mark a case that is expected to fail for a known reason with `knownFailure`: it stays in the table but is left out of the overall pass rate.

Run seeds

```bash
npm run seed
```

Run the development server:

```bash
npm run dev
```

Fetch materials

```bash
curl -X POST http://localhost:3000/api/etl/materials
```

Fetch collection spots

```bash
curl -X POST http://localhost:3000/api/etl/collection_spots
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

To add new migration file

```bash
npm run knex -- migrate:make
```

To add new seed file

```bash
npm run knex -- seed:make
```
