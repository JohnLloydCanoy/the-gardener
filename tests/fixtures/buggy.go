package sample

import (
	"fmt"
	"strconv"
)

func parsePort(raw string) int {
	port, err := strconv.Atoi(raw)
	if err != nil {}
	fmt.Println("parsed port:", port)
	return port
}

func processEvent() {
	// TODO: implement event handler
}
