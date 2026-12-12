# CEIDG — interfejsy danych: wyszukiwarka publiczna, API Hurtowni danych, zrzuty wsadowe

- **Data researchu:** 2026-12-11 (wszystkie sondy „żywe” wykonane tego dnia z sieci projektu)
- **Cel:** druga fala floty — dowody rejestrowe (CEIDG) dla ~138 miejsc z rankingu;
  dopasowanie po nazwie jako PODPOWIEDŃ, nie potwierdzenie statusu prawnego (kontrakt fali).
- **Status:** research zakończony. Wnioski w sekcji 7.

## 0. Podsumowanie executive

1. **Nie ma publicznego, anonimowego REST API wyszukiwania CEIDG.** Jedyna oficjalna droga
   programistyczna to **API v3 Hurtowni danych CEIDG i Biznes.gov.pl** (`dane.biznes.gov.pl`) —
   bezpłatna, ale **nie anonimowa**: konto Biznes.gov.pl + wniosek o uprawnienia + token JWT.
   Zweryfikowano żywo 2026-12-11: zapytanie bez tokenu → `401 Unauthorized`.
2. **Oficjalny pełny zrzut rejestru (CSV/RDF) nie istnieje** — ani w API, ani na dane.gov.pl,
   ani gdziekolwiek indziej oficjalnie. Stare API CEIDG DataStore (`api.ceidg.gov.pl`,
   `datastore.ceidg.gov.pl`) jest wyłączone (NXDOMAIN / timeout, sprawdzone 2026-12-11).
   **Wsadowy offline-match po nazwie drogą oficjalną jest niemożliwy** — trzeba to
   powiedzieć wprost.
3. Publiczna wyszukiwarka internetowa (aplikacja.ceidg.gov.pl) działa **tylko dla ludzi**:
   jest za Akamai, które blokuje klientów nieprzeglądarkowe (HTTP 403 „Access Denied”,
   sprawdzone 2026-12-11 wieloma wariantami nagłówków). Nie ma udokumentowanego publicznego
   JSON-API pod spodem. Automatyzacja przez wyszukiwarkę to ślepa ulica.
4. Dla ~138 nazw przy 1 req/s API v3 mieści się w limitach z dużym zapasem (pełny przebieg
   ~2,3–4,6 min, ~138–276 żądań ≪ 1000 żądań/h). Szczegóły i zabezpieczenia w sekcji 7.

## 1. Publiczny interfejs wyszukiwania (dla człowieka)

| Cecha | Stan |
| --- | --- |
| Adres | `https://aplikacja.ceidg.gov.pl/CEIDG/Index.aspx` (portal przekierowuje z `www.ceidg.gov.pl`), wyszukiwarka: `/CEIDG/CEIDG.Public.UI/Search.aspx` („Przeglądanie wpisów”) |
| Stary adres | `wyszukiwarka.ceidg.gov.pl` — **NXDOMAIN globalnie** (Google DoH, sprawdzone 2026-12-11) |
| Dostęp | bezpłatny, bez logowania (opis RejestrB2B, 2026-07-24, aktualiz. 2026-09-28; link wyszukiwarki obecny w HTML strony głównej ceidg.gov.pl, odczytane 2026-12-11) |
| Kryteria | NIP, REGON, nazwa firmy, imię i nazwisko, kod PKD, adres (województwo…lokal), NIP/REGON spółki cywilnej; opcja „Uwzględnij wykreślone”; wydruk zaświadczenia PDF |
| Technika | ASP.NET WebForms; brak udokumentowanego publicznego API JSON |
| Blokady | Akamai edge: `curl` dostaje **HTTP 403 „Access Denied”** (`errors.edgesuite.net`) nawet z User-Agentem przeglądarki, ciasteczkami sesyjnymi i Refererem; testowane oba warianty ścieżki (większe i małe litery), 2026-12-11 |

**Wniosek:** wyszukiwarka służy do ręcznej weryfikacji pojedynczych wpisów. Nie budujemy na
niej integracji — brak stabilnego maszynowego interfejsu, a obejście blokady WAF narusza
zasady korzystania z serwisu i jest nietrwałe (dokładnie ten sam mechanizm, który odciął
ownera od kafelków OSM: 403 policy przy nieprzeglądarkowym kliencie).

## 2. API v3 Hurtowni danych CEIDG i Biznes.gov.pl — oficjalna droga programistyczna

