//go:build !windows

package main

import (
	"fmt"
	"os"
)

func showFatal(message string) { fmt.Fprintln(os.Stderr, message) }
