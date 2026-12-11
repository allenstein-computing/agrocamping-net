# Konkurencja: platformy kempingowe vs agrocamping.net

Wersja 1.0, 11.12.2026. Badanie przygotowane przez Hermesa (deepseek/deepseek-chat-v3-0324
przez openrouter), zredagowane i zweryfikowane on-line 11.12.2026. Surowy output:
[`raw-competitors.md`](raw-competitors.md). Uwaga: fakty niezuweryfikowane oznaczono
[DO WERYFIKACJI]; surowy output Hermesa zawierał niepotwierdzone zdania — usunięto je
przy redagowaniu.

## 1. Profile platform

### camping.info — agregator i rezerwator kempingów

- Wyszukiwanie i rezerwacja kempingów w Europie: 22 660 kempingów w bazie
  [źródło: camping.info, 2026-12-11].
- Wersja polska (/pl); wyszukiwanie po kraju, regionie, mieście, terminie i rodzaju
  zakwaterowania [źródło: camping.info, 2026-12-11].
- Aplikacja mobilna: „Find and book your favorite site directly on your phone”; pełne
  doświadczenie w abonamencie FANCLUB [źródło: camping.info, 2026-12-11].
- Model: prowizje od rezerwacji i płatne wyróżnienia [DO WERYFIKACJI: stawki].
- Mocne strony: ogromna baza europejska, realna rezerwacja, aplikacja.
- Słabe strony (nasza perspektywa): brak warstwy prawnej; orientacja na stacjonarne
  kempingi, nie na miejsca na dziko; oceny w modelu opinii [DO WERYFIKACJI: system ocen].

### park4night — społeczność miejsc dla kamperów

- Aplikacja społecznościowa: „Share nice spots in a camper van, converted van and van”
  [źródło: park4night.com, 2026-12-11].
- Google Play: 10 mln+ pobrań, ocena 4,0 (52,7 tys. opinii), reklamy + zakupy w
  aplikacji [źródło: play.google.com, 2026-12-11].
- Model: freemium (reklamy + premium) [źródło: play.google.com, 2026-12-11].
- Mocne strony: duża społeczność, pokrycie miejsc postojowych/noclegowych w terenie,
  tryb offline [DO WERYFIKACJI: zakres trybu offline].
- Słabe strony: miejsca dodawane przez użytkowników bez weryfikacji prawnej; brak
  warstwy prawnej; brak panelu dla właścicieli obiektów.

### camperstop — płatna aplikacja „sprawdzonych” postojów

- Aplikacja Camperstop (Facile Media): 15 500+ „inspected” (sprawdzonych) postojów
  dla kamperów w Europie [źródło: camperstop.com, 2026-12-11].
- Model: płatna licencja (możliwości test przed zakupem) [źródło: camperstop.com,
  2026-12-11].
- Google Play: ocena 3,5 (1,38 tys. opinii) [źródło: play.google.com, 2026-12-11].
- Znaczenie dla nas: „inspected stops” to najbliższy odpowiednik rankingu dowodowego —
  ale statyczny (brak społeczności, brak warstwy prawnej, płatny dostęp).
- Pokrycie Polski: [DO WERYFIKACJI].

### Pitchero — platforma dla klubów sportowych (WK)

- All-in-one dla klubów sportowych: strona WWW, rejestracje, płatności, zarządzanie
  drużynami, komunikacja z członkami [źródło: pitchero.com, 2026-12-11].
- Model: subskrypcja (30-dniowy darmowy okres próbny) [źródło: pitchero.com, 2026-12-11].
- To NIE jest platforma kempingowa — brak pokrycia Polski w tym segmencie.
- Znaczenie dla nas: wzorzec „prosty panel subskrypcyjny dla małej organizacji” —
  odpowiednik naszego panelu recepcji; brak mapy i ruchu turystycznego.

## 2. Tabela porównawcza

