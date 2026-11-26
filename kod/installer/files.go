package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"
)

const (
	maxArchiveBytes  = 128 << 20
	maxFileBytes     = 128 << 20
	maxTotalBytes    = 256 << 20
	maxEntries       = 5000
	maxBackupFile    = 512 << 20
	maxBackupTotal   = 1 << 30
	maxRelativeUnits = 220
)

type packageFile struct {
	Name string
	Data []byte
	Hash [sha256.Size]byte
}

type packageContents struct {
	Files []packageFile
	Dirs  []string
}

type installResult struct {
	Created   int
	Updated   int
	Unchanged int
	BackupDir string
}

type plannedFile struct {
	File         packageFile
	Destination  string
	Existing     bool
	PreviousHash [sha256.Size]byte
	PreviousSize int64
	Temporary    string
}

func validatePayload(data []byte) (packageContents, error) {
	var contents packageContents
	if len(data) == 0 || len(data) > maxArchiveBytes {
		return contents, errors.New("Rozmiar pakietu ZIP jest nieprawidłowy lub przekracza 128 MiB.")
	}
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return contents, fmt.Errorf("Nie można odczytać ZIP: %w", err)
	}
	if len(reader.File) == 0 || len(reader.File) > maxEntries {
		return contents, errors.New("Pakiet musi zawierać od 1 do 5000 wpisów.")
	}
	type node struct {
		name string
		dir  bool
	}
	nodes := make(map[string]node)
	explicit := make(map[string]bool)
	var total uint64
	var sourceCount int
	required := map[string]bool{"PFUStudio.exe": false, "Instrukcja.txt": false, "README_PL.md": false}
	for _, entry := range reader.File {
		isDir := entry.FileInfo().IsDir()
		name, err := validateArchiveName(entry.Name, isDir)
		if err != nil {
			return contents, err
		}
		mode := entry.Mode()
		if mode&os.ModeSymlink != 0 || (!mode.IsRegular() && !mode.IsDir()) {
			return contents, fmt.Errorf("Niedozwolony typ wpisu ZIP: %s", entry.Name)
		}
		key := strings.ToUpper(name)
		if explicit[key] {
			return contents, fmt.Errorf("Powtórzona ścieżka w ZIP: %s", name)
		}
		explicit[key] = true
		parts := strings.Split(name, "/")
		for i := range parts {
			prefix := strings.Join(parts[:i+1], "/")
			prefixKey := strings.ToUpper(prefix)
			dir := i < len(parts)-1 || isDir
			if old, exists := nodes[prefixKey]; exists {
				if old.name != prefix || old.dir != dir {
					return contents, fmt.Errorf("Konflikt nazw pliku lub folderu w ZIP: %s", prefix)
				}
			} else {
				nodes[prefixKey] = node{name: prefix, dir: dir}
			}
		}
		if isDir {
			if entry.UncompressedSize64 != 0 {
				return contents, fmt.Errorf("Wpis folderu zawiera dane: %s", name)
			}
			continue
		}
		if entry.UncompressedSize64 > maxFileBytes {
			return contents, fmt.Errorf("Plik przekracza 128 MiB: %s", name)
		}
		total += entry.UncompressedSize64
		if total > maxTotalBytes {
			return contents, errors.New("Łączny rozmiar danych po rozpakowaniu przekracza 256 MiB.")
		}
		stream, err := entry.Open()
		if err != nil {
			return contents, fmt.Errorf("Nie można odczytać %s: %w", name, err)
		}
		fileData, readErr := io.ReadAll(io.LimitReader(stream, int64(entry.UncompressedSize64)+1))
		closeErr := stream.Close()
		if readErr != nil {
			return contents, fmt.Errorf("Uszkodzony plik %s: %w", name, readErr)
		}
		if closeErr != nil || uint64(len(fileData)) != entry.UncompressedSize64 || len(fileData) > maxFileBytes {
			return contents, fmt.Errorf("Niezgodny rozmiar lub błąd odczytu: %s", name)
		}
		if name == "PFUStudio.exe" && !isWindowsExecutable(fileData) {
			return contents, errors.New("PFUStudio.exe nie ma poprawnego nagłówka pliku wykonywalnego Windows.")
		}
		if _, ok := required[name]; ok {
			required[name] = true
		}
		if strings.HasPrefix(name, "kod/") {
			sourceCount++
		}
		contents.Files = append(contents.Files, packageFile{Name: name, Data: fileData, Hash: sha256.Sum256(fileData)})
	}
	for name, present := range required {
		if !present {
			return contents, fmt.Errorf("Brak wymaganego pliku: %s", name)
		}
	}
	if sourceCount == 0 {
		return contents, errors.New("Brak kodu źródłowego w podfolderze kod.")
	}
	for _, n := range nodes {
		if n.dir {
			contents.Dirs = append(contents.Dirs, n.name)
		}
	}
	sort.Strings(contents.Dirs)
	// Publish the executable last, after its documentation and source files.
	sort.Slice(contents.Files, func(i, j int) bool {
		if contents.Files[i].Name == "PFUStudio.exe" {
			return false
		}
		if contents.Files[j].Name == "PFUStudio.exe" {
			return true
		}
		return contents.Files[i].Name < contents.Files[j].Name
	})
	return contents, nil
}