Dokument źródłowy: „Dokumentacja dla integratorów (API v3) Hurtowni danych CEIDG i
Biznes.gov.pl”, Centrum Informatyki „ZETO” S.A. dla Ministerstwa Rozwoju i Technologii;
wersje 1.0 (2024-10-21) → 1.4 (**2025-11-27**, aktualna). Technologia: .NET Core/OpenAPI,
TLS 1.2; parametry **rozróżniają wielkość liter**. Dane użytkowników korzystających z API są
przechowywane przez **36 miesięcy** (sekcja 2 dokumentacji v1.4).

### 2.1 Środowiska i autoryzacja

| Środowisko | URL bazowy |
| --- | --- |
| Produkcja | `https://dane.biznes.gov.pl/api/ceidg/v3/` |
| Test | `https://test-dane.biznes.gov.pl/api/ceidg/v3/` (stan na 2026-12-11: **brak rezolucji DNS** z naszej sieci; dostępność do potwierdzenia) |

Autoryzacja: **token JWT w nagłówku `Authorization: Bearer <JWT>`**. Droga uzyskania dostępu
(podręcznik użytkownika v1.3 z 2021-01-19; portal akademia.biznes.gov.pl 004856; opis
dane-firm.pl z 2026-08-28 — wszystkie kanały zgadzają się co do istoty):

1. konto na Biznes.gov.pl (logowanie przez `logowanie.biznes.gov.pl`, Keycloak — widoczne
   w skryptach strony Hurtowni danych, odczytane 2026-12-11);
2. wniosek o nadanie uprawnień do Hurtowni danych (uwierzytelnienie profilem zaufanym,
   e-dowodem lub podpisem kwalifikowanym);
3. klucz API mailowo po zarejestrowaniu wniosku, następnie wymiana na token JWT.

Zweryfikowano żywo 2026-12-11: `GET …/api/ceidg/v3/firmy?nazwa=firma` bez tokenu →
`401` z ciałem `{"message":"Unauthorized","http_status_code":401}`. Adres główny `https://dane.biznes.gov.pl/`
→ `302` → strona portalowa (tytuł „Hurtownia danych CEIDG i Biznes.gov.pl”).

### 2.2 Metody (dokumentacja v1.4)

| Metoda | URL (produkcja) | Zwraca |
| --- | --- | --- |
| FIRMY (lista) | `GET /api/ceidg/v3/firmy?<query>` | lista firm wg kryteriów + `count` + linki paginacji |
| FIRMA (szczegóły) | `GET /api/ceidg/v3/firma/{id}` lub `?nip=`, `?regon=`, `?ids[]=` | pełne dane jednej firmy |
| RAPORTY | `GET /api/ceidg/v3/raporty` | lista gotowych raportów (nazwa, id, format `.csv`, data utworzenia) |
| RAPORT | `GET /api/ceidg/v3/raport/{id}` | plik raportu, `application/octet-stream` (ZIP) |
| ZMIANA | `GET /api/ceidg/v3/zmiana?dataod=&datado=` | **tylko identyfikatory** zmienionych wpisów + `count` (zakres ≤ 5 dni — rekomendacja dokumentacji) |
| getRdrInfo | `GET /api/ceidg/v3/getRdrInfo` | informacja RDR — patrz uwaga niżej |

Uwaga o RDR: od 2026-08-17 działa nowe REST API **CEIDG RDR** (Rejestr Działalności
Regulowanej — zezwolenia/koncesje), ogłaszane na gov.pl (2026-08-17). To **inny rejestr** niż
ewidencja JDG; do naszego celu (rozpoznanie podmiotu po nazwie) nie dotyczy, wspominam tylko,
żeby nie mylić go z głównym API.

### 2.3 Parametry metody FIRMY (lista)

Wszystkie parametry listowe powtarzalne (`nip=a&nip=b`); domyślna paginacja: `limit=25`
(wynika z linków paginacyjnych w przykładach dokumentacji).

