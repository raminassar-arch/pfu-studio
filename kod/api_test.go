package main

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type testApp struct {
	t   *testing.T
	api *api
	dir string
}

func newTestApp(t *testing.T) *testApp {
	t.Helper()
	directory := t.TempDir()
	data, err := newStore(directory)
	if err != nil {
		t.Fatal(err)
	}
	return &testApp{t, &api{store: data, token: "test-token", instanceID: "i_test", template: json.RawMessage(`{"id":"pfu-pl-1","sections":[]}`)}, directory}
}

func (app *testApp) request(method, path string, value any) *httptest.ResponseRecorder {
	app.t.Helper()
	var body io.Reader
	if value != nil {
		data, err := json.Marshal(value)
		if err != nil {
			app.t.Fatal(err)
		}
		body = bytes.NewReader(data)
	}
	r := httptest.NewRequest(method, path, body)
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-PFU-Token", "test-token")
	w := httptest.NewRecorder()
	app.api.ServeHTTP(w, r)
	return w
}

func (app *testApp) multipart(path, filename, kind string, data []byte) *httptest.ResponseRecorder {
	app.t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("file", filename)
	if err != nil {
		app.t.Fatal(err)
	}
	if _, err = part.Write(data); err != nil {
		app.t.Fatal(err)
	}
	if kind != "" {
		_ = writer.WriteField("kind", kind)
	}
	if err = writer.Close(); err != nil {
		app.t.Fatal(err)
	}
	r := httptest.NewRequest(http.MethodPost, path, &body)
	r.Header.Set("X-PFU-Token", "test-token")
	r.Header.Set("Content-Type", writer.FormDataContentType())
	w := httptest.NewRecorder()
	app.api.ServeHTTP(w, r)
	return w
}

func requireStatus(t *testing.T, response *httptest.ResponseRecorder, status int) {
	t.Helper()
	if response.Code != status {
		t.Fatalf("status %d, expected %d: %s", response.Code, status, response.Body.String())
	}
}

func responseRecord(t *testing.T, response *httptest.ResponseRecorder) record {
	t.Helper()
	value, err := decodeRecord(response.Body)
	if err != nil {
		t.Fatalf("response JSON: %v", err)
	}
	return value
}

func projectPayload() record {
	return record{
		"name": "Przebudowa szkoły w Łodzi", "client": "Gmina Łódź", "location": "Łódź",
		"revision": 0, "values": map[string]any{"PFU_0001": "Żłobek i szkoła", "PFU_0020": "Zażółć gęślą jaźń"},
		"sectionState": map[string]any{"A1": "ready"}, "cards": []any{map[string]any{"id": "card1", "sectionId": "D1", "values": map[string]any{"PFU_0300": "wymaganie"}}},
		"customSections": []any{map[string]any{"title": "Laboratorium", "text": "Warunki specjalne"}},
		"extraRows":      map[string]any{"A4": map[string]any{"1": []any{[]any{"pole", "wartość"}}}},
		"progress":       map[string]any{"done": 5, "total": 502, "percent": 1},
	}
}

