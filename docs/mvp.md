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
| Importer OSM → `data/places.json` (`tools/import-osm.mjs`) | gotowe lokalnie | Overpass API, 138 miejsc; `validatePlaces` przed zapisem |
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
| Weryfikacja prawna miejsc (`legal`) | czeka na ownera | wszystkie 138 miejsc ma teraz `legal: "unknown"`; aplikacja nie fałszuje weryfikacji |
| Deployment na domenę agrocamping.net | czeka na ownera | serwer lokalny na porcie 8787 |

### Zgodność z planem M1–M6

- M1: plan wskazywał `site/mapa.html` + `data/places.geojson`; implementacja idzie
  w `web/mapa.html` + `data/places.json` (aplikacja Node z walidacją w `core.mjs`).
- M3 (zgłoszenia do review) i M4 (publiczny profil `/b/<id>`) nie są w tym
  commicie — zostają w planie wyżej.
- M5 (ranking) i M6 (onboarding) pokrywa ten commit w wersji demo na danych OSM;
  liczby z kamieni milowych (100 miejsc, 50 biznesów, 10 onboardowanych) zależą
  od danych i pracy ownera, nie od samego kodu.

## Stan implementacji 2026-12-11 — dopieszczenie (poprawki ze zrzutów ownera)

Drugi przebieg tego samego dnia. Powód: dwa defekty pokazane na żywej
instancji (zrzuty ownera, 2026-12-11): kafelki OSM blokowane polityką użycia
w przeglądarce ownera oraz pusty ranking — filtr `registered_business`
niczego nie znajduje, bo warstwa prawna jest uczciwie „unknown" dopóki nikt
nie zbiera dowodów. Podstawa: lista slice'ów commita (ServerTilesSubSettings,
MapTiles, RankingEvidence, PanelPolish, OnboardSubmit, TestsPlus, DocsSync,
CeidgSpec).

| Funkcja | Status | Uwagi |
|---|---|---|
| Proxy kafelków OSM (`GET /tiles/<z>/<x>/<y>.png` w `web/server.mjs`) | gotowe lokalnie | serwer pobiera kafelki z `tile.openstreetmap.org` zamiast przeglądarki; mapa: `L.tileLayer('/tiles/{z}/{x}/{y}.png')` |
| Ranking dowodowy pełnej listy (`web/ranking.html` + `web/js/ranking.js`) | gotowe lokalnie | wszystkie 138 miejsc (sort po nazwie); postęp dowodów: kontakt / strona / opłata z OSM (licznik x/3); status „oczekuje na weryfikację"; liczniki nad tabelą; zero fikcyjnej rejestracji |
| Zgłoszenia onboardingu (`POST /api/profiles`, ostatni krok onboardingu) | gotowe lokalnie | meta-profil bez plików: nazwa, email, zdjęcia `{name,size,type}`, kalendarz ≤ 28 dni; limit 10/godz/IP; zapis lokalnie w `data/submissions/`; lista dla admina: `GET /api/profiles` z `X-Admin-Token` |
| Ustawienia najemcy + eksport CSV (`web/panel.html` + `web/js/panel.js`) | gotowe lokalnie | karta „Ustawienia najemcy": waluta (PLN/EUR) i cena za noc przez `PATCH /api/tenant/<slug>/settings`; „Eksport CSV" przyjazdów wg RFC 4180 |
| Testy e2e drugiej fali (`web/test/e2e.test.mjs`) | gotowe lokalnie | trasy `/tiles` (walidacja z/x/y, 200 `image/png`, `Cache-Control` przy powtórze), `POST /api/profiles` (happy / zły email / limit 429), `GET /api/profiles` bez tokenu, `PATCH` settings bez sesji i z sesją; pełny stack globem |
| Dowody rejestrowe CEIDG | planowane (druga fala) | narzędzie CEIDG + integracja z rankingiem po badaniu oficjalnych ścieżek pobierania: [`research/ceidg-api-spec.md`](research/ceidg-api-spec.md) |

## Stan implementacji 2026-12-11 — druga fala funkcjonalności (flota 10 slice'ów)

