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
- [ ] Content-Script auf `<all_urls>` (freigegeben am 30.12.2026, AGENTS.md 11)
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

## 1.5 Marker in der Scrollleiste (#4)
**Ziel:** Positionen aller Treffer neben der Scrollleiste sichtbar machen.
- [ ] Marker-Leiste am rechten Seitenrand in Profilfarbe, proportional zur Position im Dokument
- [ ] Klick auf einen Marker scrollt zum Treffer; Aktualisierung nach Rescan und Größenänderung

**Akzeptanzkriterien:**
- [ ] E2E: ein Marker pro Trefferposition, Klick scrollt zum Treffer
- [ ] Die Leiste verdeckt weder Scrollleiste noch Seiteninhalt störend und wird nicht selbst gescannt

## 1.6 Trefferübersicht (#5)
**Ziel:** Pro Profil zeigen, ob und wie oft die Seite Treffer enthält.
- [ ] Trefferzahl pro Profil im Popup
- [ ] Hinweis bei Treffer bzw. keinem Treffer, pro Profil einstellbar (`alert: 'off'|'hit'|'noHit'`, als Ergänzung der Profil-Entität mit Migration)
- [ ] Hinweis als Badge am Extension-Icon (Annahme, keine System-Benachrichtigung)

**Akzeptanzkriterien:**
- [ ] Unit-Tests: Zählung bei überlappenden Profilen
- [ ] E2E: Trefferzahl und Hinweis stimmen auf Fixture-Seite

**Später:** Gesamtrelevanz pro Profil, siehe 3.2.

## 1.7 Suchprofile laden und speichern (#6)
**Ziel:** Highlighting-Profile (HP) als Liste exportieren und importieren.
- [ ] JSON-Export und -Import mit Schemaversion und Validierung
- [ ] XML-Export und -Import: **blockiert, bis das XML-Schema vorliegt**

**Akzeptanzkriterien:**
- [ ] Unit-Tests: Export und Import ergeben dieselben Profile
- [ ] Ungültige Dateien werden mit Meldung abgelehnt, vorhandene Profile bleiben unverändert

## 1.8 Firefox-Paket (XPI) in der CI
**Ziel:** Ab Phase 1 baut die CI bei jedem Merge nach `main` eine XPI für Firefox und veröffentlicht sie.
- [ ] Firefox-Build-Ziel mit eigenem Manifest (`background.scripts` statt `service_worker`, `browser_specific_settings.gecko` mit ID und `strict_min_version: "128.0"`)
- [ ] Prüfen mit `web-ext lint` (nur in der CI, keine Projektabhängigkeit wegen offener Schwachstellen), Paketieren mit `zip` zu `semphasize-<version>.xpi`
- [ ] CI-Job nur für Push auf `main`: XPI als Asset eines GitHub-Pre-Release mit eindeutigem Tag (Version plus Laufnummer); Schreibrecht `contents: write` nur für diesen Job
- [ ] README: Installation der unsignierten XPI

**Akzeptanzkriterien:**
- [ ] Nach einem Merge liegt die XPI beim Release zum Download
- [ ] Die XPI lässt sich in Firefox laden (`about:debugging`), das Markieren funktioniert
- [ ] Der Chrome-Build bleibt unverändert

**Hinweise:**
- GitHub Packages nimmt keine beliebigen Dateien wie XPI auf, deshalb Release-Asset.
- Die XPI ist zunächst unsigniert. Normales Firefox installiert sie nicht dauerhaft; die Signierung über AMO braucht eine Freigabe (AGENTS.md 11).

