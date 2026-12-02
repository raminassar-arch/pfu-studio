# PFU Studio — wersja przeglądarkowa (statyczna)

Wersja PFU Studio działająca **całkowicie w przeglądarce** — bez serwera i bez backendu Go.
Wystarczy dowolny hosting plików statycznych (GitHub Pages, Netlify, Cloudflare Pages, zwykły serwer WWW).

- Dane projektów, szablony i pliki są zapisywane w **IndexedDB** przeglądarki.
- Eksport **DOCX** i **PDF** odbywa się lokalnie w przeglądarce (te same pliki `export.js` i `vendor/docx.js`).
- Kopie zapasowe to prawdziwe pliki **ZIP** (`project.json` + `files/…`), zgodne z formatem wersji desktopowej.
- Interfejs jest w całości po polsku i działa też offline (po pierwszym wczytaniu).


## Kopie zapasowe i przenoszenie danych

- **Kopia projektu (ZIP)** — w projekcie: *Ustawienia projektu → Pobierz kopię ZIP*.
  Archiwum zawiera `project.json` oraz wszystkie załączniki i wygenerowane dokumenty.
- **Kopia wszystkich danych (ZIP)** — *Ustawienia → Kopia wszystkich danych*.
- **Import projektu** — *Ustawienia → Wczytaj projekt ZIP* lub przycisk **Import ZIP** na liście projektów.
  Import zawsze tworzy nowy projekt i nie nadpisuje istniejących danych.

Kopię projektu z wersji przeglądarkowej można zaimportować w wersji desktopowej i odwrotnie.

## Ograniczenia

- Dane są przypisane do **tej przeglądarki i tego adresu** — brak synchronizacji między urządzeniami.
- Wyczyszczenie danych witryny usuwa projekty — rób regularne kopie ZIP.
- Tryb prywatny / incognito może blokować lub ograniczać IndexedDB.
- Limit miejsca zależy od przeglądarki (zwykle od setek MB do kilku GB).
- Do poprawnego eksportu PDF potrzebna jest obsługa `DecompressionStream` (Chrome/Edge 80+, Firefox 113+, Safari 16.4+) — w starszych przeglądarkach eksport PDF może nie zadziałać.

## Wymagania przeglądarki

- Chrome / Edge 90+
- Firefox 90+
- Safari 15+
.


## Autor

**Rami Nassar**, 2026 · **BIM architects & consultants**
Kontakt: raminassar.arch@gmail.com