| Parametr | Zakres |
| --- | --- |
| `nip[]`, `regon[]` | numery NIP / REGON |
| `nip_sc[]`, `regon_sc[]` | numery spółki cywilnej |
| `imie[]`, `nazwisko[]` | imię / nazwisko przedsiębiorcy |
| `nazwa[]` | nazwa firmy |
| `ulica[]`, `budynek[]`, `lokal[]`, `miasto[]`, `powiat[]`, `gmina[]`, `wojewodztwo[]`, `kod[]` | adres działalności |
| `pkd[]` | kod PKD (np. `pkd=9312Z`) |
| `status[]` | `AKTYWNY`, `WYKRESLONY`, `ZAWIESZONY`, `OCZEKUJE_NA_ROZPOCZECIE_DZIALANOSCI`¹, `WYLACZNIE_W_FORMIE_SPOLKI` |
| `dataod`, `datado` | zakres dat rozpoczęcia działalności (`YYYY-MM-DD`) |
| `page`, `limit` | paginacja |

¹ Przypis: oficjalna dokumentacja pisze `…DZIALANOSCI` (bez „L”); poradniki zewnętrzne
podają `…DZIALALNOSCI`. Przed użyciem w drugiej fali zweryfikować wartość w środowisku testowym —
dokumentacja jest źródłem pierwszego rzędu.

### 2.4 Kształt odpowiedzi

`firmy[]`: `id`, `nazwa`, `adresDzialalnosci{ulica,budynek,lokal,miasto,powiat,gmina,wojewodztwo,kod,terc,simc,ulic,…}`,
`wlasciciel{imie,nazwisko,nip,regon}`, `dataRozpoczecia`, `status`, `link`; plus `count` i
`links{next,prev,self,first,last}`.

**Lista nie zawiera PKD, telefonu, e-maila ani strony WWW.** Te pola są w metodzie FIRMA
(szczegóły): m.in. `telefon`, `email`, `www`, `pkd[]`+`pkdGlowny`+`rokPkd`,
`adresDoreczenElektronicznych`, daty zawieszenia/wznowienia/zakończenia/wykreślenia,
`zakazy[]`, `upadlosc`, `zarządcaSukcesyjny`, `kwalifikacjeZawodowe`, `uprawnienia`,
`ograniczenia`. Każdy taki detal = osobne żądanie (wpis po wpisie).

Kody odpowiedzi (wszystkie metody): `200` OK, `204` brak danych dla kryteriów, `400` złe
zapytanie, `401` brak autoryzacji, `403` brak uprawnień, `404` zasób nie istnieje,
`429` zbyt wiele zapytań, `500` błąd serwera. Rozróżniać `204` (pusty wynik filtra) od
`404` (błędny URL/id).

### 2.5 Limity zapytań — ewolucja i stan aktualny

| Wersja dok. | Data | Limity |
| --- | --- | --- |
| v1.1 | 2025-01-14 | **50 żądań / 3 min ORAZ 1000 żądań / 60 min**; przekroczenie progu 50/3 min → przerwa **180 s liczona od ostatniego żądania** (w trakcie przerwy nie wysyłać nic — przedłuża blokadę); zalecony optymalny odstęp **3,6 s** |
| v1.4 | 2025-11-27 | jedyny wymieniony limit: **1000 żądań / 60 min**; `429` nadal kodem odpowiedzi; o zalecanych 3,6 s i przerwie 180 s już nie wspomina |

Zakres limitu (per token vs per IP) dokumentacja niedoprecyzowana — nie zgadywać; traktować
jako limit konta/tokenu i zachować ostrożność. Zmiany limitów między wersjami dokumentacji
(pojawienie się progu 50/3 min w v1.1, jego zniknięcie w v1.4) pokazują, że polityka może się
zmieniać — klient musi reagować na `429`, a nie tylko znać liczby.

### 2.6 Raporty (RAPORTY / RAPORT)

Podręcznik użytkownika v1.3 (2021-01-19): Aplikacja raportowa (raporty własne, eksport,
zadania dystrybucji mailem) + Baza raportów (gotowe, automatycznie generowane wg
harmonogramów np. codziennie/co tydzień; pliki ok. godz. 05:00 ze stanem na koniec poprzedniego
dnia; **retencja zwykle 7 dni**, potem plik znika; wybór formatu; pobieranie przez chipsy w UI
albo methodą RAPORT jako ZIP). Liczba i układ raportów (18 o wnioskach + 18 o zarejestrowanych
działalnościach, głównie per województwo + 5 statystycznych = 41; CSV w ZIP) pochodzi z
poradnika zewnętrznego (dane-firm.pl, 2026-08-28) — podręcznik ich nie wylicza. To przekroje
i statystyki, **nie** pełny zrzut rejestru, i mimo wszystko za murem uprawnień.

