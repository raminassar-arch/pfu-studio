package main

import (
	"bytes"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type api struct {
	store      *store
	template   json.RawMessage
	token      string
	instanceID string
	onShutdown func()
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func writeError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	message := "Nie udało się wykonać operacji. " + err.Error()
	var expected *apiError
	if errors.As(err, &expected) {
		status = expected.status
		message = expected.message
	}
	writeJSON(w, status, map[string]string{"error": message})
}

func requestRecord(w http.ResponseWriter, r *http.Request) (record, error) {
	reader := http.MaxBytesReader(w, r.Body, maxJSON)
	data, err := io.ReadAll(reader)
	if err != nil {
		return nil, problem(http.StatusRequestEntityTooLarge, "Dane JSON przekraczają limit 8 MB.")
	}
	return decodeRecord(bytes.NewReader(data))
}

func methodOnly(w http.ResponseWriter, r *http.Request, allowed ...string) bool {
	for _, method := range allowed {
		if r.Method == method {
			return true
		}
	}
	w.Header().Set("Allow", strings.Join(allowed, ", "))
	writeError(w, problem(http.StatusMethodNotAllowed, "Ta metoda HTTP nie jest obsługiwana."))
	return false
}

func (a *api) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	if r.URL.Path == "/health" {
		if methodOnly(w, r, http.MethodGet) {
			writeJSON(w, http.StatusOK, record{"app": "PFUStudio", "version": appVersion, "instanceId": a.instanceID})
		}
		return
	}
	if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-PFU-Token")), []byte(a.token)) != 1 || a.token == "" {
		writeError(w, problem(http.StatusUnauthorized, "Brak autoryzacji. Otwórz aplikację ponownie z programu PFU Studio."))
		return
	}
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	if len(parts) < 2 || parts[0] != "api" {
		writeError(w, problem(http.StatusNotFound, "Nie znaleziono operacji."))
		return
	}
	if parts[1] != "projects" && len(parts) != 2 {
		writeError(w, problem(http.StatusNotFound, "Nie znaleziono operacji."))
		return
	}
	switch parts[1] {
	case "bootstrap":
		if len(parts) != 2 || !methodOnly(w, r, http.MethodGet) {
			return
		}
		a.bootstrap(w, r)
	case "projects":
		a.projectsRoute(w, r, parts[2:])
	case "templates":
		if len(parts) != 2 || !methodOnly(w, r, http.MethodGet, http.MethodPost) {
			return
		}
		a.templatesRoute(w, r)
	case "import":
		if len(parts) != 2 || !methodOnly(w, r, http.MethodPost) {
			return
		}
		a.importProject(w, r)
	case "backup":
		if len(parts) != 2 || !methodOnly(w, r, http.MethodGet) {
			return
		}
		a.downloadBackup(w, r, "")
	case "open-data-folder":
		if len(parts) != 2 || !methodOnly(w, r, http.MethodPost) {
			return
		}
		if err := openDataFolder(a.store.dir); err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, record{"ok": true})
	case "shutdown":
		if len(parts) != 2 || !methodOnly(w, r, http.MethodPost) {
			return
		}
		writeJSON(w, http.StatusOK, record{"ok": true})
		if a.onShutdown != nil {
			go func() { time.Sleep(50 * time.Millisecond); a.onShutdown() }()
		}
	default:
		writeError(w, problem(http.StatusNotFound, "Nie znaleziono operacji."))
	}
}

func (a *api) bootstrap(w http.ResponseWriter, _ *http.Request) {
	a.store.mu.RLock()
	projects, err := a.store.listProjects()
	var templates []record
	if err == nil {
		templates, err = a.store.listTemplates()
	}
	a.store.mu.RUnlock()
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, record{
		"template": a.template, "projects": projects, "templates": templates,
		"app": record{"version": appVersion, "dataDir": a.store.dir},
	})
}

