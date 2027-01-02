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

# Phase 1b – Query-Syntax (#17)

Milestone: `phase-1b-query`. Ziel: Suchprofile verstehen eine an DEPATISnet angelehnte Abfragesyntax. Setzt Phase 1 voraus und kommt vor Phase 2.

## Syntax

**Worttrenner:** Unicode-Leerzeichen und Zeilentrenner, Satzzeichen, Bindestrich, sonstige Nicht-Wortzeichen und die Operatoren. `@` trennt nicht.

**Zeichen im Suchbegriff:**

| Eingabe | Bedeutung |
|---|---|
| `#` | null oder ein Zeichen |
| `?` | null oder mehr Zeichen |
| `!` | genau ein Zeichen |
| `ä`, `ö`, `ü` | findet auch `ae`/`a`, `oe`/`o`, `ue`/`u` |
| `ß` | findet auch `ss` und `s` |
| `/…/`, `<<…>>` | regulärer Ausdruck für ein einzelnes Wort |

Die Erweiterung gilt nur in diese Richtung: `ue` in der Abfrage findet nicht `ü`.

**Operatoren** (Groß- und Kleinschreibung sind gleich, z. B. `(4W)` = `(4w)`):

| Operator | Bedeutung | Bindung |
|---|---|---|
| `a , b` | `a` oder `b` | 0 |
| `a (nW) b` | `a` vor `b`, höchstens `n` Wörter dazwischen | 1 |
| `a (nA) b` | wie `nW`, Reihenfolge beliebig | 1 |
| `a (W) b`, `a (A) b`, `a b` | `(0W)`, `(0A)`, `(0W)` | 1 |
| `a (nS) b`, `(S)` | höchstens `n` Sätze Abstand, `(S)` = derselbe Satz | 1 |
| `a (nP) b`, `(P)` | höchstens `n` Absätze Abstand, `(P)` = derselbe Absatz | 1 |
| `a (NOTW) b` | `a`, wenn nicht direkt `b` folgt | 1 |
| `a (NOTS) b`, `a (NOTP) b` | `a`, wenn `b` nicht im selben Satz bzw. Absatz steht | 1 |
| `(nW)[a b …]` (auch `A`, `S`, `P`) | alle Begriffe in **einem** gemeinsamen Fenster, z. B. `(3A)`: höchstens 3 andere Wörter im ganzen Fund | 1 |
| `a (D) b`, `a-b` | `ab , a (W) b` | 2 |
| `(D)[a b …]` | `(D)` zwischen allen Begriffen | 2 |

Runde Klammern ändern die Rangfolge. `(D)` wird über Alternativen aufgelöst: `(a,b)-c` = `a-c , b-c`.

## Überlagerte Token

Der Seitentext wird an den Worttrennern in Grundtoken zerlegt. Enthält ein Stück zwischen zwei Leerzeichen Sonderzeichen, entsteht an derselben Position zusätzlich ein überlagertes Token:

| Text | Grundtoken | Überlagertes Token |
|---|---|---|
| `C++` | C | C++ |
| `(C#),` | C | C# |
| `.NET.` | NET | .NET |
| `client-server` | client, server | client-server (über beide Positionen) |

- Klammern und Anführungszeichen außen sowie Satzzeichen am Ende werden entfernt, ein führender Punkt bleibt.
- Normale Begriffe treffen nur Grundtoken, reguläre Ausdrücke treffen beide und müssen auf das ganze Token passen (`/c\+\+/`).
- Überlagerte Token zählen bei Abständen nicht als zusätzliche Wörter.

## 1b.1 Parser und Suchbegriffe
- [ ] `src/lib/query/parser.ts`: eigener Parser, Syntaxbaum, Fehler mit Position
- [ ] `src/lib/query/tokenizer.ts`: Grundtoken und überlagerte Token mit Wort-, Satz- (`Intl.Segmenter`) und Absatznummer
- [ ] Wildcards, Umlaute und reguläre Ausdrücke als Muster für ein Token, mit Zwischenspeicher pro Token
- [ ] Stemming nur für Begriffe ohne Wildcards und Regex; „Groß-/Kleinschreibung" gilt für alle Begriffe

**Akzeptanzkriterien:**
- [ ] Unit-Tests für jede Zeile der Tabellen oben

## 1b.2 Wortabstände
- [ ] `,`, `W`, `A`, `D`, `NOTW`, Listen und Klammern auswerten
- [ ] Nur die gefundenen Begriffe markieren, nicht die Wörter dazwischen; bei `NOT…` nur `a`

**Akzeptanzkriterien:**
- [ ] Unit-Tests je Operator, auch geschachtelt; Literal-Budget aus 1.3 wird eingehalten

