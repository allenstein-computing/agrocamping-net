# MVP w 90 dni

Wersja 0.1, 11.12.2026. Start: po decyzji ownera o rozpoczęciu prac.

## 1. Cel

Kamperowiec znajduje miejsce na dziko w Polsce i widzi, czy wolno tam nocować. Właściciel
małego biznesu widzi swój profil z linkiem i formularzem zgłoszenia.

## 2. Zakres

| Nr | Element | Wynik | Kryterium ukończenia |
|---|---|---|---|
| M1 | Statyczna mapa PL | `site/mapa.html` + `data/places.geojson`, 100 miejsc | 100 miejsc, każde z `legal` i `source` |
| M2 | Karta miejsca | opis, opłata, dojazd, usługi, podstawa prawna | karta otwiera się z mapy |
| M3 | Zgłoszenie miejsca | formularz → plik JSON → kolejka review | zgłoszenie trafia do review w 1 kroku |
| M4 | Profil biznesu | strona `/b/<id>` z kalendarzem sezonu | profil bez logowania, edycja linkiem |
| M5 | Ranking v0 | lista 50 biznesów z kryteriami i odznaką | kryteria jawne, data weryfikacji |
| M6 | Onboarding | agent prowadzi właściciela: zdjęcia, opis, kalendarz | 10 biznesów onboardowanych |

## 3. Poza zakresem MVP

- Płatności online i prowizja (P3).
- Aplikacja mobilna.
- Wersje w językach obcych poza EN.
- Automatyczne kafelki własne.
- Panel administracyjny z bazą danych.

## 4. Kamienie milowe

| Tydzień | Kamień |
|---|---|
| 1–2 | `places.geojson` z 50 miejscami z OSM i pilotażu; mapa działa lokalnie |
| 3–4 | karta miejsca, warstwa prawna, zgłoszenia |
| 5–6 | profile biznesów, onboarding 10 właścicieli |
| 7–8 | ranking v0, publikacja na agrocamping.net |
| 9–12 | 3 000 odwiedzin, 25 płacących profili `[cel: do potwierdzenia]` |

## 5. Zespół

- Maciej Szulia — produkt, technika, kontakt z biznesami.
- Kuba `[DO USTALENIA: nazwisko]` — finanse, prawo, sprzedaż.
- Agent AI — onboarding, opisy miejsc, tłumaczenia (model lokalny w serwerowni Allenstein).

## 6. Miary

- Liczba miejsc potwierdzonych.
- Liczba profili biznesów i płacących.
- Odwiedziny mapy i karty miejsca.
- Czas onboardingu biznesu (cel: poniżej 1 h pracy człowieka).

## Stan implementacji 2026-12-11

Stan wdrożenia MVP na moment pisania tego commita. Podstawa: lista slice'ów commita
(ImportOsM, TenantsProv, ServerCore, PanelUI, MapPage, RankingIdx, OnboardHub,
SecTests, DocsStatus, HermesResearch). Statusy zweryfikowane istnieniem plików
w repo na 2026-12-11; pozycje bez plików oznaczono by „planowane w tym commicie".

| Funkcja | Status | Uwagi |
|---|---|---|
| Kontrakt danych: schematy, walidacja, slugi, formuła indeksu (`tools/lib/core.mjs`) | gotowe lokalnie | jedno źródło prawdy dla importera, provisionera, serwera i testów |
| Importer OSM → `data/places.json` (`tools/import-osm.mjs`) | gotowe lokalnie | Overpass API, 137 miejsc; `validatePlaces` przed zapisem |
| Provision najemców (`tools/provision-tenants.mjs`, `data/tenants/registry.json`) | gotowe lokalnie | stany leniwie w `data/tenants/state/<slug>.json` (gitignored) |
| Bootstrap haseł (`tools/bootstrap-secrets.mjs`, `data/tenants/secrets.json`) | gotowe lokalnie | scrypt; plaintext tylko na stdout przy bootstrapie; gitignored |
| Serwer + API (`tools/serve.mjs` → `web/server.mjs`, port 8787) | gotowe lokalnie | `/api/*`, sesje HttpOnly, rate limit, nagłówki bezpieczeństwa i CSP |
| Panel recepcji multi-tenant (`web/panel.html` + `web/js/panel.js`) | gotowe lokalnie | logowanie z listy slugów, przyjazdy; dane demonstracyjne `seeded: true` |
| Mapa miejsc (`web/mapa.html` + `web/js/mapa.js`) | gotowe lokalnie | Leaflet z unpkg (dozwolone CSP), kafelki OSM |
| Ranking i indeks popytu (`web/ranking.html`, `web/indeks.html` + skrypty) | gotowe lokalnie | formuła indeksu w `tools/lib/core.mjs` |
| Hub i onboarding (`web/index.html`, `web/onboarding.html` + skrypty) | gotowe lokalnie | punkt wejścia + przewodnik właściciela |
| Testy (`web/test/security.test.mjs`) | gotowe lokalnie | `node:test`: 401/403/429, limit 64 KB, path traversal, nagłówki, XSS |
| Status dokumentacji (README + ten plik) | gotowe lokalnie | sekcja „Aplikacja MVP" w README |
| Drafty Hermes (`docs/hermes/drafts.md`) | szkic dokumentu | fallback po `HTTP 402` (brak kredytów Orcarouter, 2026-12-11); porównanie z Hermesem czeka na ownera: doładowanie |
| Rozesłanie haseł recepcji kempingom | czeka na ownera | plaintext spoza repo, raz na stdout |
| Weryfikacja prawna miejsc (`legal`) | czeka na ownera | wszystkie 137 miejsc ma teraz `legal: "unknown"`; aplikacja nie fałszuje weryfikacji |
| Deployment na domenę agrocamping.net | czeka na ownera | serwer lokalny na porcie 8787 |

### Zgodność z planem M1–M6

- M1: plan wskazywał `site/mapa.html` + `data/places.geojson`; implementacja idzie
  w `web/mapa.html` + `data/places.json` (aplikacja Node z walidacją w `core.mjs`).
- M3 (zgłoszenia do review) i M4 (publiczny profil `/b/<id>`) nie są w tym
  commicie — zostają w planie wyżej.
- M5 (ranking) i M6 (onboarding) pokrywa ten commit w wersji demo na danych OSM;
  liczby z kamieni milowych (100 miejsc, 50 biznesów, 10 onboardowanych) zależą
  od danych i pracy ownera, nie od samego kodu.
