# PFU Studio

PFU Studio służy do prowadzenia projektów i przygotowywania programów funkcjonalno-użytkowych. Aplikacja uruchamiana z pliku EXE otwiera lokalny panel w domyślnej przeglądarce. Projekty, załączniki i wygenerowane dokumenty pozostają na Twoim komputerze.

Przygotowanie i przekazanie tego pakietu nie zapisuje plików na Twoim dysku `C:`. Zapis do wskazanego poniżej folderu wykona pomocnik **Zapisz_PFU_Studio.exe**, gdy uruchomisz go na swoim komputerze z Windows. Zwykłe korzystanie z programu nie wymaga kompilacji, konta, połączenia z internetem ani zainstalowanego programu Word.

## Zapis programu i kodu we wskazanym folderze

Folder wybrany przez użytkownika:

```text
C:\Users\Rami Nassar\Desktop\_Prywatne\_programs\PUF
```

1. Zamknij wcześniej uruchomione PFU Studio.
2. Uruchom `Zapisz_PFU_Studio.exe` na koncie z profilem `C:\Users\Rami Nassar`.
3. Przeczytaj komunikat z dokładnym folderem docelowym i rozpocznij zapis przyciskiem **OK**.
4. Poczekaj na komunikat o zakończeniu. Pomocnik otworzy folder i zapyta, czy uruchomić PFU Studio.
5. Przy kolejnych uruchomieniach używaj `PFUStudio.exe` znajdującego się we wskazanym folderze.

Pomocnik zapisuje program, dokumentację, informacje o licencjach, sumy kontrolne oraz pełne źródła w podfolderze `kod`. Przed zastąpieniem istniejących plików, których treść różni się od zawartości pakietu, tworzy ich kopie w podfolderze `_kopia_YYYYMMDD_HHMMSS`, z zachowaniem struktury. Identyczne pliki pozostają bez zmian. Inne pliki nie są usuwane.

Pomocnik nie wybiera innego folderu ani innego profilu w zastępstwie wskazanej lokalizacji. Brak dostępu lub niewłaściwe konto powoduje czytelny komunikat. Nie wymaga uprawnień administratora, nie dodaje autostartu i nie zmienia rejestru Windows.

Pełny pakiet jest też dostępny jako `PFU_Studio_program_i_kod.zip`. Zawiera te same pliki, które zapisuje pomocnik. Można go rozpakować ręcznie do wybranego folderu; przed ręcznym zastępowaniem wcześniejszego wydania zachowaj jego kopię.

## Uruchomienie i codzienna praca

Wydanie standardowe jest przeznaczone dla komputerów z Windows 10 lub Windows 11 w wersji x64. Uruchom `PFUStudio.exe` i poczekaj na otwarcie domyślnej przeglądarki. Panel korzysta z lokalnego adresu `127.0.0.1`; aplikacja nie udostępnia projektów innym komputerom w sieci.

Utwórz projekt, uzupełnij jego dane i wybierz dokument do opracowania. Treść zapisuje się automatycznie podczas pracy. Przed eksportem lub zakończeniem pracy poczekaj na potwierdzenie zapisu w panelu.

Zakończ pracę poleceniem **Zamknij program**. Samo zamknięcie karty przeglądarki nie kończy procesu aplikacji. Jeżeli zamkniesz tylko kartę, ponowne uruchomienie `PFUStudio.exe` otworzy panel działającego programu.

## Zakres funkcji

| Obszar | Przeznaczenie |
| --- | --- |
| Projekty i dokumenty | Oddzielne opracowania dla różnych inwestycji, z własną treścią i plikami. |
| Automatyczny zapis | Zachowanie zmian i informacja o stanie zapisu. |
| Standard PFU | 19 podstawowych sekcji oraz dodatkowe moduły branżowe i karty. |
| Własny szablon | Zachowanie przygotowanej struktury do kolejnych opracowań. |
| Załączniki | Przechowywanie materiałów związanych z projektem. |
| Eksport PDF i Word | Generowanie PDF i DOCX oraz zapis eksportów w projekcie. |
| Kopia projektu ZIP | Przeniesienie lub odtworzenie pojedynczego projektu przez import w aplikacji. |
| Kopia wszystkich danych ZIP | Zachowanie wszystkich projektów i własnych szablonów; odtworzenie ręczne opisano poniżej. |

