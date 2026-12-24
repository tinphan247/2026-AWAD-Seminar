package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestReceiptValidation(t *testing.T) {
	payload := make([]byte, 100)
	binary.BigEndian.PutUint32(payload, 999)
	for i := range payload[4:] {
		payload[i+4] = byte(999 + i)
	}
	corrupt := bytes.Clone(payload)
	corrupt[8]++
	for _, test := range []struct {
		name   string
		data   []byte
		binary bool
		valid  bool
	}{
		{"valid", payload, true, true},
		{"short", payload[:2], true, false},
		{"extra bytes", append(bytes.Clone(payload), 4), true, false},
		{"wrong body", corrupt, true, false},
		{"text frame", payload, false, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			r := receiver{start: time.Now()}
			r.read(bytes.NewReader(test.data), "ws", nil, test.binary)
			row := r.rows[0]
			if row.Valid != test.valid || row.Bytes != len(test.data) || (row.Error == nil) != test.valid {
				t.Fatalf("unexpected receipt %+v", row)
			}
			line, err := json.Marshal(row)
			if err != nil || !strings.Contains(string(line), `"stream_id":null`) {
				t.Fatalf("unexpected WS schema: %s, %v", line, err)
			}
		})
	}
}
