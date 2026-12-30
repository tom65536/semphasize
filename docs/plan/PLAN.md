# Semphasizer – Phasenplan & Issue-Vorlagen

Planung für GitHub Copilot (Issues + Milestones). Empfohlenes Vorgehen: Jede Phase wird ein GitHub-Milestone, jede Aufgabe ein Issue mit der unten angegebenen Struktur. Reihenfolge innerhalb einer Phase = Reihenfolge der Issues.

## Issue-Vorlage (für alle Aufgaben)

```md
## Ziel
<ein Satz>

## Kontext
- Phasenplan: docs/plan/<phase>.md
- Architekturregeln: AGENTS.md (Abschnitte 4, 6)

## Aufgaben
- [ ] ...

## Akzeptanzkriterien
- [ ] ...

## Out of Scope
- ...
```

---

# Phase 1 – MVP (Chrome MV3, literal highlighting, Profile, Popup)

Milestone: `phase-1-mvp`. Ziel: installierbare Extension, die mehrere farbige Profile gleichzeitig auf jeder Seite markiert. Kein Semantic, keine Sidebar.

## 1.1 Projektgerüst & Build
**Ziel:** Repo-Setup mit Vite + crxjs, Manifest V3, TypeScript strict, CI.
- [ ] Vite + `@crxjs/vite-plugin`, Manifest V3 (permissions: `storage`, `activeTab`), `document_idle`
- [ ] Vitest, ESLint, Prettier, GitHub Actions (lint, typecheck, test, build)
- [ ] `src/lib/compat.ts` mit `browser.*`-Normalisierung

**Akzeptanzkriterien:**
- [ ] `npm run build` erzeugt eine loadbare, unkomprimierte Extension
- [ ] CI grün auf leerem Smoke-Test

## 1.2 Profile-Entität & Storage
**Ziel:** `Profile {id, color, terms, mode, stemming, caseSensitive, threshold, enabled, priority}` versioniert speichern (ohne Namen).
- [ ] `src/lib/profiles.ts` (Typen, Validierung, Prioritäts-Sortierung)
- [ ] `src/lib/storage.ts` mit Schemaversion + Migrationsfunktion v1
- [ ] Seed-Profil bei Erstinstallation

**Akzeptanzkriterien:**
- [ ] Unit-Tests: Validierung, Migration, Prioritätsreihenfolge
- [ ] Beschädigte Daten führen zu Fallback auf Defaults, kein Crash

## 1.3 Highlighter-Pipeline
**Ziel:** TreeWalker-Scan, Chunking, Multiple-Profile-Matching in einem Durchlauf.
- [ ] `src/lib/highlighter.ts`: Textknoten sammeln (Skip-Liste: `script`, `style`, `textarea`, `contenteditable`, bereits markierte)
- [ ] `src/lib/matcher.ts`: Wortgrenzen-Regex mit `u`-Flag, escapeter Term-Eingabe, Optionen „Stemming" und „Groß-/Kleinschreibung" pro Profil
- [ ] Overlap-Resolution nach Profil-Priorität; `<mark data-sh-...>` mit `document.createTextNode`, farbige Unterstreichung (ohne Hintergrund) via CSS-Variable pro Profil
- [ ] Debounced MutationObserver (500 ms), Work-Yielding alle ~4 ms

**Akzeptanzkriterien:**
- [ ] Unit-Tests: Regex-Escaping, Overlap-Resolution, Stemming, Groß-/Kleinschreibung
- [ ] E2E: Fixture-Seite, 2 Profile gleichzeitig, beide Farben sichtbar
- [ ] Literal-Budget: < 300 ms auf 50-KB-Seite (gemessen im Test)

## 1.4 Popup-UI
**Ziel:** Profile verwalten ohne Optionsseite.
- [ ] Liste der Profile: an/aus, Farbe (Farbwähler + Presets), Terme bearbeiten, Stemming und Groß-/Kleinschreibung, Priorität hoch/runter
- [ ] Profil anlegen/löschen;live-Speicherung

**Akzeptanzkriterien:**
- [ ] Alle Popup-Strings via `_locales/` (en, de)
- [ ] E2E: Profil anlegen → Highlight erscheint auf Test-Tab

## 1.5 Notizen
- Out of Scope für Phase 1: Semantic-Modell, Sidebar, SERP-Capture, Firefox-Build.

---

# Phase 2 – Semantic (Modell, Embeddings, Threshold-UI)

Milestone: `phase-2-semantic`. Ziel: semantische Markierung lokal per Transformers.js; alle Regeln aus AGENTS.md 4.1–4.5.

## 2.1 Embedder-Infrastruktur (Chrome)
- [ ] Offscreen Document (`chrome.offscreen`) mit Modell-Lade-Logik, Singleton + Referenzzählung
- [ ] Message-Protocol v1 (`ensureModel`, `embed`, `search`, `clearCache`) mit Schema-Guard
- [ ] Modell-Config in `src/models/config.ts`, SHA-256-Integritätsprüfung, Download-Progress-Event

