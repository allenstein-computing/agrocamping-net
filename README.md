# agrocamping.net

Sieć dla kamperowców i kamperowców na dziko w Europie Wschodniej.

Projekt prowadzi **Allenstein Computing sp. z o.o.** (w organizacji, Olsztyn). Partnerem
pilotażowym jest AgroCamping Olsztyn.

## Co budujemy

Trzy filary:

1. **Mapa kempingów** — polska mapa miejsc dla kamperów, w tym miejsc na dziko i pól
   prywatnych, z zasadami wjazdu i opłatami.
2. **Ranking biznesów small tourism** — ocena wiarygodności i jakości małych biznesów
   turystycznych (pola namiotowe, gospodarstwa, warsztaty, wypożyczalnie).
3. **Onboarding do internetu** — pomoc małym biznesom w wejściu do sieci: profil,
   zdjęcia, kalendarz dostępności, rezerwacja.

Produkt bazowy istnieje: **panel recepcji** AgroCamping. Pod dotację panel jest modyfikowany
o moduł badania ruchu turystycznego — dane recepcji i sygnały internetowe dają indeks popytu
dla regionu: [`docs/research-traffic.md`](docs/research-traffic.md).

Szczegóły: [`docs/concept.md`](docs/concept.md), model przychodów:
[`docs/business-model.md`](docs/business-model.md), mapa: [`docs/map.md`](docs/map.md),
zakres MVP: [`docs/mvp.md`](docs/mvp.md).

## Mapa finansowań

Wnioskodawca: **Allenstein Computing sp. z o.o.** (w organizacji, Olsztyn). Szczegóły
i źródła: [`docs/grants/grant-ranking.md`](docs/grants/grant-ranking.md).

| Finansowanie | Instytucja | Kwota | Dopasowanie | Gdzie wniosek |
|---|---|---|---|---|
| Platformy startowe, Komponent IIa | PARP (FEPW 1.1) | do 600 000 zł, 85 % | najlepsze: innowacja produktowa, spółka w Polsce Wschodniej | [`grants/application-fepw.md`](docs/grants/application-fepw.md) |
| Program regionalny W-M 2021-2027 | Województwo warmińsko-mazurskie | brak otwartego pasującego naboru (odczyt 2026-12-11); następny nieogłoszony | drugi tor: wydatki poza FEPW, partnerzy lokalni | [`grants/application-regional.md`](docs/grants/application-regional.md) |
| Pożyczki unijne BGK (W-M) | BGK i pośrednicy | od ok. 5 tys. zł; warunki ustala pośrednik | uzupełnienie płynności, nie dotacja | [`grants/grant-ranking.md`](docs/grants/grant-ranking.md) |
| Pożyczki na cyfrową i zieloną transformację | PARP | 2,5–15 mln zł, 0,5 % — kwota minimalna za wysoka dla projektu 300 tys. zł | cyfryzacja MŚP | [`grants/grant-ranking.md`](docs/grants/grant-ranking.md) |
| Interreg (Europa Środkowa, Bałtyk) | UE | program kończy się; ostatni nabór zakończony 2025-11-27 | sieć transgraniczna, wymaga konsorcjum | [`grants/grant-ranking.md`](docs/grants/grant-ranking.md) |
| ARiMR, PS WPR 2023-2027 | ARiMR | brak naboru dedykowanego dronom w odczycie 2026-12-11 | drony i rolnictwo precyzyjne | [`market/drones-agriculture.md`](docs/market/drones-agriculture.md) |

Odczyt źródeł: 2026-12-11. Szczegóły, werdykty i źródła: [`docs/grants/grant-ranking.md`](docs/grants/grant-ranking.md).

Kolejność: inkubacja (bez pieniędzy na wejściu) → IIa po inkubacji → program regionalny
jako drugi tor. Wniosek IIa złożony przed końcem inkubacji zostanie odrzucony.

