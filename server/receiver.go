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
	Error    *string `json:"error"`
	Protocol string  `json:"protocol"`
	StreamID *int64  `json:"stream_id"`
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
	var code string
	if n >= 4 {
		id := binary.BigEndian.Uint32(buf[:4])
		row.ID = &id
	}
	switch {
	case errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, io.EOF):
		code = "wrong_size"
		if n < 4 {
			code = "short_header"
		}
	case err != nil:
		code = "read_error"
	case !binaryFrame:
		code = "unexpected_message_type"
	default:
		extra, err := io.Copy(io.Discard, src)
		row.Bytes += int(extra)
		switch {
		case err != nil:
			code = "read_error"
		case extra > 0:
			code = "extra_bytes"
		case *row.ID >= 1000:
			code = "unknown_id"
		default:
			row.Valid = true
			for j, b := range buf[4:] {
				if b != byte(*row.ID+uint32(j)) {
					row.Valid = false
					code = "bad_payload"
					break
				}
			}
		}
	}
	if code != "" {
		row.Error = &code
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
