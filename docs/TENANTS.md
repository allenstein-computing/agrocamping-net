# Najemcy — rejestr, panele recepcji, cykl życia

Ten dokument opisuje **proces zarządzania najemcami**: skąd bierze się rejestr kempingów,
jak działa panel recepcji dla każdego najemcy i jak wygląda cykl życia danych.
Warstwa zabezpieczeń (hasła, sesje, rate limit, CSRF, CSP) jest opisana w
[`SECURITY.md`](SECURITY.md) — tu jej nie powtarzamy, odsyłamy tylko.

## Czym jest rejestr

`data/tenants/registry.json` to generowany plik (śledzony przez gita) z listą najemców —
po jednym na kemping. Tworzy go [`tools/provision-tenants.mjs`](../tools/provision-tenants.mjs)
na podstawie `data/places.json` (import OSM):

```json
[
  { "slug": "kemping-nadmorze-101", "name": "Kemping Nadmorze", "place_id": "p-101", "lat": 54.52, "lon": 18.53 }
]
```

Zasady:

- Trafiają do rejestru wyłącznie miejsca o typie `camp_site` i `caravan_site`
  (pozostałe typy z `PLACE_TYPES` — `pitch`, `wild` — nie mają panelu recepcji).
- `slug` pochodzi z `tenantSlug(place)` w [`tools/lib/core.mjs`](../tools/lib/core.mjs):
  transliteracja nazwy (ąćęłńóśźż → ascii) + sufiks `osm_id` dla stabilnej unikalności.
  Slug musi spełniać `^[a-z0-9-]+$` (tyle samo wymaga `validateTenant`).
- Kolejność wpistów: sortowanie po `slug`. Run jest **idempotentny** — ponowne uruchomienie
  przy tych samych danych daje bajt w bajt identyczny plik i nie zmienia slugów.
- Walidacja: rekordy wadliwe w `places.json` są pomijane z ostrzeżeniem (rejestr powstaje
  z poprawnych); duplikat sluga przerywa provisioning błędem.
- Rejestr nie zawiera haseł ani hashy — tylko dane publiczne i lokalizację.

Uruchamianie (po importerze OSM):

```sh
node tools/provision-tenants.mjs            # czyta data/places.json, pisze data/tenants/registry.json
node tools/provision-tenants.mjs --places <ścieżka> --out <ścieżka>   # opcjonalnie inne pliki (testy)
```

Jeśli `data/places.json` jeszcze nie istnieje, skrypt drukuje `places.json brak — rejestr
pusty`, tworzy/utrzymuje pusty rejestr `[]` i kończy się kodem `0` — integrator uruchamia
go ponownie po importerze. Kod `1` oznacza realny błąd (zły JSON, duplikat sluga, brak
zgody na zapis).

Provisioner **nie tworzy plików stanu** najemców i nie tknie haseł. Stan powstaje leniwie
(opis niżej), a hasła bootstrapuje osobny skrypt.

## Panel per slug: `/panel/<slug>/`

Każdy najemca to jeden kemping ze własnym loginem i własnymi przyjazdami:

1. Recepcjonista wchodzi na `/panel/<slug>/` swojego kempingu i loguje się parami
   `slug` + hasło (`POST /api/login`).
2. Serwer ustawia cookie sesyjne (`HttpOnly`, `SameSite=Strict`, TTL 8 h). Stan zalogowania
   front-end sprawdza `GET /api/session`; wylogowanie to `POST /api/logout`.
3. Zalogowany zarządza przyjazdami swojego najemcy:
   - `POST /api/tenant/:slug/arrivals` z ciałem `{date_in, date_out, unit, guest_name, note}`,
   - `DELETE /api/tenant/:slug/arrivals/:id`,
   - oba wymagają nagłówka `X-Requested-With: fetch` i `Content-Type: application/json`.
4. Dostęp do cudzych danych jest odcięty: `GET /api/tenant/:slug` zwraca dane najemcy
   tylko zalogowanemu na ten slug. Lista publicznych najemców (`GET /api/tenants`)
   zawiera wyłącznie pola `slug` i `name`.
5. Szczegóły obrony (rate limit logowania — 5 prób/slug/10 min ⇒ `429`, nagłówki
   bezpieczeństwa, walidacja dat) — [`SECURITY.md`](SECURITY.md).

