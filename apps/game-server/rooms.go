package main

import (
	"bytes"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/gorilla/websocket"
)

func randomCode(n int) string {
	data := make([]byte, n)
	if _, err := rand.Read(data); err != nil {
		panic(err)
	}
	return fmt.Sprintf("%x", data)
}

// Always acquire the registry lock before a room lock. Never do network I/O under either.
func (s *Server) createRoom(mode, difficulty string) (string, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	switch mode {
	case "quick_match":
		if s.quickMatchID != "" {
			id := s.clearQuickMatchLocked()
			// A matching HTTP request may never complete its WebSocket handshake.
			s.scheduleFallbackLocked(s.rooms[id])
			return id, "human"
		}
	case "bot", "pvp_invite", "split_demo":
	default:
		return "", ""
	}
	if difficulty == "" {
		difficulty = "normal"
	}
	if difficulty != "easy" && difficulty != "normal" && difficulty != "hard" {
		return "", ""
	}
	if len(s.rooms) >= 65536 {
		return "", ""
	}
	id := randomCode(2)
	for s.rooms[id] != nil {
		id = randomCode(2)
	}
	r := NewRoom(id, s.handleGameOver)
	r.quick = mode == "quick_match"
	r.difficulty = difficulty
	r.botRequested = mode == "bot"
	s.rooms[id] = r
	r.expires = time.AfterFunc(5*time.Minute, func() { s.expire(r, "room_expired") })
	if mode == "quick_match" {
		s.quickMatchID = id
		s.quickTimer = time.AfterFunc(quickMatchWait, func() { s.spawnWaitingQuickMatchBot(id) })
		return id, "waiting"
	}
	return id, ""
}

func (s *Server) spawnWaitingQuickMatchBot(id string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	r := s.rooms[id]
	if r == nil || !r.quick {
		return false
	}
	if s.quickMatchID == id {
		s.clearQuickMatchLocked()
	} else if r.fallback == nil {
		return false
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.Status != "WAITING" || r.botRequested {
		return false
	}
	r.botRequested = true
	if len(r.Clients) == 1 {
		s.requestBotLocked(r)
	}
	return true
}

// Only s.mu protects the fallback timer. A disconnected opponent can be
// replaced even when another match already owns the public queue slot.
func (s *Server) scheduleFallbackLocked(r *Room) {
	if r.fallback != nil {
		r.fallback.Stop()
	}
	r.fallback = time.AfterFunc(quickMatchWait, func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		if s.rooms[r.ID] != r {
			return
		}
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.Status == "WAITING" && len(r.Clients) == 1 && !r.botRequested {
			r.botRequested = true
			s.requestBotLocked(r)
		}
	})
}

func (s *Server) requestBotLocked(r *Room) {
	token := randomCode(16)
	r.botToken = token
	data, _ := json.Marshal(map[string]string{"roomId": r.ID, "token": token, "difficulty": r.difficulty})
	go func() {
		client := http.Client{Timeout: 3 * time.Second}
		resp, err := client.Post(s.aiURL+"/spawn-bot", "application/json", bytes.NewReader(data))
		if err == nil {
			resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				time.AfterFunc(5*time.Second, func() { s.expire(r, "bot_unavailable") })
				return
			}
			err = fmt.Errorf("spawn status %d", resp.StatusCode)
		}
		slog.Warn("bot request failed", "room", r.ID, "error", err)
		s.expire(r, "bot_unavailable")
	}()
}

func (c *Client) write(data []byte) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	c.Conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	return c.Conn.WriteMessage(websocket.TextMessage, data)
}

// Some intermediaries drop the close reason. Deliver it in-band as well.
func (c *Client) sendRoomError(reason string) {
	msg, _ := json.Marshal(map[string]any{"type": "ROOM_ERROR", "reason": reason, "ack": c.Room == nil})
	_ = c.write(msg)
}

func (c *Client) reject(reason string) {
	c.sendRoomError(reason)
	c.closeWithReason(reason)
}

func (c *Client) closeWithReason(reason string) {
	_ = c.Conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(4001, reason), time.Now().Add(time.Second))
	c.Conn.Close()
}

func (s *Server) removeLocked(r *Room) {
	r.stop()
	if r.fallback != nil {
		r.fallback.Stop()
	}
	if r.expires != nil {
		r.expires.Stop()
	}
	if s.rooms[r.ID] == r {
		delete(s.rooms, r.ID)
		if s.quickMatchID == r.ID {
			s.clearQuickMatchLocked()
		}
	}
}

func (s *Server) expire(r *Room, reason string) {
	s.mu.Lock()
	r.mu.Lock()
	var conns []*Client
	if s.rooms[r.ID] == r && (r.Status == "WAITING" || (reason == "room_expired" && r.Status == "READY_CHECK")) {
		s.removeLocked(r)
		for _, c := range r.Clients {
			conns = append(conns, c)
		}
	}
	r.mu.Unlock()
	s.mu.Unlock()
	for _, c := range conns {
		c.reject(reason)
	}
}

func (s *Server) join(id, name string, bot bool, token string, conn *websocket.Conn) (*Client, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r := s.rooms[id]
	if r == nil {
		return nil, "invalid_room"
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.Status != "WAITING" || len(r.Clients) >= 2 {
		return nil, "room_full"
	}
	if bot && (token == "" || token != r.botToken) {
		return nil, "invalid_room"
	}
	if !bot && r.botRequested && len(r.Clients) > 0 {
		return nil, "room_full"
	}
	playerID := fmt.Sprintf("p_%020d", s.nextPlayerID.Add(1))
	c := &Client{ID: playerID, Room: r, Conn: conn, SendCh: make(chan []byte, 32)}
	r.Clients[playerID] = c
	r.addPlayerLocked(playerID, name, bot)
	if bot {
		r.botToken = ""
	} else if r.botRequested {
		s.requestBotLocked(r)
	}
	if len(r.Clients) == 2 && r.fallback != nil {
		r.fallback.Stop()
	}
	if len(r.Clients) == 2 && s.quickMatchID == id {
		s.clearQuickMatchLocked()
	}
	return c, ""
}

func (s *Server) disconnectClient(c *Client) {
	r := c.Room
	s.mu.Lock()
	r.mu.Lock()
	delete(r.Clients, c.ID)
	close(c.SendCh)
	var notify *Client
	finished := false
	switch {
	case len(r.Clients) == 0:
		s.removeLocked(r)
	case r.Status == "PLAYING":
		r.stop()
		r.Status = "GAME_OVER"
		r.Reason = "DISCONNECT"
		for id := range r.Clients {
			winner := id
			r.WinnerID = &winner
		}
		r.broadcastStateLocked()
		finished = true
	case r.Status != "GAME_OVER":
		delete(r.SnakesMap, c.ID)
		r.Status = "WAITING"
		r.CountdownSecs = 0
		if r.botRequested {
			s.removeLocked(r)
			for _, other := range r.Clients {
				notify = other
			}
		} else {
			if r.quick {
				s.scheduleFallbackLocked(r)
			}
			for _, snake := range r.SnakesMap {
				snake.Ready = false
			}
			r.broadcastStateLocked()
		}
	}
	r.mu.Unlock()
	s.mu.Unlock()
	if notify != nil {
		notify.reject("bot_unavailable")
	}
	if finished {
		r.broadcastGameOver(nil)
	}
}