## 3. Zrzuty wsadowe (CSV/RDF) — czego NIE MA

**Brak stabilnego, oficjalnego wsadowego dumpu CEIDG — trzeba to powiedzieć wprost.**
Spójne dowody (wszystkie sprawdzone 2026-12-11, jeśli nie podano inaczej):

1. Dokumentacja API v3 (v1.4) nie ma metody eksportu całości rejestru; jedyne masowe kanały
   to raporty tematyczne (sekcja 2.6) i przyrostkowa metoda ZMIANA (same identyfikatory).
2. Ustawa (nowsza treść art. 47 ust. 1, Dz.U. 2026 poz. 507): dane mogą być udostępniane w
   sposób inny niż określony w art. 45 ust. 2 **dopiero po uprzednim ustaleniu z ministrem
   właściwym ds. gospodarki warunków udostępniania** — publicznej drogi masowej nie przewidziano.
   Art. 45 ust. 2: kanał publiczny to strona internetowej CEIDG (+ autoryzowane API).
3. dane.gov.pl, zbiór 646 „Centralna Ewidencja i Informacja o Działalności Gospodarczej”:
   JEDEN zasób, format `html`, treść = skierowanie do Hurtowni danych (`https://dane.biznes.gov.pl`,
   „bezpłatnie… po zalogowaniu się za pomocą konta w Biznes.gov.pl”, otwarta data). Żadnych
   plików dump. Showcase’i = serwisy stron trzecich (ALEO.com itd.).
4. Dawne CEIDG DataStore: `api.ceidg.gov.pl` → **NXDOMAIN** (DoH Google);
   `datastore.ceidg.gov.pl` → rekord A istnieje (194.181.185.71), ale połączenie HTTPS
   kończy się **timeoutem** → usługa faktycznie martwa. brokerdanych.pl (2026-06-11) potwierdza, że
   datastore zostało wyłączone i zastąpione przez Hurtownię danych. Dokumentacja DataStore
   krąży wciąż w sieci (PDF z 2017 na dane.gov.pl) — nie wdrażać.
5. RDF: oficjalnego zrzutu RDF rejestru CEIDG nie znaleziono (szukanie 2026-12-11). Format RDF
   na dane.gov.pl to wyłącznie metadane DCAT zbiorów, nie dane rejestru.

Jedyna realna droga „offline po nazwie” to bazy komercyjne (dane-firm.pl, brokerdanych.pl,
rejestrb2b.pl — budują je z tych samych rejestrów): płatne, nieoficjalne, a po stronie
odbiorcy ciążą obowiązki RODO (art. 14) wobec danych jednoosobowych działalności.

## 4. Ramy prawne (stan grudzień 2026)

- Ustawa bazowa: **ustawa z 6 marca 2018 r. o CEIDG i Punkcie Informacji dla Przedsiębiorcy**
  (t.j. Dz.U. 2026 poz. 30).
- **Ustawa z 13 marca 2026 r.** (Dz.U. 2026 poz. 507, ogłoszona **13 kwietnia 2026** —
  nagłówek PDF, api.sejm.gov.pl): art. 31 ust. 1 — wejście w życie po upływie 6 miesięcy
  od ogłoszenia, czyli **od 14 października 2026**; wyjątki m.in. nowa treść art. 43 ust. 1
  (pkt 43 lit. a) — **od 1 listopada 2026**; pozostałe przepisy dużej części nowelizacji —
  1 listopada 2028. Obie daty (14.10 i 1.11) już minęły — reżim obowiązuje.
- Co to zmienia praktycznie (treść art. 43 w brzmieniu noweli, zweryfikowana w tekście
  Dz.U. 2026 poz. 507):
  - **dane kontaktowe** (e-mail — art. 5 ust. 1 pkt 6b; strona WWW i telefon — pkt 7) są
    udostępniane **tylko jeżeli wnioskodawca wyraził zgodę** (nowy art. 43 ust. 1a, od
    14.10.2026) — zamiast wcześniejszego modelu „dopóki nie sprzeciwi się”;
  - PESEL, data urodzenia i unikalny identyfikator e-ID UE: nigdy (art. 43 ust. 1);
  - przedsiębiorca może wystąpić do ministra o niepublikowanie danych kontaktowych
    (art. 43 ust. 1b–1c, decyzja administracyjna);
  - publikacja na stronie CEIDG z wyjątkiem danych nieudostępnianych (art. 45 ust. 2).