**Akzeptanzkriterien:**
- [ ] Erstnutzer-Flow: Popup zeigt „Modell wird heruntergeladen (~25 MB)"; Extension bleibt literal-funktional bis ready
- [ ] Message-Tests: unbekannte Shapes werden verworfen

## 2.2 Chunk-Embeddings & Cache
- [ ] Satz-Chunking (max ~256 Token, ein Satz Overlap) in `src/lib/embedder.ts`
- [ ] Pre-Filter (Länge > 20 Zeichen), Batching 8–16
- [ ] IndexedDB-Cache (`idb`), Key `hash(modelId + chunk)`, 50 MB LRU
- [ ] Abort bei `visibilitychange` hidden

**Akzeptanzkriterien:**
- [ ] Cache-Hit-Typ-Tests, LRU-Eviction-Test
- [ ] Budget: gecachter Modellstart < 1.5 s bis erster Embedding-Batch; 50-KB-Seite < 2 s (q8 MiniLM, WASM)

## 2.3 Semantisches Matching & UI
- [ ] `search`-Aufruf über alle Profile mit `mode: 'semantic'`, Cosine-Threshold pro Profil (Default 0.55, Presets strict/balanced/broad)
- [ ] Semantische Treffer nur mit Hintergrundfarbe in Profilfarbe (AGENTS.md 4.8)
- [ ] Optionsseite: Modell-Status, Threshold, `experimentalWebgpu`-Flag (off)

**Akzeptanzkriterien:**
- [ ] E2E: Fixture mit Synonymen, semantische Treffer erscheinen, bei deaktiviertem Modus nichts
- [ ] Kontrast ≥ 4.5:1 zwischen Text und semantischer Hintergrundfarbe

## 2.4 Keyword-Extraktion (RAKE)
- [ ] `src/lib/rake.ts`: RAKE als pure Funktion, Stoppwortlisten en/de
- [ ] Globale Einstellung `KeywordSettings {enabled, bold, caps}` (Default: aus), unabhängig von Profilen
- [ ] Markierung nur mit Fettschrift und/oder Großbuchstaben (AGENTS.md 4.9)

**Akzeptanzkriterien:**
- [ ] Unit-Tests: Kandidatenbildung und Scoring für en und de
- [ ] E2E: bei deaktivierter Einstellung keine Keyword-Markierung

---

# Phase 3 – Ranking, Sidebar, SERP, Firefox, Release

Milestone: `phase-3-release`.

## 3.1 Manifold Ranking
- [ ] `src/lib/ranking.ts`: k-NN-Graph (k 5–10, symmetrisiert), Propagation `s ← α·W·s + (1−α)·y`, α ≈ 0.9, Konvergenz < 1e−4 oder max 50 Iterationen
- [ ] Seeds aus Match-Scores (literal + semantic, normalisiert); Top-K pro Profil

**Akzeptanzkriterien:**
- [ ] Tests: Konvergenz, synthetisches Korpus (kontextverwandte Chunks schlagen isolierte Keyword-Treffer), < 100 ms für 300 Chunks

## 3.2 Sidebar
- [ ] Chrome `sidePanel` / Firefox `sidebar_action` hinter `compat.ts`
- [ ] Snippet-Liste pro Profil (Profilfarbe, Chunk-Text), Klick scrollt zu `<mark>` + kurzer Flash
- [ ] Debounced Re-Rank nach Rescan

**Akzeptanzkriterien:**
- [ ] E2E: richtige Top-Snippets, Scroll-to-Highlight funktioniert

## 3.3 SERP-Query-Capture
- [ ] `src/lib/serp.ts`: Engine-Tabelle (Google, Bing, DuckDuckGo, …) mit Query-Param-Matchern, optionale `host_permissions`
- [ ] Popup-Vorschlag „… als Profil übernehmen", nur explizit, Dedupe gegen bestehende Profile

**Akzeptanzkriterien:**
- [ ] Unit-Tests pro Engine; E2E auf SERP-Fixture
- [ ] Es wird nie Seiteninhalt der SERP gelesen, nur URL-Parameter

## 3.4 Firefox-Port
- [ ] Inference in Shared Worker statt Offscreen (via `compat.ts`)
- [ ] Modell-Weights **im Paket bündeln** (AMO: keine Remote-Code-Ausführung), `web-ext run` Smoke-Test
- [ ] Manifest-Logik getrennt je Ziel im Build

**Akzeptanzkriterien:**
- [ ] Playwright-Suite auf Chromium + Firefox grün
- [ ] AMO-Checkliste: keine Remote-Scripts, minimale Permissions dokumentiert

## 3.5 Release-Assets
- [ ] Store-Listing-Texte (en, de), Screenshots, Icons, Datenschutz-Erklärung („keine Datenübertragung")
- [ ] `CHANGELOG.md`, Versionen synchron in Manifest + `package.json`
- [ ] LICENSE-Datei (GPLv3 lt. aktueller Entscheidung) + Lizenz-Hinweis auf Optionsseite; Model-Lizenz in Release Notes

