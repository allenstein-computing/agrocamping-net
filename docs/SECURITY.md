# Bezpieczeństwo — agrocamping.net MVP

Dokument opisuje kontrole bezpieczeństwa wbudowane w serwer (`web/server.mjs`) i panel
recepcji. Nie dubluje `docs/TENANTS.md` (tam jest proces zarządzania najemcami); tu jest
wyłącznie warstwa zabezpieczeń.

## Zaimplementowane kontrole

### Hasła
- Hasła najemców **nigdy** nie są przechowywane w jawnej postaci w repozytorium.
- W `data/tenants/secrets.json` (spoza gita, gitignored) zapisany jest wyłącznie hash
  `crypto.scryptSync` (Node stdlib) z losową solą; porównanie przy logowaniu używa
  `safeEqual` z `tools/lib/core.mjs` (porównanie bez wczesnego wyjścia).
- Plaintext hasła pojawiają się wyłącznie na `stdout` przy ręcznym bootstrapie
  (`tools/provision-tenants.mjs`) — nigdy w plikach, logach ani odpowiedziach HTTP.

### Sesje
- Po poprawnym loginie serwer ustawia cookie sesyjne: `HttpOnly`, `SameSite=Strict`,
  TTL 8 godzin. Ciasteczko nie jest dostępne dla skryptów strony.
- `GET /api/session` pozwala front-endowi sprawdzić stan zalogowania bez wysyłania haseł.
- `POST /api/logout` unieważnia sesję po stronie serwera.

### Rate limit logowania
- Ponad 5 nieudanych prób na slug w oknie 10 minut (600 s); po przekroczeniu serwer
  zwraca `429` z nagłówkiem `Retry-After: 600` (odpowiedź bez haszowania — tanie odrzucenie).
- Limiter działa per slug (per najemca), licznik wygasa sam po oknie.

### CSRF
- Każde modyfikujące żądanie (`POST`/`DELETE`) musi nieść nagłówek
  `X-Requested-With: fetch`; brak nagłówka => `403`. To bariera przeciw simple-request
  CSRF (przeglądarka nie doda/go automatycznie z innej domeny).
- Cookie jest dodatkowo `SameSite=Strict`, co odcina ciasteczko przy nawigacji
  z zewnętrznej strony.

### Content Security Policy i nagłówki
Każda odpowiedź niesie politykę CSP **bez `unsafe-inline`** (styl strict):
- `Content-Security-Policy`: `default-src 'self'; script-src 'self' https://unpkg.com;
  style-src 'self' https://unpkg.com; img-src 'self'; connect-src 'self';
  frame-ancestors 'self'; base-uri 'self'`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: same-origin`
- `X-Frame-Options: SAMEORIGIN`

Wyjątek od `'self'` jest jeden i wynika z zależności front-endu:

- `https://unpkg.com` w `script-src` i `style-src` — Leaflet ładowany z CDN wyłącznie na
  `/mapa.html` (jedna strona z unpkg; style stron leżą w zewnętrznych plikach CSS
  `web/css/` i `site/css/`, nie ma bloków `<style>` inline).

