# Dowody (EVIDENCE)

Wersja 0.1, 11.12.2026. Dokument kontraktowy dla rankingu zaufania
(`web/ranking.html` + `web/js/ranking.js`) i kart miejsc.

Ranking nie kupuje pozycji i nie opiera się na fikcyjnych rejestracjach. Budują go
wyłącznie dowody sprawdzalne, zbierane przez dwa niezależne narzędzia. Każdy dowód
trafia do osobnego, commitowanego pliku agregatu — bez danych gościa — a strona
rankingu scala oba pliki po identyfikatorach miejsca.

## 1. Zasada nadrzędna: hit ≠ potwierdzenie

Trafienie w rejestrze CEIDG to PODPOWIEDŃ (hint), że w rejestrze istnieje firma o
podobnej nazwie. To nie jest potwierdzenie statusu prawnego konkretnego miejsca:

- nazwa w OSM może być skrótem, myląca lub należeć do innego podmiotu;
- dopasowanie po nazwie (bez NIP/REGON/adresu) zawsze pozostaje kandydatem do
  audytu, nigdy rozstrzygnięciem;
- status prawny miejsca (`legal`) pozostaje `unknown`, dopóki dowodu nie sprawdzi
  człowiek. Strona rankingu konsekwentnie tego pilnuje: kolumna „CEIDG” pokazuje
  trafienie jako podpowiedź, a status wiersza nie claimuje rejestracji.

Ta sama reguła dotyczy pobytów: liczba przyjazdów to dowód aktywności Recepcji,
nie dowód rejestracji firmy.

## 2. Ścieżka dowodów: CEIDG

| Element | Wartość |
|---|---|
| Narzędzie | `tools/verify-ceidg.mjs` |
| Spec | `docs/research/ceidg-api-spec.md` (badanie 11.12.2026) |
| Źródło | Oficjalne API v3 Hurtowni danych CEIDG (`dane.biznes.gov.pl`), autoryzacja Bearer-JWT (`CEIDG_JWT`) |
| Metoda | wyszukiwanie po nazwie miejsca (normalizacja: diakrytyki, wielkość liter, spacje), tempo 1 req/s |
| Wyjście | `data/verification-ceidg.json` (commitowane) |
| Tryby | `--dry-run` (tylko loguje plan), `--limit=N` (smoke) |
| Bez tokenu | exit 2 — brak oficjalnego offline’owego zrzutu wsadowego (spec sekcja 3) |

Format pliku — tablica rekordów, po jednym na sprawdzone miejsce
(`place_id` = `id` rekordu z `data/places.json`):

```json
[
  { "place_id": "osm-camp_site-14258608599", "hit": true, "regon": "123456789", "query_date": "2026-12-11" },
  { "place_id": "osm-camp_site-12192723325", "hit": false, "regon": null, "query_date": "2026-12-11" }
]
```

- `hit` (boolean) — znaleziono dopasowanie po nazwie. Trafienie = podpowiedź (sekcja 1).
- `regon` (string|null) — numer REGON dopasowanego wpisu, jeśli API je zwróciło.
- `query_date` (YYYY-MM-DD) — data zapytania; dowód jest datowany.

Brak rekordu dla `place_id` = miejsce jeszcze nie sprawdzone („nie-sprawdzane”).

## 3. Ścieżka dowodów: pobyty (stays)

| Element | Wartość |
|---|---|
| Narzędzie | `tools/verify-stays.mjs` |
| Wejście | CSV z eksportu recepcji: kolumny `place_slug,date_in,date_out,guest_ref` (auto-detekcja `,`/`;`, RFC 4180, BOM/CRLF) |
| Walidacja | fail-closed: prawdziwe daty YYYY-MM-DD (1900–2100), `date_out ≥ date_in`, `place_slug` w rejestrze najemców i w zbiorze `[a-z0-9-]+`; dowolna błędna linia = exit 1, plik wyjściowy nietknięty |
| Wyjście | `data/verification-stays.json` (commitowane) |
| Użycie | `node tools/verify-stays.mjs --in=<csv> [--out=<json>] [--registry=<json>]` |
| Idempotentność | każdy rerun przelicza agregat od zera z pliku wejściowego (nigdy nie scala z poprzednim wyjściem); to samo wejście = bit-identyczny plik |

Format pliku — tablica agregatów po jednym na slug z co najmniej jednym przyjazdem,
sortowana po `place_slug`:

```json
[
  { "place_slug": "agroactive-node-14258608599", "stays_count": 12, "last_iso": "2026-08-31" }
]
```

- `place_slug` — slug najemcy (jak w `data/tenants/registry.json`).
- `stays_count` (int) — liczba zweryfikowanych przyjazdów.
- `last_iso` (YYYY-MM-DD|null) — najnowszy `date_in` dla tego sluga.

Prywatność: `guest_ref` jest czytany wyłącznie do walidacji formatu i świadomie
WYRZUCANY — do pliku i logów nie trafia żadne dane gościa. Z tego powodu agregat
jest bezpieczny do commitowania.

## 4. Scalanie i udostępnianie

- Serwer: `GET /api/evidence` (publiczny, bez tokenu) zwraca
  `{ "ceidg": [...] | null, "stays": [...] | null }`. Brak pliku → `null`;
  uszkodzona zawartość jest logowana i degradowana do `null` (jeden zły agregat
  nie wywraca całego payloadu).
- Ranking scala oba agregaty po kluczach miejsca:
  - CEIDG po `place_id` (= `id` miejsca z `data/places.json`);
  - pobyty po `place_slug`, wyliczanym dla miejsca funkcją `tenantSlug`
    (wspólny kontrakt `tools/lib/core.mjs`, serwowany jako `/lib/core.mjs`).
- Strona znosi brak danych bez błędu: brak `/api/evidence` lub brak rekordu =
  „nie-sprawdzane” (CEIDG) / „brak” (pobyty). Tabela renderuje się zawsze.

## 5. Kolumny dowodów w rankingu

| Kolumna | Źródło | Wartości |
|---|---|---|
| Postęp dowodów | warstwa OSM (`contact`, `website`, `fee_pln`) | ✓/– per datum + licznik x/3 |
| CEIDG | `verification-ceidg.json` | `tak` (hit) / `nie` (sprawdzono, brak) / `nie-sprawdzane` (brak rekordu) |
| Pobyty | `verification-stays.json` | `liczba (ostatni DATE)` albo `brak` |

Licznik nad tabelą informuje m.in. o liczbie „miejsc z trafieniem CEIDG”.
Każda wartość przechodzi przez `textContent` (XSS-safe); zero `innerHTML`
i zero inline’owych stylów.

## 6. Stan na 11.12.2026

- `data/verification-ceidg.json` — jeszcze nie istnieje (wymaga tokenu `CEIDG_JWT`;
  bez niego narzędzie kończy się exit 2). Wszystkie miejsca: „nie-sprawdzane”.
- `data/verification-stays.json` — jeszcze nie istnieje (wymaga eksportu CSV z
  recepcji przez `--in=`). Wszystkie miejsca: „brak”.
- Po pierwszej udanej ścieżce oba pliki są commitowane i ranking pokazuje je
  automatycznie, bez restartu serwisu (agregaty są czytane per żądanie).