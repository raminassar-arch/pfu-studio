package main

import (
	_ "embed"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const (
	destination = `C:\Users\Rami Nassar\Desktop\_Prywatne\_programs\PUF`
	profilePath = `C:\Users\Rami Nassar`
	appName     = "PFU Studio — zapis programu i kodu"
)

// payload.zip is prepared from the verified release by the release owner.
// It contains the application, documentation, license/checksum notices and source under kod/.
//
//go:embed payload.zip
var embeddedPayload []byte

func main() {
	os.Exit(run())
}

func run() int {
	release, err := acquireInstallerLock()
	if err != nil {
		showError(appName, err.Error()+"\n\nNie rozpoczęto zapisu.")
		return 1
	}
	defer release()

	profile, err := os.UserHomeDir()
	if err != nil || !strings.EqualFold(filepath.Clean(profile), profilePath) {
		showError(appName, "Ten pakiet zapisuje program i kod wyłącznie do:\n"+destination+
			"\n\nWymagany profil użytkownika: "+profilePath+
			"\nBieżący profil: "+profile+
			"\n\nUruchom pakiet z właściwego konta na wskazanym komputerze. Nie utworzono zastępczej lokalizacji i nie rozpoczęto zapisu.")
		return 1
	}
	if err := checkDirectoryChain(profilePath, false); err != nil {
		showError(appName, "Nie można bezpiecznie uzyskać dostępu do profilu użytkownika.\n\n"+err.Error()+"\n\nNie rozpoczęto zapisu.")
		return 1
	}
	packageData, err := validatePayload(embeddedPayload)
	if err != nil {
		showError(appName, "Pakiet programu jest nieprawidłowy.\n\n"+err.Error()+"\n\nNie rozpoczęto zapisu.")
		return 1
	}

	showInfo(appName, "Program zapisze aplikację PFU Studio i jej kod źródłowy do:\n\n"+destination+
		"\n\nKod znajdzie się w podfolderze „kod”. Przed zastąpieniem istniejących, różniących się plików zostanie utworzona ich kopia w podfolderze „_kopia_DATA_CZAS”. Pozostałe pliki pozostaną na miejscu."+
		"\n\nZamknij wcześniej uruchomione PFU Studio. Kliknij OK, aby rozpocząć zapis.")

	result, err := installPackage(destination, packageData)
	if err != nil {
		message := "Nie udało się zakończyć zapisywania do:\n" + destination + "\n\n" + err.Error()
		if result.Created+result.Updated > 0 {
			message += fmt.Sprintf("\n\nZapisano już %d nowych plików i zastąpiono %d plików. Operacja nie jest kompletna.", result.Created, result.Updated)
		} else {
			message += "\n\nNie zastąpiono plików programu. Foldery docelowe lub kopie zapasowe mogły już zostać utworzone."
		}
		if result.BackupDir != "" {
			message += "\nKopie wcześniejszych plików: " + result.BackupDir
		}
		message += "\n\nSprawdź wolne miejsce i uprawnienia do folderu. Jeśli PFU Studio jest otwarte, zakończ jego działanie przed ponowną próbą."
		showError(appName, message)
		return 1
	}

	message := "Zapisano program i kod źródłowy do:\n\n" + destination +
		fmt.Sprintf("\n\nNowe pliki: %d\nZastąpione pliki: %d\nIdentyczne pliki pozostawione bez zmian: %d", result.Created, result.Updated, result.Unchanged)
	if result.BackupDir != "" {
		message += "\n\nKopia wcześniejszych plików:\n" + result.BackupDir
	}
	message += "\n\nFolder zostanie otwarty w Eksploratorze plików.\nCzy uruchomić teraz PFU Studio?"
	runApp := askRun(appName, message)
	if err := openFolder(destination); err != nil {
		showInfo(appName, "Pliki zostały zapisane. Nie udało się otworzyć Eksploratora plików.\n\nFolder możesz otworzyć ręcznie:\n"+destination+"\n\n"+err.Error())
	}
	if runApp {
		if err := launchProgram(filepath.Join(destination, "PFUStudio.exe")); err != nil {
			showError(appName, "Pliki zostały zapisane, ale nie udało się uruchomić PFU Studio.\n\n"+err.Error()+"\n\nProgram znajduje się w:\n"+filepath.Join(destination, "PFUStudio.exe"))
			return 1
		}
	}
	return 0
}