Kafelki OSM nie wymagają już wyjątku w `img-src`: od rundy 2026-12-11 serwowane są
same-origin trasą `/tiles/<z>/<x>/<y>.png` (proxy z dyskowym cache'em, opis niżej).

Rozszerzanie tej listy o kolejne domeny wymaga uzasadnienia na poziomie jak wyżej;
powrót `unsafe-inline` złamałby politykę — testy CSP pilnują jej braku.

### XSS
- Wszystkie ciągi pochodzące od użytkownika trafiają do DOM wyłącznie przez
  `textContent` lub `escapeHtml` z `tools/lib/core.mjs`. Serwer przechowuje i zwraca
  wartości dosłownie (JSON), a renderowaniem zajmuje się UI.

### Walidacja wejścia
- `POST/DELETE`: wyłącznie `Content-Type: application/json`, ciało <= 64 KB
  (większe => `413`), nagłówek `X-Requested-With: fetch` (inaczej `403`).
- Daty przyjazdów: format ISO `RRRR-MM-DD` oraz reguła `date_out >= date_in`
  (spójna z `validateTenant` w `core.mjs`); naruszenie => `400` i brak zapisu.
- Dane miejsc i najemców przechodzą walidację schematu z `core.mjs` przed zapisem.

### Ochrona ścieżek (path traversal)
- Trasa statyczna normalizuje ścieżkę (`path.normalize`) i wymaga prefiksu katalogu
  `web/`; próby wyjścia poza katalog (np. `/..%2f..%2fetc/passwd`) kończą się błędem
  bez ujawniania treści spoza korzenia aplikacji.

### Stan w gicie
- `.gitignore` wyłącza: `data/tenants/state/`, `data/tenants/secrets.json`,
  `data/cache/`, `data/submissions/`, `*.local.json`, `node_modules/`,
  `__pycache__/`. Sekrety, stan najemców, cache kafelków i zgłoszenia onboardingu nigdy
  nie trafią do repozytorium.

### Runda 2026-12-11: proxy kafelków, zgłoszenia, ustawienia

- **Proxy kafelków OSM (`GET /tiles/<z>/<x>/<y>.png`)** — kafelki serwuje serwer z
  identyfikowalnym `User-Agent: agrocamping-net-demo/1.0 (kontakt@agrocamping.net)` oraz
  nagłówkiem `Referer`, zgodnie z polityką użycia kafelków OSM (przeglądarka ownera
  dostawała `403 tile usage policy`). Pobrane kafelki trafiają na dysk do
  `data/cache/tiles/<z>/<x>/<y>.png` (gitignored) i są wydawane z
  `Cache-Control: public, max-age=604800`; odpowiedzi negatywnych (błąd upstreamu,
  timeout 10 s) NIE cachujemy, a błędy logujemy na stdout bez sekretów. Walidacja
  zakresów (z 0..18, x/y całkowite < 2^z) odbywa się przed jakimkolwiek zapytaniem
  upstream; deduplikacja równoległych miss'ów po kluczu kafelka. Atrybucja
  „&copy; OpenStreetMap contributors" pozostaje po stronie klienta (warstwa Leaflet).
- **Zgłoszenia onboardingu (`POST /api/profiles`)** — zgłoszenia meta-bezplikowe zapisywane
  są lokalnie w `data/submissions/<iso-ts>-<slug>.json` (gitignored); treść zgłoszeń nigdy
  nie trafia do repozytorium. Walidacja: nazwa biznesu wymagana; e-mail sprawdzany formatem,
  jeśli podany; zdjęcia wyłącznie jako metadane `{name,size,type}[]`; kalendarz jako płaska
  tablica wartości logicznych o długości ≤ 28.
  Limit 10 zgłoszeń/godz./IP (licznik w pamięci, jak rate limit logowań). Odczyt listy
  (`GET /api/profiles`) wymaga nagłówka `X-Admin-Token` zgodnego ze zmienną środowiskową
  `AGRO_ADMIN_TOKEN` (brak zmiennej => `503`, niezgodny token => `401`) i zwraca wyłącznie
  id+name+date, bez treści zdjęć.
- **Ustawienia najemcy (`PATCH /api/tenant/:slug/settings`)** — modyfikacja wyłącznie przy
  aktywnej sesji właściciela danego sluga (brak sesji => `401`, sesja innego najemcy =>
  `403`); pola ograniczone do `currency` (dozwolone: PLN|EUR) i `night_price` (liczba od 0
  do 100000 lub null); pozostałe pola body są ignorowane (biała lista).

## Jawne ograniczenia (świadomie przyjęte w MVP)

1. **Brak TLS** — serwer nasłuchuje na `http://localhost:8787`. Cookie sesyjne nie jest
   oznaczone `Secure`. W/demo lokalnym to akceptowalne; na produkcji wymagany jest
   reverse proxy z HTTPS i flagą `Secure`+`HttpOnly` przy cookie.
2. **Brak tokena CSRF** — obrona opiera się na parze `SameSite=Strict` + wymagany
   nagłówek `X-Requested-With: fetch`, a nie na pojedynczym tokenie anty-CSRF w sesji.
3. **Rate limit w pamięci** — liczniki nieudanych logowań żyją w procesie i zerują się
   po restarcie serwera; brak trwałego store (Redis itp.). Dla jednego procesu
   demo-hostingu to wystarczające; przy skalowaniu potrzebny jest współdzielony limiter.
4. **Ręczny bootstrap haseł** — nie ma automatycznego resetu hasła ani formularza rejestracji;
   admin provisionuje najemców skryptem, a plaintext podaje jednorazowo na stdout.
5. **Dane demonstracyjne** — wpisy demonstracyjne mają `seeded: true` i nazwę
   „Dane demonstracyjne”; nie są to prawdziwe kempingi ani weryfikacje prawne.
   Nie prezentujemy ich jako wiarygodnych danych produkcyjnych.
6. **Fail-closed przy korupcji stanu najemcy** — gdy JSON w `data/tenants/state/<slug>.json`
   nie da się odczytać lub nie przechodzi walidacji, serwer NIE rekonstruuje cicho stanu
   z rejestru (rekonstrukcja udawałaby utratę danych za normalne działanie). Zamiast tego
   endpointy danego najemcy zwracają `503`, błąd trafia do logów serwera, a obok uszkodzonego
   pliku zostawiana jest (best-effort) kopia `data/tenants/state/<slug>.json.corrupt-<znacznik-czasu>`.
   Ceną jest chwilowa niedostępność panelu do czasu ręcznego przywrócenia (procedura w
   [`TENANTS.md`](TENANTS.md)); korzyścią jest jawność każdej utraty danych.

## Testy

Cały zestaw uruchamiamy globem (cudzysłowiamy, żeby shell nie rozwijał wzorca):

```sh
node --test 'web/test/*.test.mjs'
```

Forma z katalogiem (`node --test web/test/`) NIE działa na Node v22 (Artix): runner
traktuje wtedy ścieżkę jak pojedynczy moduł do załadowania i kończy się błędem
`MODULE_NOT_FOUND` („Cannot find module …/web/test”), bo katalogu nie da się require'ować
jako modulu. Glob jawnie wybiera tylko pliki testowe — helpery bez suffiksu `.test.mjs`
są pomijane.

Zestaw `web/test/` (m.in. `security.test.mjs`) weryfikuje: 401 bez sesji, 401 przy złym
haśle, 429 po 5 nieudanych, poprawny login z ciasteczkiem HttpOnly/SameSite=Strict, 403
bez `X-Requested-With`, 400 przy `date_out < date_in` bez zapisu, 413 przy ciele > 64 KB,
blokadę traversalu, obecność nagłówków bezpieczeństwa (nosniff, CSP `default-src 'self'`,
X-Frame-Options), politykę CSP bez `unsafe-inline` i z `unpkg.com` w `script-src`,
korumpowany stan najemcy (po zdarzeniu `GET /api/tenant/:slug` >= 500, kopia `.corrupt-*`
istnieje, rejestr nietknięty, a po przywróceniu JSON-a endpoint znowu 200) oraz dosłowne
echo pola tekstowego (brak renderingu po stronie serwera).
