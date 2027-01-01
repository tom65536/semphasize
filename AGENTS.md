# AGENTS.md

Agent instructions for developing **Semphasizer**, a Firefox (MV2/MV3 hybrid) and Chrome (MV3) browser extension that highlights terms on web pages, extended with local semantic search via static word embeddings and, on request, a sentence-transformer model (onnxruntime-web).

## 1. Project Overview

Core behavior modeled on **HighlightThis**: user-defined highlight word lists are matched against page text and wrapped in colored `<mark>` elements. Semantic mode extends this: instead of (or in addition to) literal matching, terms are embedded with a local model and any text chunk whose embedding is close to a term is highlighted. Speed matters more than quality: static embeddings mark the page first, and the user can refine the hits with the slower transformer model (section 4.7).

Product-critical features (keep these first-class in the architecture):

1. **Multiple simultaneous search profiles.** Any number of highlighting profiles (word lists / queries), each with its own color and settings, are highlighted at once, each in its own color. A profile is a first-class entity: `Profile {id, color, terms, mode: 'literal'|'semantic', stemming, caseSensitive, threshold, enabled, priority}`. Profiles have no name. `stemming` and `caseSensitive` apply to term-based (`literal`) highlighting only; `threshold` applies to `semantic` only. For `literal` profiles every entry of `terms` is one query in the syntax of section 4.10; the entries are alternatives. Styling follows section 4.8. Overlapping matches resolve by profile priority (user-configurable order), never by random DOM order.
2. **Search-query capture.** The extension offers to adopt the query from the user's last web search (Google, Bing, DuckDuckGo, etc., detected via a content script on the SERP) as a new highlighting profile. This is an explicit user action (suggestion in the popup), never automatic. Extract the query from SERP URL parameters (`q`, `p`, `text`, …) with a per-engine matcher table in `src/lib/serp.ts`.
3. **Relevant-snippets sidebar.** A sidebar (Chrome: side panel; Firefox: `sidebar_action`) shows the most relevant snippets of the current page for each active profile, clickable to scroll to the highlighted passage. Snippet ranking uses **Manifold Ranking** (graph-based semi-supervised ranking over the chunk similarity graph), so ranking considers both the match score to the profile terms AND the document context: scores propagate along the k-NN similarity graph, weighted by chunk centrality to the document's overall focus. Implement in `src/lib/ranking.ts` as a pure, DOM-free function.

Hard requirements:

- **All inference is local.** No text leaves the browser. No telemetry, no analytics.
- Works on Chrome (MV3 service worker) and Firefox (128+).
- Model files are bundled or fetched once and cached; the user is informed before the first download.

## 2. Tech Stack

- TypeScript (strict mode), ES2022 target.
- Build: Vite + `@crxjs/vite-plugin` (Chrome) and a web-ext compatible output for Firefox.
- Inference: static embeddings in plain TypeScript; the transformer model with `onnxruntime-web` (WASM) and `@huggingface/tokenizers`, without Transformers.js. Models: section 4.7.
- Vector similarity: cosine similarity computed in the engine that holds the model; vectors never leave it.
- Persistence: `browser.storage.local` for profiles, settings, and a local vector cache (IndexedDB via `idb` for embeddings).
- Testing: Vitest for units, Playwright with Chromium + Firefox for E2E against fixture pages.

## 3. Repository Layout

```
src/
  background/       # service worker (Chrome MV3) / event page (Firefox)
  content/          # content scripts: DOM scanner, highlighter, embedder bridge
  offscreen/        # Chrome offscreen document hosting the models (MV3 has no DOM in SW)
  popup/            # popup UI: profiles, colors, toggles, SERP query suggestion
  options/          # options page: model management, semantic settings, exclusion rules
  sidebar/          # side panel (Chrome) / sidebar_action (Firefox): relevant snippets per profile
  lib/
    highlighter.ts  # TreeWalker-based text segmentation + <mark> application
    matcher.ts      # runs the queries of all profiles over the document
    query/          # parser, tokenizer, term patterns, evaluator, migration of plain terms
    profiles.ts     # Profile entity, priority-based conflict resolution
    serp.ts         # SERP engine table, query extraction from URL params
    ranking.ts      # Manifold Ranking over chunk similarity graph (pure, DOM-free)
    embedder.ts     # sentence chunking
    engine.ts       # holds a model, answers requests, routes fast / precise
    engine-host.ts  # builds the static and the transformer engine
    static-model.ts # static embeddings
    onnx-model.ts   # transformer model in onnxruntime-web
    model-store.ts  # download and integrity check
    vector-cache.ts # embeddings in IndexedDB (LRU)
    thresholds.ts   # score scale of the static embeddings
    layers.ts       # combines literal, semantic and keyword marks
    similarity.ts   # cosine similarity, top-k, k-NN graph construction
    storage.ts      # storage wrapper (browser.* / chrome.* compat)
    compat.ts       # WebExtension API normalization
  models/           # model config (never commit model weights)
scripts/            # builds the static model into public/model/ (not committed)
test/
  fixtures/         # static HTML pages for E2E
```

