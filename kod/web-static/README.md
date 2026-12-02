# PFU Studio — wersja przeglądarkowa (statyczna)

Wersja PFU Studio działająca **całkowicie w przeglądarce** — bez serwera i bez backendu Go.
Wystarczy dowolny hosting plików statycznych (GitHub Pages, Netlify, Cloudflare Pages, zwykły serwer WWW).

- Dane projektów, szablony i pliki są zapisywane w **IndexedDB** przeglądarki.
- Eksport **DOCX** i **PDF** odbywa się lokalnie w przeglądarce (te same pliki `export.js` i `vendor/docx.js`).
- Kopie zapasowe to prawdziwe pliki **ZIP** (`project.json` + `files/…`), zgodne z formatem wersji desktopowej.
- Interfejs jest w całości po polsku i działa też offline (po pierwszym wczytaniu).

## Jak to działa

| Komponent | Wersja desktopowa | Wersja przeglądarkowa |
|-----------|-------------------|-----------------------|
| Backend | Go (lokalny serwer HTTP) | brak — dane w IndexedDB |
| Warstwa API | `/api/*` w Go | `storage.js` przechwytuje `/api/*` i obsługuje lokalnie |
| Dane | `%APPDATA%\PFUStudio` | IndexedDB, baza `PFUStudio` |
| Eksport DOCX/PDF | `export.js` | `export.js` (ten sam kod) |
| Hosting | plik EXE | dowolny hosting statyczny |

## Publikacja na GitHub Pages

Najprościej: katalog `docs/` w repozytorium zawiera gotową kopię tej aplikacji.

1. Wypchnij repozytorium na GitHub.
2. Repo → **Settings → Pages**.
3. **Source**: `Deploy from a branch`, **Branch**: `main`, **Folder**: `/docs`.
4. Zapisz. Po chwili aplikacja będzie pod adresem:

   ```
   https://NAZWA_UZYTKOWNIKA.github.io/NAZWA_REPO/
   ```

   (a osadzanie — pod `.../embed.html`).

> Katalog `docs/` jest kopią `kod/web-static/`. Po zmianach w źródłach zsynchronizuj go
> skryptem `kod/tools/sync-docs.ps1` (albo skopiuj pliki ręcznie) i wypchnij zmiany.

## Osadzenie w Google Sites

1. Otwórz `https://NAZWA_UZYTKOWNIKA.github.io/NAZWA_REPO/embed.html` — znajdziesz tam
   generator kodu osadzenia z podglądem.
2. W Google Sites: **Wstaw → Osadź → Kod osadzania**, wklej kod i zatwierdź.
3. Rozciągnij blok na całą szerokość i ustaw wysokość ok. 900–1200 px.

Gotowy kod:

```html
<iframe src="https://NAZWA_UZYTKOWNIKA.github.io/NAZWA_REPO/"
        title="PFU Studio"
        style="width:100%;height:1000px;border:0;display:block"
        allow="clipboard-write"></iframe>
```

> **Ważne o osadzaniu:** przeglądarki (Chrome, Safari) rozdzielają pamięć stron osadzonych
> w obcej domenie. Projekt zapisany w ramce na Google Sites może nie być widoczny po wejściu
> na adres aplikacji bezpośrednio — i odwrotnie. Do codziennej pracy zalecany jest zwykły
> odnośnik „otwórz w nowej karcie”; osadzenie traktuj jako wygodny podgląd.

## Struktura plików

```
web-static/
├── index.html          # punkt wejścia aplikacji
├── embed.html          # pomocnik osadzania w Google Sites (nie jest częścią aplikacji)
├── style.css           # style interfejsu
├── app.js              # logika interfejsu (kopia z web/, dostosowana do przeglądarki)
├── export.js           # eksport DOCX i PDF (bez zmian)
├── storage.js          # warstwa danych: IndexedDB + emulacja /api/*
├── template.json       # szablon standardu PFU
├── favicon.svg
├── fonts/              # czcionki do PDF (Liberation Sans + licencja)
└── vendor/             # biblioteka docx.js + licencje
```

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

Wymagane: **IndexedDB**, **Blob/File API**, `DecompressionStream` (do importu ZIP).

## Aktualizacja po zmianach w źródłach

```powershell
cd kod
# skopiuj zmienione pliki z web/ do web-static/ (app.js, export.js, template.json, …)
powershell -ExecutionPolicy Bypass -File tools/sync-docs.ps1
# commit i push
```

## Publikacja na GitHubie (pierwsze wdrożenie)

Całość robi jeden skrypt — tworzy repozytorium, wypycha `main`, włącza Pages i opcjonalnie dodaje ZIP do wydania.

1. Wygeneruj token: **github.com/settings/tokens** → *Generate new token (classic)* → zaznacz zakres **`repo`** → skopiuj token.
2. W oknie PowerShell w katalogu głównym projektu:

```powershell
$env:GH_TOKEN = "wklej_token"
powershell -ExecutionPolicy Bypass -File kod\tools\publish-to-github.ps1 -WithRelease
```

Adresy po publikacji (około 1–2 minuty po włączeniu Pages):

- aplikacja: `https://raminassar-arch.github.io/pfu-studio/`
- pomocnik osadzania: `https://raminassar-arch.github.io/pfu-studio/embed.html`

Jeśli API odmówi włączenia Pages (np. niepotwierdzony adres e-mail), zrób to ręcznie: **Settings → Pages → Deploy from a branch → `main` / `/docs`**.

## Autor

**Rami Nassar**, 2026 · **BIM architects & consultants**
Kontakt: raminassar.arch@gmail.com