Generowanie dokumentów działa lokalnie. Do późniejszej edycji DOCX użyj edytora obsługującego ten format. PDF służy do przeglądania i przekazywania gotowego wydania.

## Praca nad PFU

Zacznij od celu, zakresu inwestycji, danych użytkowników i materiałów wyjściowych. Dobierz branże, a następnie opisz wymagania oraz sposób ich weryfikacji. Karty pozwalają rozwinąć powtarzalne pomieszczenia, strefy, instalacje, wymagania i uzgodnienia.

Wbudowany wzorzec jest punktem wyjścia. Wpisz rzeczywiste parametry, tolerancje, odpowiedzialności i kryteria odbioru. Oznaczenie „nie dotyczy” powinno wynikać z zakresu inwestycji. Brak danych potrzebnych do wyceny lub realizacji wymaga wyjaśnienia przed wydaniem dokumentu.

Przed eksportem sprawdź aktywne sekcje, pozostałe podpowiedzi i puste pola, załączniki oraz spójność z dokumentami zamówienia. Źródła przepisów i wskazówki dotyczące standardu są dostępne w aplikacji. Aktualność i właściwość przepisów oraz norm sprawdź dla konkretnego zamierzenia.

## Gdzie znajdują się pliki

| Rodzaj danych | Lokalizacja |
| --- | --- |
| Program i instrukcje | `C:\Users\Rami Nassar\Desktop\_Prywatne\_programs\PUF` |
| Kod źródłowy | Podfolder `kod` w folderze programu. |
| Kopie wcześniejszych plików programu i kodu | Podfoldery `_kopia_DATA_CZAS` tworzone przy zastępowaniu różniących się plików. |
| Projekty, własne szablony, załączniki i eksporty | `%APPDATA%\PFUStudio` |

Wklej `%APPDATA%\PFUStudio` do paska adresu Eksploratora plików. Zwykle odpowiada to folderowi `AppData\Roaming\PFUStudio` w profilu zalogowanego użytkownika.

Folder programu i folder danych są rozdzielone. Kopie `_kopia_...` chronią zastępowane pliki programu i źródeł; kopie danych projektowych wykonuje się w aplikacji. Skopiowanie EXE lub archiwum `PFU_Studio_program_i_kod.zip` na inny komputer nie przenosi danych projektowych.

## Kopia i import pojedynczego projektu

Wyeksportuj projekt jako ZIP i zachowaj pakiet poza katalogiem danych. Aby wczytać go w PFU Studio, użyj importu projektu ZIP. Pakiet zawiera stan projektu oraz jego pliki. PDF i DOCX są wydaniami dokumentu i nie zastępują kopii projektu.

Kopia pojedynczego projektu i kopia wszystkich danych mają różne zastosowania. Do przycisku importu projektu wybieraj ZIP pojedynczego projektu utworzony przez PFU Studio.

## Wersja przeglądarkowa (statyczna)

Oprócz programu EXE repozytorium zawiera w pełni funkcjonalną wersję działającą w przeglądarce — bez serwera i bez instalacji. Nadaje się do publikacji na GitHub Pages i do osadzenia w Google Sites.

| Element | Lokalizacja |
| --- | --- |
| Źródła wersji przeglądarkowej | `kod/web-static/` |
| Gotowa kopia do publikacji | `docs/` (katalog publikowany przez GitHub Pages) |
| Pomocnik osadzania | `docs/embed.html` |
| Opis i instrukcja wdrożenia | `kod/web-static/README.md` |

Wersja przeglądarkowa zapisuje projekty, szablony i pliki w pamięci przeglądarki (IndexedDB). Eksport PDF i Word działa lokalnie, tak jak w programie. Kopie zapasowe są zgodne z wersją desktopową — projekt wyeksportowany w przeglądarce można zaimportować w programie i odwrotnie.