func (a *api) projectsRoute(w http.ResponseWriter, r *http.Request, parts []string) {
	if len(parts) == 0 {
		if !methodOnly(w, r, http.MethodGet, http.MethodPost) {
			return
		}
		if r.Method == http.MethodGet {
			a.store.mu.RLock()
			projects, err := a.store.listProjects()
			a.store.mu.RUnlock()
			if err != nil {
				writeError(w, err)
				return
			}
			writeJSON(w, http.StatusOK, projects)
			return
		}
		value, err := requestRecord(w, r)
		if err != nil {
			writeError(w, err)
			return
		}
		a.store.mu.Lock()
		project, err := a.store.createProject(value)
		a.store.mu.Unlock()
		if err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, project)
		return
	}
	id := parts[0]
	if !safeID.MatchString(id) {
		writeError(w, problem(http.StatusBadRequest, "Nieprawidłowy identyfikator projektu."))
		return
	}
	if len(parts) == 1 {
		if !methodOnly(w, r, http.MethodGet, http.MethodPut) {
			return
		}
		if r.Method == http.MethodGet {
			a.store.mu.RLock()
			project, err := a.store.loadProject(id)
			a.store.mu.RUnlock()
			if err != nil {
				writeError(w, err)
				return
			}
			writeJSON(w, http.StatusOK, project)
		} else {
			a.updateProject(w, r, id)
		}
		return
	}
	switch parts[1] {
	case "archive":
		if len(parts) != 2 {
			writeError(w, problem(http.StatusNotFound, "Nie znaleziono operacji projektu."))
			return
		}
		if len(parts) == 2 && methodOnly(w, r, http.MethodPost) {
			a.archiveProject(w, r, id)
		}
	case "files":
		if len(parts) == 2 && methodOnly(w, r, http.MethodPost) {
			a.uploadFile(w, r, id)
			return
		}
		if len(parts) == 3 && methodOnly(w, r, http.MethodGet) {
			a.downloadFile(w, r, id, parts[2])
			return
		}
		if len(parts) > 3 {
			writeError(w, problem(http.StatusNotFound, "Nie znaleziono pliku."))
		}
	case "backup":
		if len(parts) != 2 {
			writeError(w, problem(http.StatusNotFound, "Nie znaleziono operacji projektu."))
			return
		}
		if len(parts) == 2 && methodOnly(w, r, http.MethodGet) {
			a.downloadBackup(w, r, id)
		}
	default:
		writeError(w, problem(http.StatusNotFound, "Nie znaleziono operacji projektu."))
	}
}

func (a *api) updateProject(w http.ResponseWriter, r *http.Request, id string) {
	value, err := requestRecord(w, r)
	if err != nil {
		writeError(w, err)
		return
	}
	expected, valid := revisionValue(value["revision"])
	if !valid {
		writeError(w, problem(http.StatusBadRequest, "Brak prawidłowego numeru rewizji."))
		return
	}
	if err = normalizeProject(value); err != nil {
		writeError(w, err)
		return
	}
	a.store.mu.Lock()
	defer a.store.mu.Unlock()
	current, err := a.store.loadProject(id)
	if err != nil {
		writeError(w, err)
		return
	}
	revision, _ := revisionValue(current["revision"])
	if expected != revision {
		writeJSON(w, http.StatusConflict, record{
			"error":           "Projekt został zmieniony w innej karcie. Wczytaj aktualną wersję przed zapisem.",
			"currentRevision": revision,
		})
		return
	}
	value["id"] = id
	value["createdAt"] = current["createdAt"]
	value["updatedAt"] = nowString()
	value["revision"] = revision + 1
	// Attachments are managed by dedicated endpoints, never by a stale editor.
	value["files"] = current["files"]
	if value["archived"] == nil {
		value["archived"] = current["archived"]
	}
	if err = a.store.saveProject(value); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, value)
}