Dane demonstracyjne (seedowane przykładowe przyjazdy) mają w stanie najemcy `seeded: true`
i nazwę „Dane demonstracyjne” — nigdy nie podszywają się pod prawdziwe kempingi.

## Leniwe tworzenie stanu

Przygotowaniu (provisioningu) najemca nie ma żadnego pliku stanu. Pierwszy zapis
przyjazdu (albo innego mutującego żądania API) tworzy `data/tenants/state/<slug>.json`:

- szkielet bierze się z `tenantSkeleton(place)` w `core.mjs`:
  `{slug, name, place_id, lat, lon, created, seeded, arrivals: [], settings}`;
- `created` dostaje datę ISO przy pierwszym zapisie, `seeded` oznacza dane demo;
- każdy zapis przechodzi walidację `validateTenant` z `core.mjs` (m.in. unikalne `id`
  przyjazdów, daty ISO, reguła `date_out >= date_in`).

Katalog `data/tenants/state/` jest gitignored — stan recepcji konkretnego kempingu nigdy
nie trafia do repozytorium.

## Korupcja pliku stanu — fail-closed

Serwer ufa JSON-owi z `data/tenants/state/<slug>.json`. Jeśli plik nie da się sparsować
albo jego zawartość nie przechodzi walidacji, serwer **nie rekonstruuje cicho** stanu z
registru — taka rekonstrukcja udawałaby utratę przyjazdów za normalne działanie panelu.
Zamiast tego działa fail-closed:

- endpointy danego najemcy (`GET /api/tenant/:slug`, mutacje przyjazdów) zwracają `503`,
  a błąd trafia do logów serwera;
- obok uszkodzonego pliku serwer zostawia (best-effort) kopię
  `data/tenants/state/<slug>.json.corrupt-<znacznik-czasu>` — to ona jest dowodem
  incydentu i źródłem do przywrócenia;
- rejestr (`registry.json`) i hasła (`secrets.json`) są nietykane — korupcja jednego
  pliku stanu nie rusza ani rejestru, ani hashy;
- pozostali najemcy i reszta aplikacji działają normalnie.

### Ręczne przywrócenie z kopii `.corrupt-*`

1. Zidentyfikuj uszkodzenie: sprawdź najnowszą kopię i obejrzyj jej końcówkę —
   ```sh
   ls -t data/tenants/state/<slug>.json.corrupt-* | head -1
   tail -c 400 "$(ls -t data/tenants/state/<slug>.json.corrupt-* | head -1)"
   ```
   Uszkodzenie bywa lokalne (uryw na końcu zapisu, zbędne znaki), wtedy naprawa jest banalna.
2. Wybierz źródło prawdy, według malejącej wiarygodności:
   - poprawiona kopia `.corrupt-*` (napraw JSON tak, by przechodził `validateTenant`:
     unikalne `id` przyjazdów, daty ISO, reguła `date_out >= date_in`);
   - starszy, zdrowy backup pliku stanu, jeśli ktoś go robił;
   - odtworzenie stanu od zera (patrz wariant awaryjny niżej) — pamiętaj, że tracisz
     przyjazdy nieudokumentowane ręcznie.
3. Przywróć: nadpisz wybranym JSON-em `data/tenants/state/<slug>.json` (zapisz przez
   tymczasowy plik + `mv`, żeby reader nie złapał pół pliku) i sprawdź składnię:
   ```sh
   node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' \
     data/tenants/state/<slug>.json && echo OK
   ```
4. Zweryfikuj efekt: zaloguj się do panelu `/panel/<slug>/` — lista przyjazdów
   wyświetla się ponownie, a `GET /api/tenant/:slug` zwraca znowu 200 zamiast `503`.… 
5. Dopiero po potwierdzeniu usuń stare kopie `.corrupt-*` (chyba że chcesz je zachować
   jako dowód incydentu). Sam katalog `state/` jest gitignored, więc kopie nie wyciekają
   do repozytorium.

Wariant awaryjny (kopia nie do naprawy): zbuduj stan od zera wg szkieletu
`tenantSkeleton(place)` z `tools/lib/core.mjs` (`{slug, name, place_id, lat, lon, created,
seeded, arrivals: [], settings}`), wpisując ręcznie znane przyjazdy. Rejestr zawiera tylko
dane publiczne — nie jest źródłem prawdy dla przyjazdów, więc ich rekonstrukcja z rejestru
być nie może; jedynym źródłem są zapisy recepcji albo kopie `.corrupt-*`.

