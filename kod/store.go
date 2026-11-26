package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
)

const (
	appVersion   = "1.0.0"
	maxJSON      = int64(8 << 20)
	maxUpload    = int64(50 << 20)
	maxZIPUpload = int64(600 << 20)
	maxZIPBytes  = uint64(512 << 20)
	maxZIPItems  = 2000
)

var safeID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$`)

type record map[string]any

type fileMeta struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Size      int64  `json:"size"`
	Kind      string `json:"kind"`
	CreatedAt string `json:"createdAt"`
	MIME      string `json:"mime"`
}

type apiError struct {
	status  int
	message string
}

func (e *apiError) Error() string { return e.message }

func problem(status int, format string, args ...any) error {
	return &apiError{status, fmt.Sprintf(format, args...)}
}

func nowString() string { return time.Now().UTC().Format(time.RFC3339Nano) }

func randomID(prefix string) (string, error) {
	var data [16]byte
	if _, err := rand.Read(data[:]); err != nil {
		return "", err
	}
	return prefix + hex.EncodeToString(data[:]), nil
}

func decodeRecord(reader io.Reader) (record, error) {
	decoder := json.NewDecoder(reader)
	decoder.UseNumber()
	var value record
	if err := decoder.Decode(&value); err != nil || value == nil {
		return nil, problem(http.StatusBadRequest, "Nieprawidłowy dokument JSON.")
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return nil, problem(http.StatusBadRequest, "Dokument zawiera więcej niż jedną wartość JSON.")
	}
	return value, nil
}

func readRecord(filename string) (record, error) {
	file, err := os.Open(filename)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > maxJSON {
		return nil, fmt.Errorf("nieprawidłowy lub zbyt duży plik %s", filename)
	}
	value, err := decodeRecord(io.LimitReader(file, maxJSON+1))
	if err != nil {
		return nil, fmt.Errorf("plik danych %s jest uszkodzony; zachowano oryginał: %v", filename, err)
	}
	return value, nil
}

func atomicJSON(filename string, value any) error {
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	if int64(len(data)) > maxJSON {
		return problem(http.StatusRequestEntityTooLarge, "Dane projektu przekraczają limit 8 MB.")
	}
	data = append(data, '\n')
	file, err := os.CreateTemp(filepath.Dir(filename), ".write-*")
	if err != nil {
		return err
	}
	temp := file.Name()
	defer os.Remove(temp)
	if err = file.Chmod(0600); err == nil {
		_, err = file.Write(data)
	}
	if err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err = os.Rename(temp, filename); err != nil {
		return err
	}
	// A directory sync adds durability on systems that support it. Windows may
	// reject syncing directories, which does not invalidate the completed rename.
	if directory, openErr := os.Open(filepath.Dir(filename)); openErr == nil {
		_ = directory.Sync()
		_ = directory.Close()
	}
	return nil
}

func stringValue(value any) string {
	text, _ := value.(string)
	return text
}

func revisionValue(value any) (int64, bool) {
	switch number := value.(type) {
	case json.Number:
		n, err := number.Int64()
		return n, err == nil && n >= 0
	case int64:
		return number, number >= 0
	case int:
		return int64(number), number >= 0
	case float64:
		n := int64(number)
		return n, number >= 0 && float64(n) == number
	default:
		return 0, false
	}
}

func normalizeProject(value record) error {
	name := strings.TrimSpace(stringValue(value["name"]))
	if name == "" || len(name) > 1000 {
		return problem(http.StatusBadRequest, "Podaj nazwę projektu, maksymalnie 1000 bajtów.")
	}
	value["name"] = name
	for _, key := range []string{"client", "location"} {
		if value[key] == nil {
			value[key] = ""
		} else if _, ok := value[key].(string); !ok {
			return problem(http.StatusBadRequest, "Pole %s musi być tekstem.", key)
		}
	}
	for _, key := range []string{"values", "sectionState"} {
		if value[key] == nil {
			value[key] = map[string]any{}
		} else if _, ok := value[key].(map[string]any); !ok {
			return problem(http.StatusBadRequest, "Pole %s musi być obiektem JSON.", key)
		}
	}
	for _, key := range []string{"cards", "customSections"} {
		if value[key] == nil {
			value[key] = []any{}
		} else if _, ok := value[key].([]any); !ok {
			return problem(http.StatusBadRequest, "Pole %s musi być tablicą JSON.", key)
		}
	}
	if value["archived"] != nil {
		if _, ok := value["archived"].(bool); !ok {
			return problem(http.StatusBadRequest, "Pole archived musi mieć wartość true lub false.")
		}
	}
	return nil
}

func validFilename(name string) bool {
	if name == "" || name == "." || name == ".." || len(name) > 255 {
		return false
	}
	for _, char := range name {
		if unicode.IsControl(char) || strings.ContainsRune(`/\<>:"|?*`, char) {
			return false
		}
	}
	return !strings.HasSuffix(name, ".") && !strings.HasSuffix(name, " ")
}