func TestProjectRoundTripRevisionArchiveAndPersistence(t *testing.T) {
	app := newTestApp(t)
	createdResponse := app.request(http.MethodPost, "/api/projects", projectPayload())
	requireStatus(t, createdResponse, http.StatusCreated)
	created := responseRecord(t, createdResponse)
	id := stringValue(created["id"])
	if !strings.HasPrefix(id, "p_") {
		t.Fatal("missing generated ID")
	}
	if revision, _ := revisionValue(created["revision"]); revision != 1 {
		t.Fatal("initial revision must be 1")
	}
	if created["extraRows"] == nil || created["progress"] == nil {
		t.Fatal("unknown fields were dropped")
	}
	created["name"] = "Zaktualizowany projekt"
	updatedResponse := app.request(http.MethodPut, "/api/projects/"+id, created)
	requireStatus(t, updatedResponse, http.StatusOK)
	updated := responseRecord(t, updatedResponse)
	if revision, _ := revisionValue(updated["revision"]); revision != 2 {
		t.Fatal("revision did not advance")
	}
	// The original revision remains stale: a late editor must not overwrite it.
	created["name"] = "Nie wolno nadpisać"
	conflict := app.request(http.MethodPut, "/api/projects/"+id, created)
	requireStatus(t, conflict, http.StatusConflict)
	loaded := responseRecord(t, app.request(http.MethodGet, "/api/projects/"+id, nil))
	if loaded["name"] != "Zaktualizowany projekt" {
		t.Fatal("conflict overwrote project")
	}
	archiveResponse := app.request(http.MethodPost, "/api/projects/"+id+"/archive", record{"archived": true})
	requireStatus(t, archiveResponse, http.StatusOK)
	archived := responseRecord(t, archiveResponse)
	if archived["archived"] != true {
		t.Fatal("archive flag missing")
	}
	if revision, _ := revisionValue(archived["revision"]); revision != 3 {
		t.Fatal("archive must advance revision")
	}
	// Reopen the store to verify disk persistence, including Polish text and extras.
	reopened, err := newStore(app.dir)
	if err != nil {
		t.Fatal(err)
	}
	app.api.store = reopened
	loaded = responseRecord(t, app.request(http.MethodGet, "/api/projects/"+id, nil))
	if loaded["name"] != "Zaktualizowany projekt" || loaded["archived"] != true || loaded["extraRows"] == nil {
		t.Fatal("state was not persisted")
	}
	values := loaded["values"].(map[string]any)
	if values["PFU_0020"] != "Zażółć gęślą jaźń" {
		t.Fatal("Polish text changed")
	}
	bootstrap := app.request(http.MethodGet, "/api/bootstrap", nil)
	requireStatus(t, bootstrap, http.StatusOK)
	if !bytes.Contains(bootstrap.Body.Bytes(), []byte(`"template"`)) || !bytes.Contains(bootstrap.Body.Bytes(), []byte(`"dataDir"`)) {
		t.Fatal("incomplete bootstrap")
	}
}

func unzipEntries(t *testing.T, data []byte) map[string][]byte {
	t.Helper()
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	result := map[string][]byte{}
	for _, file := range reader.File {
		opened, err := file.Open()
		if err != nil {
			t.Fatal(err)
		}
		content, err := io.ReadAll(opened)
		_ = opened.Close()
		if err != nil {
			t.Fatal(err)
		}
		result[file.Name] = content
	}
	return result
}

