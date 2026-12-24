# AGENTS.md

Guide for coding agents working in this repository. Human-facing overview: [README.md](README.md). Full
developer reference: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Goal

The free, bilingual (English / Spanish) practice site of the CUNEF *Databases I* course (G241). Students
learn relational databases by doing: short concept cards, runnable SQL, quizzes and auto-checked exercises
that say exactly what is wrong and why. It also hosts **Query for a Million / Una consulta por un millón**,
an SQL quiz arcade with a server-graded competitive side for @cunef.edu accounts.

Live site: https://ture2.github.io/cunef-relational-databases/ (GitHub Pages, published from `main` by `.github/workflows/deploy.yml`).

## Technical stack

- **Static site, no build step, no bundler, no framework.** Plain HTML, CSS and global-script JavaScript
  (no ES modules in the page). Open `index.html` or serve the root with any static server.
- **Hash router** in `js/main.js` (`#/relational/<section>/…`, `#/game/…`, `#/progress`, `#/nosql`).
- **SQL in the browser:** sql.js (SQLite in WebAssembly) from cdnjs, behind an Oracle dialect translator
  (`js/oracle-dialect.js`), so examples are written in Oracle SQL. Oracle-only features ship as scripts
  for FreeSQL.
- **Diagrams** (Chen ER, figures) are inline SVG drawn from the data, never images.
- **State:** `localStorage` only (progress, work, theme, language); see "Saved progress" in DEVELOPMENT.md.
- **Competitive server:** Supabase (Postgres with RLS deny-all, Edge Function `comp` in Deno, auth hook
  restricting sign-up to `@cunef.edu`, email OTP of 6 digits). The page talks to it only through the
  `comp` function. Study mode never needs it.
- **Tooling (outside the site):** Node + Playwright checks and builders in `tools/`; Remotion (React/TS)
  for the course videos in `video/`; Python scripts for voice-over and music.

## Repository map

```
index.html            page shell: app bar (logo, section tabs, search, Ask Claude, account menu), #view
styles.css            all site styles (CUNEF brand tokens, light/dark)
theory.css            theory and SQL figures and interactive widgets
game.css              Query for a Million (arcade cabinet look, teacher area); contract docs/game-visual.md
game-intro.css        the game's onboarding tour
js/                   one global module per area (see below)
i18n/                 Spanish interface strings: es-app.js, es-game.js, es-normalization.js, es-theory.js, es-sql-figures.js
data/en/, data/es/    course content, same files, ids, order and shape in both languages
data/game-bank*.js    language-neutral game banks (shop database, questions, solutions, probes)
data/game-comp-config.js  Supabase URL + public publishable key (public by design)
assets/               logo, link preview, summary PDFs, rendered videos
docs/                 DEVELOPMENT.md (reference), game-quiz.md (game contract), game-visual.md, er-solutions-review.md
tools/                Node checks, PDF/OG builders, competitive bank tools, Supabase CLI (npm i here)
supabase/             migrations, functions/comp + functions/_shared (grading engine), OTP template, deploy guide
video/                Remotion project for the course videos (own package.json)
.claude/skills/       Claude Code skills: cunef-brand + remotion-* (see "Skills")
.agents/skills/       the same remotion-* skills for other agents (installed from remotion-dev/skills, skills-lock.json)
```

### `js/` at a glance

| Area | Files |
|---|---|
| Shell | `i18n.js` (loaded first: `LANG`, `t()`, `nfLabel()`), `core.js` (data binding, escaping, storage), `main.js` (router), `account.js` (account menu, settings), `progress.js`, `home.js`, `search.js`, `ask-claude.js` |
| Shared section engine | `concept-section.js` (rail, overview, group pages, quiz, practice slot), `video-html.js`, `video-player.js` |
| Theory | `theory.js`, `theory-figures.js`, `theory-widgets.js` |
| ER | `er.js` (concepts + quiz, `GROUPS`), `er-diagram.js`, `er-practice.js`, `er-practice-engine.js` (no DOM, runs in Node), `er-drawio.js` |
| ER → Logical | `logical-section.js`, `logical.js`, `logical-engine.js` (no DOM, runs in Node) |
| Normalization | `normalization-section.js`, `normalization.js` |
| SQL | `sql.js` (cards, quiz, sandbox, `parts`, `SQL_VIDEOS`), `sql-runner.js`, `sql-challenges.js`, `sql-figures.js`, `oracle-dialect.js` |
| Game | `game-core.js` (rules, no DOM, runs in Node and in the Edge Function), `game.js` (page, competitive client, teacher mode), `game-intro.js` (tour) |
| NoSQL | `nosql.js` (overview only) |

