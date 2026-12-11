# Badanie ruchu turystycznego: Polska i internet

Wersja 0.1, 11.12.2026. Moduł rozszerzający panel recepcji AgroCamping.

## 1. Produkt bazowy

Produktem do wniosku jest **panel recepcji** — działający system kempingu AgroCamping
Olsztyn: rezerwacje, przyjazdy i wyjazdy, goście, kasa, kalendarz, zapytania, finanse dnia.
Pod dotację produkt jest **modyfikowany**, nie budowany od zera: dochodzi moduł pomiaru
ruchu turystycznego (R1–R4) i warstwa sieci agrocamping.net.

## 2. Źródła danych o ruchu

| Nr | Źródło | Co mierzy | Częstość | Uwaga |
|---|---|---|---|---|
| R1 | Panel recepcji (dane własne) | obłożenie, przyjazdy, długość pobytu, pochodzenie gościa (kraj), kanał rezerwacji | dzienna | dane miejsca, bez danych osobowych gości |
| R2 | Ruch na stronie i mapie | odsłony kart miejsc, wyszukiwania, trasy, konwersja do kontaktu | dzienna | analityka bez cookies, zdarzenia zagregowane |
| R3 | Sygnały wyszukiwania | zapytania o miejsca i regiony (Google Trends, Search Console, podpowiedzi) | tygodniowa | dane publiczne i własne konto |
| R4 | Sygnały sieci | aktywność grup kamperowych, zgłoszenia miejsc, komentarze | dzienna | tylko treści publiczne, bez profili osób |

`[DO ODCZYTU]`: warunki API Google Trends i Search Console, limity; licencja danych OSM.
`[DO USTALENIA]`: dostęp do danych GUS o ruchu turystycznym w regionie.

## 3. Metoda

**Indeks popytu turystycznego** — jedna liczba dzienna dla regionu:

1. Normalizacja każdego źródła (R1–R4) do skali 0–100 względem mediany sezonu.
2. Fuzja: model regresji z cechami sezonowymi (dzień tygodnia, święta, pogoda).
3. Wynik: prognoza obłożenia na 7 i 30 dni z przedziałem błędu.
4. Walidacja na danych panelu recepcji z sezonów poprzednich.

Innowacja metody: mikro-dane z recepcji (dotąd niedostępne publicznie) łączą się z sygnałami
online. Gmina i LGD dostają wskaźnik popytu bez własnych badań; kemping dostaje prognozę cen
i obsady.

## 4. Ograniczenia

- Dane recepcji dotyczą 1 obiektu; uogólnienie wymaga min. 10 obiektów partnerskich.
- Sygnały online są proxy, nie pomiarem; model musi podawać błąd, nie tylko liczbę.
- RODO: brak danych osobowych gości; tylko agregaty dzienne. Publikacja tylko po agregacji
  (próg: min. 5 obiektów w grupie).

## 5. Zakres modyfikacji panelu (pod dotację)

| Nr | Modyfikacja | Wynik |
|---|---|---|
| M1 | Warstwa analityki: agregaty dzienne, eksport | raport dzienny bez danych gości |
| M2 | Moduł R2: zdarzenia na stronie i mapie | licznik odsłon kart miejsc |
| M3 | Moduł R3/R4: zbieracz sygnałów | tabela tygodniowa |
| M4 | Indeks popytu: model i prognoza | liczba + przedział błędu |
| M5 | Panel dla gminy/LGD: widok regionu | strona z indeksem |

Wskaźniki: [`grants/kpi.md`](grants/kpi.md).
