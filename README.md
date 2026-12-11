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

## Roadmap

| Faza | Czas | Cel | Bramka wyjścia |
|---|---|---|---|
| F0 Koncepcja | 12.2026 | repo, model, mapa finansowań, wniosek inkubacyjny | wniosek w LSI PARP złożony |
| F1 Inkubacja | 01–06.2027 | MVP mapy i rankingu, 5 rozmów z klientami, rejestracja spółki | Raport z inkubacji |
| F2 MVP Polska | 2027 | 500 miejsc, 100 zweryfikowanych biznesów, 25 płatnych profili | przychód pokrywa hosting |
| F3 Przychód | 2027–2028 | prowizja od rezerwacji, pakiet dla gmin | 250 profili, 1 gmina |
| F4 Region | 2028 | Litwa, Łotwa, Rumunia; drony i rolnictwo jako drugi produkt | 3 rynki, 2 produkty |
| F5 Skala | 2029 | Bałkany, sieć partnerów, franczyza danych | przychód z 3 rynków pokrywa koszty zespołu |

## Start w Polsce

Przegląd ścieżki wejścia na rynek: [`docs/market/entry-review.md`](docs/market/entry-review.md).
Drony i rolnictwo: [`docs/market/drones-agriculture.md`](docs/market/drones-agriculture.md).

## Strona

Statyczna wizytówka: [`site/index.html`](site/index.html). Otwiera się bez serwera i bez
zależności zewnętrznych.

## Demo i zrzuty

Demo produktu działa bez serwera: [`site/demo.html`](site/demo.html). Pokazuje trzy
funkcje na danych syntetycznych: mapa miejsc z warstwą prawną, ranking small tourism i
indeks popytu dla gminy. Otwórz plik w przeglądarce.

Zrzuty (PNG): [`01-strona-zapowiedz.png`](docs/screenshots/01-strona-zapowiedz.png),
[`02-demo-mapa.png`](docs/screenshots/02-demo-mapa.png),
[`03-demo-ranking.png`](docs/screenshots/03-demo-ranking.png),
[`04-demo-indeks-popytu.png`](docs/screenshots/04-demo-indeks-popytu.png).

## English summary

agrocamping.net is a network for campers and wild-campers in Eastern Europe: a campsite
map, a trust ranking of small-tourism businesses, and an onboarding service that brings
those businesses online. Run by Allenstein Computing (Olsztyn, Poland). Concept and grant
drafts live in `docs/`.
