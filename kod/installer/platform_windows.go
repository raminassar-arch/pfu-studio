//go:build windows

package main

import (
	"fmt"
	"os/exec"
	"strings"
	"syscall"
	"unsafe"
)

var (
	user32        = syscall.NewLazyDLL("user32.dll")
	kernel32      = syscall.NewLazyDLL("kernel32.dll")
	shell32       = syscall.NewLazyDLL("shell32.dll")
	messageBoxW   = user32.NewProc("MessageBoxW")
	moveFileExW   = kernel32.NewProc("MoveFileExW")
	createMutexW  = kernel32.NewProc("CreateMutexW")
	releaseMutex  = kernel32.NewProc("ReleaseMutex")
	closeHandle   = kernel32.NewProc("CloseHandle")
	shellExecuteW = shell32.NewProc("ShellExecuteW")
)

func messageBox(title, message string, flags uintptr) uintptr {
	t, _ := syscall.UTF16PtrFromString(title)
	m, _ := syscall.UTF16PtrFromString(message)
	result, _, _ := messageBoxW.Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), flags|0x00010000)
	return result
}

func showInfo(title, message string) {
	messageBox(title, message, 0x00000040)
}

func showError(title, message string) {
	messageBox(title, message, 0x00000010)
}

func askRun(title, message string) bool {
	// The second button (No) is the default; all files have already been saved.
	return messageBox(title, message, 0x00000004|0x00000020|0x00000100) == 6
}

func extendedPath(path string) string {
	if strings.HasPrefix(path, `\\?\`) {
		return path
	}
	if strings.HasPrefix(path, `\\`) {
		return `\\?\UNC\` + strings.TrimPrefix(path, `\\`)
	}
	return `\\?\` + path
}

func isReparsePoint(path string) (bool, error) {
	p, err := syscall.UTF16PtrFromString(extendedPath(path))
	if err != nil {
		return false, err
	}
	attributes, err := syscall.GetFileAttributes(p)
	return attributes&syscall.FILE_ATTRIBUTE_REPARSE_POINT != 0, err
}

func moveFileAtomically(source, target string, replace bool) error {
	src, err := syscall.UTF16PtrFromString(extendedPath(source))
	if err != nil {
		return err
	}
	dst, err := syscall.UTF16PtrFromString(extendedPath(target))
	if err != nil {
		return err
	}
	flags := uintptr(0x00000008) // MOVEFILE_WRITE_THROUGH; never copy across volumes.
	if replace {
		flags |= 0x00000001 // MOVEFILE_REPLACE_EXISTING
	}
	result, _, callErr := moveFileExW.Call(uintptr(unsafe.Pointer(src)), uintptr(unsafe.Pointer(dst)), flags)
	if result == 0 {
		return fmt.Errorf("MoveFileExW: %w", callErr)
	}
	return nil
}

func acquireInstallerLock() (func(), error) {
	name, _ := syscall.UTF16PtrFromString(`Local\PFUStudioSaveProgramAndSource`)
	handle, _, callErr := createMutexW.Call(0, 1, uintptr(unsafe.Pointer(name)))
	if handle == 0 {
		return nil, fmt.Errorf("Nie można rozpocząć zapisywania: %w", callErr)
	}
	if callErr == syscall.ERROR_ALREADY_EXISTS {
		closeHandle.Call(handle)
		return nil, fmt.Errorf("Inny proces zapisywania PFU Studio jest już uruchomiony. Poczekaj na jego zakończenie.")
	}
	return func() {
		releaseMutex.Call(handle)
		closeHandle.Call(handle)
	}, nil
}

func openFolder(path string) error {
	verb, _ := syscall.UTF16PtrFromString("open")
	file, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	result, _, _ := shellExecuteW.Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(file)), 0, 0, 1)
	if result <= 32 {
		return fmt.Errorf("Eksplorator plików zwrócił kod %d.", result)
	}
	return nil
}

func launchProgram(path string) error {
	command := exec.Command(path)
	command.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if err := command.Start(); err != nil {
		return err
	}
	return command.Process.Release()
}