## Navigation (routes)

| Route | What |
|---|---|
| `#/` | Landing page: resume, section cards, arcade banner |
| `#/relational/theory[/card \| /quiz[/topic]]` | Theory |
| `#/relational/er[/card \| /quiz[/topic] \| /practice/N]` | ER concepts, quiz, 15 modelling exercises |
| `#/relational/logical[/rule \| /practice/N]` | ER → Logical rules and 21 exercises |
| `#/relational/normalization[/card \| /practice/N \| /diagnose[/advanced] \| /video]` | Normalization 2NF–5NF |
| `#/relational/sql[/card \| /quiz[/topic] \| /practice]` | SQL cards, quiz, sandbox |
| `#/relational/<section>/summary` | Printable summary sheet (source of the PDFs) |
| `#/progress` | Progress across sections |
| `#/nosql` | Non-relational overview |
| `#/game`, `#/game/<mode>` | Arcade, study modes: `select`, `insert`, `update`, `delete`, `ddl`, `mixed` |
| `#/game/comp/<mode>`, `#/game/entrar`, `#/game/historial` | Competitive attempt, sign-in, My attempts |
| `#/game/unirse[/<code>]` | Join a group with a teacher's invitation link or code (docs/game-quiz.md §19) |
| `#/game/profesor` | Teacher mode (teacher role only) |

`?lang=es|en` forces the language. Old links are redirected in `js/main.js`.

## Conventions

- **Bilingual always.** Interface text goes through `t('English text', params)`; the English is the key, the
  Spanish lives in `i18n/es-*.js`. A missing key logs `[i18n] missing es: …`. Course data changes go into
  both `data/en/` and `data/es/` with identical ids and structure. Spanish terminology follows the course
  glossaries (clave ajena, entidad débil, correspondencia…).
- **Brand (CUNEF):** blue `#1a1f6c` text/controls, beige `#f0ece8` background, `#d6d1c4` rules; orange
  `#ff5700` only for the logo and non-text accents (fails text contrast). Arial. The game has its own
  arcade look, always light (`docs/game-visual.md`).
- **Engines without DOM** (`*-engine.js`, `game-core.js`, `oracle-dialect.js`) must stay runnable in Node;
  `tools/supabase-sync.mjs` copies the game engine into `supabase/functions/_shared/`. Re-run it after
  changing `game-core.js` or `oracle-dialect.js`.
- **Accessibility:** keyboard navigation for rails, menus and dialogs (Esc closes), visible focus, no
  horizontal scroll at 390 px.
- After editing anything in `data/`, rebuild the summary PDFs (`cd tools && npm run pdfs`).

## Checks (run from `tools/`, after `npm i`)

| Script | Covers |
|---|---|
| `node check-cards.mjs` | every runnable SQL example, both languages (needs network for sql.js) |
| `node check-quiz.mjs` / `check-search.mjs` / `check-home.mjs` | quiz flow, site search, landing page |
| `node check-er-practice.mjs` | ER practice data, checker and page |
| `node check-oracle.mjs` | the Oracle → SQLite dialect |
| `node check-game-bank.mjs` / `check-game-text.mjs` / `check-game-tour.mjs` | game banks, texts, tour |
| `node check-game.mjs` | the game in Chromium, both languages (COMP=1 adds the competitive side, against the local stack) |
| `node check-comp-server.mjs [--e2e]` | server grading engine; `--e2e` against the local Supabase stack |
| `node check-no-secrets.mjs` | **run before every commit**: no private bank files, service keys or passwords |

Browser checks serve the repository themselves; they need Playwright's Chromium.

## Competitive side and secrets (public repository)

- `tools/comp/private/` (questions, solutions, traps, hidden dataset) is **git-ignored and must never be
  committed**. Only its encrypted backup `tools/comp/solutions.enc` is (AES-256-GCM, key from the
  `COMP_KEY` passphrase: `node comp-build.mjs --encrypt | --decrypt`).
