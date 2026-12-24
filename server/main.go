package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	"github.com/coder/websocket"
	"github.com/quic-go/quic-go"
	"github.com/quic-go/quic-go/http3"
	wt "github.com/quic-go/webtransport-go"
)

const origin = "https://127.0.0.1:8443"

func serve(dir string) error {
	out, err := os.OpenFile(filepath.Join(dir, "server.jsonl"), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644)
	if err != nil {
		return err
	}
	r := receiver{start: time.Now()}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	// Shutdown waits for the TCP handlers (including upgraded connections via
	// the tracker below) and for each WT stream reader before saving receipts.
	var active sync.WaitGroup
	var gate sync.Mutex
	closing := false
	track := func(next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, req *http.Request) {
			gate.Lock()
			if closing {
				gate.Unlock()
				http.Error(w, "stopping", 503)
				return
			}
			active.Add(1)
			gate.Unlock()
			defer active.Done()
			next(w, req)
		}
	}
	control := http.NewServeMux()
	control.HandleFunc("GET /{$}", func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, "<!doctype html><html lang=en><title>D3 measurement client</title><h1>D3 measurement client</h1></html>")
	})
	control.HandleFunc("GET /clock", func(w http.ResponseWriter, req *http.Request) {
		s1 := r.now()
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]float64{"s1": s1, "s2": r.now()})
	})
	control.HandleFunc("/clock-stream", track(func(w http.ResponseWriter, req *http.Request) {
		if req.Header.Get("Origin") != origin {
			http.Error(w, "unexpected origin", 403)
			return
		}
		conn, err := websocket.Accept(w, req, nil)
		if err != nil {
			return
		}
		defer conn.CloseNow()
		conn.SetReadLimit(8)
		for {
			_, _, err := conn.Read(ctx)
			s1 := r.now()
			if err != nil {
				return
			}
			body, err := json.Marshal(map[string]float64{"s1": s1, "s2": r.now()})
			if err != nil || conn.Write(ctx, websocket.MessageText, body) != nil {
				return
			}
		}
	}))
	tlsConfig := &tls.Config{MinVersion: tls.VersionTLS13}
	tcp := http.NewServeMux()
	tcp.HandleFunc("/ws", track(func(w http.ResponseWriter, req *http.Request) {
		if req.Header.Get("Origin") != origin {
			http.Error(w, "unexpected origin", 403)
			return
		}
		conn, err := websocket.Accept(w, req, &websocket.AcceptOptions{OriginPatterns: []string{"127.0.0.1:8443"}, CompressionMode: websocket.CompressionDisabled})
		if err != nil {
			log.Println(err)
			return
		}
		defer conn.CloseNow()
		log.Printf("ws %s TLS=%x", req.Proto, req.TLS.Version)
		for {
			kind, rd, err := conn.Reader(ctx)
			if err != nil {
				log.Println("ws closed:", err)
				return
			}
			r.read(rd, "ws", nil, kind == websocket.MessageBinary)
		}
	}))
	udp := http.NewServeMux()
	transport := &wt.Server{
		H3: http3.Server{
			Addr:      "127.0.0.1:4443",
			Handler:   udp,
			TLSConfig: tlsConfig.Clone(),
			// Allow one uni stream per message plus the HTTP/3 control streams.
			QUICConfig: &quic.Config{MaxIncomingUniStreams: 1024},
		},
		CheckOrigin: func(req *http.Request) bool { return req.Header.Get("Origin") == origin },
	}
	udp.HandleFunc("/wt", track(func(w http.ResponseWriter, req *http.Request) {
		session, err := transport.Upgrade(w, req)
		if err != nil {
			log.Println("wt upgrade:", err)
			return
		}
		log.Printf("wt HTTP/%d TLS=%x", req.ProtoMajor, req.TLS.Version)
		var readers sync.WaitGroup
		defer readers.Wait()
		defer session.CloseWithError(0, "finished")
		for {
			stream, err := session.AcceptUniStream(ctx)
			if err != nil {
				log.Println("wt closed:", err)
				return
			}
			readers.Add(1)
			go func() {
				defer readers.Done()
				id := int64(stream.StreamID())
				r.read(stream, "wt", &id, true)
			}()
		}
	}))
	ctrl := &http.Server{Addr: "127.0.0.1:8443", Handler: control, TLSConfig: tlsConfig.Clone()}
	data := &http.Server{Addr: "127.0.0.1:4443", Handler: tcp, TLSConfig: tlsConfig.Clone(), TLSNextProto: map[string]func(*http.Server, *tls.Conn, http.Handler){}}
	const cert, key = "/tmp/d3-tls/cert.pem", "/tmp/d3-tls/key.pem"
	errs := make(chan error, 3)
	go func() { errs <- transport.ListenAndServeTLS(cert, key) }()
	go func() { errs <- data.ListenAndServeTLS(cert, key) }()
	go func() { errs <- ctrl.ListenAndServeTLS(cert, key) }()
	select {
	case <-ctx.Done():
	case err = <-errs:
	}
	gate.Lock()
	closing = true
	gate.Unlock()
	stop()
	ctrl.Close()
	data.Close()
	transport.Close()
	active.Wait()
	return errors.Join(err, r.save(out))
}

func main() {
	if len(os.Args) != 2 {
		log.Fatal("usage: d3-server EXISTING_RUN_DIRECTORY")
	}
	if err := serve(os.Args[1]); err != nil {
		log.Fatal(err)
	}
}