## 1b.3 Sätze und Absätze
- [ ] `S`, `P`, `NOTS`, `NOTP` auswerten
- [ ] Umbau des Rescans: Token pro Block zwischenspeichern, Abfrage über das ganze Dokument auswerten, nur geänderte Markierungen anpassen

**Akzeptanzkriterien:**
- [ ] E2E: nachgeladener Text erzeugt und entfernt Treffer an anderer Stelle korrekt

## 1b.4 Popup und Migration
- [ ] Jede Zeile eines Profils ist eine Abfrage, Zeilen sind Alternativen
- [ ] Migration vorhandener Begriffe in gleichbedeutende Abfragen
- [ ] Syntaxfehler anzeigen; Hinweis mit passender Regex, wenn z. B. `c++` ohne Regex eingegeben wird
- [ ] Länge regulärer Ausdrücke begrenzen; beim Import auf enthaltene Regex hinweisen

**Akzeptanzkriterien:**
- [ ] E2E: Fehleranzeige und Migration

---

# Phase 2 – Semantic (Modell, Embeddings, Threshold-UI)

Milestone: `phase-2-semantic`. Ziel: semantische Markierung lokal; Regeln aus AGENTS.md 4.1–4.5.

Entscheidungen:

- Modell `Xenova/paraphrase-multilingual-MiniLM-L12-v2` (q8, en und de, ca. 135 MB), an eine Revision gebunden, mit SHA-256-Prüfung. Download erst beim Nachschärfen (2.5).
- `onnxruntime-web` und `@huggingface/tokenizers` direkt statt Transformers.js (weniger Abhängigkeiten).
- Ein Chunk je Satz (höchstens 70 Wörter), ohne Überlappung: so ist die Markierung genau ein Satz.
- Schwellen an diesem Modell gemessen: streng 0,55, ausgewogen 0,45 (Default), weit 0,35. Die CI prüft mit dem echten Modell, dass verwandte Satzpaare klar über unverwandten liegen.

## 2.1 Embedder-Infrastruktur
- [x] Chrome: Offscreen Document; Firefox: Background-Seite; eine Modellinstanz
- [x] Message-Protocol v1 (`ensureModel`, `modelStatus`, `search`, `clearCache`) mit Schema-Guard (`embed` entfällt: Vektoren bleiben in der Engine)
- [x] Modell-Config in `src/models/config.ts`, SHA-256-Integritätsprüfung, Download-Fortschritt
- [ ] Modell bei Nichtbenutzung entladen (Referenzzählung)

## 2.2 Chunk-Embeddings & Cache
- [x] Satz-Chunking in `src/lib/embedder.ts`
- [x] Pre-Filter (Länge > 20 Zeichen), Batching 8
- [x] IndexedDB-Cache (`idb`), Key `hash(modelId + chunk)`, 50 MB LRU
- [x] Keine weiteren Anfragen bei verborgenem Tab
- [ ] Budget: 50-KB-Seite < 2 s (gemessen in der CI: ca. 10 s mit einem Thread; erste Treffer erscheinen nach dem ersten Paket). Nächste Schritte: mehrere WASM-Threads (Cross-Origin-Isolation), WebGPU

## 2.3 Semantisches Matching & UI
- [x] Suche über alle Profile mit `mode: 'semantic'`, Schwelle pro Profil (Presets streng/ausgewogen/weit)
- [x] Semantische Treffer nur mit Hintergrundfarbe in Profilfarbe, Kontrast ≥ 4.5:1
- [x] Farbintensität in vier Stufen nach Score: von der Schwelle bis zum vollen Wert des Modells (statisch 0,6, MiniLM 0,7)
- [x] Popup: Modus, Schwelle, Modell-Status; Einstellungsseite: Modell-Status, Modell und Cache löschen
- [ ] `experimentalWebgpu`-Flag (braucht ein zweites WASM-Paket)

## 2.4 Keyword-Extraktion (RAKE)
- [x] `src/lib/rake.ts`: RAKE als pure Funktion, Stoppwortlisten en/de
- [x] Globale Einstellung `KeywordSettings {enabled, bold, caps}` (Default: aus)
- [x] Markierung nur mit Fettschrift und/oder Großbuchstaben (AGENTS.md 4.9)

---

## 2.5 Statische Embeddings und Nachschärfen

Geschwindigkeit ist wichtiger als Qualität, deshalb markiert zuerst ein statisches Modell.

- [x] `potion-multilingual-128M`, beim Bauen auf en/de-Tokens, 256 Dimensionen und 8 Bit verkleinert, Teil des Pakets (kein Download)
- [x] Button „Nachschärfen" im Popup: MiniLM (siehe oben) überarbeitet die Treffer der Seite, Download erst beim ersten Klick
- [ ] Ladezeiten und Inferenzzeiten im Browser messen und anzeigen

Bekannte Grenze: Die statischen Embeddings sind deutlich ungenauer als MiniLM, vor allem im Deutschen.