Optymalizacja produktu i planu pod każdy z tych programów (co nagradza → co zmieniamy):
[`docs/grants/fit-matrix.md`](docs/grants/fit-matrix.md).

## Wnioski pod każdy program

Odczyt źródeł: 2026-12-11. Pełne szkice wniosków: `docs/grants/` — jeden plik na program.
Werdykt „nie” znaczy: warunek niespełniony albo program zamknięty; powód w wierszu.

| Program | Wniosek | Kwota i terminy | Werdykt i status | Braki przed złożeniem |
|---|---|---|---|---|
| Inkubacja: Unicorn Hub edycja II (brama do dotacji) | [`grants/application-incubation.md`](docs/grants/application-incubation.md); wniosek w LSI PARP | udział bezpłatny; grant na usługi MVP wg regulaminu platformy | TAK — rekomendowana platforma (specjalizacja horyzontalna); Start in… odpada (motoryzacja) | regulamin platformy, harmonogram inkubacji; wniosek najpóźniej 2027-05-10 |
| PARP FEPW 1.1 Komponent IIa | [`grants/application-fepw.md`](docs/grants/application-fepw.md) | do 600 000 zł, 85 %; nabór 2026-11-03 do 2027-02-02; pula 40 mln zł | ten nabór pudło (brak Raportu z inkubacji); złożenie po inkubacji, nabór nieogłoszony | rejestracja spółki, PKD, adres siedziby, oferty na sprzęt, 5 rozmów z klientami |
| Program regionalny FEM W-M 2021-2027 | [`grants/application-regional.md`](docs/grants/application-regional.md) | brak otwartego pasującego naboru; następny nieogłoszony | drugi tor; monitorować funduszeeuropejskie.warmia.mazury.pl/nabory | regulamin pierwszego pasującego naboru; rola AgroCamping jako partnera |
| Pożyczka unijna BGK (pośrednicy) | [`grants/application-loan-bgk.md`](docs/grants/application-loan-bgk.md) | od ok. 5 tys. zł; finansowanie 20–100 % kosztów; nabory otwarte | uzupełnienie płynności, nie źródło główne | wybór pośrednika; finanse spółki w organizacji |
| Pożyczka PARP cyfrowa/zielona transformacja | [`grants/application-loan-parp.md`](docs/grants/application-loan-parp.md); Partner Finansujący + audyt cyfrowy | 2,5–15 mln zł, 0,5 % rocznie; wnioski do I kw. 2029 | nie dla projektu 300 tys. zł; instrument dla serwerowni Allenstein | audyt/analiza cyfrowa transformacji; budżet inwestycji ≥ 2,5 mln zł |
| Interreg Europa Środkowa / Bałtyk | [`grants/application-interreg.md`](docs/grants/application-interreg.md); szkic na przyszłą perspektywę | ostatni nabór zakończony 2025-11-27 | program kończy się | nowa perspektywa lub nabór sieciowy transgraniczny |
| ARiMR PS WPR 2023-2027 | [`grants/application-arimr.md`](docs/grants/application-arimr.md); szkic na przyszły nabór | brak naboru dronów w odczycie; EPI I.13.5 do 2026-12-16 | rola partnera w EPI możliwa; drony w przyszłości | nabór inwestycji w gospodarstwie albo rolnictwo precyzyjne |

### Roadmapa naborów

| Kiedy | Działanie | Termin |
|---|---|---|
| 12.2026 – 05.2027 | wniosek inkubacyjny do Unicorn Hub edycja II | 2027-05-10 |
| I kw. 2027 | rejestracja spółki: KRS, NIP | wg regulaminu platformy |
| po inkubacji | wniosek FEPW Komponent IIa | następny nabór nieogłoszony |
| na bieżąco | kontrola portalu FEM po każdym ogłoszeniu naboru | portal województwa |
| w razie potrzeby | pożyczka BGK na płynność | nabory otwarte |
| serwerownia ≥ 2,5 mln zł | pożyczka PARP cyfrowa/zielona | wnioski do I kw. 2029 |
| nie teraz | Interreg, ARiMR (drony) | — |