func (a *api) archiveProject(w http.ResponseWriter, r *http.Request, id string) {
	value, err := requestRecord(w, r)
	if err != nil {
		writeError(w, err)
		return
	}
	archived, valid := value["archived"].(bool)
	if !valid {
		writeError(w, problem(http.StatusBadRequest, "Pole archived musi mieć wartość true lub false."))
		return
	}
	a.store.mu.Lock()
	defer a.store.mu.Unlock()
	project, err := a.store.loadProject(id)
	if err != nil {
		writeError(w, err)
		return
	}
	if old, _ := project["archived"].(bool); old != archived {
		revision, _ := revisionValue(project["revision"])
		project["archived"], project["revision"], project["updatedAt"] = archived, revision+1, nowString()
		if err = a.store.saveProject(project); err != nil {
			writeError(w, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, project)
}

func (a *api) templatesRoute(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		a.store.mu.RLock()
		templates, err := a.store.listTemplates()
		a.store.mu.RUnlock()
		if err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, templates)
		return
	}
	value, err := requestRecord(w, r)
	if err != nil {
		writeError(w, err)
		return
	}
	a.store.mu.Lock()
	template, err := a.store.createTemplate(value)
	a.store.mu.Unlock()
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, template)
}

type receivedUpload struct {
	temp, name, kind, mime string
	size                   int64
}

// Uploads are streamed into a private temporary file. Neither the filename nor
// any ZIP path is ever used as an unchecked filesystem path.
func receiveUpload(w http.ResponseWriter, r *http.Request, directory string, limit int64) (result receivedUpload, err error) {
	r.Body = http.MaxBytesReader(w, r.Body, limit+(1<<20))
	reader, err := r.MultipartReader()
	if err != nil {
		return result, problem(http.StatusBadRequest, "Oczekiwano formularza multipart z plikiem.")
	}
	result.kind = "attachment"
	defer func() {
		if err != nil && result.temp != "" {
			_ = os.Remove(result.temp)
		}
	}()
	for count := 0; ; count++ {
		if count > 16 {
			return result, problem(http.StatusBadRequest, "Formularz ma zbyt wiele części.")
		}
		part, nextErr := reader.NextPart()
		if nextErr == io.EOF {
			break
		}
		if nextErr != nil {
			var tooLarge *http.MaxBytesError
			if errors.As(nextErr, &tooLarge) {
				return result, problem(http.StatusRequestEntityTooLarge, "Przesyłany plik przekracza limit %d MiB.", limit>>20)
			}
			return result, problem(http.StatusBadRequest, "Nie można odczytać przesłanego formularza.")
		}
		_, disposition, parseErr := mime.ParseMediaType(part.Header.Get("Content-Disposition"))
		if parseErr != nil {
			return result, problem(http.StatusBadRequest, "Nieprawidłowy nagłówek przesyłanego pliku.")
		}
		if disposition["name"] == "file" {
			if result.temp != "" {
				return result, problem(http.StatusBadRequest, "Prześlij jeden plik naraz.")
			}
			result.name = disposition["filename"]
			if !validFilename(result.name) {
				return result, problem(http.StatusBadRequest, "Nazwa pliku jest nieprawidłowa lub zawiera ścieżkę.")
			}
			file, createErr := os.CreateTemp(directory, ".upload-*")
			if createErr != nil {
				return result, createErr
			}
			result.temp = file.Name()
			_ = file.Chmod(0600)
			result.size, err = io.Copy(file, io.LimitReader(part, limit+1))
			if err == nil && result.size > limit {
				err = problem(http.StatusRequestEntityTooLarge, "Przesyłany plik przekracza limit %d MiB.", limit>>20)
			}
			if err == nil {
				err = file.Sync()
			}
			closeErr := file.Close()
			if err == nil {
				err = closeErr
			}
			if err != nil {
				return result, err
			}
			result.mime = part.Header.Get("Content-Type")
		} else {
			value, readErr := io.ReadAll(io.LimitReader(part, 4097))
			if readErr != nil || len(value) > 4096 {
				return result, problem(http.StatusBadRequest, "Nieprawidłowa wartość formularza.")
			}
			if disposition["name"] == "kind" {
				result.kind = strings.TrimSpace(string(value))
			}
		}
		_ = part.Close()
	}
	if result.temp == "" {
		return result, problem(http.StatusBadRequest, "Nie przesłano pliku w polu file.")
	}
	if result.kind != "attachment" && result.kind != "export" {
		return result, problem(http.StatusBadRequest, "Rodzaj pliku musi wynosić attachment lub export.")
	}
	if _, _, parseErr := mime.ParseMediaType(result.mime); parseErr != nil {
		file, openErr := os.Open(result.temp)
		if openErr != nil {
			return result, openErr
		}
		var header [512]byte
		n, _ := file.Read(header[:])
		_ = file.Close()
		result.mime = http.DetectContentType(header[:n])
	}
	return result, nil
}