func validStorageID(id string) bool {
	if !safeID.MatchString(id) {
		return false
	}
	upper := strings.ToUpper(id)
	if upper == "CON" || upper == "PRN" || upper == "AUX" || upper == "NUL" {
		return false
	}
	if len(upper) == 4 && (strings.HasPrefix(upper, "COM") || strings.HasPrefix(upper, "LPT")) && upper[3] >= '1' && upper[3] <= '9' {
		return false
	}
	return true
}

func noSymlink(filename string) error {
	info, err := os.Lstat(filename)
	if err != nil {
		return err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return problem(http.StatusBadRequest, "Dowiązania symboliczne nie są dozwolone w danych aplikacji.")
	}
	return nil
}

type store struct {
	dir string
	mu  sync.RWMutex
}

func newStore(directory string) (*store, error) {
	abs, err := filepath.Abs(directory)
	if err != nil {
		return nil, err
	}
	for _, path := range []string{abs, filepath.Join(abs, "projects"), filepath.Join(abs, "templates")} {
		if err := os.MkdirAll(path, 0700); err != nil {
			return nil, err
		}
	}
	for _, child := range []string{"projects", "templates"} {
		if err := noSymlink(filepath.Join(abs, child)); err != nil {
			return nil, err
		}
	}
	return &store{dir: abs}, nil
}

func (s *store) projectPath(id string) (string, error) {
	if !safeID.MatchString(id) {
		return "", problem(http.StatusBadRequest, "Nieprawidłowy identyfikator projektu.")
	}
	return filepath.Join(s.dir, "projects", id), nil
}

// loadProject is called with s.mu held. It never repairs or overwrites bad data.
func (s *store) loadProject(id string) (record, error) {
	directory, err := s.projectPath(id)
	if err != nil {
		return nil, err
	}
	if err = noSymlink(directory); errors.Is(err, os.ErrNotExist) {
		return nil, problem(http.StatusNotFound, "Nie znaleziono projektu.")
	} else if err != nil {
		return nil, err
	}
	filename := filepath.Join(directory, "project.json")
	if err = noSymlink(filename); err != nil {
		return nil, fmt.Errorf("nie można odczytać projektu %s: %w", id, err)
	}
	value, err := readRecord(filename)
	if err != nil {
		return nil, err
	}
	if stringValue(value["id"]) != id {
		return nil, fmt.Errorf("identyfikator w pliku projektu %s jest niezgodny; zachowano oryginał", id)
	}
	if _, valid := revisionValue(value["revision"]); !valid {
		return nil, fmt.Errorf("plik projektu %s ma nieprawidłową rewizję; zachowano oryginał", id)
	}
	if err = normalizeProject(value); err != nil {
		return nil, fmt.Errorf("plik projektu %s jest uszkodzony; zachowano oryginał: %v", id, err)
	}
	if _, err = projectFiles(value); err != nil {
		return nil, fmt.Errorf("plik projektu %s ma nieprawidłowy rejestr plików; zachowano oryginał: %w", id, err)
	}
	return value, nil
}

func (s *store) saveProject(value record) error {
	directory, err := s.projectPath(stringValue(value["id"]))
	if err != nil {
		return err
	}
	return atomicJSON(filepath.Join(directory, "project.json"), value)
}

func (s *store) listProjects() ([]record, error) {
	entries, err := os.ReadDir(filepath.Join(s.dir, "projects"))
	if err != nil {
		return nil, err
	}
	result := []record{}
	for _, entry := range entries {
		if strings.HasPrefix(entry.Name(), ".") || !safeID.MatchString(entry.Name()) {
			continue
		}
		if entry.Type()&os.ModeSymlink != 0 {
			return nil, fmt.Errorf("projekt %s jest dowiązaniem symbolicznym", entry.Name())
		}
		if !entry.IsDir() {
			continue
		}
		project, err := s.loadProject(entry.Name())
		if err != nil {
			return nil, err
		}
		result = append(result, project)
	}
	sort.SliceStable(result, func(i, j int) bool {
		return stringValue(result[i]["updatedAt"]) > stringValue(result[j]["updatedAt"])
	})
	return result, nil
}