## 1.9 Notizen
- Out of Scope für Phase 1: Semantic-Modell, Sidebar, SERP-Capture, Firefox-Inference.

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
- [ ] Gesamtrelevanz pro Profil aus den Ranking-Scores anzeigen (#5)

**Akzeptanzkriterien:**
- [ ] E2E: richtige Top-Snippets, Scroll-to-Highlight funktioniert

## 3.3 SERP-Query-Capture
- [ ] `src/lib/serp.ts`: Engine-Tabelle (Google, Bing, DuckDuckGo, …) mit Query-Param-Matchern, optionale `host_permissions`
- [ ] Popup-Vorschlag „… als Profil übernehmen", nur explizit, Dedupe gegen bestehende Profile

**Akzeptanzkriterien:**
- [ ] Unit-Tests pro Engine; E2E auf SERP-Fixture
- [ ] Es wird nie Seiteninhalt der SERP gelesen, nur URL-Parameter

## 3.4 Firefox-Port
Baut auf dem Firefox-Build aus 1.8 auf.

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

---

# Phase 4 – Erweiterte Suche

Milestone: `phase-4-search`. Setzt Phase 3 voraus (Ranking, Sidebar).

## 4.1 Manueller Textmarker (#14)
**Ziel:** Textstellen von Hand einem Suchprofil zuordnen und dauerhaft markieren.
- [ ] Textmarker-Schalter pro Profil; ausgewählter Text wird im Stil des Profils markiert (AGENTS.md 4.8)
- [ ] „Auswahl zum Profil hinzufügen" im Kontextmenü (sonst Button) und per Tastenkürzel. Annahme: die Auswahl wird als Textstelle markiert, nicht als neuer Suchbegriff gespeichert
- [ ] Lokal pro URL speichern; Textstelle über Zitat plus Kontext davor und danach wiederfinden
- [ ] Manuelle Markierungen haben im Ranking und in Zusammenfassungen immer Vorrang vor automatischen
- [ ] Markierungen wieder löschen

**Akzeptanzkriterien:**
- [ ] E2E: Markierung erscheint nach Neuladen wieder, auch bei leicht geändertem Seitenaufbau
- [ ] Nicht wiedergefundene Markierungen bleiben gespeichert
- [ ] Neue Berechtigung `contextMenus` ist freigegeben (AGENTS.md 11)

## 4.2 Reranking nach Dokumentstruktur (#8)
**Ziel:** Treffer nach ihrer Position im Dokument gewichten.
- [ ] Markup-Hinweise auswerten (Überschriften, Hauptinhalt, Navigation); Ansatz von https://github.com/dstein64/highlight prüfen, inklusive Lizenz
- [ ] Abschnitte erkennen („Introduction", „Background", „Method", „Results", …) und gewichten (en, de)
- [ ] Gewichte in `src/lib/ranking.ts` mit Manifold Ranking kombinieren

**Akzeptanzkriterien:**
- [ ] Unit-Tests auf synthetischen Dokumenten; Seiten ohne erkennbare Struktur ranken wie bisher

## 4.3 Wordcloud (#13)
**Ziel:** Extrahierte Keywords als Wortwolke darstellen.
- [ ] Wortgröße aus dem RAKE-Score
- [ ] Textfarbe aus der semantischen Nähe des Kontexts zu den Profilen (Threshold wird hier nicht angewendet; Annahme: Farbe des ähnlichsten Profils)
- [ ] Unterstreichung in Profilfarbe, wenn das Keyword im Text als Term-Treffer vorkommt
- [ ] Kein Fettdruck, keine Großschreibung
- [ ] Hover zeigt den Kontext mit der höchsten Relevanz, Klick springt dorthin
- [ ] Anzeige in der Sidebar (Annahme)

**Akzeptanzkriterien:**
- [ ] E2E: Größe, Farbe, Unterstreichung, Hover und Sprung funktionieren
- [ ] Die Textfarbe bleibt lesbar (Kontrast ≥ 4.5:1). Die Regeln in AGENTS.md 4.8 gelten für die Seite, nicht für die Wordcloud

## 4.4 Multi-Tab-Suche (#3)
**Ziel:** Suche in allen offenen Tabs gleichzeitig ausführen.
- [ ] Schaltfläche „in allen Tabs suchen"
- [ ] Ergebnisse aller Tabs in der Sidebar anzeigen, Klick wechselt zu Tab und Treffer
- [ ] Nicht zugängliche Tabs (z. B. Browser-Seiten) als übersprungen ausweisen

**Akzeptanzkriterien:**
- [ ] E2E: Treffer aus mehreren Tabs erscheinen korrekt zugeordnet
- [ ] Zusätzliche Berechtigungen sind freigegeben (AGENTS.md 11) und werden optional angefragt
- [ ] Nur eine Modellinstanz

---

# Phase 5 – Recherche-Protokoll

Milestone: `phase-5-research-log`. Speichert erstmals Verlaufsdaten: nur lokal, nur nach ausdrücklicher Aktivierung, jederzeit löschbar. Vor Beginn ist die Freigabe nach AGENTS.md 11 nötig.

**Suchzusammenfassung** (gemeinsame Entität): `{title, url, keywords, timestamp, topHits, markers}`. Manuelle Markierungen (4.1) gehören zu `topHits` und stehen dort zuerst.

## 5.1 Relevanzmarker (#10)
**Ziel:** Seiten mit den Markern R0–R9 kennzeichnen.
- [ ] R0–R9 sind freie Kategorien ohne Rangfolge; mehrere pro Seite möglich
- [ ] Setzen und Entfernen beim Besuch einer Seite
- [ ] Beim Setzen wird eine Suchzusammenfassung in der Relevanz-Historie gespeichert, auch bei ausgeschaltetem Flight Recorder

**Akzeptanzkriterien:**
- [ ] Unit-Tests: Speichern, Ändern, Entfernen, Migration
- [ ] E2E: markierte Seite erscheint in der Historie

## 5.2 Flight Recorder (#9)
**Ziel:** Für jede besuchte Seite eine Suchzusammenfassung aufzeichnen.
- [ ] Ein- und ausschaltbar (Default: aus), Status jederzeit sichtbar
- [ ] Bei aktivem Recorder pro Seitenbesuch eine Zusammenfassung speichern
- [ ] Historie ansehen und löschen; Speichergrenze festlegen

**Akzeptanzkriterien:**
- [ ] Ausgeschaltet wird nichts aufgezeichnet (außer durch Relevanzmarker)
- [ ] Private Fenster werden nie aufgezeichnet

## 5.3 Suchprotokoll (#11)
**Ziel:** Suchanfragen und aktive Profile während einer Sitzung protokollieren und exportieren.
- [ ] Ein- und ausschaltbar (Default: aus). Annahme: eigener Schalter, unabhängig vom Flight Recorder
- [ ] Suchmaschinen-Anfragen über die URL-Parameter aus 3.3 und die aktiven Profile festhalten
- [ ] Export zusammen mit den Suchzusammenfassungen der Seiten, deren Marker man für den Export auswählt
- [ ] Exportformat JSON (Annahme)

**Akzeptanzkriterien:**
- [ ] Export enthält nur die ausgewählten Kategorien
- [ ] Außer der exportierten Datei verlassen keine Daten den Browser

---

# Phase 6 – Optionale Ausbaustufe

Milestone: `phase-6-optional`.

## 6.1 OCR im Browser (#7)
**Ziel:** Text in Bildern lokal erkennen und durchsuchbar machen.
- [ ] Vor Beginn: Engine, Modellgröße, Sprachen und Darstellung der Treffer auf Bildern klären

**Akzeptanzkriterien:**
- [ ] Erkennung läuft ausschließlich lokal; Modell ist nach AGENTS.md 11 freigegeben
