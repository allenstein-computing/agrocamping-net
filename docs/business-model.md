# Model biznesowy

Wersja 0.1, 11.12.2026. Kwoty netto. Kurs EUR: `[DO USTALENIA: kurs NBP w dniu wyceny]`.

## 1. Strumienie przychodu

| Nr | Strumień | Kto płaci | Cena | Kiedy |
|---|---|---|---|---|
| P1 | Profil rozszerzony (zdjęcia, kalendarz, rezerwacja) | Właściciel miejsca | 39 zł/mies. albo 390 zł/rok | od 1. sezonu |
| P2 | Pozycja w rankingu z odznaką „zweryfikowany” | Właściciel biznesu | 99 zł/rok | po weryfikacji |
| P3 | Prowizja od rezerwacji | Właściciel miejsca | 7 % wartości | od fazy płatności |
| P4 | Afiliacja (sprzęt, ubezpieczenie, wypożyczalnie) | Partner | `[DO USTALENIA]` | od 2. roku |
| P5 | Pakiet dla gminy albo LGD (warstwa turystyczna) | Samorząd | `[DO USTALENIA]` | od 2. roku |

Zasada: kamperowiec nie płaci za mapę. Płaci biznes, który chce być widoczny i wiarygodny.
Płatna pozycja w rankingu NIE podnosi oceny; kupuje widoczność, nie punkt.

## 2. Koszty

| Pozycja | Miesięcznie | Uwaga |
|---|---|---|
| Hosting i domena | `[DO USTALENIA]` | start: serwer Allenstein |
| Utrzymanie mapy (dane OSM, kafelki) | `[DO USTALENIA]` | licencja ODbL, atrybucja |
| Weryfikacja biznesów (praca) | 1 h na biznes | `[DO USTALENIA: stawka]` |
| Marketing | `[DO USTALENIA]` | grupy kamperowe, targi |
| Wynagrodzenia | 2 osoby | `[DO USTALENIA]` |

## 3. Progi

- **Próg pokrycia kosztów hostingu:** 25 profili P1 (975 zł/mies.).
- **Próg 1 etatu:** 250 profili P1 (9 750 zł/mies.).
- **Cel 12 miesięcy:** 400 profili P1 + 150 odznak P2 = 30 450 zł/mies. przychodu
  powtarzalnego `[założenie: konwersja 40 % z bazy 1 000 miejsc]`.
- **Cel 24 miesięcy:** 1 200 profili P1, 3 % prowizji P3, 2 pakiety P5.

## 4. Pozyskanie

1. **Baza startowa** — miejsca z mapy zbudowanej w MVP, zebrane z OSM, forów i sezonu
   pilotażu AgroCamping.
2. **Kontakt bezpośredni** — telefon i wizyta u właściciela; onboarding prowadzi agent.
3. **Grupy kamperowe** — obecność w grupach Facebook i na zlotach; mapa jako darmowe
   narzędzie z linkiem zwrotnym.
4. **Partnerzy** — LGD, ODR, izby turystyczne; pakiet P5 dla gminy.

## 5. Przewaga

- Właściciel kempingu jest jednocześnie pierwszym klientem: własne dane sezonu i własna
  recepcja jako wzorzec produktu.
- Serwerownia Allenstein Computing obniża koszt hostingu i tłumaczenia na języki regionu.
- Ranking oparty na weryfikacji, nie na opiniach, jest odporny na kupowanie ocen.

## 6. Ryzyka

| Ryzyko | Wpływ | Reakcja |
|---|---|---|
| Mapa miejsc na dziko budzi opór samorządów | wysoki | warstwa prawna i współpraca z gminami, nie anonimowa lista |
| Portale rezerwacyjne kopiują funkcję rankingu | średni | dane weryfikacyjne i relacje z biznesami |
| Sezonowość przychodu | średni | abonament roczny P1, pakiet P5 poza sezonem |
| Koszt weryfikacji biznesu | średni | weryfikacja automatyczna + losowa kontrola |