func validateArchiveName(raw string, isDir bool) (string, error) {
	name := raw
	if isDir {
		name = strings.TrimSuffix(name, "/")
	}
	if name == "" || !utf8.ValidString(name) || strings.Contains(name, "\\") || strings.HasPrefix(name, "/") || path.Clean(name) != name {
		return "", fmt.Errorf("Niebezpieczna ścieżka w ZIP: %q", raw)
	}
	if len(utf16.Encode([]rune(name))) > maxRelativeUnits {
		return "", fmt.Errorf("Zbyt długa ścieżka w ZIP: %s", name)
	}
	for _, part := range strings.Split(name, "/") {
		if part == "" || part == "." || part == ".." || strings.HasSuffix(part, ".") || strings.HasSuffix(part, " ") || strings.ContainsAny(part, `<>:"|?*`) {
			return "", fmt.Errorf("Niedozwolona nazwa w ZIP: %q", raw)
		}
		for _, r := range part {
			if r < 32 || r == 127 {
				return "", fmt.Errorf("Znak sterujący w ścieżce ZIP: %q", raw)
			}
		}
		base := strings.ToUpper(strings.SplitN(part, ".", 2)[0])
		switch base {
		case "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$", "CLOCK$":
			return "", fmt.Errorf("Zastrzeżona nazwa Windows w ZIP: %s", part)
		}
		if strings.HasPrefix(base, "COM") || strings.HasPrefix(base, "LPT") {
			suffix := strings.TrimPrefix(strings.TrimPrefix(base, "COM"), "LPT")
			if len([]rune(suffix)) == 1 && strings.ContainsRune("123456789¹²³", []rune(suffix)[0]) {
				return "", fmt.Errorf("Zastrzeżona nazwa Windows w ZIP: %s", part)
			}
		}
	}
	allowedRootFile := name == "PFUStudio.exe" || name == "Instrukcja.txt" || name == "README_PL.md" || name == "Licencje_Go.txt" || name == "SUMY_SHA256.txt"
	if (!isDir && allowedRootFile) || (isDir && name == "kod") || strings.HasPrefix(name, "kod/") {
		return name, nil
	}
	return "", fmt.Errorf("Plik lub folder poza dozwolonym zakresem pakietu: %s", name)
}

func isWindowsExecutable(data []byte) bool {
	if len(data) < 64 || data[0] != 'M' || data[1] != 'Z' {
		return false
	}
	offset := uint64(binary.LittleEndian.Uint32(data[0x3c:0x40]))
	return offset+4 <= uint64(len(data)) && bytes.Equal(data[offset:offset+4], []byte{'P', 'E', 0, 0})
}

func safeJoin(root, relative string) (string, error) {
	full := filepath.Join(root, filepath.FromSlash(relative))
	rel, err := filepath.Rel(root, full)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(os.PathSeparator)) || filepath.IsAbs(rel) {
		return "", fmt.Errorf("Ścieżka wychodzi poza folder docelowy: %s", relative)
	}
	return full, nil
}

func inspectPath(name string) (os.FileInfo, error) {
	info, err := os.Lstat(name)
	if err != nil {
		return nil, err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return nil, fmt.Errorf("Ścieżka jest dowiązaniem i nie zostanie użyta: %s", name)
	}
	reparse, err := isReparsePoint(name)
	if err != nil {
		return nil, fmt.Errorf("Nie można sprawdzić atrybutów %s: %w", name, err)
	}
	if reparse {
		return nil, fmt.Errorf("Ścieżka jest punktem ponownej analizy lub przekierowaniem i nie zostanie użyta: %s", name)
	}
	return info, nil
}

func directoryParts(name string) ([]string, error) {
	clean := filepath.Clean(name)
	if !filepath.IsAbs(clean) {
		return nil, fmt.Errorf("Folder docelowy nie jest ścieżką bezwzględną: %s", name)
	}
	volume := filepath.VolumeName(clean)
	current := volume + string(os.PathSeparator)
	parts := []string{current}
	tail := strings.TrimPrefix(clean, volume)
	tail = strings.Trim(tail, string(os.PathSeparator))
	if tail != "" {
		for _, segment := range strings.Split(tail, string(os.PathSeparator)) {
			current = filepath.Join(current, segment)
			parts = append(parts, current)
		}
	}
	return parts, nil
}