## 4. Architecture Rules

### 4.1 Where inference runs

- **Firefox:** in the background page.
- **Chrome MV3:** service workers have no DOM and unreliable WASM lifecycle. Host inference in an **offscreen document** (`chrome.offscreen`), communicating via message passing through the service worker.
- Never load a model in more than one place at a time: one engine per model, shared by all tabs. Unloading unused models (reference counting) is still open.

### 4.2 Content script protocol

Messages (JSON, versioned with `protocolVersion: 1`). Engine requests carry `target: 'background'|'offscreen'` and an optional `precise: true` for the transformer model instead of the static embeddings:

- `{type:'ensureModel'}` → starts loading, replies `{status:'idle'|'downloading'|'ready'|'error'}`.
- `{type:'modelStatus'}` → the same reply without starting anything.
- `{type:'search', profiles: {id, phrases, threshold}[], chunks: string[]}` (at most 256 chunks) → `{status, matches?: {chunkIndex, profileId, termId, score}[]}` (one pass for all profiles, batched).
- `{type:'rank', chunks: string[], matches: [...], topK: number}` → `{snippets: {chunkIndex, profileId, score}[]}` (phase 3, Manifold Ranking, runs where the embeddings live).
- `{type:'clearCache'}` → deletes the downloaded model and the cached embeddings.

Popup → content script: `getStats`, `refine`. Content script → background: `badge`.

Validate all messages with a small schema guard (hand-written or Zod); fail closed on unknown shapes.

### 4.3 Highlighting pipeline (content script)

1. On load (and on `MutationObserver` / SPA route change): collect text nodes with a `TreeWalker` (skip `script`, `style`, `noscript`, `textarea`, already-highlighted nodes, and elements matching user exclusion selectors like `contenteditable`).
2. Segment into chunks: one chunk per sentence without overlap, so that a mark is exactly one sentence; very long sentences are split between words (at most 70 words).
3. Literal query pass first (section 4.10); semantic pass second, only for enabled terms. Run **all active profiles in one scan**: collect matches for every enabled profile, then resolve overlapping matches by profile priority. Queries are evaluated over the whole document, because sentence, paragraph and NOT operators can change hits far from a changed node: every rescan covers the document, tokens are cached per block, and only differing marks are updated.
4. Apply highlights with `<mark data-sh-id="..." data-sh-term="..." data-sh-profile="..." data-sh-kind="literal semantic keyword">` (`data-sh-kind` lists every layer of the mark; semantic hits add `data-sh-semantic-profile`) styled with the profile's color (CSS custom properties). Never use `innerHTML` on untrusted text; build nodes with `document.createTextNode`.
5. `document.title`, `INPUT`, and `TEXTAREA` values are excluded from highlighting but included in page-embedding scope where cheap.
6. Debounce re-scans (500 ms) and cap nodes scanned per mutation burst to keep Jank low; yield to the event loop every ~4 ms of work.

### 4.4 Semantic matching rules

- Embedding cost scales with page size: only embed a chunk if the page has ≥ 1 active semantic term AND the chunk passed a cheap pre-filter (e.g. length > 20 chars).
- Profile thresholds are on the scale of the transformer model: default **0.45**, range 0.3–0.9, presets strict 0.55 / balanced 0.45 / broad 0.35. The static embeddings map them to their own scale (`src/lib/thresholds.ts`: 0.35 / 0.25 / 0.18). Re-measure both when a model changes (`test/model-smoke.test.ts`).
- Show semantic highlights with a background color only (see 4.8), so users can tell them apart from term matches.
- Cache chunk embeddings of the transformer model in IndexedDB keyed by `hash(modelId + chunk)`. Cap cache at ~50 MB, LRU eviction. Static embeddings are cheaper to compute than to look up.
- Batch embedding requests (batch size 8–16) to amortize session overhead.

