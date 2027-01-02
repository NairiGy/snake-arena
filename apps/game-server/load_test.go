package main

import (
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"slices"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// Opt-in loopback probe. Includes both ends of each socket in the Go heap.
func TestRoomLoad(t *testing.T) {
	if os.Getenv("ARENA_LOAD") != "1" {
		t.Skip("set ARENA_LOAD=1 to run real-time load tests")
	}
	for _, n := range []int{1, 25, 100} {
		t.Run(fmt.Sprint(n), func(t *testing.T) {
			s, base := testServer(t)
			runtime.GC()
			var before, after runtime.MemStats
			runtime.ReadMemStats(&before)
			var clients []*websocket.Conn
			for i := 0; i < n; i++ {
				id, _ := s.createRoom("split_demo", "")
				clients = append(clients, connect(t, base, id, "A"), connect(t, base, id, "B"))
			}
			type sample struct {
				bytes     int
				intervals []float64
				err       error
			}
			results := make(chan sample, len(clients))
			for _, c := range clients {
				state(t, c, "READY_CHECK")
				go func(c *websocket.Conn) {
					var result sample
					defer func() { results <- result }()
					c.SetReadDeadline(time.Now().Add(25 * time.Second))
					var last time.Time
					next := 0
					for {
						_, raw, err := c.ReadMessage()
						now := time.Now()
						if err != nil {
							result.err = err
							return
						}
						var msg struct {
							Status string
							Tick   int
						}
						if err = json.Unmarshal(raw, &msg); err != nil {
							result.err = err
							return
						}
						if msg.Status != "PLAYING" {
							continue
						}
						if msg.Tick != next {
							result.err = fmt.Errorf("got tick %d, want %d", msg.Tick, next)
							return
						}
						next++
						if !last.IsZero() {
							result.intervals = append(result.intervals, now.Sub(last).Seconds()*1000)
							result.bytes += len(raw)
						}
						if msg.Tick == 100 {
							return
						}
						last = now
					}
				}(c)
			}
			for _, c := range clients {
				ready(t, c)
			}
			var totalBytes int
			var intervals []float64
			for range clients {
				result := <-results
				if result.err != nil {
					t.Fatal(result.err)
				}
				totalBytes += result.bytes
				intervals = append(intervals, result.intervals...)
			}
			runtime.GC()
			runtime.ReadMemStats(&after)
			slices.Sort(intervals)
			sum := 0.0
			for _, ms := range intervals {
				sum += ms
			}
			t.Logf("rooms=%d samples=%d mean=%.2fms p95=%.2fms p99=%.2fms per-client=%.2f KiB/s heap=%.1f KiB/room", n, len(intervals), sum/float64(len(intervals)), intervals[len(intervals)*95/100], intervals[len(intervals)*99/100], float64(totalBytes)*1000/sum/1024, float64(int64(after.HeapAlloc)-int64(before.HeapAlloc))/1024/float64(n))
			for _, c := range clients {
				c.Close()
			}
		})
	}
}

func TestSampleCompression(t *testing.T) {
	raw, err := os.ReadFile("../web/public/sample.json")
	if os.IsNotExist(err) {
		t.Skip("sample not mounted")
	}
	if err != nil {
		t.Fatal(err)
	}
	var rep Replay
	if err = json.Unmarshal(raw, &rep); err != nil {
		t.Fatal(err)
	}
	if len(rep.Frames) != MatchMaxTicks || rep.AnalyticsStatus != "ready" {
		t.Fatal("incomplete sample")
	}
	rep.Analytics = nil
	raw, err = json.Marshal(rep)
	if err != nil {
		t.Fatal(err)
	}
	compressed, err := compressReplay(rep)
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("sample excluding analytics: JSON=%d gzip=%d", len(raw), len(compressed))
}