| Funkcja | camping.info | park4night | camperstop | Pitchero | agrocamping.net |
|---|---|---|---|---|---|
| Mapa miejsc | Kempingi (22,6 tys. EU) [źródło: camping.info, 2026-12-11] | Miejsca społecznościowe [źródło: park4night.com, 2026-12-11] | 15,5 tys. sprawdzonych postojów [źródło: camperstop.com, 2026-12-11] | Nie | Tak (MVP: region WM, potem Polska) |
| Warstwa prawna | Nie | Nie | Nie | Nie | **Tak — rdzeń różnicujący** |
| Ranking | Opinie użytkowników [DO WERYFIKACJI] | Oceny społeczności | Własne „inspected” (statyczne) | Nie | **Dowodowy**: rejestr, geotag, potwierdzenie pobytu |
| Rezerwacja | Tak | Nie | Nie | Rezerwacje klubowe | Panel recepcji (przyjazdy/kalendarz); rezerwacja online dla kamperowca [DO USTALENIA] |
| Panel właściciela | Profile obiektów [DO WERYFIKACJI] | Nie | Nie | Tak (dla klubów) | Tak — multi-tenant recepcja |
| Dane offline / lokalne | Nie | [DO WERYFIKACJI] | Płatna aplikacja | Nie | Tak — dane lokalnie (repo, self-hosted) |
| Model biznesowy | Prowizje + wyróżnienia [DO WERYFIKACJI] | Reklamy + premium | Licencja | Subskrypcja | MVP bezpłatny; pakiet P5 dla gminy/LGD [DO USTALENIA] |
| Pokrycie Polski | Rozległa baza kempingów | Miejsca społecznościowe | [DO WERYFIKACJI] | Brak (WK) | 100% skupienie: Warmia i Mazury + Polska |

## 3. Nasze różnicujące cechy — przewagi i ryzyka

1. **Warstwa prawna** (podstawa noclegu przy każdym miejscu: ustawa o lasach, o
   ochronie przyrody, prawo wodne, uchwała gminy, zakaz).
   - Przewaga: żaden z badanych portali tego nie oferuje; to realna odpowiedź na problem
     „czy wjadę i czy mogę spać”.
   - Ryzyko: konieczność ciągłej aktualizacji aktów i uchwał; brak aktu = „unknown”,
     więc część miejsc będzie bez odpowiedzi.
2. **Ranking dowodowy** (ocena z danych weryfikowalnych, nie z opinii).
   - Przewaga: wiarygodność; przeciwstawienie się modelowi opinii (park4night,
     camping.info).
   - Ryzyko: koszt weryfikacji danych; zimny start rankingu bez historii.
3. **Onboarding prowadzony za właściciela** (agent tworzy profil, zdjęcia, kalendarz).
   - Przewaga: zerowy próg techniczny dla małego biznesu — w odróżnieniu od
     park4night/camping.info, gdzie profil tworzy właściciel.
   - Ryzyko: koszt rozwoju i utrzymania agenta; jakość generowanych profili.
4. **Model lokalny** (dane i serwer lokalnie, self-hosted).
   - Przewaga: niezależność od zagranicznych chmur i platform; zgodność z RODO bez
     pośredników.
   - Ryzyko: koszty i obciążenie eksploatacyjne po stronie ownera; brak skali chmury.

## 4. Co kopiujemy, czego unikamy

**Kopiujemy:**
- Bogate filtry i wyszukiwanie mapy (wzorzec camping.info) — od MVP.
- Społecznościowe dodawanie miejsc + tryb offline (wzorzec park4night) — po stronie
  kamperowca, ale Z WERYFIKACJĄ przed publikacją (uczciwość danych).
- Koncepcję „sprawdzonych postojów” (camperstop) — przeniesioną na nasz ranking
  dowodowy, ale dynamiczną i bez płatnej licencji na podstawowe dane.
- Prosty, subskrypcyjny panel dla małej organizacji (Pitchero) — nasz panel recepcji
  powinien być tak prosty jak kasa w barze.

**Unikamy:**
- Rankingu opartego wyłącznie na opiniach (park4night, camping.info).
- Miejsc dodawanych przez użytkowników bez warstwy prawnej i weryfikacji.
- Płatnej ściany za dostęp do podstawowych danych (licencja camperstop).
- Uzależnienia od zagranicznej chmury i platform rezerwacyjnych.

## 5. Braki

1. [DO WERYFIKACJI] Model prowizyjny camping.info i panel właściciela (zakres, cena).
2. [DO WERYFIKACJI] Tryb offline park4night (zakres, warstwa premium).
3. [DO WERYFIKACJI] Pokrycie Polski przez camperstop.
4. [DO USTALENIA] Czy rezerwacja online dla kamperowca wchodzi w MVP, czy tylko panel
   przyjazdów (decyzja ownera).
5. [DO USTALENIA] Model monetyzacji P5 (pakiet dla gminy/LGD) — harmonyogram w
   [`../business-model.md`](../business-model.md).
6. Surowy output Hermesa zawierał stwierdzenia bez pokrycia w źródłach (np.
   niepotwierdzone cechy panelu camping.info) — usunięte przy redagowaniu; poniższe
   pola [DO WERYFIKACJI] wymagają ręcznego odczytu.