### 4.5 Manifold Ranking for the snippets sidebar

- Build a k-NN similarity graph over the page's chunk embeddings (k ≈ 5–10, cosine weights, symmetrized).
- Seed scores from chunk-to-profile match scores (literal hits and semantic similarities, normalized); other chunks start at 0.
- Iterate the ranking propagation `s ← α·W·s + (1−α)·y` (α ≈ 0.9, ~20–50 iterations or until convergence < 1e−4) so that chunks similar to well-matching chunks gain score even without direct term hits. This lets the document's overall focus influence the summary: snippets in passages related to the topic outrank isolated keyword hits.
- Return the top-K chunks per profile to the sidebar; each entry shows the chunk text, its profile color, and scrolls to and briefly flashes the corresponding `<mark>` on click.
- Re-rank debounced after each re-scan; ranking on 300 chunks must stay < 100 ms (dense ops or sparse matrix in plain JS, no worker required).

### 4.6 SERP query capture

- Content script only runs on known SERP hosts (match patterns per engine in `src/lib/serp.ts`); it reads query parameters, never result page content.
- If no profile with that query exists, the popup shows a one-tap suggestion: "Use '…' as highlighting profile". Creating it is always explicit.

### 4.7 Model management

| Purpose | Model | Where it comes from |
|---|---|---|
| First marks | `minishlab/potion-multilingual-128M` (static, MIT), cut to English and German tokens, 256 dimensions, 8 bit | built by `scripts/static-model.mjs`, part of the extension package |
| Refine | `Xenova/paraphrase-multilingual-MiniLM-L12-v2` (q8, about 135 MB) | downloaded when the user first clicks "Refine" |

- Every download is pinned to a revision and verified with SHA-256 before first use: at build time in the script, at runtime with the values in `src/models/config.ts`.
- Do not select tokens of the static model by their score when cutting it: frequent words were added with low scores.
- The extension stays fully functional without the downloaded model; download progress and errors are shown.
- ONNX Runtime: WASM backend only, runtime files from the package (WebGPU behind a `settings.experimentalWebgpu` flag, off by default; not implemented).
- The end-to-end tests use tiny generated models (`test/make_test_model.py`).
- Never log user page text or terms; errors report only message + stack.

### 4.8 Highlight styles

| Highlight kind | Allowed style |
|---|---|
| Term-based (`literal`) | colored underline in the profile color; no background |
| Semantic | background color in the profile color; no underline |
| Extracted keywords (4.9) | bold and/or all caps |

- No other styles for now (no text color, italics, dashed or dotted lines).
- Reset the browser's default `<mark>` styling (`background: transparent`, `color: inherit`) where the table does not set it.
- All caps is applied with CSS `text-transform`; never change the page text.

### 4.9 Keyword extraction

- Keywords are extracted from the page text with RAKE (Rapid Automatic Keyword Extraction), locally, as a pure, DOM-free function in `src/lib/rake.ts`.
- It is not part of a search profile. It is a global setting: `KeywordSettings {enabled, bold, caps}`, disabled by default.
- RAKE needs a stop word list per language (en, de initially).
- Keyword marks have the kind `keyword` in `data-sh-kind` and carry no profile attributes of their own.

### 4.10 Query syntax

