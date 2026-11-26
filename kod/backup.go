package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"
)

type backupEntry struct {
	name     string
	filename string
	data     []byte
	size     int64
	modified time.Time
}

func validateProjectBackupEntries(entries []backupEntry) error {
	if len(entries) > maxZIPItems {
		return problem(http.StatusRequestEntityTooLarge, "Kopia projektu przekracza limit 2000 plików.")
	}
	var total uint64
	for _, entry := range entries {
		if entry.size < 0 || uint64(entry.size) > maxZIPBytes-total {
			return problem(http.StatusRequestEntityTooLarge, "Kopia projektu przekracza limit 512 MiB danych po rozpakowaniu. Zmniejsz liczbę załączników albo wykonaj kopię całej bazy.")
		}
		total += uint64(entry.size)
	}
	return nil
}

func (s *store) makeBackup(projectID string) (_ *os.File, err error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	entries := []backupEntry{}
	if projectID != "" {
		project, loadErr := s.loadProject(projectID)
		if loadErr != nil {
			return nil, loadErr
		}
		data, marshalErr := json.MarshalIndent(project, "", "  ")
		if marshalErr != nil {
			return nil, marshalErr
		}
		entries = append(entries, backupEntry{name: "project.json", data: data, size: int64(len(data)), modified: time.Now()})
		files, parseErr := projectFiles(project)
		if parseErr != nil {
			return nil, parseErr
		}
		for _, metadata := range files {
			filename, pathErr := s.storedFilePath(projectID, metadata.ID)
			if pathErr != nil {
				return nil, fmt.Errorf("brak lub nieprawidłowy załącznik %s: %w", metadata.Name, pathErr)
			}
			info, statErr := os.Stat(filename)
			if statErr != nil {
				return nil, statErr
			}
			if !info.Mode().IsRegular() || info.Size() != metadata.Size {
				return nil, fmt.Errorf("plik %s jest niezgodny z rejestrem; kopia nie została utworzona", metadata.Name)
			}
			entries = append(entries, backupEntry{name: "files/" + metadata.ID, filename: filename, size: info.Size(), modified: info.ModTime()})
		}
	} else {
		manifest, _ := json.MarshalIndent(record{"format": "pfu-studio-backup", "version": 1, "applicationVersion": appVersion, "createdAt": nowString()}, "", "  ")
		entries = append(entries, backupEntry{name: "manifest.json", data: manifest, size: int64(len(manifest)), modified: time.Now()})
		for _, directory := range []string{"projects", "templates"} {
			walkErr := filepath.WalkDir(filepath.Join(s.dir, directory), func(filename string, entry fs.DirEntry, walkErr error) error {
				if walkErr != nil {
					return walkErr
				}
				if strings.HasPrefix(entry.Name(), ".") {
					if entry.IsDir() {
						return filepath.SkipDir
					}
					return nil
				}
				if entry.Type()&os.ModeSymlink != 0 {
					return fmt.Errorf("kopia nie obsługuje dowiązania %s", filename)
				}
				if entry.IsDir() {
					return nil
				}
				info, infoErr := entry.Info()
				if infoErr != nil {
					return infoErr
				}
				if !info.Mode().IsRegular() {
					return fmt.Errorf("nieprawidłowy plik danych %s", filename)
				}
				relative, relErr := filepath.Rel(s.dir, filename)
				if relErr != nil {
					return relErr
				}
				entries = append(entries, backupEntry{name: filepath.ToSlash(relative), filename: filename, size: info.Size(), modified: info.ModTime()})
				return nil
			})
			if walkErr != nil {
				return nil, walkErr
			}
		}
	}
	// A project backup must always be importable by the same version. The full
	// data backup is restored as folders and can therefore exceed these limits.
	if projectID != "" {
		if err = validateProjectBackupEntries(entries); err != nil {
			return nil, err
		}
	}
	output, err := os.CreateTemp(s.dir, ".backup-*.zip")
	if err != nil {
		return nil, err
	}
	defer func() {
		if err != nil {
			_ = output.Close()
			_ = os.Remove(output.Name())
		}
	}()
	writer := zip.NewWriter(output)
	for _, entry := range entries {
		header := &zip.FileHeader{Name: entry.name, Method: zip.Deflate, Modified: entry.modified}
		header.SetMode(0600)
		var destination io.Writer
		destination, err = writer.CreateHeader(header)
		if err != nil {
			_ = writer.Close()
			return nil, err
		}
		if entry.filename == "" {
			_, err = destination.Write(entry.data)
		} else {
			var source *os.File
			source, err = os.Open(entry.filename)
			if err == nil {
				var count int64
				count, err = io.Copy(destination, io.LimitReader(source, entry.size+1))
				_ = source.Close()
				if err == nil && count != entry.size {
					err = fmt.Errorf("plik zmienił się podczas tworzenia kopii")
				}
			}
		}
		if err != nil {
			_ = writer.Close()
			return nil, err
		}
	}
	if err = writer.Close(); err != nil {
		return nil, err
	}
	if err = output.Sync(); err != nil {
		return nil, err
	}
	if _, err = output.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	return output, nil
}