- Konsekwencja dla drugiej fali: **trafienie w CEIDG może nie mieć pól kontaktowych** — to
  normalne na mocy ustawy, nie błąd integracji. Trafienie = flaga podpowiedzi (kontrakt floty).
- Wykorzystanie marketingowe: art. 398 ust. 1 Prawa komunikacji elektronicznej — zgoda
  odbiorcy na przesyłanie informacji handlowej (także wobec przedsiębiorców); ponowne
  wykorzystanie danych osobowych → obowiązek informacyjny RODO art. 14.

## 5. Przykłady curl

Bez tokenu — zachowanie zaobserwowane 2026-12-11 (produkcyjne API żyje, wymaga autoryzacji):

```bash
# Observed live on 2026-12-11: HTTP 401 {"message":"Unauthorized","http_status_code":401}
curl -sS 'https://dane.biznes.gov.pl/api/ceidg/v3/firmy?nazwa=Agrocamping'
```

Wzorce z dokumentacji v1.4 (endpoint produkcyjny; token po uzyskaniu uprawnień):

```bash
# Search by name(s); case-sensitive params; paginate via returned links
curl -sS -G 'https://dane.biznes.gov.pl/api/ceidg/v3/firmy' \
  --data-urlencode 'nazwa[]=Agro Camping' \
  --data-urlencode 'status[]=AKTYWNY' \
  --data-urlencode 'limit=25' --data-urlencode 'page=0' \
  -H "Authorization: Bearer $CEIDG_JWT"

# Full record details (PKD, phone, email, www) — one request per entry
curl -sS "https://dane.biznes.gov.pl/api/ceidg/v3/firma/$ENTRY_ID" \
  -H "Authorization: Bearer $CEIDG_JWT"

# Incremental changes since date (IDs only); recommended window <= 5 days
curl -sS -G 'https://dane.biznes.gov.pl/api/ceidg/v3/zmiana' \
  --data-urlencode 'dataod=2026-12-01' \
  -H "Authorization: Bearer $CEIDG_JWT"
```

Wsadowy przebieg dla listy nazw (138 pozycji), jeden rytm 1 req/s, obsługa 429:

```bash
#!/usr/bin/env bash
# Batch lookup of ~138 names against CEIDG HD API v3.
# One-shot pace of 1 req/s is fine for this volume (see section 7).
set -euo pipefail
: "${CEIDG_JWT:?export CEIDG_JWT first}"
mkdir -p results
i=0
while IFS= read -r name; do
  i=$((i + 1))
  out=$(printf 'results/%03d.json' "$i")
  code=$(curl -sS -G 'https://dane.biznes.gov.pl/api/ceidg/v3/firmy' \
    --data-urlencode "nazwa[]=$name" -o "$out" -w '%{http_code}' \
    -H "Authorization: Bearer $CEIDG_JWT" || true)
  case "$code" in
    200|204) : ;;            # 204 = no entry matched these criteria
    429)     echo "rate-limited; backing off 180s" >&2; sleep 180 ;;
    *)       echo "unexpected $code for '$name'" >&2 ;;
  esac
  sleep 1
done < names.txt
```

Uwaga: semantyka `nazwa[]` (dokładne vs zawieranie) nie była testowalna bez tokenu — zweryfikować
w środowisku testowym przed drugą falą; przy niepewności traktować wynik listy jako kandydata
i potwierdzać metodą FIRMA po `id`.

## 6. Weryfikacja żywa — dziennik sond (2026-12-11)

