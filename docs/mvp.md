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