func (a *api) uploadFile(w http.ResponseWriter, r *http.Request, id string) {
	// Confirm existence before accepting a potentially large body.
	a.store.mu.RLock()
	_, err := a.store.loadProject(id)
	a.store.mu.RUnlock()
	if err != nil {
		writeError(w, err)
		return
	}
	upload, err := receiveUpload(w, r, a.store.dir, maxUpload)
	if err != nil {
		writeError(w, err)
		return
	}
	defer os.Remove(upload.temp)
	a.store.mu.Lock()
	defer a.store.mu.Unlock()
	project, err := a.store.loadProject(id)
	if err != nil {
		writeError(w, err)
		return
	}
	files, err := projectFiles(project)
	if err != nil {
		writeError(w, err)
		return
	}
	fileID, err := randomID("f_")
	if err != nil {
		writeError(w, err)
		return
	}
	directory, _ := a.store.projectPath(id)
	if err = noSymlink(filepath.Join(directory, "files")); err != nil {
		writeError(w, err)
		return
	}
	target := filepath.Join(directory, "files", fileID)
	if err = os.Rename(upload.temp, target); err != nil {
		writeError(w, err)
		return
	}
	metadata := fileMeta{fileID, upload.name, upload.size, upload.kind, nowString(), upload.mime}
	project["files"] = append(files, metadata)
	project["updatedAt"] = nowString()
	if err = a.store.saveProject(project); err != nil {
		_ = os.Remove(target)
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, metadata)
}

func (a *api) downloadFile(w http.ResponseWriter, r *http.Request, id, fileID string) {
	a.store.mu.RLock()
	project, err := a.store.loadProject(id)
	var found *fileMeta
	var file *os.File
	if err == nil {
		var files []fileMeta
		files, err = projectFiles(project)
		for _, metadata := range files {
			if metadata.ID == fileID {
				copy := metadata
				found = &copy
				break
			}
		}
		if err == nil && found == nil {
			err = problem(http.StatusNotFound, "Nie znaleziono pliku.")
		}
		if err == nil {
			var filename string
			filename, err = a.store.storedFilePath(id, fileID)
			if err == nil {
				file, err = os.Open(filename)
			}
		}
	}
	a.store.mu.RUnlock()
	if err != nil {
		writeError(w, err)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		writeError(w, err)
		return
	}
	if !info.Mode().IsRegular() {
		writeError(w, problem(http.StatusBadRequest, "Nieprawidłowy plik."))
		return
	}
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": found.Name}))
	w.Header().Set("Content-Type", found.MIME)
	w.Header().Set("Cache-Control", "no-store")
	http.ServeContent(w, r, found.Name, info.ModTime(), file)
}

func (a *api) importProject(w http.ResponseWriter, r *http.Request) {
	upload, err := receiveUpload(w, r, a.store.dir, maxZIPUpload)
	if err != nil {
		writeError(w, err)
		return
	}
	defer os.Remove(upload.temp)
	project, err := a.store.importZIP(upload.temp)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, project)
}

func (a *api) downloadBackup(w http.ResponseWriter, r *http.Request, projectID string) {
	// Full-folder backups may be larger than project imports; allow the local
	// download to finish without the server's ordinary response deadline.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Time{})
	file, err := a.store.makeBackup(projectID)
	if err != nil {
		writeError(w, err)
		return
	}
	defer func() { _ = file.Close(); _ = os.Remove(file.Name()) }()
	info, err := file.Stat()
	if err != nil {
		writeError(w, err)
		return
	}
	kind := "baza"
	if projectID != "" {
		kind = "projekt"
	}
	name := fmt.Sprintf("PFUStudio_%s_%s.zip", kind, time.Now().Format("2006-01-02_150405"))
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Cache-Control", "no-store")
	http.ServeContent(w, r, name, info.ModTime(), file)
}
