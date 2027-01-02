package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"log/slog"
	"math/rand"
	"net/http"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

const quickMatchWait = 20 * time.Second

type Client struct {
	writeMu sync.Mutex
	ID      string
	Room    *Room
	Conn    *websocket.Conn
	SendCh  chan []byte
}

type InboundMsg struct {
	Type       string    `json:"type"`
	Dir        Direction `json:"dir"`
	Boost      bool      `json:"boost"`
	ClientTime int64     `json:"clientTime"`
}

type LeaderboardEntry struct {
	Name   string `json:"name"`
	Wins   int    `json:"wins"`
	Points int    `json:"points"`
	IsBot  bool   `json:"isBot"`
}

type Server struct {
	mu           sync.Mutex
	rooms        map[string]*Room
	quickMatchID string
	quickTimer   *time.Timer
	store        *Store
	aiURL        string
	nextPlayerID atomic.Uint64
}

func NewServer() *Server {
	aiURL := os.Getenv("AI_SERVICE_URL")
	if aiURL == "" {
		aiURL = "http://127.0.0.1:8000"
	}
	dataDir := os.Getenv("DATA_DIR")
	if dataDir == "" {
		dataDir = "./data"
	}
	store, err := NewStore(dataDir)
	if err != nil {
		log.Fatal(err)
	}
	return &Server{
		rooms: make(map[string]*Room),
		store: store,
		aiURL: aiURL,
	}
}

func (r *Room) broadcastStateLocked() {
	msg := StateTickMsg{
		Type:          "STATE_TICK",
		CountdownSecs: r.CountdownSecs,
		Tick:          r.Tick,
		RemainingSecs: max(0, (MatchMaxTicks-r.Tick+9)/10),
		Status:        r.Status,
		Snakes:        r.orderedSnakesLocked(),
		Food:          r.Food,
		Events:        r.Events,
	}
	payload, err := json.Marshal(msg)
	if err != nil {
		return
	}
	for _, c := range r.Clients {
		select {
		case c.SendCh <- payload:
		default:
		}
	}
}

func (r *Room) broadcastGameOver(analytics map[string]interface{}) {
	r.mu.Lock()
	msg := GameOverMsg{
		Type:      "GAME_OVER",
		WinnerID:  r.WinnerID,
		Reason:    r.Reason,
		ReplayID:  r.ReplayID,
		Analytics: analytics,
	}
	payload, _ := json.Marshal(msg)
	for _, c := range r.Clients {
		select {
		case c.SendCh <- payload:
		default:
		}
	}
	r.mu.Unlock()
}

func (s *Server) clearQuickMatchLocked() string {
	roomID := s.quickMatchID
	s.quickMatchID = ""
	if s.quickTimer != nil {
		s.quickTimer.Stop()
		s.quickTimer = nil
	}
	return roomID
}

func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	roomID := r.URL.Query().Get("roomId")
	name := r.URL.Query().Get("name")
	isBot := r.URL.Query().Get("isBot") == "true"
	if len(name) > 64 {
		name = ""
	}
	if name == "" {
		name = fmt.Sprintf("Player_%d", rand.Intn(999))
	}

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}

	client, reason := s.join(roomID, name, isBot, r.URL.Query().Get("token"), conn)
	if reason != "" {
		// Give the browser a chance to acknowledge an admission error before
		// tearing down a socket that has only just been upgraded.
		c := &Client{Conn: conn}
		c.sendRoomError(reason)
		conn.SetReadLimit(4096)
		conn.SetReadDeadline(time.Now().Add(time.Second))
		_, _, _ = conn.ReadMessage()
		c.closeWithReason(reason)
		return
	}
	room, playerID := client.Room, client.ID
	conn.SetReadLimit(4096)
	go func() {
		defer conn.Close()
		for msg := range client.SendCh {
			if err := client.write(msg); err != nil {
				return
			}
		}
	}()

	defer s.disconnectClient(client)

	for {
		_, raw, err := conn.ReadMessage()
		if err != nil {
			break
		}
		var msg InboundMsg
		if json.Unmarshal(raw, &msg) != nil {
			continue
		}
		switch msg.Type {
		case "INPUT":
			room.QueueInput(playerID, msg.Dir, msg.Boost)
		case "READY":
			room.SetReady(playerID)
		case "PING":
			pong, _ := json.Marshal(map[string]interface{}{
				"type":       "PONG",
				"clientTime": msg.ClientTime,
				"serverTime": time.Now().UnixMilli(),
			})
			select {
			case client.SendCh <- pong:
			default:
				return
			}
		}
	}
}

func withCORS(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Content-Type", "application/json")
		if r.Method == "OPTIONS" {
			w.WriteHeader(http.StatusOK)
			return
		}
		h(w, r)
	}
}

func (srv *Server) routes() http.Handler {
	mux := http.NewServeMux()

	health := withCORS(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "ts": time.Now().UnixMilli()})
	})
	mux.HandleFunc("/health", health)
	mux.HandleFunc("/api/health", health)

	mux.HandleFunc("/api/rooms/spawn-bot", withCORS(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", "POST, OPTIONS")
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		roomID := r.URL.Query().Get("roomId")
		if roomID == "" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if !srv.spawnWaitingQuickMatchBot(roomID) {
			w.WriteHeader(http.StatusConflict)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "queue_closed"})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "bot_spawned"})
	}))

	mux.HandleFunc("/api/rooms", withCORS(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		id, matched := srv.createRoom(r.URL.Query().Get("mode"), r.URL.Query().Get("difficulty"))
		if id == "" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"roomId": id, "matched": matched})
	}))
	mux.HandleFunc("/api/replays", withCORS(func(w http.ResponseWriter, r *http.Request) {
		list, err := srv.store.summaries()
		respond(w, list, err)
	}))
	mux.HandleFunc("/api/replays/", withCORS(func(w http.ResponseWriter, r *http.Request) {
		rep, err := srv.store.replay(strings.TrimPrefix(r.URL.Path, "/api/replays/"))
		respond(w, rep, err)
	}))
	mux.HandleFunc("/api/leaderboard", withCORS(func(w http.ResponseWriter, r *http.Request) {
		entries, err := srv.store.scores()
		respond(w, entries, err)
	}))
	mux.HandleFunc("/ws", srv.handleWS)

	if webDir := os.Getenv("WEB_DIR"); webDir != "" {
		mux.Handle("/", http.FileServer(http.Dir(webDir)))
	}

	return mux
}

func respond(w http.ResponseWriter, v any, err error) {
	if errors.Is(err, sql.ErrNoRows) {
		w.WriteHeader(404)
		return
	}
	if err != nil {
		slog.Error("store read", "error", err)
		w.WriteHeader(500)
		return
	}
	if err = json.NewEncoder(w).Encode(v); err != nil {
		slog.Warn("write response", "error", err)
	}
}

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	srv := NewServer()
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Printf("Go Game Server listening on :%s", port)
	log.Fatal(http.ListenAndServe(":"+port, srv.routes()))
}