func TestAttachmentProjectBackupImportAndGlobalBackup(t *testing.T) {
	app := newTestApp(t)
	created := responseRecord(t, app.request(http.MethodPost, "/api/projects", projectPayload()))
	id := stringValue(created["id"])
	content := []byte("%PDF-1.7\nPróba załącznika: Łódź i Żyrardów\n")
	uploadResponse := app.multipart("/api/projects/"+id+"/files", "Załącznik_Łódź.pdf", "attachment", content)
	requireStatus(t, uploadResponse, http.StatusCreated)
	upload := responseRecord(t, uploadResponse)
	fileID := stringValue(upload["id"])
	if upload["name"] != "Załącznik_Łódź.pdf" {
		t.Fatal("filename changed")
	}
	download := app.request(http.MethodGet, "/api/projects/"+id+"/files/"+fileID, nil)
	requireStatus(t, download, http.StatusOK)
	if !bytes.Equal(download.Body.Bytes(), content) {
		t.Fatal("download changed bytes")
	}
	if !strings.HasPrefix(download.Header().Get("Content-Disposition"), "attachment;") {
		t.Fatal("file must be a download")
	}
	// A stale attachment list from the editor cannot remove a newly uploaded file.
	created["files"] = []any{}
	updatedResponse := app.request(http.MethodPut, "/api/projects/"+id, created)
	requireStatus(t, updatedResponse, http.StatusOK)
	updated := responseRecord(t, updatedResponse)
	files, err := projectFiles(updated)
	if err != nil || len(files) != 1 {
		t.Fatal("editor removed uploaded attachment")
	}
	backup := app.request(http.MethodGet, "/api/projects/"+id+"/backup", nil)
	requireStatus(t, backup, http.StatusOK)
	backupBytes := append([]byte(nil), backup.Body.Bytes()...)
	entries := unzipEntries(t, backupBytes)
	if len(entries) != 2 || entries["project.json"] == nil || !bytes.Equal(entries["files/"+fileID], content) {
		t.Fatal("incomplete project backup")
	}
	importResponse := app.multipart("/api/import", "projekt.zip", "", backupBytes)
	requireStatus(t, importResponse, http.StatusCreated)
	imported := responseRecord(t, importResponse)
	newID := stringValue(imported["id"])
	if newID == id || imported["name"] != created["name"] || imported["extraRows"] == nil {
		t.Fatal("invalid imported project")
	}
	if revision, _ := revisionValue(imported["revision"]); revision != 1 {
		t.Fatal("import should start a new revision history")
	}
	download = app.request(http.MethodGet, "/api/projects/"+newID+"/files/"+fileID, nil)
	requireStatus(t, download, http.StatusOK)
	if !bytes.Equal(download.Body.Bytes(), content) {
		t.Fatal("imported attachment changed bytes")
	}
	seed := projectPayload()
	seed["name"] = ""
	seed["files"] = []any{map[string]any{"id": "unreachable"}}
	templateResponse := app.request(http.MethodPost, "/api/templates", record{"name": "Szkoła podstawowa", "seed": seed})
	requireStatus(t, templateResponse, http.StatusCreated)
	template := responseRecord(t, templateResponse)
	cleanSeed := template["seed"].(map[string]any)
	if cleanSeed["name"] != "Projekt z szablonu" || cleanSeed["id"] != nil || cleanSeed["files"] != nil || cleanSeed["extraRows"] == nil {
		t.Fatal("template identity/extra fields are incorrect")
	}
	global := app.request(http.MethodGet, "/api/backup", nil)
	requireStatus(t, global, http.StatusOK)
	allEntries := unzipEntries(t, global.Body.Bytes())
	if allEntries["manifest.json"] == nil || allEntries["projects/"+id+"/project.json"] == nil || allEntries["projects/"+newID+"/files/"+fileID] == nil || allEntries["templates/"+stringValue(template["id"])+".json"] == nil {
		t.Fatal("global backup omitted data")
	}
	for name := range allEntries {
		if strings.Contains(name, "instance") || strings.Contains(name, ".upload-") {
			t.Fatal("runtime or temporary data leaked into backup")
		}
	}
}