## Roadmap

| Faza | Czas | Cel | Bramka wyjścia |
|---|---|---|---|
| F0 Koncepcja | 12.2026 | repo, model, mapa finansowań, wniosek inkubacyjny | wniosek w LSI PARP złożony |
| F1 Inkubacja | 01–06.2027 | MVP mapy i rankingu, 5 rozmów z klientami, rejestracja spółki | Raport z inkubacji |
| F2 MVP Polska | 2027 | 500 miejsc, 100 zweryfikowanych biznesów, 25 płatnych profili | przychód pokrywa hosting |
| F3 Przychód | 2027–2028 | prowizja od rezerwacji, pakiet dla gmin | 250 profili, 1 gmina |
| F4 Region | 2028 | Litwa, Łotwa, Rumunia; drony i rolnictwo jako drugi produkt | 3 rynki, 2 produkty |
| F5 Skala | 2029 | Bałkany, sieć partnerów, franczyza danych | przychód z 3 rynków pokrywa koszty zespołu |

## Plan i wizualizacje

Dashboard liczb i terminów: [`site/plan.html`](site/plan.html) — budżet K1–K8, KPI 12 i 24
miesiące, werdykty finansowań, oś czasu 2026–2029, rozszerzenie terytorialne, skrót kroków
IRL. Harmonogram z wykresem Gantta: [`docs/plan/schedule.md`](docs/plan/schedule.md).
Kroki do zrobienia w świecie realnym: [`docs/plan/kroki-irl.md`](docs/plan/kroki-irl.md).

## Start w Polsce

Przegląd ścieżki wejścia na rynek: [`docs/market/entry-review.md`](docs/market/entry-review.md).
Drony i rolnictwo: [`docs/market/drones-agriculture.md`](docs/market/drones-agriculture.md).
Granty i dotacje w okolicy: analiza naborów FEM [`region-fem-wm.md`](docs/market/region-fem-wm.md)
oraz pozostałe źródła (PUP, LGD, WMODR, ARiMR, pożyczki) [`region-other.md`](docs/market/region-other.md).

## Strona

Stroną główną produktu jest hub [`web/index.html`](web/index.html) — serwowany pod `/`
przez serwer MVP (port 8787). Dawniejsza statyczna wizytówka
[`site/index.html`](site/index.html) została scalona z hubem (2026-12-11); teraz to
meta-refresh przekierowujący do aplikacji.

## Aplikacja MVP

Działające MVP aplikacji agrocamping.net: publiczna mapa miejsc z warstwą prawną,
ranking małych biznesów turystycznych, indeks popytu regionu, onboarding właścicieli,
publiczna rezerwacja, strona pojedynczego miejsca, publiczny kalendarz najemcy,
panel administratora oraz panel recepcji dla kempingów z okolicy — multi-tenant:
jeden serwer, wielu najemców. W odróżnieniu od statycznego demo (`site/demo.html`,
dane syntetyczne) ta aplikacja działa na serwerze i na danych z OpenStreetMap.

Stack: wyłącznie Node stdlib i przeglądarkowe ES modules — zero pakietów npm.
Wyjątek zewnętrzny: Leaflet z `https://unpkg.com` (tylko `/mapa.html`).
Kafelki OSM nie są pobierane z przeglądarki — serwer serwuje je pod
`/tiles/<z>/<x>/<y>.png` z User-Agentem zgodnym z polityką użycia kafelków
OSM, więc `img-src 'self'` w CSP pokrywa mapę.