| Sonda | Wynik |
| --- | --- |
| `GET https://dane.biznes.gov.pl/api/ceidg/v3/firmy?nazwa=firma` (bez tokenu) | `401`, ciało `{"message":"Unauthorized","http_status_code":401}` |
| `GET https://dane.biznes.gov.pl/` | `302` → `…/pl/portal/034872` (portal Hurtowni danych; logowanie Keycloak `logowanie.biznes.gov.pl`) |
| `GET https://test-dane.biznes.gov.pl/api/ceidg/v3/firmy` | **brak rezolucji DNS** z tej sieci (środowisko testowe niedostępne stąd) |
| `www.ceidg.gov.pl` → `aplikacja.ceidg.gov.pl/CEIDG/Index.aspx` | `200`, HTML portalu; linki: wyszukiwarka `CEIDG.Public.UI/Search.aspx`, `dane.biznes.gov.pl`, `akademia.biznes.gov.pl/rdr/` |
| `aplikacja.ceidg.gov.pl/CEIDG/CEIDG.Public.UI/Search.aspx` (+ wariant małych liter, UA przeglądarki, ciasteczka, Referer) | `403 Access Denied` (Akamai, `errors.edgesuite.net`) — we wszystkich wariantach |
| DoH Google: `wyszukiwarka.ceidg.gov.pl`, `api.ceidg.gov.pl` | **NXDOMAIN** (Status 3) |
| `datastore.ceidg.gov.pl` | DNS OK (194.181.185.71), HTTPS **timeout** |
| `api.dane.gov.pl/1.4/datasets/646…/resources` | 1 zasób, format `html` = wskaźnik do Hurtowni danych; showcase'y = serwisy stron trzecich |
| `pliki.biznes.gov.pl` — paczka dok. API HD v3 (2026-04-22) | PDF „…integratorów v1.4” (2025-11-27) + `API HD v3.json` (OpenAPI; server = produkcja; ścieżki: /firma, /firma/{id}, /firmy, /getRdrInfo, /raport/{id}, /raporty, /zmiana) |
| PDF ustawy z 13.03.2026 (api.sejm.gov.pl/eli/acts/DU/2026/507/text.pdf) | nagłówek Dz.U. 13.04.2026 poz. 507; art. 31: wejście 6 mies. (→14.10.2026), wyjątek art. 43 ust. 1 → 1.11.2026 |

## 7. Wniosek rekomendacyjny: ~138 nazw przy 1 req/s

**Droga: API v3 Hurtowni danych (jedyna oficjalna i stabilna). Dump wsadowy odpada —
oficjalnie nie istnieje (sekcja 3).**

Rachunek dla 138 nazw:

- 138 × `firmy?nazwa[]=<nazwa>` ≈ 138 żądań ≈ **2,3 minuty** przy 1 req/s;
- opcjonalnie 138 × `firma/{id}` po szczegóły (PKD/status/daty) ≈ kolejne 2,3 min;
- razem ~138–276 żądań — **daleko poniżej** limitu 1000 żądań/60 min (v1.4).

 Ale tempo ma znaczenie przy starszym reżimie limitów: przy 1 req/s w oknie 3 minut zmieści
 się ~138 żądań, czyli więcej niż próg 50/3 min z dokumentacji v1.1 — jeśli serwer nadal go
 egzekwuje, pojawią się `429` i prerwywy po 180 s. Wersja v1.4 wymienia już tylko limit
 1000/60 min, a zalecany w v1.1 odstęp 3,6 s = dokładnie 1000 żądań/h. Dlatego:

1. **Przebieg jednorazowy (nasz przypadek, 138 nazw):** przy 1 req/s całość trwa ~2,3–4,6
   minuty; jeśli serwer nadal egzekwuje stary próg 50/3 min, przebieg dobiegnie końca z
   przymusowymi przerwami po 180 s. Tempo 3,6–4 s (~8–9 minut na wszystkie 138 nazw)
   eliminuje to ryzyko zupełnie i nadal jest trywialnie kosztowne.
2. **Co klient musi obsługiwać:** `429` → backoff ≥ 180 s i w trakcie przerwy nie wysyłać
   żądań (przerwa liczona od ostatniego żądania — zachowanie z dok. v1.1); `204` ≠ `404`;
   paginacja po zwróconych linkach; zapisywać `id`, `nip`, `regon`, `status`,
   `dataRozpoczecia`.
3. **Utrzymane tempo 1 req/s nie nadaje się do długiej pracy** (monitoring, cykliczne
   odświeżanie): 1 req/s = 3600 żądań/h, czyli limit 1000/h wyczerpie się po ~17 minutach.
   Do przyrostowego odświeżania służy metoda ZMIANA (zakres ≤ 5 dni) w tempie ≥ 3,6 s.
4. **Matchowanie po nazwie:** nazwa JDG = imię i nazwisko właściciela (czasem z frazą
   opisową) — normalizować diakrytyki, wielkość liter i spacje; jeśli mamy NIP lub REGON
   z innych dowodów, odpytywać nimi (identyfikatory są jednoznaczne); trafienie zapisywać
   jako kandydata z `id` wpisu do audytu. **Trafienie CEIDG = podpowiedź, nie potwierdzenie
   statusu prawnego** (kontrakt floty).