func buildZIP(t *testing.T, names []string, symlink bool) []byte {
	t.Helper()
	var result bytes.Buffer
	writer := zip.NewWriter(&result)
	project, _ := json.Marshal(record{"name": "Import test", "files": []any{}})
	base, _ := writer.Create("project.json")
	_, _ = base.Write(project)
	for _, name := range names {
		header := &zip.FileHeader{Name: name, Method: zip.Deflate}
		if symlink {
			header.SetMode(os.ModeSymlink | 0777)
		} else {
			header.SetMode(0600)
		}
		file, err := writer.CreateHeader(header)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = file.Write([]byte("unexpected"))
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return result.Bytes()
}

func TestZIPTraversalSymlinkDuplicateAndSizeAreRejected(t *testing.T) {
	app := newTestApp(t)
	cases := []struct {
		name    string
		files   []string
		symlink bool
	}{
		{"parent traversal", []string{"../escape.txt"}, false},
		{"absolute path", []string{"/escape.txt"}, false},
		{"windows path", []string{`C:\escape.txt`}, false},
		{"backslash traversal", []string{`files\..\escape.txt`}, false},
		{"normalised traversal", []string{"files/../escape.txt"}, false},
		{"symlink", []string{"files/link"}, true},
		{"duplicate", []string{"PROJECT.JSON"}, false},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			response := app.multipart("/api/import", "bad.zip", "", buildZIP(t, test.files, test.symlink))
			requireStatus(t, response, http.StatusBadRequest)
		})
	}
	// A small archive with a forged oversized central-directory entry is rejected
	// before extraction; the test does not allocate a zip bomb in memory or disk.
	oversized := append([]byte(nil), buildZIP(t, nil, false)...)
	central := bytes.Index(oversized, []byte{'P', 'K', 1, 2})
	if central < 0 {
		t.Fatal("ZIP central directory missing")
	}
	binary.LittleEndian.PutUint32(oversized[central+24:central+28], uint32(maxZIPBytes+1))
	response := app.multipart("/api/import", "too-large.zip", "", oversized)
	requireStatus(t, response, http.StatusBadRequest)
	listing := app.request(http.MethodGet, "/api/projects", nil)
	requireStatus(t, listing, http.StatusOK)
	if strings.TrimSpace(listing.Body.String()) != "[]" {
		t.Fatal("rejected imports created projects")
	}
	entries, _ := os.ReadDir(filepath.Join(app.dir, "projects"))
	if len(entries) != 0 {
		t.Fatal("failed imports left data behind")
	}
	if _, err := os.Stat(filepath.Join(app.dir, "escape.txt")); !os.IsNotExist(err) {
		t.Fatal("ZIP escaped the staging directory")
	}
}

func TestAuthMissingFilesAndCorruptProjectPreservation(t *testing.T) {
	app := newTestApp(t)
	for _, token := range []string{"", "wrong"} {
		r := httptest.NewRequest(http.MethodGet, "/api/bootstrap", nil)
		r.Header.Set("X-PFU-Token", token)
		w := httptest.NewRecorder()
		app.api.ServeHTTP(w, r)
		requireStatus(t, w, http.StatusUnauthorized)
		if w.Header().Get("Access-Control-Allow-Origin") != "" {
			t.Fatal("API should not allow cross-origin access")
		}
	}
	r := httptest.NewRequest(http.MethodGet, "/health", nil)
	w := httptest.NewRecorder()
	app.api.ServeHTTP(w, r)
	requireStatus(t, w, http.StatusOK)
	requireStatus(t, app.request(http.MethodGet, "/api/bootstrap/unknown", nil), http.StatusNotFound)
	requireStatus(t, app.request(http.MethodGet, "/api/projects/missing", nil), http.StatusNotFound)
	created := responseRecord(t, app.request(http.MethodPost, "/api/projects", projectPayload()))
	id := stringValue(created["id"])
	badName := app.multipart("/api/projects/"+id+"/files", "../outside.txt", "attachment", []byte("no"))
	requireStatus(t, badName, http.StatusBadRequest)
	filename := filepath.Join(app.dir, "projects", id, "project.json")
	corrupt := []byte(`{"name": "uszkodzone"`)
	if err := os.WriteFile(filename, corrupt, 0600); err != nil {
		t.Fatal(err)
	}
	get := app.request(http.MethodGet, "/api/projects/"+id, nil)
	requireStatus(t, get, http.StatusInternalServerError)
	put := app.request(http.MethodPut, "/api/projects/"+id, created)
	requireStatus(t, put, http.StatusInternalServerError)
	after, err := os.ReadFile(filename)
	if err != nil || !bytes.Equal(after, corrupt) {
		t.Fatal("corrupt project was silently overwritten")
	}
	// A global backup can still rescue the original bytes even when listing fails.
	backup := app.request(http.MethodGet, "/api/backup", nil)
	requireStatus(t, backup, http.StatusOK)
	if !bytes.Equal(unzipEntries(t, backup.Body.Bytes())["projects/"+id+"/project.json"], corrupt) {
		t.Fatal("backup did not preserve corrupt original")
	}
}