func validZIPName(name string) bool {
	if name == "" || len(name) > 1024 || strings.ContainsAny(name, "\\:\x00") || strings.HasPrefix(name, "/") {
		return false
	}
	trimmed := strings.TrimSuffix(name, "/")
	return trimmed != "" && trimmed != "." && trimmed != ".." && !strings.HasPrefix(trimmed, "../") && path.Clean(trimmed) == trimmed
}

func checkedZIP(filename string) (*zip.ReadCloser, map[string]*zip.File, error) {
	archive, err := zip.OpenReader(filename)
	if err != nil {
		return nil, nil, problem(http.StatusBadRequest, "Nie można otworzyć pliku ZIP.")
	}
	fail := func(message string) (*zip.ReadCloser, map[string]*zip.File, error) {
		_ = archive.Close()
		return nil, nil, problem(http.StatusBadRequest, "%s", message)
	}
	if len(archive.File) > maxZIPItems {
		return fail("Archiwum przekracza limit 2000 elementów.")
	}
	files := map[string]*zip.File{}
	seen := map[string]bool{}
	var total uint64
	for _, file := range archive.File {
		if !validZIPName(file.Name) {
			return fail("Archiwum zawiera niedozwoloną ścieżkę.")
		}
		if file.Mode()&os.ModeSymlink != 0 || (!file.Mode().IsRegular() && !file.FileInfo().IsDir()) {
			return fail("Archiwum zawiera dowiązanie lub nieobsługiwany rodzaj pliku.")
		}
		key := strings.ToLower(strings.TrimSuffix(file.Name, "/"))
		if seen[key] {
			return fail("Archiwum zawiera powtórzoną nazwę pliku.")
		}
		seen[key] = true
		if file.UncompressedSize64 > maxZIPBytes-total {
			return fail("Archiwum przekracza limit 512 MiB po rozpakowaniu.")
		}
		total += file.UncompressedSize64
		if file.FileInfo().IsDir() {
			continue
		}
		files[file.Name] = file
	}
	return archive, files, nil
}

func readZIPRecord(file *zip.File) (record, error) {
	if file == nil {
		return nil, problem(http.StatusBadRequest, "W archiwum nie ma pliku project.json.")
	}
	if file.UncompressedSize64 > uint64(maxJSON) {
		return nil, problem(http.StatusRequestEntityTooLarge, "Projekt w archiwum przekracza limit 8 MB.")
	}
	reader, err := file.Open()
	if err != nil {
		return nil, problem(http.StatusBadRequest, "Nie można odczytać projektu z archiwum.")
	}
	defer reader.Close()
	data, err := io.ReadAll(io.LimitReader(reader, maxJSON+1))
	if err != nil || int64(len(data)) > maxJSON {
		return nil, problem(http.StatusBadRequest, "Dane projektu w archiwum są uszkodzone lub zbyt duże.")
	}
	return decodeRecord(bytes.NewReader(data))
}

