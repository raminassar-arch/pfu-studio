package main

import (
	"context"
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
)

//go:embed web
var embeddedWeb embed.FS

type instanceInfo struct {
	ID        string `json:"id"`
	Port      int    `json:"port"`
	Token     string `json:"token"`
	PID       int    `json:"pid"`
	CreatedAt string `json:"createdAt"`
}

func (i instanceInfo) URL() string {
	return fmt.Sprintf("http://127.0.0.1:%d/#token=%s", i.Port, i.Token)
}

func readInstance(directory string) (*instanceInfo, error) {
	filename := filepath.Join(directory, "instance.json")
	if err := noSymlink(filename); errors.Is(err, os.ErrNotExist) {
		return nil, nil
	} else if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(filename)
	if err != nil {
		return nil, err
	}
	var instance instanceInfo
	if len(data) > 4096 || json.Unmarshal(data, &instance) != nil || instance.Port < 1 || instance.Port > 65535 || len(instance.Token) != 64 || !safeID.MatchString(instance.ID) {
		return nil, fmt.Errorf("plik instance.json jest uszkodzony. Zachowano go bez zmian w %s; po zamknięciu aplikacji przenieś ten plik i uruchom program ponownie", directory)
	}
	if _, err = hex.DecodeString(instance.Token); err != nil {
		return nil, fmt.Errorf("nieprawidłowy token w instance.json; zachowano oryginał")
	}
	client := &http.Client{Timeout: 700 * time.Millisecond, Transport: &http.Transport{Proxy: nil}}
	response, err := client.Get(fmt.Sprintf("http://127.0.0.1:%d/health", instance.Port))
	if err != nil {
		return nil, nil
	}
	defer response.Body.Close()
	var health struct {
		App        string `json:"app"`
		InstanceID string `json:"instanceId"`
	}
	if response.StatusCode != http.StatusOK || json.NewDecoder(io.LimitReader(response.Body, 4096)).Decode(&health) != nil || health.App != "PFUStudio" || health.InstanceID != instance.ID {
		return nil, nil
	}
	return &instance, nil
}

// A small lock directory prevents two simultaneous launches from opening the
// same data set. Stale locks are removed only after no live instance responds.
func acquireInstance(directory string) (existing *instanceInfo, cleanup func(), err error) {
	if existing, err = readInstance(directory); err != nil || existing != nil {
		return existing, nil, err
	}
	lockDir := filepath.Join(directory, ".instance-lock")
	deadline := time.Now().Add(12 * time.Second)
	for {
		err = os.Mkdir(lockDir, 0700)
		if err == nil {
			return nil, func() { _ = os.Remove(lockDir) }, nil
		}
		if !errors.Is(err, os.ErrExist) {
			return nil, nil, err
		}
		if existing, err = readInstance(directory); err != nil || existing != nil {
			return existing, nil, err
		}
		info, statErr := os.Lstat(lockDir)
		if errors.Is(statErr, os.ErrNotExist) {
			continue
		}
		if statErr != nil {
			return nil, nil, statErr
		}
		if info.Mode()&os.ModeSymlink != 0 || !info.IsDir() {
			return nil, nil, fmt.Errorf("nieprawidłowa blokada folderu danych")
		}
		if time.Since(info.ModTime()) > 10*time.Second {
			if removeErr := os.Remove(lockDir); removeErr != nil && !errors.Is(removeErr, os.ErrNotExist) {
				return nil, nil, fmt.Errorf("nie można usunąć nieaktywnej blokady danych: %w", removeErr)
			}
			continue
		}
		if time.Now().After(deadline) {
			return nil, nil, fmt.Errorf("inna instancja uruchamia aplikację; spróbuj ponownie za chwilę")
		}
		time.Sleep(120 * time.Millisecond)
	}
}

func openBrowser(url string) error {
	var command *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		// URL is generated locally from a numeric loopback port and a hex token.
		// Separate exec arguments avoid a cmd.exe shell or interpolated commands.
		command = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
	case "darwin":
		command = exec.Command("open", url)
	default:
		command = exec.Command("xdg-open", url)
	}
	if err := command.Start(); err != nil {
		return err
	}
	go func() { _ = command.Wait() }()
	return nil
}

func openDataFolder(directory string) error {
	var command *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		command = exec.Command("explorer.exe", directory)
	case "darwin":
		command = exec.Command("open", directory)
	default:
		command = exec.Command("xdg-open", directory)
	}
	if err := command.Start(); err != nil {
		return err
	}
	go func() { _ = command.Wait() }()
	return nil
}

