# Źródła prawne dla warstwy prawnej mapy (woj. warmińsko-mazurskie)

Wersja 1.0, 11.12.2026. Badanie przygotowane przez Hermesa
(deepseek/deepseek-chat-v3-0324 przez openrouter), zredagowane i zweryfikowane
on-line 11.12.2026. Surowy output: [`raw-legal-sources.md`](raw-legal-sources.md).

**Uwaga o uczciwości danych:** surowy output Hermesa zawierał wymyślone przykłady
 („Uchwała Rady Gminy Olsztyn nr XX/123/2026 [źródło: bip.olsztyn.eu]”) i błędne
numery Dz.U. (np. „o lasach Dz.U. 2026 poz. 123”). Usunięto je przy redagowaniu;
poniżej zostały wyłącznie cytaty zweryfikowane 11.12.2026 lub jawnie oznaczone
[DO ODCZYTU]/[DO WERYFIKACJI].

## 1. Gdzie gminy publikują akty.dotyczące noclegów i postoju kamperów

| Instytucja | Gdzie szukać | Domena (status) |
|---|---|---|
| Urząd Miasta Olsztyna | BIP: uchwały Rady Miasta, zarządzenia Prezydenta, regulaminy | bip.olsztyn.eu [źródło: bip.olsztyn.eu, odczyt 2026-12-11] |
| Gmina Dywity (wiejska) | BIP Urzędu Gminy Dywity: uchwały Rady Gminy, zarządzenia Wójta | bip.ugdywity.pl [źródło: bip.ugdywity.pl, odczyt 2026-12-11] |
| Gmina Barczewo (miejsko-wiejska) | BIP: uchwały Rady Miejskiej, zarządzenia Burmistrza | bip.barczewo.pl [źródło: bip.barczewo.pl, odczyt 2026-12-11] |
| Gmina Gietrzwałd (wiejska) | BIP na platformie współdzielonej bip.net.pl | gietrzwald.bip.net.pl [źródło: gietrzwald.bip.net.pl, odczyt 2026-12-11] |
| Gmina Purda (wiejska) | BIP Urzędu Gminy Purda | bip.purda.pl [źródło: bip.purda.pl, odczyt 2026-12-11] |
| Gmina Stawiguda (wiejska) | Strona gminy (sekacja BIP/urząd) | staviguda.pl [źródło: staviguda.pl, odczyt 2026-12-11]; dokładny adres BIP [DO ODCZYTU] |
| Województwo warmińsko-mazurskie | Elektroniczny Dziennik Urzędowy Województwa (uchwały sejmiku, zarządzenia) | edzienniki.olsztyn.uw.gov.pl [źródło: edzienniki.olsztyn.uw.gov.pl, odczyt 2026-12-11] |

Uwagi:
- W BIP szukać w sekcjach: „Uchwały (Rady Gminy/Miasta/Rady Powiatu)”, „Zarządzenia
  Wójta/Burmistrza/Prezydenta”, „Regulaminy”, „Ogłoszenia i obwieszczenia”, „Planowanie
  przestrzenne (MPZP)”.
- Dziennik urzędowy województwa potwierdzony w praktyce: publikują w nim m.in. uchwały
  Rady Powiatu w Olsztynie i Rady Miasta Olsztyna (przykład odczytany 11.12.2026:
  uchwała XX/224/2026 dot. zakazu jednostek pływających z silnikami spalinowymi)
  [źródło: edzienniki.olsztyn.uw.gov.pl, odczyt 2026-12-11].
- Lasy Państwowe: regulaminy porządku w lasach i zasady pobytu ogłaszają nadleśnictwa
  dla danego obwodu — [DO ODCZYTU: lista nadleśnictw dla gmin pilotowych]. Surowy
  output Hermesa podał domenę „olsztyn.olsztyn.lasy.gov.pl”
  — [DO WERYFIKACJI], niepotwierdzona.
- Dzienniki urzędowe pojedynczych gmin: większość publikuje akty przez BIP; osobne
  e-dzienniki gmin [DO WERYFIKACJI dla każdej gminy pilotowej].

## 2. Metoda zbierania tagów do warstwy prawnej mapy

### 2.1. Pola per miejsce (zgodne z modelem danych MVP `data/places.json`)

| Pole | Typ | Zasada |
|---|---|---|
| `legal` | `tak` / `nie` / `unknown` | brak aktu = `unknown`, nigdy nie zgadywać |
| `podstawa` | cytat | numer i data aktu (ustawa lub uchwała) + krótki cytat; jeśli unknown — puste |
| `zakaz_sezonowy` | tekst | np. okres zakazu z uchwały/regulaminu |
| `oplata` | tekst/number | opłata jeśli znana z aktu lub regulaminu |
| `wysokosc_bramy` | number | z pomiaru/zgłoszenia, nie z aktu |
| `source` | tekst | skąd dana: BIP gminy / dziennik / zgłoszenie / pomiar |
| `verified_at` | data | data weryfikacji (kluczowa dla rankingu dowodowego) |

### 2.2. Zasady ustalania „podstawy”

1. Wyłącznie cytowalne źródła: tekst uchwały/zarządzenia (BIP lub dziennik urzędowy),
   tekst ustawy (ISAP). Żadnych interpretacji z forów.
2. Brak aktu = `unknown`; miejsce bez podstawy nie wchodzi na mapę jako nocleg —
  pokazujemy najbliższe legalne (zgodnie z [`../map.md`](../map.md)).
3. Aktualizacja: monitorowanie BIP (wyszukiwanie fraz: „nocleg”, „kemping”, „postój
  kamperów”, „biwak”, „regexpulaminy parkingów”) + Dziennik Urzędowy Województwa;
  zapytania do gmin/LGD co ~6 miesięcy; kontakt przez ODR.
