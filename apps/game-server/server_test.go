package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func testServer(t *testing.T) (*Server, string) {
	t.Helper()
	t.Setenv("DATA_DIR", t.TempDir())
	s := NewServer()
	h := httptest.NewServer(s.routes())
	t.Cleanup(func() { h.Close(); s.store.db.Close() })
	return s, h.URL
}

func connect(t *testing.T, base, id, name string) *websocket.Conn {
	t.Helper()
	c, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(base, "http")+"/ws?roomId="+id+"&name="+name, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	return c
}

func state(t *testing.T, c *websocket.Conn, status string) StateTickMsg {
	t.Helper()
	c.SetReadDeadline(time.Now().Add(6 * time.Second))
	for {
		var m StateTickMsg
		if err := c.ReadJSON(&m); err != nil {
			t.Fatalf("waiting for %s: %v", status, err)
		}
		if m.Status == status {
			return m
		}
	}
}

func expectClosed(t *testing.T, c *websocket.Conn, reason string) {
	t.Helper()
	c.SetReadDeadline(time.Now().Add(8 * time.Second))
	received := false
	for {
		_, raw, err := c.ReadMessage()
		if err == nil {
			var msg struct {
				Type, Reason string
				Ack          bool
			}
			if err = json.Unmarshal(raw, &msg); err != nil {
				t.Fatal(err)
			}
			if msg.Type == "ROOM_ERROR" {
				if msg.Reason != reason {
					t.Fatalf("expected %s, got %s", reason, msg.Reason)
				}
				received = true
				if msg.Ack {
					_ = c.WriteJSON(InboundMsg{Type: "ERROR_ACK"})
				}
			}
			continue
		}
		var e *websocket.CloseError
		if !received || !errors.As(err, &e) || e.Text != reason {
			t.Fatalf("want %s, got %v", reason, err)
		}
		return
	}
}

func ready(t *testing.T, c *websocket.Conn) {
	if err := c.WriteJSON(InboundMsg{Type: "READY"}); err != nil {
		t.Fatal(err)
	}
}

func TestWebSocketLifecycle(t *testing.T) {
	_, base := testServer(t)
	expectClosed(t, connect(t, base, "missing", "test"), "invalid_room")
	res, err := http.Post(base+"/api/rooms?mode=pvp_invite", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	var room struct{ RoomID string }
	if err = json.NewDecoder(res.Body).Decode(&room); err != nil {
		t.Fatal(err)
	}
	id := room.RoomID
	a := connect(t, base, id, "A")
	state(t, a, "WAITING")
	b := connect(t, base, id, "B")
	state(t, a, "READY_CHECK")
	expectClosed(t, connect(t, base, id, "extra"), "room_full")
	ready(t, a)
	state(t, a, "READY_CHECK")
	b.Close()
	waiting := state(t, a, "WAITING")
	if len(waiting.Snakes) != 1 || waiting.Snakes[0].Ready {
		t.Fatal("stale participant or readiness")
	}
	c := connect(t, base, id, "C")
	state(t, a, "READY_CHECK")
	ready(t, a)
	ready(t, c)
	if m := state(t, a, "COUNTDOWN"); m.CountdownSecs != 3 || m.Tick != 0 {
		t.Fatal(m)
	}
	c.Close()
	state(t, a, "WAITING")
	d := connect(t, base, id, "D")
	state(t, a, "READY_CHECK")
	ready(t, a)
	ready(t, d)
	m := state(t, a, "PLAYING")
	if m.Tick != 0 || len(m.Snakes) != 2 {
		t.Fatal(m)
	}
	d.Close()
	state(t, a, "GAME_OVER")
	var end GameOverMsg
	if err := a.ReadJSON(&end); err != nil || end.Reason != "DISCONNECT" || end.WinnerID == nil || *end.WinnerID != m.Snakes[0].ID || end.ReplayID != "" {
		t.Fatal(end, err)
	}
}

func TestQueueAndExpiry(t *testing.T) {
	s, base := testServer(t)
	id, _ := s.createRoom("quick_match", "")
	a := connect(t, base, id, "A")
	state(t, a, "WAITING")
	id2, kind := s.createRoom("quick_match", "")
	if id != id2 || kind != "human" {
		t.Fatal("queue race")
	}
	b := connect(t, base, id, "B")
	state(t, a, "READY_CHECK")
	if s.spawnWaitingQuickMatchBot(id) {
		t.Fatal("bot joined a full room")
	}
	b.Close()
	state(t, a, "WAITING")
	s.mu.Lock()
	r := s.rooms[id]
	s.mu.Unlock()
	s.expire(r, "room_expired")
	expectClosed(t, a, "room_expired")
	expectClosed(t, connect(t, base, id, "A"), "invalid_room")
}

func TestBotFailureAndMissingConnection(t *testing.T) {
	for _, code := range []int{503, 200} {
		t.Run(fmt.Sprint(code), func(t *testing.T) {
			ai := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(code) }))
			defer ai.Close()
			t.Setenv("AI_SERVICE_URL", ai.URL)
			s, base := testServer(t)
			id, _ := s.createRoom("bot", "hard")
			expectClosed(t, connect(t, base, id, "A"), "bot_unavailable")
		})
	}
}

func TestStoreRetentionAnalyticsAndScores(t *testing.T) {
	s, _ := testServer(t)
	ai := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(503) }))
	defer ai.Close()
	s.aiURL = ai.URL
	pid := "p1"
	r := Replay{Summary: Summary{WinnerID: &pid, AnalyticsStatus: "pending", Snakes: []*Snake{{ID: pid, Name: "test", Score: 10}}}}
	for i := 0; i <= replayLimit; i++ {
		r.ReplayID = fmt.Sprint(i)
		if err := s.store.SaveMatch(r); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.store.SaveMatch(r); err != nil {
		t.Fatal(err)
	}
	s.analyze(r)
	list, err := s.store.summaries()
	if err != nil || len(list) != replayLimit || list[0].AnalyticsStatus != "failed" {
		t.Fatal(len(list), err)
	}
	if _, err = s.store.replay("0"); !errors.Is(err, sql.ErrNoRows) {
		t.Fatal("oldest replay retained", err)
	}
	scores, err := s.store.scores()
	if err != nil || len(scores) != 1 || scores[0].Wins != replayLimit+1 || scores[0].Points != 10*(replayLimit+1) {
		t.Fatal(scores, err)
	}
}

func TestLegacyMigrationOnce(t *testing.T) {
	dir := t.TempDir()
	raw := []byte(`{"replays":{"a":{"replayId":"a","frames":[{"tick":1}]}},"leaderboard":{"A":{"name":"A","wins":2,"points":50}}}`)
	if err := os.WriteFile(filepath.Join(dir, "store.json"), raw, 0600); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		st, err := NewStore(dir)
		if err != nil {
			t.Fatal(err)
		}
		r, err := st.replay("a")
		if err != nil || len(r.Frames) != 1 {
			t.Fatal(err)
		}
		rows, err := st.scores()
		if err != nil || len(rows) != 1 || rows[0].Wins != 2 {
			t.Fatal(rows, err)
		}
		st.db.Close()
	}
}
