# Koncepcja: agrocamping.net

Wersja 0.1, 11.12.2026. Autor: Maciej Szulia.

## 1. Problem

Kamperowiec w Europie Wschodniej ma dziś trzy problemy:

1. **Nie wie, gdzie stanąć.** Informacje o miejscach na dziko są rozproszone po grupach
   na Facebooku, wątkach forum i prywatnych wiadomościach. Część miejsc jest nielegalna,
   część płatna, część prywatna — i nie da się tego sprawdzić przed przyjazdem.
2. **Mały biznes turystyczny nie istnieje w internecie.** Pole namiotowe, gospodarstwo
   agroturystyczne albo warsztat rzemieślniczy działa z telefonu i zeszytu. Nie ma
   profilu, zdjęć ani kalendarza. Nie da się go znaleźć ani zarezerwować.
3. **Brak zaufania.** Kamperowiec nie wie, czy miejsce jest bezpieczne, czy właściciel
   dotrzymuje ceny i czy wjazd kamperem jest w ogóle możliwy.

## 2. Produkt

Produkt bazowy istnieje: **panel recepcji** AgroCamping (rezerwacje, przyjazdy, kasa,
kalendarz, zapytania). Pod dotację panel jest modyfikowany: dochodzi moduł badania ruchu
turystycznego (dane recepcji + sygnały internetowe → indeks popytu) i warstwa sieci.
Szczegóły modułu: [`research-traffic.md`](research-traffic.md).

Sieć (network) łącząca trzy strony: kamperowców, właścicieli miejsc i lokalne biznesy.

| Filar | Co dostarcza | Dla kogo |
|---|---|---|
| Mapa | Miejsca z zasadami wjazdu, opłatą, wysokością bramy, zasięgiem sieci i najbliższym punktem zrzutu nieczystości | Kamperowiec |
| Ranking | Ocena small tourism: wiarygodność, jakość, zgodność opisu z rzeczywistością | Kamperowiec i właściciel |
| Onboarding | Profil, zdjęcia, kalendarz, rezerwacja, obecność w mapach | Mały biznes |

Wyróżnik: mapa i ranking są wspólne. Ranking bez mapy to katalog; mapa bez rankingu to
lista pinezek. Dopiero razem dają kamperowcowi decyzję „tu jadę, tu zapłacę, tu wjadę”.

## 3. Użytkownicy

- **Kamperowiec na dziko** — szuka legalnych miejsc i wody; jeździ po Polsce, Litwie,
  Łotwie, Rumunii, Bałkanach.
- **Właściciel małego pola** — 5–20 miejsc, działa sezonowo, chce być widoczny.
- **Biznes lokalny** — wypożyczalnia kajaków, warsztat, gospodarstwo, przewodnik.
- **Kemping stacjonarny** — chce dopływu gości poza portalami rezerwacyjnymi.

## 4. Innowacyjność

Nowe cechy produktu, nie nowe opakowanie istniejącej usługi:

1. **Ranking z jawnym kryterium weryfikacji** — ocena powstaje z danych, które da się
   sprawdzić (wpis w rejestrze, zdjęcia z geotagiem, potwierdzenie pobytu), nie z opinii.
2. **Mapa miejsc na dziko z warstwą prawną** — przy każdym miejscu informacja, czy nocleg
   jest dozwolony i na jakiej podstawie; to odpowiedź na realny problem, którego nie
   rozwiązuje żaden portal rezerwacyjny.
3. **Onboarding prowadzony za właściciela** — biznes dostaje gotowy profil i kalendarz bez
   pracy technicznej; model znany z recepcji AgroCamping (system odpowiada gościowi w jego
   języku).
4. **Dane z 1 sezonu pilotażu** — liczby z kempingu AgroCamping Olsztyn (bez danych gości)
   dają prognozę obłożenia regionu; to zasób, którego nie ma konkurencja.

## 5. Zasięg

Start: Polska (Warmia i Mazury, Pomorze, Bieszczady). Drugi krok: Europa Wschodnia —
Litwa, Łotwa, Estonia, Rumunia, Bułgaria. Trzeci krok: Chorwacja i Bałkany zachodnie.

## 6. Kierunki rozwoju

- **Drony i rolnictwo** — analiza obrazu z drona (stan upraw, szkody) liczona lokalnie w
  serwerowni Allenstein; mapa agrocamping.net jako źródło miejsc i punktów startowych.
  Szczegóły: [`drones-agriculture.md`](market/drones-agriculture.md).
- **Serwerownia AI** — modele tłumaczące opisy miejsc i odpowiadające gościom w ich języku
  działają na sprzęcie Allenstein Computing; dane miejsca zostają w Polsce.

## 7. Czego ten projekt nie robi

- Nie jest portalem rezerwacyjnym z płatnością online w wersji MVP.
- Nie zachęca do noclegu w miejscach zabronionych; przy miejscu nieuregulowanym pokazuje
  najbliższe legalne.
- Nie zbiera danych osobowych gości poza niezbędnymi do rezerwacji.
