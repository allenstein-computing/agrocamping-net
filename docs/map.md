# Polska mapa kempingów

Wersja 0.1, 11.12.2026.

## 1. Zakres

Mapa pokazuje 4 typy miejsc:

| Typ | Opis | Przykład |
|---|---|---|
| Kemping | Pole z pełną infrastrukturą | AgroCamping Olsztyn |
| Pole prywatne | Miejsce u rolnika albo w gospodarstwie | łąka z prądem i wodą |
| Miejsce na dziko | Nocleg poza kempingiem, z informacją o podstawie prawnej | polana leśna, plaża |
| Punkt usługowy | Zrzut nieczystości, woda, pralnia | stacja przy drodze |

## 2. Dane

| Źródło | Co daje | Licencja | Uwaga |
|---|---|---|---|
| OpenStreetMap | lokalizacje kempingów, dróg, lasów | ODbL | wymagana atrybucja na mapie |
| Rejestr pól kempingowych | obiekty zarejestrowane | `[DO ODCZYTU: rejestr ministerstwa]` | `[DO USTALENIA]` |
| AgroCamping (pilot) | obłożenie, ceny, sezon | dane własne | tylko liczby dzienne, bez danych gości |
| Zgłoszenia użytkowników | nowe miejsca, korekty | regulamin serwisu | wymagana weryfikacja |
| Gminy i LGD | miejsca legalne, zakazy | `[DO USTALENIA]` | kontakt po „tak” ownera |

## 3. Warstwa prawna

Przy każdym miejscu na dziko pole „podstawa”: ustawa o lasach, ustawa o ochronie przyrody,
prawo wodne, uchwała gminy, zakaz. Miejsce bez podstawy prawnej nie wchodzi na mapę jako
nocleg; pokazujemy najbliższe legalne.

`[DO ODCZYTU: przepisy i interpretacje — kancelaria albo ODR]` — przed publikacją mapy.

## 4. Technika

- MVP: statyczna mapa (Leaflet albo MapLibre) + plik GeoJSON w repo. Bez bazy danych.
- Dane miejsc: jeden plik `data/places.geojson`, pola: `id`, `name`, `type`, `legal`,
  `price`, `capacity`, `height_limit`, `services[]`, `source`, `verified_at`.
- Kafelki: OSM standard w MVP; własne kafelki dopiero przy ruchu `[DO USTALENIA]`.
- `ponytail:` granica MVP — statyczny plik GeoJSON obsłuży do ~5 000 miejsc; powyżej
  przejście na PostGIS + kafelki wektorowe.

## 5. Weryfikacja miejsca

1. Źródło (zgłoszenie, OSM, gmina) zapisane w polu `source`.
2. Kontrola: zdjęcie z geotagiem albo kontakt z właścicielem.
3. Status: `zgłoszone` → `potwierdzone` → `zweryfikowane` (po wizycie albo rozmowie).
4. Miejsce bez potwierdzenia po 90 dniach wraca do `zgłoszone`.