- Never write a service-role / `sb_secret` key, the database password or `COMP_KEY` into a file, a command
  line or the chat. The user types them in their own terminal (`Read-Host -AsSecureString`).
- Deploying (`npx supabase db push --remote`, `functions deploy comp --no-verify-jwt`, `comp-upload.mjs`)
  touches the real project and needs the user's explicit OK each time. A push to `main` runs
  `.github/workflows/deploy.yml`: migrations and the function wait for the user's Approve in the `production`
  environment, then GitHub Pages publishes the site (so pushing `main` is itself a deploy request: only when the
  user asks). Steps: [supabase/README-deploy.md](supabase/README-deploy.md). Contract: `docs/game-quiz.md` §15.
- Local stack (Docker): `cd tools && npx supabase start --workdir ..`, `node supabase-sync.mjs`,
  `node comp-upload.mjs --local`; codes arrive in Mailpit at `http://127.0.0.1:54324`.

## Resources

### Images

- `assets/cunef-logo.png` (site logo), `assets/og-preview.png` (link preview, rebuilt by
  `tools/build-og.mjs`).
- Brand logos and fonts for documents: `.claude/skills/cunef-brand/assets/` (`logos/`, `fonts/`,
  `templates/`).
- Video stills: `video/public/cunef-logo*.png`; posters are rendered into `assets/video/*-poster.jpg`.
- Everything else (ER diagrams, SQL and theory figures) is inline SVG generated in `js/`.

### Videos

- **Published files:** `assets/video/<name>.mp4` + `<name>-poster.jpg`: `normalization`,
  `normalization-advanced`, `ternary` and ten `sql-*` (ddl, keys, delete, joins, aggregation, subqueries,
  indexes, procedures, cursors, triggers). Committed as plain files (not LFS) so Pages serves them.
- **Where they appear:** `js/normalization-section.js` (`VIDEO_ADVANCED`), SQL cards via
  `video: 'sql-<topic>'` in `data/<lang>/sql.js` with chapters in `SQL_VIDEOS` (`js/sql.js`).
- **Source:** `video/` (Remotion, 1920×1080, 30 fps, English voice-over, **no subtitles of any kind**).
  Scripts `video/SCRIPT*.md`; scenes in `video/src/` (`src/scenes/`, `src/nfadv/`, `src/ternary/`,
  `src/sql/<topic>/`, shared `src/sql/common/` and `src/components/`); registry `src/sql/registry.ts`.
- **Audio:** `python video/scripts/tts.py [--video <id>]` (edge-tts → `video/public/audio/vo/`),
  `python video/scripts/music.py` (→ `public/audio/music.wav`).
- **Commands** (in `video/`): `npm i`, `npx remotion studio`, `npm run render:site`,
  `render:nf-advanced`, `render:ternary`, `render:sql` (or `render:sql-<topic>`). Details:
  [video/README.md](video/README.md). Do not commit new videos until the user approves them.

### PDFs

`assets/pdf/<section>-<lang>.pdf` (theory, er, logical, normalization, sql), printed from the summary
routes by `tools/build-pdfs.mjs` with headless Chrome.

### Claude and skills

- `.claude/settings.local.json`: local permission rules for Claude Code.
- `.claude/skills/cunef-brand/`: CUNEF brand manual (`references/`), logos, fonts and Word/PowerPoint
  templates. Use it for any branded document or deck.
- `.claude/skills/remotion-*` and `.agents/skills/remotion-*`: Remotion know-how for the `video/` project
  (pinned in `skills-lock.json`).
- `js/ask-claude.js`: the site's **Ask Claude** button (copies a tutoring prompt built from the current page and opens claude.ai; no backend, no API key).

## Working rules for agents

- Keep the site build-free: no new bundlers, frameworks or npm dependencies in the page. New external
  scripts must be pinned and loaded from a CDN only where they are needed.
- Change English and Spanish together; run the relevant checks before reporting a change as done.
- Commit or push only when the user asks; run `node tools/check-no-secrets.mjs` before committing.
- Never touch the real Supabase project without the user's explicit OK.
