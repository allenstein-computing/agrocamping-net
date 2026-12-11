# Harmonogram: dotacje, spółka, produkt

Wersja 0.1, 2026-12-11. Odczyt terminów źródeł: 2026-12-11. Daty spoza odczytu źródła
są szacunkami i mają dopisek „szacunek”.

## 1. Wykres Gantta

```mermaid
gantt
    title Harmonogram wniosków i kroków (2026-2029)
    dateFormat YYYY-MM-DD
    axisFormat %m.%Y
    section Finanse
    Pożyczki BGK i BUR (tryb ciągły)      :active, fin, 2026-12-11, 2027-12-31
    Okno pożyczki PARP (do I kw. 2029)    :parp, 2026-12-11, 2029-03-31
    Nabory LGD — ramowy harmonogram opub. 12.2026 :milestone, lgd, 2027-03-31, 0d
    section Spółka
    Rejestracja KRS i NIP (I kw. 2027)    :milestone, krs, 2027-03-31, 0d
    section Dotacje
    Przygotowanie wniosku inkubacyjnego   :incprep, 2027-01-01, 2027-04-30
    Wniosek inkubacyjny Unicorn Hub       :crit, inc, 2027-04-30, 2027-05-10
    Termin naboru Unicorn Hub             :milestone, unic, 2027-05-10, 0d
    Inkubacja (szacunek 6-12 mies.)       :incub, 2027-06-01, 2028-03-31
    Wniosek FEPW IIa (nabór nieogłoszony) :crit, ii, 2028-04-01, 2028-09-30
    section Produkt
    MVP mapy i rankingu (szacunek)        :mvp, 2027-06-01, 2027-12-31
    5 rozmów z klientami                  :kliec, 2027-06-01, 2027-09-30
```

## 2. Kalendarz operacyjny

| Miesiąc | Działanie | Podstawa |
|---|---|---|
| 12.2026 | zapis do BUR (Techpal): szkolenie i doradztwo PS WPR | [`../market/region-other.md`](../market/region-other.md) |
| 12.2026 – 01.2027 | wniosek o pożyczkę BGK w trybie ciągłym (płynność) | [`../grants/application-loan-bgk.md`](../grants/application-loan-bgk.md) |
| I kw. 2027 | odczyt dat naborów LGD na stronach LGD (ramowy harmonogram opublikowany 2026-12-11); kontrola warunku gminy wiejskiej | [`../market/region-other.md`](../market/region-other.md) |
| I kw. 2027 | rejestracja spółki: KRS, NIP | [`application-incubation.md`](../grants/application-incubation.md) |
| 01.2027 | furtka naborów FEM 11.01–11.03: partnerstwo z gminą lub NGO | [`../market/region-fem-wm.md`](../market/region-fem-wm.md) |
| do 10.05.2027 | wniosek inkubacyjny Unicorn Hub edycja II w LSI PARP | [`application-incubation.md`](../grants/application-incubation.md) |
| 06.2027 – 2028 | inkubacja (szacunek 6–12 mies.); MVP mapy i rankingu | [`application-incubation.md`](../grants/application-incubation.md) |
| po inkubacji | wniosek FEPW Komponent IIa; datę naboru podać po ogłoszeniu | [`application-fepw.md`](../grants/application-fepw.md) |
| do I kw. 2029 | okno pożyczki PARP cyfrowa/zielona (serwerownia ≥ 2,5 mln zł) | [`application-loan-parp.md`](../grants/application-loan-parp.md) |

## 3. Bramki faz (z README)

F0 koncepcja 12.2026 → F5 skala 2029. Bramka F5: przychód z 3 rynków pokrywa koszty
zespołu. Szczegóły progresu faz: [`../../README.md`](../../README.md), sekcja Roadmap.

## 4. Braki

- `[DO ODCZYTU]`: termin naboru FEPW IIa po inkubacji (nabór nieogłoszony).
- `[DO ODCZYTU]`: daty naborów LGD na stronach poszczególnych LGD (harmonogram ramowy
  opublikowany 2026-12-11).
- `[DO USTALENIA]`: data rejestracji spółki (zależna od regulaminu platformy).