---

# Phase 2b – Radierer (#22)

Milestone: `phase-2b-eraser`. Setzt Phase 2 voraus.

**Ziel:** Ein Profil mit dem „Radierer" als Farbe nimmt Treffer anderer Profile weg.

## 2b.1 Radierer-Profil
- [x] „Radierer" als zusätzliche Wahl bei der Profilfarbe; Schema-Migration, Export und Import
- [x] Funktioniert mit Suchbegriffen und nach Bedeutung
- [x] Überlappt ein Treffer eines anderen Profils einen Radierer-Treffer (auch nur teilweise), entfällt genau dieser Treffer, unabhängig von der Priorität
- [x] Entfallene Treffer werden nicht markiert, nicht gezählt (auch nicht für Badge-Hinweise und Scroll-Marker) und tragen zu keinem Ranking bei
- [x] Der Radierer selbst markiert nichts. Annahmen: seine Trefferzahl steht im Popup; Schlüsselwörter bleiben unberührt; manuelle Markierungen (4.1) haben Vorrang vor dem Radierer

**Akzeptanzkriterien:**
- [x] Unit-Tests: teilweise und vollständige Überlappung, Zählung und Hinweise ohne die entfallenen Treffer
- [x] E2E: Radierer an und aus entfernt und zeigt die Markierung samt Trefferzahl

---

# Phase 3 – Ranking, Sidebar, SERP, Firefox, Release

Milestone: `phase-3-release`.

## 3.1 Ranking (BM25, RRF, MMR)
**Ziel:** Je Profil die relevantesten und untereinander verschiedenen Sätze der Seite bestimmen, ohne merkliche Verzögerung.

Manifold Ranking ist verworfen: Der Aufbau des k-NN-Graphen wächst quadratisch mit der Zahl der Sätze, und dichte, wiederholte Textteile verdrängen einzelne passende Stellen.

- [x] `src/lib/ranking.ts` als pure, DOM-freie Funktion
- [x] BM25 mit den Sätzen der Seite als Korpus (k1 = 1,2, b = 0,75). Wörtliche Profile: jede Abfragezeile zählt als ein Begriff. Semantische Profile: die Wörter ihrer Phrasen als einfache Begriffe
- [x] Semantische Profile zusätzlich: Rangliste nach Kosinus-Score der Treffer (`score`, nicht `strength`)
- [x] Rangliste nach Dokumentstruktur: Überschriften und Hauptinhalt vor übrigem Text, Navigation, Seitenleiste und Fußzeile zuletzt
- [x] Reciprocal Rank Fusion der Ranglisten: `Σ 1 / (60 + Rang)`. Kandidaten sind nur Sätze mit Treffer; die Struktur ordnet sie, fügt aber keine hinzu
- [x] MMR über die besten 50 Kandidaten (λ ≈ 0,7, Relevanz = RRF-Wert geteilt durch den höchsten, Ähnlichkeit = Kosinus der statischen Embeddings); ergibt die Top-K pro Profil

**Akzeptanzkriterien:**
- [x] Unit-Tests: seltener Begriff schlägt häufigen; zwei verschiedene Abfragezeilen schlagen die Wiederholung einer; von fast gleichen Sätzen steht nur einer oben, solange es andere Kandidaten gibt; Navigation steht hinter Hauptinhalt
- [x] Ranking ohne Berechnung der Embeddings < 100 ms für 3000 Sätze