4. Każda zmiana aktu → `verified_at` od nowa; ranking dowodowy premiumuje świeże
  weryfikacje.

### 2.3. Ramy prawne (akty zweryfikowane 11.12.2026)

- Ustawa z dnia 28 września 1991 r. o lasach — Dz.U. 1991 nr 101 poz. 444; tekst
  jednolity Dz.U. 2020 poz. 1463 [źródło: isap.sejm.gov.pl, api.sejm.gov.pl, odczyt
  2026-12-11].
- Ustawa z dnia 16 kwietnia 2004 r. o ochronie przyrody — Dz.U. 2004 nr 92 poz. 880
  [źródło: isap.sejm.gov.pl, odczyt 2026-12-11].
- Ustawa z dnia 20 lipca 2017 r. — Prawo wodne — tekst jednolity Dz.U. 2023 poz. 1478
  [źródło: api.sejm.gov.pl, isap.sejm.gov.pl, odczyt 2026-12-11].
- Ustawa o usługach hotelarskich oraz usługach pilotów wycieczek i przewodników
  turystycznych — tekst jednolity Dz.U. 2023 poz. 1944; art. 36 wymienia rodzaje
  obiektów hotelarskich, w tym kempingi [źródło: api.sejm.gov.pl, odczyt 2026-12-11].
- System Rejestrów Publicznych w Turystyce (turyzystyka.gov.pl: rejestry CWOS, CWPG,
  mapa obiektów) — praktyczne źródło do weryfikacji „wpis w rejestrze” w rankingu
  dowodowym [źródło: turystyka.gov.pl, odczyt 2026-12-11].
- Ustawa o turystyce (reform z 2022 r., m.in. rejestr gminny obiektów turystycznych) —
  [DO ODCZYTU: numer Dz.U., zakres obligatoryjności dla pól kempingowych i gospodarstw
  agroturystycznych; wpływ na obowiązek wpisu małych pól].

**Interpretacje na poziomie artykułów** (który przepis ustawy o lasach / o ochronie
przyrody / Prawa wodnego reguluje nocleg poza kempingiem, czy zakaz wynika z ustawy czy
z uchwały lokalnej) — [DO ODCZYTU: interpretacja — kancelaria albo ODR], zgodnie z
[`../map.md`](../map.md) sekcja 3. Nie publikujemy interpretacji bez źródła.

## 3. Pięć pilotowych gmin

Kryteria: bliskość Olsztyna, przynależność do obszaru LGD (synergia z pakietem P5 i
grantami LGD — [`regional-calendar.md`](regional-calendar.md)), zweryfikowany BIP,
potencjał ruchu kamperowego.

| # | Gmina | Obszar LGD | Dlaczego pilotowa | Gdzie szukać aktów |
|---|---|---|---|---|
| 1 | Dywity | Warmiński Zakątek (z gminą Dywity) | Najbliższa wiejska gmina Olsztyna; trasa jeziorna; LGD aktywna w LEADER | bip.ugdywity.pl |
| 2 | Gietrzwałd | Południowa Warmia | Sanktuarium + Mazury; ruch turystyczny całoroczny | gietrzwald.bip.net.pl |
| 3 | Barczewo | Południowa Warmia | Brama Mazur; baza wypadowa kamperów | bip.barczewo.pl |
| 4 | Purda | Południowa Warmia | Jeziora i lasy na północny wschód od Olsztyna | bip.purda.pl |
| 5 | Stawiguda | Południowa Warmia | Północ od Olsztyna; aktywny urząd (BIP/eUrząd) | staviguda.pl |

Uwagi:
- Wszystkie pięć gmin leży w obszarach LGD Południowa Warmia (4) i Warmiński Zakątek
  (1) — to daje podwójny argument: warstwa prawna + partnerstwo grantowe (LEADER I.13.1,
  pakiet P5). Surowy output Hermesa błędnie przypisał Purdę do Warmińskiego Zakątka —
  poprawiono na podstawie danych repo ([`../market/region-other.md`](../market/region-other.md),
  obszar Południowej Warmii: Barczewo, Biskupiec, Gietrzwałd, Kolno, Olsztynek, Pasym,
  Purda, Stawiguda).
- Miasto Olsztyn celowo pominięte jako gmina pilotowa: nie leży w obszarze żadnej LGD
  (dane repo), ale jego BIP (bip.olsztyn.eu) jest źródłem akt miejskich dla miejsc
  miejskich.
- [DO WERYFIKACJI] Która z gmin ma już uchwałę/regulamin dot. postoju kamperów —
  wyszukiwanie w BIP frazami: „kemping”, „postój kamperów”, „biwak”, „noclegi
  tymczasowe”.

## 4. Braki

1. [DO ODCZYTU] Interpretacje artykułowe (las, tereny chronione, wody) — kancelaria
   albo ODR; bez tego warstwa prawna publikuje tylko akty, nie opinie.
2. [DO ODCZYTU] Nadleśnictwa dla gmin pilotowych i ich regulaminy pobytu w lasach.
3. [DO ODCZYTU] Dokładny adres BIP gminy Stawiguda i dzienniki urzędowe gmin.
4. [DO WERYFIKACJI] Uchwały/ regulaminy dot. kamperów w BIP każdej gminy pilotowej.
5. [DO ODCZYTU] Ustawa o turystyce 2022 — zakres rejestru gminnego wobec małych pól.
6. [DO USTALENIA] Kto pilnuje aktualizacji: owner, wolontariusz, czy umowa z ODR —
   decyzja ownera przed startem mapy.
