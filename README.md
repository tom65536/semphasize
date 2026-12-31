# semphasize

Semantic Highlighter Browser Extension

Highlights the queries of several search profiles at once, each with a colored underline.
Semantic highlighting is not implemented yet (see [docs/plan/PLAN.md](docs/plan/PLAN.md)).

## Queries

Each line of a profile is one query; a match of any line is highlighted.

| Input | Meaning |
|---|---|
| `car#`, `car?`, `car!` | zero or one, any number of, exactly one more character |
| `Müller`, `Maß` | also finds Mueller, Muller, Mass, Mas (not the other way round) |
| `/c\+\+/`, `<<c#>>` | regular expression for one whole word |
| `a , b` | `a` or `b` |
| `a b`, `a (2W) b` | `a` before `b` with at most 0 or 2 words between |
| `a (2A) b` | the same in any order |
| `a (S) b`, `a (1P) b` | same sentence, at most one paragraph apart |
| `a (NOTW) b`, `(NOTS)`, `(NOTP)` | `a` unless `b` follows directly, is in the same sentence or paragraph |
| `(3A)[a b c]` | all terms within one window with at most 3 other words |
| `data-base`, `data (D) base` | written together, hyphenated or apart |

Operators may be written in lower case. Round brackets change the order of evaluation.

## Install

### Firefox (128 or newer)

Every merge into `main` publishes an XPI as a GitHub pre-release. The XPI is **not signed**,
so regular Firefox cannot install it permanently:

- **Temporary (any Firefox):** open `about:debugging#/runtime/this-firefox`, choose
  "Load Temporary Add-on…" and select the XPI. It is removed when Firefox closes.
- **Permanent (Developer Edition, Nightly or ESR only):** set `xpinstall.signatures.required`
  to `false` in `about:config`, then install the XPI from `about:addons`.

### Chrome

Run `npm run build`, open `chrome://extensions`, enable developer mode, choose
"Load unpacked" and select `dist/`.

## Develop

Requires Node.js 22.12 or newer.

```sh
npm ci
npm test                  # unit tests
npm run build             # Chrome, output in dist/
npx playwright install chromium
npm run test:e2e          # end-to-end tests against dist/
npm run build:firefox     # Firefox, output in dist-firefox/
npm run package:firefox   # artifacts/semphasize-<version>.xpi (needs zip)
```

## Permissions

The extension reads and changes the pages you visit (`<all_urls>`) to highlight terms.
Nothing leaves the browser.

## Known limits

- Scroll bar markers follow the page scroll only, not scrollable areas inside a page.
- Stemming uses German rules on pages declared as German and English rules otherwise.
- Text in frames and shadow roots is not searched.
