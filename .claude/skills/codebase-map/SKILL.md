---
name: codebase-map
description: A small, always current map of the GharSahyogi website's code. Use it before reading or searching files in this project, for any question, fix, design change or review, so that only the needed lines are opened instead of whole files.
---

# GharSahyogi code map

Reading whole files here is expensive: `public/hindi.js`, `public/app.js` and `public/style.css` alone are over 400 KB. Ask the map first, then open only the lines it names. It reads the code each time, so it can't be out of date.

```bash
node .claude/skills/codebase-map/map.mjs                      # every part, file names and sizes
node .claude/skills/codebase-map/map.mjs overview business    # what each file in one part is for, with its API routes
node .claude/skills/codebase-map/map.mjs find <words>         # where something is, including words on the screen
node .claude/skills/codebase-map/map.mjs outline <file>       # what is in a file, with line numbers
node .claude/skills/codebase-map/map.mjs show <file> <name>   # only the lines of one function, route, test, table or style section
node .claude/skills/codebase-map/map.mjs uses <name>          # who uses a function, class, route or data attribute
```

## How to work

1. If the picture or the table below already names the file, go straight to `outline` or `show`. Otherwise `find` a word from the request.
2. Read with `show`, or with an offset and limit. Read a whole file only when it is under about 150 lines, or when all of it will change.
3. Before renaming or removing something, run `uses`. Classes and data attributes are also used by the browser checks in `scripts/`.
4. `public/app.js` answers most buttons in one long click handler. `uses <action>`, such as `uses logout`, gives the line; read about 20 lines there.
5. Don't read again what is already in the conversation.

## The picture

```text
Browser ── a public page ──▶ server.mjs ─▶ src/static.mjs ─▶ public-pages.mjs ─┬─ homepage.mjs     /
                                             every new file       (the shell is ├─ information.mjs  /how-it-works /join /help
                                             in public/ must be   public/       ├─ public/catalogue-view.js  /plans /services
                                             listed here          index.html)   └─ policies         /privacy /terms …
                                                                         │
                                                  Hindi: public/translate.js + public/hindi.js, on the server and in the browser

public/app.js ── signed-in screens, drawn in the browser into #main
   ├─ family         public/family-view.js, public/agreements-view.js, public/visits.js, public/routines-view.js
   ├─ professional   public/operations-view.js (professionalView), public/visits.js, public/time-off.js
   └─ team           public/operations-view.js, public/business-sections.js ─▶ public/business-view.js, public/care-view.js, public/money-view.js …
        │
        └─ api('plans/save') ─▶ POST /api/v1/plans/save ─▶ src/api.mjs ─┬─ src/routes/*.mjs     accounts, visits, directory
                                                                        ├─ src/business/*.mjs   plans, agreements, money, policies, team
                                                                        └─ src/*.mjs            areas, checks, routines, notifications
                                                                               │
                                                                        SQLite: src/db.mjs, tables in src/migrations.mjs

On their own pages: public/founding.html + public/founding.js + founding.mjs   ·   public/survey.html + public/survey.js + src/business/survey.mjs
```

## Where to change things

| To change | Look at |
| --- | --- |
| Colours, fonts, spacing | `public/design-system.css` holds every value. The reasons are in `docs/DESIGN.md` |
| Buttons, forms, dashboards, header, footer | `public/style.css` |
| The look of the public pages | `public/pages.css` |
| Menu links, the homepage search, the sample dashboard | `public/homepage.js` |
| The price builder | `public/planner.js` |
| Services and what they include | `public/services.js`. Prices are not in the code |
| How a plan's price and terms are worded | `public/site-data.js` |
| Any words on the screen | the page, and the same words in `public/hindi.js` |
| Sign-in | `public/sign-in-view.js`, `src/routes/sign-in.mjs`, `src/auth.mjs` |
| Founder's settings | `src/business/settings.mjs`, `public/business-labels.js` |
| Emails and updates | `src/notifications.mjs`, `src/delivery.mjs`, `src/push.mjs` |
| Sample data for clicking through | `scripts/preview.mjs` |

## Easy to get wrong

- **Prices live in the admin, never in the code.** This repository is public, so never commit a price list either.
- **No inline styles or scripts.** The security policy in `server.mjs` blocks `style=""`, inline `<script>` and other sites' files. Use a class and serve the file.
- **Every English line needs its Hindi**, keyed by the exact English. `{#0}` is a number, `{=0}` is never translated. Names and typed words go in `own()`.
- **Printed cards can't change.** Keep `/founding-100#invite=…`, its codes, `/survey` and `/survey-2` working.
- **Migrations are only ever added** at the end of `src/migrations.mjs`.
- **Escape** anything people typed with `escape()` or `own()` from `public/components.js`.
- A changed picture or font needs a new file name, because browsers keep them for a week.

## Checking a change

```bash
npm test                          # seconds, always
node scripts/check-<name>.mjs     # one browser journey: overview browser checks lists them
npm run check:journeys            # all of them, slow: at the end
```

Browser checks need Google Chrome, or `CHROME_PATH` set to another Chromium. `BROWSER=webkit` runs them in Safari's engine. They must pass at any hour and on any date.

## Keeping this right

The map needs no upkeep. This page does: when a file named here is moved or the way requests travel changes, correct it, then run `node .claude/skills/codebase-map/map.mjs check`.
