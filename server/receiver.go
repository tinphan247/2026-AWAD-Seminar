package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"os"
	"sync"
	"time"
)

const payloadSize = 100

type receipt struct {
	ID       *uint32 `json:"id"`
	RecvMS   float64 `json:"recv_ms"`
	Bytes    int     `json:"bytes"`
	Valid    bool    `json:"valid"`
	Error    string  `json:"error,omitempty"`
	Protocol string  `json:"protocol"`
	StreamID *int64  `json:"stream_id,omitempty"`
}

type receiver struct {
	start time.Time
	mu    sync.Mutex
	rows  []receipt
}

func (r *receiver) now() float64 { return float64(time.Since(r.start)) / float64(time.Millisecond) }

// Timestamp the 100th byte before validating the payload or waiting for FIN.
func (r *receiver) read(src io.Reader, protocol string, streamID *int64, binaryFrame bool) {
	var buf [payloadSize]byte
	n, err := io.ReadFull(src, buf[:])
	row := receipt{Bytes: n, RecvMS: r.now(), Protocol: protocol, StreamID: streamID}
	if n >= 4 {
		id := binary.BigEndian.Uint32(buf[:4])
		row.ID = &id
	}
	switch {
	case err != nil:
		row.Error = "incomplete payload: " + err.Error()
	case !binaryFrame:
		row.Error = "expected binary message"
	default:
		extra, err := io.Copy(io.Discard, src)
		row.Bytes += int(extra)
		switch {
		case err != nil:
			row.Error = err.Error()
		case extra > 0:
			row.Error = "oversized payload"
		case *row.ID >= 1000:
			row.Error = "unknown id"
		default:
			row.Valid = true
			for j, b := range buf[4:] {
				if b != byte(*row.ID+uint32(j)) {
					row.Valid = false
					row.Error = "payload mismatch"
					break
				}
			}
		}
	}
	r.mu.Lock()
	r.rows = append(r.rows, row)
	r.mu.Unlock()
}

func (r *receiver) save(file *os.File) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	enc := json.NewEncoder(file)
	for _, row := range r.rows {
		if err := enc.Encode(row); err != nil {
			return errors.Join(err, file.Close())
		}
	}
	return file.Close()
}