func (s *store) createProject(value record) (record, error) {
	if err := normalizeProject(value); err != nil {
		return nil, err
	}
	id, err := randomID("p_")
	if err != nil {
		return nil, err
	}
	directory, _ := s.projectPath(id)
	if err = os.Mkdir(directory, 0700); err != nil {
		return nil, err
	}
	success := false
	defer func() {
		if !success {
			_ = os.RemoveAll(directory)
		}
	}()
	if err = os.Mkdir(filepath.Join(directory, "files"), 0700); err != nil {
		return nil, err
	}
	value["id"] = id
	value["createdAt"] = nowString()
	value["updatedAt"] = value["createdAt"]
	value["revision"] = int64(1)
	value["files"] = []fileMeta{}
	value["archived"] = false
	if err = s.saveProject(value); err != nil {
		return nil, err
	}
	success = true
	return value, nil
}

func projectFiles(project record) ([]fileMeta, error) {
	if project["files"] == nil {
		return []fileMeta{}, nil
	}
	data, err := json.Marshal(project["files"])
	if err != nil {
		return nil, err
	}
	var files []fileMeta
	if err = json.Unmarshal(data, &files); err != nil {
		return nil, err
	}
	if files == nil {
		files = []fileMeta{}
	}
	seen := map[string]bool{}
	for _, file := range files {
		if !validStorageID(file.ID) || !validFilename(file.Name) || seen[file.ID] || file.Size < 0 || file.Size > maxUpload {
			return nil, fmt.Errorf("nieprawidłowe metadane załącznika")
		}
		if file.Kind != "attachment" && file.Kind != "export" {
			return nil, fmt.Errorf("nieprawidłowy rodzaj pliku")
		}
		seen[file.ID] = true
	}
	return files, nil
}

func (s *store) storedFilePath(projectID, fileID string) (string, error) {
	if !safeID.MatchString(fileID) {
		return "", problem(http.StatusBadRequest, "Nieprawidłowy identyfikator pliku.")
	}
	directory, err := s.projectPath(projectID)
	if err != nil {
		return "", err
	}
	for _, parent := range []string{directory, filepath.Join(directory, "files")} {
		if err = noSymlink(parent); err != nil {
			return "", err
		}
	}
	filename := filepath.Join(directory, "files", fileID)
	if err = noSymlink(filename); err != nil {
		return "", err
	}
	return filename, nil
}

func (s *store) listTemplates() ([]record, error) {
	entries, err := os.ReadDir(filepath.Join(s.dir, "templates"))
	if err != nil {
		return nil, err
	}
	result := []record{}
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") || strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		id := strings.TrimSuffix(entry.Name(), ".json")
		if !safeID.MatchString(id) {
			continue
		}
		filename := filepath.Join(s.dir, "templates", entry.Name())
		if err = noSymlink(filename); err != nil {
			return nil, err
		}
		value, err := readRecord(filename)
		if err != nil {
			return nil, err
		}
		if stringValue(value["id"]) != id || strings.TrimSpace(stringValue(value["name"])) == "" {
			return nil, fmt.Errorf("szablon %s jest uszkodzony; zachowano oryginał", id)
		}
		if _, ok := value["seed"].(map[string]any); !ok {
			return nil, fmt.Errorf("szablon %s nie zawiera poprawnego projektu bazowego", id)
		}
		result = append(result, value)
	}
	sort.SliceStable(result, func(i, j int) bool {
		return stringValue(result[i]["createdAt"]) > stringValue(result[j]["createdAt"])
	})
	return result, nil
}

func (s *store) createTemplate(value record) (record, error) {
	name := strings.TrimSpace(stringValue(value["name"]))
	if name == "" || len(name) > 1000 {
		return nil, problem(http.StatusBadRequest, "Podaj nazwę szablonu.")
	}
	seed, ok := value["seed"].(map[string]any)
	if !ok {
		return nil, problem(http.StatusBadRequest, "Szablon musi zawierać projekt w polu seed.")
	}
	// Clone the seed so stripping project identity cannot mutate a caller's map.
	encoded, err := json.Marshal(seed)
	if err != nil {
		return nil, err
	}
	clean, err := decodeRecord(bytes.NewReader(encoded))
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(stringValue(clean["name"])) == "" {
		clean["name"] = "Projekt z szablonu"
	}
	if err = normalizeProject(clean); err != nil {
		return nil, err
	}
	for _, key := range []string{"id", "createdAt", "updatedAt", "revision", "files"} {
		delete(clean, key)
	}
	clean["archived"] = false
	id, err := randomID("t_")
	if err != nil {
		return nil, err
	}
	result := record{"id": id, "name": name, "seed": clean, "createdAt": nowString()}
	if err = atomicJSON(filepath.Join(s.dir, "templates", id+".json"), result); err != nil {
		return nil, err
	}
	return result, nil
}
