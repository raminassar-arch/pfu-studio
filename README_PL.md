# PFU Studio

PFU Studio służy do prowadzenia projektów i przygotowywania programów funkcjonalno-użytkowych. 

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

## Wersja przeglądarkowa (statyczna)

Oprócz programu EXE repozytorium zawiera w pełni funkcjonalną wersję działającą w przeglądarce — bez serwera i bez instalacji. Nadaje się do publikacji na GitHub Pages i do osadzenia w Google Sites.

Wersja przeglądarkowa zapisuje projekty, szablony i pliki w pamięci przeglądarki (IndexedDB). Eksport PDF i Word działa lokalnie, tak jak w programie. Kopie zapasowe są zgodne z wersją desktopową — projekt wyeksportowany w przeglądarce można zaimportować w programie i odwrotnie.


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

## Author and copyrights
Rami Nassar | BIM architects & consultants | raminassar.arch@gmail.com | 2026