Aby opublikować wersję przeglądarkową na GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / `/docs`**. Po zmianach w źródłach zsynchronizuj katalog `docs` skryptem `kod/tools/sync-docs.ps1`.

Pierwsza publikacja repozytorium na GitHubie odbywa się jednym skryptem `kod/tools/publish-to-github.ps1` (utworzenie repozytorium, wypchnięcie `main`, włączenie Pages, opcjonalnie ZIP w wydaniu). Skrypt wymaga tokenu GitHuba o zakresie `repo` — szczegóły w `kod/web-static/README.md`.

Ograniczenia: dane są przypisane do jednej przeglądarki i adresu (brak synchronizacji między urządzeniami), a wyczyszczenie danych witryny usuwa projekty. Należy regularnie pobierać kopie ZIP. W trybie prywatnym lub w ramce osadzonej na obcej stronie przeglądarka może ograniczać pamięć.

## Ręczne odtworzenie kopii wszystkich danych

Pełna kopia ZIP obejmuje foldery `projects` i `templates` oraz plik opisujący kopię. Służy do ręcznego odtworzenia całego zestawu danych przy zamkniętej aplikacji.

1. Zakończ działanie PFU Studio poleceniem **Zamknij program**.
2. W Eksploratorze otwórz `%APPDATA%`. Jeżeli istnieje folder `PFUStudio`, zachowaj go w całości, zmieniając jego nazwę, np. na `PFUStudio_przed_odtworzeniem_20261125_180000`. Nie nadpisuj tej kopii.
3. Rozpakuj ZIP pełnej kopii do osobnego folderu roboczego i sprawdź jego zawartość.
4. Utwórz nowy folder `%APPDATA%\PFUStudio`. Skopiuj do niego znajdujące się w archiwum foldery `projects` i `templates`, zachowując strukturę. Folder `projects` ma znaleźć się bezpośrednio wewnątrz `PFUStudio`. Jeżeli pusta kategoria nie występuje w archiwum, aplikacja utworzy jej folder przy uruchomieniu.
5. Uruchom PFU Studio i sprawdź projekty, własne szablony, załączniki oraz eksporty. Zachowaj wcześniejszy folder danych do czasu potwierdzenia poprawnego odtworzenia.

Plik `manifest.json` w pełnej kopii opisuje archiwum; nie trzeba kopiować go do katalogu aplikacji. Nie łącz ręcznie zawartości dwóch różnych folderów danych podczas działania programu.

## Aktualizacja i komunikaty Windows

Przed aktualizacją wykonaj kopię danych i zamknij program. Pomocnik zapisze nowe wydanie, zachowując kopie różniących się wcześniejszych plików. Projekty pozostają w folderze `%APPDATA%\PFUStudio`.

Pliki EXE nie są podpisane cyfrowo. Windows SmartScreen lub oprogramowanie zabezpieczające może wyświetlić komunikat o nierozpoznanej aplikacji albo nieznanym wydawcy. Sprawdź źródło pakietu i stosuj zasady bezpieczeństwa obowiązujące na Twoim komputerze. Ta instrukcja nie zaleca wyłączania zabezpieczeń ani obchodzenia blokad.

Plik `SUMY_SHA256.txt` w pakiecie zawiera sumy kontrolne dostarczonych plików. Pomaga sprawdzić ich integralność; nie zastępuje podpisu cyfrowego wydawcy.

## Zakres wykonanej weryfikacji

Sprawdzono kompilację Go, lokalne API, mechanizmy eksportu PDF i DOCX oraz 13 scenariuszy działania interfejsu na poziomie DOM. W tych scenariuszach nie zarejestrowano błędów JavaScript ani zewnętrznych żądań sieciowych. Testy DOM obejmowały m.in. zapis i ponowne wczytanie, edycję sekcji i kart, eksporty, załączniki, import projektu ZIP oraz własny szablon. Nie stanowią wizualnej oceny układu w przeglądarce. Nie wykonano tutaj natywnego uruchomienia aplikacji ani pomocnika zapisu na Windows.