The reference for syntax and tokenization is phase 1b in `docs/plan/PLAN.md` (from issue #17). Do not extend it without approval.

- Terms with wildcards (`#`, `?`, `!`), umlaut expansion (`ä` also finds `ae` and `a`, `ß` also `ss` and `s`; not the reverse) and regular expressions (`/…/`, `<<…>>`) for one whole token.
- Operators, case-insensitive: `,` `(nW)` `(nA)` `(nS)` `(nP)` `(NOTW)` `(NOTS)` `(NOTP)` `(D)` / `-`, lists `(nW)[…]`, round brackets.
- Text is split at everything but letters, digits and `@`. Chunks with special characters get an additional overlaid token at the same position (`C++`), which only regular expressions match.
- No term or operator may cause catastrophic backtracking or unbounded memory use; user-written regular expressions are limited in length, and imports point them out.

## 5. Browser Compatibility Rules

- Use `browser.*` namespaced APIs via `compat.ts`; use `webextension-polyfill` only if needed, never raw `chrome.*` in shared code.
- MV3 differences to handle explicitly: service worker lifetime (no long-running state; rehydrate from storage), `offscreen` document for inference, `host_permissions` opt-in on Firefox install.
- Firefox review requirements (AMO): no remote code execution. The ONNX runtime and the static model **are bundled with the extension package**. Documented exception: the weights of the transformer model (data, no code) are too large for the package and are fetched only after the user clicks "Refine", with the size stated next to the button. Check this against the AMO rules before publishing.
- Manifest: `content_scripts` run at `document_idle`; permissions limited to `storage`, `activeTab` (plus `scripting` for programmatic injection); the highlighting content script matches `<all_urls>` (approved 2026-12-30), used only to read and highlight page text locally; `sidePanel` (Chrome) / `sidebar_action` (Firefox) for the snippets sidebar; `host_permissions` for SERP hosts limited to query-parameter reading, declared as optional where possible; `offscreen` for the Chrome build only, via separate manifest logic in the build; the content security policy of extension pages allows `'wasm-unsafe-eval'` for the ONNX runtime.

## 6. Coding Standards

- Strict TypeScript, no `any` without a comment justifying it; `noUncheckedIndexedAccess` on.
- Pure functions for `matcher.ts`, `query/`, `similarity.ts`, chunking, and scoring — keep them DOM-free so they are unit-testable.
- Regular expressions built from term text must use the `u` flag and escape the input (`escapeRegExp` in `src/lib/query/pattern.ts`). Terms with wildcards are matched without backtracking.
- All storage reads/writes go through `storage.ts` with versioned schema and a migration function per version.
- No default exports in `lib/`; named exports only.
- Accessibility: text must keep ≥ 4.5:1 contrast against semantic background colors; a high-visibility mode must stay within the styles in 4.8.
- i18n: all user-facing strings via `_locales/` messages (en, de initially).

## 7. Performance Budgets

- First highlight on a ~50 KB text page: < 300 ms literal-only.
- Model load (cached): < 1.5 s to first embedding batch.
- Semantic pass on 50 KB page with static embeddings: < 2 s on a mid-range laptop.
- Refining a 50 KB page (q8 MiniLM, WASM): target < 2 s with 4 threads, not met yet (one thread, about 10 s in CI); results must appear batch by batch.
- Idle CPU after scan completes: ~0%. Cancel/abort in-flight embedding when the tab is hidden (`visibilitychange`).

## 8. Testing

- Unit tests for the query syntax (every operator and wildcard), chunking, regex escaping, cosine similarity, Manifold Ranking (convergence, ranking quality on a synthetic corpus, performance budget), profile priority conflict resolution, SERP query extraction per engine, storage migrations (Vitest).
- E2E: fixture pages with known terms and near-synonyms; assert literal and semantic highlights both appear, that multiple profiles highlight simultaneously in their distinct colors, and that nothing appears when semantic is disabled. Sidebar test: correct snippets, scroll-to-highlight on click.
- Cross-browser: run the suite on Chromium and Firefox via Playwright before any release commit.
- Add a smoke test that the extension package loads in Firefox with `web-ext run` without remote-code warnings.

## 9. Git & Workflow

- Branches: `main` (stable), `feat/*`, `fix/*`.
- Conventional Commits; squash-merge.
- CI: lint, typecheck, unit tests, build both targets, E2E on PRs targeting `main`.
- Version bumps update `manifest.json`, `package.json`, and `CHANGELOG.md` together.

## 10. Tasks the Agent Should Do Autonomously

- Fix bugs, add tests alongside fixes, refactor within the stated architecture.
- Improve performance if budgets are exceeded, with before/after measurements in the PR description.
- Keep `compat.ts` current when adding APIs; never branch on `navigator.userAgent` — branch on API availability.

## 11. Tasks Requiring Human Approval

- Adding new permissions, host permission patterns, or SERP engine hosts.
- Changing the model, quantization, or adding a remote fetch of model weights.
- Any change to data collection or network egress (currently: none besides the model download from huggingface.co on "Refine").
- Publishing to AMO / Chrome Web Store.
- Modifying AGENTS.md

## 12. Plan

Adhere to the planning document under `docs/plan/PLAN.md`; work only on the next open task.

