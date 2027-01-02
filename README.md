# semphasize

Semantic Highlighter Browser Extension

Highlights several search profiles at once. A profile works in one of two modes:

- **Search terms:** queries (see below), marked with a colored underline.
- **By meaning:** phrases in plain words (English or German), sentences with a similar meaning
  get a colored background. Static word embeddings
  ([potion-multilingual-128M](https://huggingface.co/minishlab/potion-multilingual-128M), MIT),
  cut down to English and German, are part of the extension and mark a page at once.
  They are rough, especially for German. The button **Refine** in the popup
  checks the page again with a more accurate model (MiniLM), which is downloaded once
  (about 135 MB, from huggingface.co) on first use.

By meaning, a profile can also look for **categories** instead of similar sentences: each line
names one (for example *person* or *chemical compound*), and only the passages found are marked.
This uses GLiNER
([gliner-x-small, 8 bit](https://huggingface.co/DakeraAI/gliner-x-small-int8), Apache 2.0), which
is downloaded once (about 205 MB) when such a profile is first used. It is slow: about 0.2 s per
sentence, so the hits of a long page appear step by step.

A profile can be an **eraser** (⌫ next to the colors): it marks nothing, and hits of other
profiles that it overlaps are neither marked nor counted.

In the settings, keywords of the current page can be highlighted in bold or all caps.
The popup opens a **sidebar** with the most relevant sentences of the page for each profile;
a click scrolls to the sentence. After a search the popup offers to use the query as a new
profile: Google, Google Scholar, Bing, DuckDuckGo, Brave, Ecosia, IEEE Xplore, ACM Digital
Library, ACS Publications, Semantic Scholar, PubMed, CORE and BASE.

Next steps are listed in [docs/plan/PLAN.md](docs/plan/PLAN.md). Data protection:
[docs/store/privacy.md](docs/store/privacy.md).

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
npm run build             # Chrome, output in dist/ (fetches the static model once, 530 MB)
npx playwright install chromium
npm run test:e2e          # end-to-end tests with a tiny test model (dist-e2e/)
python3 test/make_test_model.py  # regenerates that model (needs onnx and numpy)
npm run build:firefox     # Firefox, output in dist-firefox/
npm run package:firefox   # artifacts/semphasize-<version>.xpi (needs zip)
```

## Permissions

The extension reads and changes the pages you visit (`<all_urls>`) to highlight terms.
The text of pages never leaves the browser. The only request of the extension is the
download of the models for refining and for categories.
`offscreen` (Chrome only) and `wasm-unsafe-eval` are needed to run it, `sidePanel` (Chrome only)
for the sidebar. Search queries are read from the address of result pages and need no
further permission.

## Known limits

- Scroll bar markers follow the page scroll only, not scrollable areas inside a page.
- Stemming uses German rules on pages declared as German and English rules otherwise.
- Text in frames and shadow roots is not searched.
- Refining a long page takes several seconds; it appears step by step.