5. **Dane kontaktowe** mogą być po prostu puste (reżim zgody obowiązuje od 14.10.2026) —
   nie traktować braku e-mailu/telefonu jako braku rejestru.
6. **Warunek blokujący:** wniosek o uprawnienia do Hurtowni danych (konto Biznes.gov.pl,
   profil zaufany/e-dowód/podpis kwalifikowany, klucz API → JWT). Bez tego zero dostępu —
   złożyć wniosek jak najwcześniej; do czasu jego rozpatrzenia druga fala może pracować na
   innych dowodach (zdjęcia, strona, OSM), a CEIDG dołączyć, gdy token będzie.
7. **Środowisko testowe** (`test-dane.biznes.gov.pl`) było dziś niedostępne (brak DNS) z
   naszej sieci — przed implementacją sprawdzić z innego połączenia; semantykę `nazwa[]`
   zweryfikować testowo, zanim uzna się ją za dokładną.

## 8. Źródła

Pierwszego rzędu (oficjalne; wszystkie użyte 2026-12-11):

1. „Dokumentacja dla integratorów (API v3) Hurtowni danych CEIDG i Biznes.gov.pl”,
   Centrum Informatyki „ZETO” S.A. / MRiT — wersja 1.4 z **2025-11-27** (pobrana z paczki
   `pliki.biznes.gov.pl/akademia/20260422/Dokumentacja_dla_integratorow_API_HD_v3.7z`;
   wcześniejsze wersje 1.0–1.3: 2024-10-21, 2025-01-14, 2025-02-21, 2025-05-29 — historia
   wersji w dokumencie). Endpointy, parametry, kody, limity v1.1 vs v1.4.
2. „Podręcznik użytkownika Hurtowni danych CEIDG i Biznes.gov.pl” v1.3 z **2021-01-19**
   (`pliki.biznes.gov.pl/akademia/Hurtownia_danych/Instrukcja_uzytkownika_Hurtowni_danych.pdf`).
3. Ustawa z **13 marca 2026 r.** o zmianie ustawy o CEIDG i PIP, Dz.U. **2026 poz. 507**
   (ogłoszona 13 kwietnia 2026) — `api.sejm.gov.pl/eli/acts/DU/2026/507/text.pdf`;
   ustawa bazowa: z 6 marca 2018 r. (t.j. Dz.U. 2026 poz. 30).
4. Portal dla integratorów: `akademia.biznes.gov.pl/portal/004856` (odczyt 2026-12-11) —
   lista dokumentów integracyjnych, w tym schemat wniosku CEIDG-1 v1.3.3 z adnotacją
   14.10.2026 (`CEIDG-1_3.3_14102026_06112026.xsd`).
5. gov.pl, „Nowe API CEIDG RDR w technologii REST już dostępne”, **2026-08-17**
   (REST API Rejestru Działalności Regulowanej — inny rejestr niż ewidencja JDG).
6. Własne sondy żywe — sekcja 6 (działania wykonane 2026-12-11).

Drugiego rzędu (poradniki rynkowe; traktowane jako pomocnicze, spójne z oficjalnymi):

7. dane-firm.pl, „Jak pobrać dane z CEIDG — raporty, API i limity”, aktualizacja
   **2026-08-28** — liczba raportów (41), obsługa 429, filtry, metoda zmian.
8. brokerdanych.pl, „CEIDG: jak pobrać dane (Hurtownia danych i API)”, **2026-06-11** —
   potwierdzenie wyłączenia datastore.ceidg.gov.pl.
9. RejestrB2B, „Wyszukiwarka CEIDG”, opub. **2026-07-24**, aktualiz. **2026-09-28** —
   opis aktualnej wyszukiwarki na aplikacja.ceidg.gov.pl (kryteria, „Uwzględnij wykreślone”,
   wydruk PDF).
10. api.dane.gov.pl — metadane zbioru 646 (zasób = wskaźnik HTML do Hurtowni danych;
    zapytanie 2026-12-11).

*Zastrzeżenie: to nie jest porada prawna; przed drugą falą sprawdzić aktualne brzmienie
ustawy i regulaminów usług (biznes.gov.pl) oraz upewnić się, że cel użycia (dowody
rejestracyjne dla rankingu, wewnętrznie) mieści się w warunkach ponownego wykorzystania.*