Pierwszą próbę na swoim komputerze wykonaj na projekcie testowym: zapisz treść, uruchom aplikację ponownie, sprawdź oba formaty eksportu i wykonaj kopię projektu ZIP oraz jej import. Powyższy opis funkcji nie oznacza sprawdzenia każdego wariantu Windows i przeglądarki.

## Edycja i kompilacja kodu na Windows

Ta część jest przeznaczona dla osoby zmieniającej źródła. Do zwykłej pracy uruchamiasz gotowy `PFUStudio.exe`.

Moduł główny w `go.mod` nosi nazwę **pfu-studio** i wymaga **Go 1.23 lub nowszego**. Wydanie przygotowano przy użyciu **Go 1.27.4**. Backend korzysta z biblioteki standardowej Go. Interfejs, biblioteka DOCX i czcionki są już w źródłach; do zbudowania aplikacji nie potrzebujesz npm ani pobierania pakietów JavaScript.

Po zainstalowaniu Go otwórz PowerShell w folderze `kod`. Po zakończeniu edycji źródeł wykonaj:

```powershell
.\build-windows.ps1
```

Wynik znajdziesz w folderze źródeł:

```text
dist\PFUStudio.exe
```

Skrypt kompiluje standardowo wersję x64. Opcjonalnie można jawnie wybrać ARM64:

```powershell
.\build-windows.ps1 -Architecture arm64
```

Oba warianty zapisują wynik pod tą samą nazwą `dist\PFUStudio.exe`; zachowaj wcześniejszy plik, jeżeli potrzebujesz obu wersji. Skrypt odczytuje wymaganie wersji z `go.mod`, korzysta z już zainstalowanego Go i nie pobiera kompilatora ani zależności z sieci. Jeżeli polityka komputera blokuje skrypty PowerShell, postępuj zgodnie z zasadami obowiązującymi na tym komputerze; instrukcja nie zaleca zmiany tej polityki.

Kompilacja używa `CGO_ENABLED=0`, `GOOS=windows`, wybranej architektury, `-buildvcs=false`, `-trimpath` i `-ldflags='-H=windowsgui -s -w'`. Gotowe pliki interfejsu są osadzane w EXE podczas budowania. Nowy wynik zastępuj w folderze programu dopiero po jego zamknięciu i zachowaniu kopii wcześniejszego wydania.

W środowisku z Bash dostępny jest też `build-windows.sh`, który tworzy warianty `dist/PFUStudio-windows-amd64.exe` i opcjonalnie `dist/PFUStudio-windows-arm64.exe`.

## Osobne budowanie pomocnika zapisu

Pomocnik `Zapisz_PFU_Studio.exe` ma oddzielne źródła w `installer` i własny `go.mod` wymagający Go 1.27. Budowanie głównej aplikacji nie przebudowuje pomocnika.

Przed kompilacją pomocnika potrzebny jest kompletny, sprawdzony `installer/payload.zip`. Narzędzie `tools/package_release.py` tworzy pakiet programu i źródeł oraz identyczny ZIP dystrybucyjny; wymaga Pythona. Pakiet musi uwzględniać dokumentację i licencje. Próbnych danych, samego `payload.zip`, wyników kompilacji pomocnika ani danych użytkownika nie należy rekurencyjnie dołączać do źródeł w archiwum.

Przykładowa kolejność przygotowania całego wydania w środowisku z Bash, Go 1.27 i Pythonem:

```bash
./build-windows.sh
python tools/package_release.py
./build-installer.sh
```

Wynik to `dist/Zapisz_PFU_Studio.exe`. Jest to czynność przygotowania wydania; użytkownik gotowego programu nie musi jej wykonywać.

## Licencje komponentów

Zachowaj dołączone informacje o licencjach:

- `Licencje_Go.txt` w głównym folderze pakietu oraz `licenses/Go_LICENSE.txt` w źródłach — Go.
- `web/vendor/docx.LICENSE.txt` — biblioteka DOCX.
- `web/vendor/THIRD_PARTY_LICENSES.txt` — zależności biblioteki DOCX.
- `web/fonts/LICENSE.txt` — czcionki dołączone do aplikacji.