func checkDirectoryChain(name string, allowMissing bool) error {
	parts, err := directoryParts(name)
	if err != nil {
		return err
	}
	for _, part := range parts {
		info, err := inspectPath(part)
		if err != nil {
			if allowMissing && errors.Is(err, os.ErrNotExist) {
				return nil
			}
			return fmt.Errorf("Nie można użyć folderu %s: %w", part, err)
		}
		if !info.IsDir() {
			return fmt.Errorf("Ścieżka nie jest folderem: %s", part)
		}
	}
	return nil
}

func ensureDirectory(name string) error {
	parts, err := directoryParts(name)
	if err != nil {
		return err
	}
	for _, part := range parts {
		info, err := inspectPath(part)
		if errors.Is(err, os.ErrNotExist) {
			if err = os.Mkdir(part, 0755); err != nil && !errors.Is(err, os.ErrExist) {
				return fmt.Errorf("Nie można utworzyć folderu %s: %w", part, err)
			}
			info, err = inspectPath(part)
		}
		if err != nil {
			return err
		}
		if !info.IsDir() {
			return fmt.Errorf("Ścieżka nie jest folderem: %s", part)
		}
	}
	return nil
}

func fileHash(name string) ([sha256.Size]byte, int64, error) {
	var sum [sha256.Size]byte
	info, err := inspectPath(name)
	if err != nil {
		return sum, 0, err
	}
	if !info.Mode().IsRegular() || info.Size() > maxBackupFile {
		return sum, 0, fmt.Errorf("Istniejąca ścieżka nie jest zwykłym plikiem lub przekracza 512 MiB: %s", name)
	}
	file, err := os.Open(name)
	if err != nil {
		return sum, 0, err
	}
	defer file.Close()
	hash := sha256.New()
	size, err := io.Copy(hash, io.LimitReader(file, maxBackupFile+1))
	if err != nil || size > maxBackupFile {
		if err == nil {
			err = errors.New("Plik zmienił rozmiar podczas odczytu.")
		}
		return sum, size, err
	}
	copy(sum[:], hash.Sum(nil))
	return sum, size, nil
}

func planInstallation(root string, contents packageContents) ([]*plannedFile, int, error) {
	if err := checkDirectoryChain(root, true); err != nil {
		return nil, 0, err
	}
	for _, relative := range contents.Dirs {
		folder, err := safeJoin(root, relative)
		if err != nil {
			return nil, 0, err
		}
		if err := checkDirectoryChain(folder, true); err != nil {
			return nil, 0, err
		}
	}
	var plan []*plannedFile
	var unchanged int
	var backupSize int64
	for _, file := range contents.Files {
		target, err := safeJoin(root, file.Name)
		if err != nil {
			return nil, 0, err
		}
		item := &plannedFile{File: file, Destination: target}
		sum, size, err := fileHash(target)
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, 0, fmt.Errorf("Nie można przygotować pliku %s: %w", target, err)
		}
		if err == nil {
			if size == int64(len(file.Data)) && sum == file.Hash {
				unchanged++
				continue
			}
			item.Existing, item.PreviousHash, item.PreviousSize = true, sum, size
			backupSize += size
			if backupSize > maxBackupTotal {
				return nil, 0, errors.New("Kopie plików do zastąpienia przekraczają łącznie 1 GiB. Nie rozpoczęto podmiany.")
			}
		}
		plan = append(plan, item)
	}
	return plan, unchanged, nil
}

func stageBytes(target string, data []byte) (temporary string, err error) {
	if err = ensureDirectory(filepath.Dir(target)); err != nil {
		return "", err
	}
	file, err := os.CreateTemp(filepath.Dir(target), ".pfustudio-tmp-*")
	if err != nil {
		return "", err
	}
	temporary = file.Name()
	defer func() {
		_ = file.Close()
		if err != nil {
			_ = os.Remove(temporary)
			temporary = ""
		}
	}()
	if _, err = file.Write(data); err != nil {
		return temporary, err
	}
	if err = file.Sync(); err != nil {
		return temporary, err
	}
	if err = file.Close(); err != nil {
		return temporary, err
	}
	return temporary, nil
}