Trzeci przebieg tego samego dnia. Powód: decyzja floty — funkcje publiczne
i dowodowe: rezerwacja bez sesji, strona pojedynczego miejsca, publiczny kalendarz,
panel administratora, filtry udogodnień na mapie oraz dwie ścieżki dowodów
(przyjazdy i CEIDG). Podstawa: lista slice'ów floty (SrvCore, BookingPage,
PlacePage, MapFilters, StayTool, CeidgTool, RankInt, AdminDash, PublicCalendar,
DocsHub). Statusy zweryfikowane istnieniem plików w repo na 2026-12-11; pozycje
bez plików oznaczono „planowane w tym commicie". Bramka F5 i roadmapa bez zmian;
liczba miejsc: 138.

| Funkcja | Status | Uwagi |
|---|---|---|
| Publiczna rezerwacja (`POST /api/tenant/:slug/bookings` + `web/rezerwacja.html` + `web/js/rezerwacja.js`) | planowane w tym commicie | formularz per `?slug=`: daty (min dziś), jednostka, kontakt, zgoda; rekord `status: "pending"` w stanie najemcy; limit 20/godz/IP → 429; ekran potwierdzenia z id; podgląd wiadomości-do-gospodarza PL/EN/DE |
| Miejsce pojedynczo (`GET /api/place/:osm_id` + `web/miejsce.html` + `web/js/miejsce.js`) | planowane w tym commicie | sekcje: Podstawowe, Warstwa prawna, Opłaty i kontakt, Udogodnienia (chipy), Postęp dowodów; linki: panel, rezerwacja, kalendarz; box popytu (`demandIndex` z `core.mjs`) |
| Kalendarz publiczny (`GET /api/tenant/:slug/calendar?YYYY-MM` + `web/kalendarz.html` + `web/js/kalendarz.js`) | planowane w tym commicie | odpowiedź zawiera tylko `occupied` (daty ISO) i `pending_count` — zero danych gościa; nawigacja miesięcy, legenda kolorów |
| Statystyki admina (`GET /api/stats` z `X-Admin-Token` + `web/admin.html` + `web/js/admin.js`) | planowane w tym commicie | karty: zgłoszenia (`GET /api/profiles`), statystyki (`places`, `tenants`, `submissions`, `tiles_cached`, `bookings_pending_total`), rejestr najemców, liczniki dowodów; token w sessionStorage |
| Zgłoszenia CLI (`tools/list-submissions.mjs`) | planowane w tym commicie | drukuje id/name/date z `data/submissions` bez treści |
| Filtry udogodnień na mapie (`web/mapa.html` + `web/js/mapa.js`) | planowane w tym commicie | checkboxy: Wi-Fi (`internet_access`), toalety, prysznice, „czynny wg `opening_hours`"; licznik widocznych uwzględnia filtr combined; chipy udogodnień w popupie |
| Dowody przyjazdów (`tools/verify-stays.mjs` → `data/verification-stays.json`) | planowane w tym commicie | import CSV przyjazdów z eksportu recepcji (`place_slug,date_in,date_out,guest_ref`); agregacja per slug (count, last); idempotentny rerun z pliku wejściowego (`--in=`); zero danych gościa w wyjściu |
| Dowody CEIDG (`tools/verify-ceidg.mjs` → `data/verification-ceidg.json`) | planowane w tym commicie | wyszukiwanie po nazwach z `data/places.json` (limit 1 req/s); pola `place_id`, `hit`, `regon`, `query_date`; `hit` = PODPOWIEDŃ, nie potwierdzenie; `--dry-run` tylko loguje |
| Specyfikacja badania CEIDG (`docs/research/ceidg-api-spec.md`) | gotowe lokalnie | oficjalne ścieżki pobierania i fallback offline; podstawa dla narzędzia powyżej |
| Ranking z rozszerzonymi dowodami (`web/ranking.html` + `web/js/ranking.js` + `docs/EVIDENCE.md`) | planowane w tym commicie | kolumny CEIDG (tak/nie/nie-sprawdzane) i przyjazdy (count, last); licznik „miejsca z trafieniem CEIDG" nad tabelą; oba pliki dowodów mergowane po place_id/slug; wszystkie 138 miejsc |
| Hub i dokumentacja (README + ten plik + `web/index.html`) | gotowe lokalnie | nowe strony w tabelach tras i kartach huba (rezerwacja, miejsce, kalendarz, admin); ta sekcja |
