package main

import (
	"bufio"
	"encoding/base64"
	"fmt"
	"os"
	"regexp"
	"strings"
)

func main() {
	in := bufio.NewScanner(os.Stdin)
	in.Buffer(nil, 1<<20)
	for in.Scan() {
		f := strings.Split(in.Text(), "\t")
		p, _ := base64.StdEncoding.DecodeString(f[2])
		t, _ := base64.StdEncoding.DecodeString(f[3])
		pattern := string(p)
		if f[1] != "" {
			pattern = "(?" + f[1] + ")" + pattern
		}
		re, err := regexp.Compile(pattern)
		if err != nil {
			fmt.Println("E")
		} else if re.MatchString(string(t)) {
			fmt.Println(1)
		} else {
			fmt.Println(0)
		}
	}
}