func makeBackupDirectory(root string) (string, error) {
	base := "_kopia_" + time.Now().Format("20060102_150405")
	for counter := 0; counter < 1000; counter++ {
		name := base
		if counter > 0 {
			name += fmt.Sprintf("_%03d", counter)
		}
		folder := filepath.Join(root, name)
		if err := os.Mkdir(folder, 0755); err != nil {
			if errors.Is(err, os.ErrExist) {
				continue
			}
			return "", err
		}
		if err := checkDirectoryChain(folder, false); err != nil {
			return "", err
		}
		return folder, nil
	}
	return "", errors.New("Nie można wybrać nieużywanej nazwy folderu kopii zapasowej.")
}

func backupFile(item *plannedFile, backupRoot string) (err error) {
	backup, err := safeJoin(backupRoot, item.File.Name)
	if err != nil {
		return err
	}
	if err := ensureDirectory(filepath.Dir(backup)); err != nil {
		return err
	}
	if err := checkDirectoryChain(filepath.Dir(item.Destination), false); err != nil {
		return err
	}
	info, err := inspectPath(item.Destination)
	if err != nil || !info.Mode().IsRegular() {
		if err == nil {
			err = errors.New("Ścieżka przestała być zwykłym plikiem.")
		}
		return err
	}
	source, err := os.Open(item.Destination)
	if err != nil {
		return err
	}
	defer source.Close()
	copyFile, err := os.CreateTemp(filepath.Dir(backup), ".pfustudio-tmp-*")
	if err != nil {
		return err
	}
	temporary := copyFile.Name()
	defer func() {
		_ = copyFile.Close()
		_ = os.Remove(temporary)
	}()
	hash := sha256.New()
	size, err := io.Copy(io.MultiWriter(copyFile, hash), io.LimitReader(source, maxBackupFile+1))
	if err != nil {
		return err
	}
	var copiedHash [sha256.Size]byte
	copy(copiedHash[:], hash.Sum(nil))
	if size != item.PreviousSize || copiedHash != item.PreviousHash {
		return fmt.Errorf("Plik zmienił się podczas tworzenia kopii: %s", item.Destination)
	}
	if err = copyFile.Sync(); err != nil {
		return err
	}
	if err = copyFile.Close(); err != nil {
		return err
	}
	return moveFileAtomically(temporary, backup, false)
}

func installPackage(root string, contents packageContents) (result installResult, err error) {
	plan, unchanged, err := planInstallation(root, contents)
	if err != nil {
		return result, err
	}
	result.Unchanged = unchanged
	if err := ensureDirectory(root); err != nil {
		return result, err
	}
	for _, relative := range contents.Dirs {
		folder, err := safeJoin(root, relative)
		if err != nil {
			return result, err
		}
		if err := ensureDirectory(folder); err != nil {
			return result, err
		}
	}
	// Prepare every complete new file before publishing any change.
	defer func() {
		for _, item := range plan {
			if item.Temporary != "" {
				_ = os.Remove(item.Temporary)
			}
		}
	}()
	for _, item := range plan {
		item.Temporary, err = stageBytes(item.Destination, item.File.Data)
		if err != nil {
			return result, fmt.Errorf("Nie można przygotować nowej wersji %s: %w", item.Destination, err)
		}
	}
	// Back up all changed existing files before overwriting the first one.
	for _, item := range plan {
		if !item.Existing {
			continue
		}
		if result.BackupDir == "" {
			result.BackupDir, err = makeBackupDirectory(root)
			if err != nil {
				return result, fmt.Errorf("Nie można utworzyć kopii zapasowej: %w", err)
			}
		}
		if err = backupFile(item, result.BackupDir); err != nil {
			return result, fmt.Errorf("Nie można skopiować wcześniejszego pliku %s: %w", item.Destination, err)
		}
	}
	for _, item := range plan {
		if err := checkDirectoryChain(filepath.Dir(item.Destination), false); err != nil {
			return result, err
		}
		if item.Existing {
			sum, size, err := fileHash(item.Destination)
			if err != nil || size != item.PreviousSize || sum != item.PreviousHash {
				return result, fmt.Errorf("Plik zmienił się lub stał się niedostępny po utworzeniu kopii. Nie zostanie podmieniony: %s", item.Destination)
			}
		} else {
			if _, err := inspectPath(item.Destination); !errors.Is(err, os.ErrNotExist) {
				return result, fmt.Errorf("W miejscu nowego pliku pojawił się inny plik lub przeszkoda. Nie zostanie zastąpiona: %s", item.Destination)
			}
		}
		if err := moveFileAtomically(item.Temporary, item.Destination, item.Existing); err != nil {
			return result, fmt.Errorf("Nie można opublikować pliku %s: %w", item.Destination, err)
		}
		item.Temporary = ""
		if item.Existing {
			result.Updated++
		} else {
			result.Created++
		}
	}
	return result, nil
}