| Ścieżka / komenda | Co to | Jak działa |
|---|---|---|
| `/` | hub aplikacji | punkt wejścia: mapa, ranking, indeks popytu, onboarding, rezerwacja, miejsce, kalendarz, panele recepcji, admin |
| `/mapa.html` | mapa miejsc | Leaflet + kafelki serwowane przez serwer (`/tiles/...`); punkty z `data/places.json` z warstwą prawną (`legal`) i opłatami |
| `/tiles/<z>/<x>/<y>.png` | proxy kafelków OSM | serwer pobiera kafelki z `tile.openstreetmap.org` i oddaje je pod `/tiles/...`; przeglądarka nie dotyka domeny OSM; trasa pokryta `img-src 'self'` w CSP |
| `/ranking.html` | ranking small tourism | pełna lista wszystkich 138 miejsc (sort po nazwie) z postępem dowodów — kontakt / strona / opłata z OSM, licznik x/3 — kolumny CEIDG i przyjazdów, statusem „oczekuje na weryfikację"; liczniki nad tabelą; zero fikcyjnej rejestracji; zasady dowodów: `docs/EVIDENCE.md` |
| `/indeks.html` | indeks popytu | forma sezonowa × gęstość miejsc; wagi i formuła w `tools/lib/core.mjs` |
| `/onboarding.html` | onboarding właściciela | przewodnik krok po kroku: profil, zdjęcia, kalendarz dostępności; ostatni krok „Wyślij do sieci" → `POST /api/profiles`, ekran potwierdzenia z id |
| `/rezerwacja.html` | formularz rezerwacji | per `?slug=`: daty (min dziś), jednostka, kontakt i zgoda → `POST /api/tenant/:slug/bookings` (bez sesji); ekran potwierdzenia z id; podgląd wiadomości-do-gospodarza PL/EN/DE; komunikaty PL dla 400/429 |
| `/miejsce.html` | pojedyncze miejsce | `?id=<osm_id>`: Podstawowe, Warstwa prawna, Opłaty i kontakt, Udogodnienia (chipy z OSM), Postęp dowodów (`verification-*.json`); linki: panel, rezerwacja, kalendarz; box indeksu popytu regionalnego |
| `/kalendarz.html` | kalendarz publiczny | widok miesiąca per `?slug=` z `GET /api/tenant/<slug>/calendar`: tylko zajęte daty i liczba oczekujących — zero danych gościa; nawigacja miesięcy, legenda kolorów |
| `/admin.html` | panel administratora | input tokenu (sessionStorage); karty: zgłoszenia (`GET /api/profiles`), statystyki (`GET /api/stats`), rejestr najemców, liczniki dowodów |
| `/panel/<slug>/` | panel recepcji (multi-tenant) | logowanie slug + hasło: sesja HttpOnly + SameSite=Strict (TTL 8 h), rate limit 5 nieudanych prób na slug w 10 min; przyjazdy; karta „Ustawienia najemcy" (waluta PLN/EUR + cena za noc przez `PATCH /api/tenant/<slug>/settings`) i „Eksport CSV" przyjazdów (escape wg RFC 4180); dane demonstracyjne oznaczone `seeded: true` („Dane demonstracyjne") |
| `/api/*` | API serwera | `GET /api/places`, `GET /api/tenants`, `POST /api/login`, `POST /api/logout`, `GET /api/session`, `GET /api/tenant/:slug`, `POST`/`DELETE` `/api/tenant/:slug/arrivals`, `GET`/`POST` `/api/profiles` (zgłoszenia onboardingu; lista tylko z `X-Admin-Token`), `PATCH` `/api/tenant/:slug/settings`, `POST` `/api/tenant/:slug/bookings` (publiczna rezerwacja bez sesji), `GET` `/api/tenant/:slug/calendar?YYYY-MM` (kalendarz publiczny bez danych gościa), `GET` `/api/place/:osm_id` (miejsce pojedynczo), `GET` `/api/stats` (statystyki z `X-Admin-Token`); każda mutacja wymaga nagłówka `X-Requested-With: fetch` |
| `node tools/serve.mjs` | serwer aplikacji | port **8787**; statyka z `web/` serwowana pod `/`; nagłówki bezpieczeństwa i CSP na każdej odpowiedzi |
| `node tools/import-osm.mjs` | importer OSM | miejsca z OpenStreetMap → `data/places.json`; walidacja schematu w `tools/lib/core.mjs` |
| `node tools/provision-tenants.mjs` | provision najemców | `data/tenants/registry.json` (publiczne pola `slug`, `name`); stany powstają leniwie w `data/tenants/state/<slug>.json` |
| `node tools/bootstrap-secrets.mjs` | hasła najemców | `data/tenants/secrets.json` (gitignored), hasha scrypt; plaintext tylko na stdout przy bootstrapie |
| `node tools/verify-stays.mjs` | dowody przyjazdów | agregacja CSV przyjazdów z eksportu recepcji do `data/verification-stays.json` (liczba, ostatnia data per slug); idempotentny rerun przez `--in=<ścieżka>`; zero danych gościa w wyjściu |
| `node tools/verify-ceidg.mjs` | dowody CEIDG | wyszukiwanie CEIDG po nazwach z `data/places.json` (limit 1 req/s), zapis `data/verification-ceidg.json` (`hit` = PODPOWIEDŃ, nie potwierdzenie); `--dry-run` tylko loguje |
| `node tools/list-submissions.mjs` | zgłoszenia CLI | drukuje id/name/date ze `data/submissions` bez treści |
| `node --test 'web/test/*.test.mjs'` | testy | zestaw `web/test/` (`security.test.mjs`, `e2e.test.mjs`); glob zamiast ścieżki katalogu — `node --test <katalog>` nie działa na Node v22 |

Co działa z danych OSM bez udziału ownera: miejsca w `data/places.json` to
prawdziwe obiekty OpenStreetMap (typ, współrzędne, opcjonalnie opłata), a te same
stałe — schematy, walidacja, slugi najemców, formuła indeksu popytu — pochodzą z
jednego pliku, `tools/lib/core.mjs`, importowanego przez importer, provisioner,
serwer i testy. Dane demonstracyjne recepcji są jawnie oznaczone i nie udają
danych produkcyjnych.

Co czeka na ownera:

- **Hasła recepcji** — bootstrap wypisuje plaintext jeden raz, na stdout; owner
  rozpowszechnia je kempingom. Serwer przechowuje wyłącznie hasha scrypt.
- **Weryfikacje prawne** — miejsca bez potwierdzonej podstawy mają `legal:
  "unknown"`; ustalenie aktów prawnych i umów z gruntami to praca ownera i
  AgroCamping — aplikacja niczego nie zmyśla i nie fałszuje weryfikacji.
- **Domena** — serwer działa lokalnie na porcie 8787; wystawienie pod
  agrocamping.net (domena, TLS, proxy) to krok ownera.

Stan plików na moment pisania: [`docs/mvp.md`](docs/mvp.md),
sekcja „Stan implementacji 2026-12-11 — druga fala funkcjonalności" — tabela
funkcja/status dla tej floty slice'ów.

## Demo i zrzuty

Demo produktu działa bez serwera: [`site/demo.html`](site/demo.html). Pokazuje trzy
funkcje na danych syntetycznych: mapa miejsc z warstwą prawną, ranking small tourism i
indeks popytu dla gminy. Otwórz plik w przeglądarce.

Zrzuty (PNG): [`01-strona-zapowiedz.png`](docs/screenshots/01-strona-zapowiedz.png) —
archiwalny (zdjęcie strony zapowiedzi sprzed scalenia z hubem, 2026-12-11),
[`02-demo-mapa.png`](docs/screenshots/02-demo-mapa.png),
[`03-demo-ranking.png`](docs/screenshots/03-demo-ranking.png),
[`04-demo-indeks-popytu.png`](docs/screenshots/04-demo-indeks-popytu.png).

## English summary

agrocamping.net is a network for campers and wild-campers in Eastern Europe: a campsite
map, a trust ranking of small-tourism businesses, and an onboarding service that brings
those businesses online. Run by Allenstein Computing (Olsztyn, Poland). Concept and grant
drafts live in `docs/`.