func (s *store) importZIP(filename string) (record, error) {
	archive, archiveFiles, err := checkedZIP(filename)
	if err != nil {
		return nil, err
	}
	defer archive.Close()
	if archiveFiles["project.json"] == nil && archiveFiles["manifest.json"] != nil {
		return nil, problem(http.StatusBadRequest, "To kopia całej bazy. Import projektu przyjmuje ZIP z plikiem project.json. Przywracanie całej bazy opisano w instrukcji aplikacji.")
	}
	project, err := readZIPRecord(archiveFiles["project.json"])
	if err != nil {
		return nil, err
	}
	if err = normalizeProject(project); err != nil {
		return nil, err
	}
	files, err := projectFiles(project)
	if err != nil {
		return nil, problem(http.StatusBadRequest, "Nieprawidłowy rejestr plików w kopii projektu.")
	}
	allowed := map[string]bool{"project.json": true}
	seenIDs := map[string]bool{}
	for _, metadata := range files {
		if seenIDs[strings.ToLower(metadata.ID)] {
			return nil, problem(http.StatusBadRequest, "Powtórzony identyfikator załącznika.")
		}
		seenIDs[strings.ToLower(metadata.ID)] = true
		name := "files/" + metadata.ID
		file := archiveFiles[name]
		if file == nil {
			return nil, problem(http.StatusBadRequest, "W kopii brakuje załącznika %s.", metadata.Name)
		}
		if file.UncompressedSize64 > uint64(maxUpload) || file.UncompressedSize64 != uint64(metadata.Size) {
			return nil, problem(http.StatusBadRequest, "Rozmiar załącznika %s jest niezgodny z rejestrem lub przekracza 50 MiB.", metadata.Name)
		}
		allowed[name] = true
	}
	for name := range archiveFiles {
		if !allowed[name] {
			return nil, problem(http.StatusBadRequest, "Kopia projektu zawiera nieznany plik: %s.", name)
		}
	}
	newID, err := randomID("p_")
	if err != nil {
		return nil, err
	}
	stage, err := os.MkdirTemp(filepath.Join(s.dir, "projects"), ".import-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(stage)
	if err = os.Mkdir(filepath.Join(stage, "files"), 0700); err != nil {
		return nil, err
	}
	for index := range files {
		metadata := &files[index]
		reader, openErr := archiveFiles["files/"+metadata.ID].Open()
		if openErr != nil {
			return nil, problem(http.StatusBadRequest, "Uszkodzony załącznik %s.", metadata.Name)
		}
		target, createErr := os.OpenFile(filepath.Join(stage, "files", metadata.ID), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if createErr != nil {
			_ = reader.Close()
			return nil, createErr
		}
		count, copyErr := io.Copy(target, io.LimitReader(reader, maxUpload+1))
		_ = reader.Close()
		if copyErr == nil {
			copyErr = target.Sync()
		}
		closeErr := target.Close()
		if copyErr == nil {
			copyErr = closeErr
		}
		if copyErr != nil || count != metadata.Size {
			return nil, problem(http.StatusBadRequest, "Załącznik %s jest uszkodzony lub ma nieprawidłowy rozmiar.", metadata.Name)
		}
		if _, _, parseErr := mime.ParseMediaType(metadata.MIME); parseErr != nil {
			metadata.MIME = "application/octet-stream"
		}
		if metadata.CreatedAt == "" {
			metadata.CreatedAt = nowString()
		}
	}
	project["id"] = newID
	project["createdAt"] = nowString()
	project["updatedAt"] = project["createdAt"]
	project["revision"] = int64(1)
	project["files"] = files
	if project["archived"] == nil {
		project["archived"] = false
	}
	if err = atomicJSON(filepath.Join(stage, "project.json"), project); err != nil {
		return nil, err
	}
	target, _ := s.projectPath(newID)
	s.mu.Lock()
	err = os.Rename(stage, target)
	s.mu.Unlock()
	if err != nil {
		return nil, err
	}
	return project, nil
}