## Bootstrap haseł

Hasła najemców obsługuję `tools/bootstrap-secrets.mjs`:

- generuje hash `scrypt` (Node stdlib) z losową solą i zapisuje go do
  `data/tenants/secrets.json` (mapa slug → hash; plik gitignored, poza gitem),
- plaintext hasła drukuje **jednorazowo na stdout** — jedyny moment jego obecności;
  operator przekazuje go recepcjonistom innym kanałem, a dalej plaintext nie ląduje
  w żadnym pliku repo.

Po bootstrapie login działa parą `slug` + hasło; reset hasła to ponowny bootstrap
nadpisujący hash danego sluga. Brak automatycznego resetu ani rejestracji online
(świadome ograniczenie MVP — [`SECURITY.md`](SECURITY.md), sekcja „Jawne ograniczenia”).

## Gdzie NIE trzymać haseł

- Nigdy w repozytorium: nie w `registry.json`, nie w stanach najemców, nie w kodzie,
  nie w dokumentacji, nie w logach ani odpowiedziach HTTP.
- `data/tenants/secrets.json` (hashy) i `data/tenants/state/` (stan recepcji) są
  gitignored — sekrety i dane najemców fizycznie nie mogą zostać zacommitowane.
- Plaintext istnieje tylko na stdout bootstrapu; jeśli wycieknie, natychmiast
  przebootstrapuj hasło danego sluga.

Pełna lista kontrol (hash scrypt + `safeEqual`, ciasteczka, limiter, CSRF) —
[`SECURITY.md`](SECURITY.md).

## Jak dodać kemping ręcznie

Ścieżka rekomendowana: upewnij się, że miejsce istnieje w `data/places.json`
(importer albo ręczny wpis zgodny z `validatePlace`), a potem uruchom
`node tools/provision-tenants.mjs` — wpis i slug wygenerują się same.

Ścieżka ręczna (gdy `places.json` jest jeszcze pusty albo potrzebujesz pilnego panelu):

1. Dopisz wpis do tablicy w `data/tenants/registry.json`:

   ```json
   { "slug": "nowy-kemping-reczny", "name": "Nowy Kemping", "place_id": "<id rekordu w data/places.json>", "lat": 50.06, "lon": 19.94 }
   ```

   O kolejności wpisów decyduje sortowanie po `slug` przy najbliższym runie
   provisionera — liczy się przede wszystkim unikalność sluga.

2. Slug musi być unikalny i spełniać `^[a-z0-9-]+$` (bez polskich znaków i ukośników).
3. Zrestartuj serwer (`web/server.mjs`), żeby na pewno odczytał nowy rejestr.
4. Przebootstrapuj hasło dla nowego sluga (`tools/bootstrap-secrets.mjs`).

Uwaga na spójność: ręczny wpis bez odpowiadającego mu rekordu w `places.json` działa
w panelu, ale następny run provisionera nadpisze rejestr danymi z `places.json` —
trwały wpis musi mieć źródło w miejscach.

## Cykl życia najemcy — podsumowanie

| Etap | Aktor | Artefekt |
|---|---|---|
| Import miejsc | `tools/import-osm.mjs` | `data/places.json` |
| Provisioning | `tools/provision-tenants.mjs` | wpis w `data/tenants/registry.json` (idempotentnie) |
| Hasło | `tools/bootstrap-secrets.mjs` | hash w `data/tenants/secrets.json` (gitignored), plaintext raz na stdout |
| Praca recepcji | użytkownik panelu `/panel/<slug>/` | przyjazdy w `data/tenants/state/<slug>.json` (tworzony leniwie, gitignored) |
| Wycofanie najemcy | admin | usuń wpis z rejestru (run provisionera po usunięciu miejsca) i ręcznie skasuj `state/<slug>.json` + wpis w `secrets.json` |

Ostatni wiersz: provisioner synchronizuje wyłącznie rejestr — usunięcie miejsca z
`places.json` nie kasuje plików stanu i hashy; ich sprzątanie jest ręczne i świadome.