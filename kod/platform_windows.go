//go:build windows

package main

import (
	"syscall"
	"unsafe"
)

func showFatal(message string) {
	user32 := syscall.NewLazyDLL("user32.dll")
	messageBox := user32.NewProc("MessageBoxW")
	text, err := syscall.UTF16PtrFromString(message)
	if err != nil {
		text, _ = syscall.UTF16PtrFromString("Błąd uruchomienia PFU Studio.")
	}
	title, _ := syscall.UTF16PtrFromString("PFU Studio")
	_, _, _ = messageBox.Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(title)), 0x10)
}