## 3.2 Sidebar
- [x] Chrome `sidePanel` / Firefox `sidebar_action` hinter `compat.ts`
- [x] Snippet-Liste pro Profil (Profilfarbe, Chunk-Text), Klick scrollt zu `<mark>` + kurzer Flash
- [x] Debounced Re-Rank nach Rescan
- [x] Gesamtrelevanz pro Profil anzeigen (#5), als über Seiten vergleichbarer Wert. Annahme: semantisch der Mittelwert der fünf besten Kosinus-Scores, wörtlich der Anteil der Abfragezeilen mit Treffer

**Akzeptanzkriterien:**
- [x] E2E: richtige Top-Snippets, Scroll-to-Highlight funktioniert

## 3.3 SERP-Query-Capture
- [x] `src/lib/serp.ts`: Engine-Tabelle (Google, Google Scholar, Bing, DuckDuckGo, Brave, Ecosia, IEEE Xplore, ACM, ACS, Semantic Scholar, PubMed, CORE, BASE) mit Query-Param-Matchern. Keine `host_permissions` nötig: das Content-Script liest die Adresse der Ergebnisseite
- [x] Popup-Vorschlag „… als Profil übernehmen", nur explizit, Dedupe gegen bestehende Profile

**Akzeptanzkriterien:**
- [x] Unit-Tests pro Engine; E2E auf SERP-Fixture
- [x] Es wird nie Seiteninhalt der SERP gelesen, nur URL-Parameter

## 3.4 Firefox-Port
Baut auf dem Firefox-Build aus 1.8 auf.

- [ ] Inference in Shared Worker statt Offscreen (via `compat.ts`); bisher rechnet die Background-Seite (AGENTS.md 4.1)
- [x] Modell-Gewichte **zur Laufzeit laden**, nicht bündeln (Entscheidung: die Pakete würden sonst zu groß; Gewichte sind Daten, kein Code). Vor Veröffentlichung gegen die AMO-Regeln prüfen
- [ ] `web-ext run` Smoke-Test
- [x] Manifest-Logik getrennt je Ziel im Build

**Akzeptanzkriterien:**
- [ ] Playwright-Suite auf Chromium + Firefox grün (Playwright kann in Firefox keine Erweiterungen laden; bisher nur Chromium)
- [x] AMO-Checkliste: keine Remote-Scripts, minimale Permissions dokumentiert

## 3.5 Release-Assets
- [x] Store-Listing-Texte (en, de), Screenshots, Icons, Datenschutz-Erklärung („keine Datenübertragung")
- [x] `CHANGELOG.md`, Versionen synchron in Manifest + `package.json`
- [x] Lizenz-Hinweis auf Optionsseite; Model-Lizenz in Release Notes
- [ ] LICENSE klären: im Repo liegt MIT, der Plan nannte GPLv3

---

# Phase 3b – Kategorie-Modus mit GLiNER (#23)

Milestone: `phase-3b-gliner`. Setzt Phase 2 voraus.

**Ziel:** Je semantischem Profil zwischen „Ähnlichkeit" (Embedding und Kosinus) und „Kategorie" (GLiNER) wählen.

## 3b.1 Modell und Freigabe
- [x] Vor Beginn: mehrsprachiges GLiNER-Modell (en, de) nach Größe, Lizenz und Laufzeit auswählen; Download nach AGENTS.md 11 freigeben lassen: `DakeraAI/gliner-x-small-int8` (freigegeben am 02.01.2027)
- [x] Prüfen, ob `gliner.js` zu Manifest V3, der vorhandenen `onnxruntime-web`-Version und `npm audit` passt; sonst das Modell direkt ansteuern

## 3b.2 Modus und Markierung
- [x] Profilfeld für das Verfahren (`similarity` | `category`) mit Migration; Auswahl im Popup
- [x] Im Kategorie-Modus ist jede Zeile eine Kategorie (z. B. „Person", „Chemische Verbindung")
- [x] Markiert werden die erkannten Textstellen (nicht ganze Sätze), nur mit Hintergrundfarbe
- [x] Eigene Schwellen, am gewählten Modell gemessen
- [x] Modell erst laden, wenn ein Kategorie-Profil aktiv ist; gleiche Regeln wie bisher (lokal, SHA-256, Fortschritt, löschbar)

**Akzeptanzkriterien:**
- [x] E2E mit kleinem Testmodell; Prüfung mit dem echten Modell (en, de) in der CI
- [x] Ohne Kategorie-Profil kein zusätzlicher Download

---

# Phase 3c – PDF-Ansicht (#24)

Milestone: `phase-3c-pdf`. Setzt Phase 2 voraus.

**Ziel:** Markieren und Auswählen auch in PDFs, sowohl eingebettet als auch direkt geöffnet.

## 3c.1 Eigene Ansicht mit pdf.js
- [ ] pdf.js im Paket, Seiten mit Textebene darstellen
- [ ] Eingebettete PDFs (`embed`, `object`, `iframe`) durch die Ansicht ersetzen, wo nötig
- [ ] Direkt geöffnete PDFs in der Ansicht zeigen
- [ ] Alle Markierungsarten, Trefferzahlen und Scroll-Marker wie auf Webseiten; Text auswählen und kopieren
- [ ] Globale Einstellung zum Abschalten (Default: an, Annahme), falls die Ansicht auf Seiten Probleme macht

## 3c.2 Vor Beginn klären
- [ ] Nötige Berechtigungen zum Erkennen und Laden von PDFs (AGENTS.md 11). Das PDF wird dazu erneut vom ursprünglichen Server geladen, auch mit Anmeldung
- [ ] Verhalten bei lokalen Dateien (`file:`) und bei PDFs ohne Textebene (OCR erst in 6.1)

**Akzeptanzkriterien:**
- [ ] E2E: Treffer in eingebettetem und direkt geöffnetem PDF; abgeschaltet bleibt die Seite unverändert
- [ ] Fehler beim Laden führen zurück zur normalen Anzeige des Browsers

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
- [ ] Abschnittsgewichte in `src/lib/ranking.ts` in die Struktur-Rangliste aus 3.1 einbeziehen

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