func TestConcurrentEditsAllowExactlyOneRevision(t *testing.T) {
	app := newTestApp(t)
	created := responseRecord(t, app.request(http.MethodPost, "/api/projects", projectPayload()))
	id := stringValue(created["id"])
	statuses := make(chan int, 2)
	for _, name := range []string{"Zmiana z pierwszej karty", "Zmiana z drugiej karty"} {
		go func(name string) {
			copy := record{}
			for key, value := range created {
				copy[key] = value
			}
			copy["name"] = name
			statuses <- app.request(http.MethodPut, "/api/projects/"+id, copy).Code
		}(name)
	}
	counts := map[int]int{}
	counts[<-statuses]++
	counts[<-statuses]++
	if counts[http.StatusOK] != 1 || counts[http.StatusConflict] != 1 {
		t.Fatalf("concurrent edits were not serialized: %v", counts)
	}
	current := responseRecord(t, app.request(http.MethodGet, "/api/projects/"+id, nil))
	if revision, _ := revisionValue(current["revision"]); revision != 2 {
		t.Fatalf("unexpected revision %v", current["revision"])
	}
}

func TestProjectBackupSizeBoundaryWithoutLargeFiles(t *testing.T) {
	// These are planned file sizes, not allocated payloads. The same preflight
	// runs before the application creates a project archive on disk.
	entries := []backupEntry{{name: "project.json", size: 1024}}
	for index := 0; index < 10; index++ {
		entries = append(entries, backupEntry{size: 50 << 20})
	}
	entries = append(entries, backupEntry{size: (12 << 20) - 1024})
	if err := validateProjectBackupEntries(entries); err != nil {
		t.Fatalf("512 MiB should be importable: %v", err)
	}
	entries[len(entries)-1].size++
	var limitError *apiError
	if err := validateProjectBackupEntries(entries); !errors.As(err, &limitError) || limitError.status != http.StatusRequestEntityTooLarge {
		t.Fatal("512 MiB + 1 must be rejected before creating an archive")
	}
	if err := validateProjectBackupEntries(make([]backupEntry, maxZIPItems)); err != nil {
		t.Fatal("exact entry-count limit should be allowed")
	}
	if err := validateProjectBackupEntries(make([]backupEntry, maxZIPItems+1)); err == nil {
		t.Fatal("archive entry limit was not enforced")
	}
}

func TestStreamingUploadBoundaryAndCleanup(t *testing.T) {
	for _, length := range []int{8, 9} {
		t.Run(string(rune('0'+length)), func(t *testing.T) {
			directory := t.TempDir()
			var body bytes.Buffer
			writer := multipart.NewWriter(&body)
			part, err := writer.CreateFormFile("file", "small.bin")
			if err != nil {
				t.Fatal(err)
			}
			_, _ = part.Write(bytes.Repeat([]byte("x"), length))
			_ = writer.Close()
			r := httptest.NewRequest(http.MethodPost, "/upload", &body)
			r.Header.Set("Content-Type", writer.FormDataContentType())
			w := httptest.NewRecorder()
			// Exercise the real streamed multipart path with an 8-byte test limit.
			upload, err := receiveUpload(w, r, directory, 8)
			if length == 8 {
				if err != nil || upload.size != 8 {
					t.Fatalf("exact upload limit failed: %v", err)
				}
				_ = os.Remove(upload.temp)
			} else {
				var limitError *apiError
				if !errors.As(err, &limitError) || limitError.status != http.StatusRequestEntityTooLarge {
					t.Fatalf("oversized upload was accepted: %v", err)
				}
			}
			entries, _ := os.ReadDir(directory)
			if len(entries) != 0 {
				t.Fatal("upload temporary file was left behind")
			}
		})
	}
}