func staticHandler(web fs.FS) http.Handler {
	server := http.FileServer(http.FS(web))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Cache-Control", "no-cache")
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if name == "" {
			name = "index.html"
		}
		info, err := fs.Stat(web, name)
		if err != nil || info.IsDir() {
			http.NotFound(w, r)
			return
		}
		server.ServeHTTP(w, r)
	})
}

func run() error {
	flags := flag.NewFlagSet("PFUStudio", flag.ContinueOnError)
	var flagMessages strings.Builder
	flags.SetOutput(&flagMessages)
	dataDirectory := flags.String("data-dir", "", "Folder danych PFU Studio")
	noBrowser := flags.Bool("no-browser", false, "Nie otwieraj przeglądarki; wypisz lokalny adres")
	port := flags.Int("port", 0, "Lokalny port, 0 oznacza automatyczny wybór")
	if err := flags.Parse(os.Args[1:]); err != nil {
		return fmt.Errorf("%s", strings.TrimSpace(flagMessages.String()))
	}
	if *port < 0 || *port > 65535 {
		return fmt.Errorf("port musi mieścić się w zakresie 0–65535")
	}
	if *dataDirectory == "" {
		directory, err := os.UserConfigDir()
		if err != nil {
			return err
		}
		*dataDirectory = filepath.Join(directory, "PFUStudio")
	}
	data, err := newStore(*dataDirectory)
	if err != nil {
		return fmt.Errorf("nie można otworzyć folderu danych: %w", err)
	}
	existing, releaseLock, err := acquireInstance(data.dir)
	if err != nil {
		return err
	}
	if existing != nil {
		if *noBrowser {
			fmt.Println(existing.URL())
			return nil
		}
		return openBrowser(existing.URL())
	}
	defer releaseLock()
	web, err := fs.Sub(embeddedWeb, "web")
	if err != nil {
		return err
	}
	template, err := fs.ReadFile(web, "template.json")
	if err != nil || !json.Valid(template) {
		return fmt.Errorf("wbudowany szablon PFU jest uszkodzony")
	}
	listener, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		return fmt.Errorf("nie można uruchomić lokalnego serwera: %w", err)
	}
	defer listener.Close()
	var tokenBytes [32]byte
	if _, err = rand.Read(tokenBytes[:]); err != nil {
		return err
	}
	instanceID, err := randomID("i_")
	if err != nil {
		return err
	}
	instance := instanceInfo{instanceID, listener.Addr().(*net.TCPAddr).Port, hex.EncodeToString(tokenBytes[:]), os.Getpid(), nowString()}
	if err = atomicJSON(filepath.Join(data.dir, "instance.json"), instance); err != nil {
		return err
	}
	defer func() {
		filename := filepath.Join(data.dir, "instance.json")
		content, readErr := os.ReadFile(filename)
		var saved instanceInfo
		if readErr == nil && json.Unmarshal(content, &saved) == nil && saved.ID == instance.ID {
			_ = os.Remove(filename)
		}
	}()
	stop := make(chan struct{})
	var stopOnce sync.Once
	stopServer := func() { stopOnce.Do(func() { close(stop) }) }
	backend := &api{store: data, template: json.RawMessage(template), token: instance.Token, instanceID: instance.ID, onShutdown: stopServer}
	static := staticHandler(web)
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/health" || r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			backend.ServeHTTP(w, r)
		} else {
			static.ServeHTTP(w, r)
		}
	})
	server := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 2 * time.Minute, WriteTimeout: 2 * time.Minute, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32 << 10}
	errorsChannel := make(chan error, 1)
	go func() { errorsChannel <- server.Serve(listener) }()
	if *noBrowser {
		fmt.Println(instance.URL())
		fmt.Printf("PFU Studio %s | dane: %s\n", appVersion, data.dir)
	} else if err = openBrowser(instance.URL()); err != nil {
		_ = server.Close()
		return fmt.Errorf("nie można otworzyć przeglądarki. Uruchom program z --no-browser, aby odczytać adres: %w", err)
	}
	signals := make(chan os.Signal, 1)
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(signals)
	select {
	case <-stop:
	case <-signals:
	case err = <-errorsChannel:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
	}
	shutdownContext, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err = server.Shutdown(shutdownContext); err != nil {
		_ = server.Close()
		return err
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		showFatal("Nie udało się uruchomić PFU Studio\n\n" + err.Error())
		os.Exit(1)
	}
}
