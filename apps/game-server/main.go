package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"maps"
	"math/rand"
	"net/http"
	"os"
	"path/filepath"
	"sort"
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
	ID     string
	Room   *Room
	Conn   *websocket.Conn
	SendCh chan []byte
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

type Store struct {
	mu          sync.RWMutex
	filePath    string
	Replays     map[string]map[string]interface{} `json:"replays"`
	Leaderboard map[string]*LeaderboardEntry      `json:"leaderboard"`
}

func NewStore(dataDir string) *Store {
	_ = os.MkdirAll(dataDir, 0755)
	fp := filepath.Join(dataDir, "store.json")
	st := &Store{
		filePath:    fp,
		Replays:     make(map[string]map[string]interface{}),
		Leaderboard: make(map[string]*LeaderboardEntry),
	}
	if raw, err := os.ReadFile(fp); err == nil {
		_ = json.Unmarshal(raw, st)
	}
	return st
}

func (st *Store) SaveMatch(replay map[string]interface{}, snakes []*Snake, winnerID *string) {
	st.mu.Lock()
	defer st.mu.Unlock()

	alreadySaved := false
	if repID, ok := replay["replayId"].(string); ok && repID != "" {
		_, alreadySaved = st.Replays[repID]
		st.Replays[repID] = replay
	}
	if !alreadySaved {
		for _, s := range snakes {
			entry, exists := st.Leaderboard[s.Name]
			if !exists {
				entry = &LeaderboardEntry{Name: s.Name, IsBot: s.IsBot}
				st.Leaderboard[s.Name] = entry
			}
			entry.Points += s.Score
			if winnerID != nil && *winnerID == s.ID {
				entry.Wins++
			}
		}
	}
	if raw, err := json.MarshalIndent(st, "", "  "); err == nil {
		_ = os.WriteFile(st.filePath, raw, 0644)
	}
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
	return &Server{
		rooms: make(map[string]*Room),
		store: NewStore(dataDir),
		aiURL: aiURL,
	}
}

func (r *Room) broadcastStateLocked() {
	msg := StateTickMsg{
		Type:          "STATE_TICK",
		Tick:          r.Tick,
		RemainingSecs: max(0, (MatchMaxTicks-r.Tick)/10),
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

func (s *Server) spawnBotAsync(roomID string) {
	go func() {
		payload, _ := json.Marshal(map[string]string{"roomId": roomID})
		client := &http.Client{Timeout: 3 * time.Second}
		_, _ = client.Post(s.aiURL+"/spawn-bot", "application/json", bytes.NewBuffer(payload))
	}()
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

func (s *Server) spawnWaitingQuickMatchBot(roomID string) bool {
	s.mu.Lock()
	if roomID == "" || s.quickMatchID != roomID {
		s.mu.Unlock()
		return false
	}
	s.clearQuickMatchLocked()
	s.mu.Unlock()
	s.spawnBotAsync(roomID)
	return true
}

func (s *Server) getOrCreateRoom(id string) *Room {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.getOrCreateRoomLocked(id)
}

func (s *Server) getOrCreateRoomLocked(id string) *Room {
	if r, ok := s.rooms[id]; ok {
		return r
	}
	r := NewRoom(id, func(finished *Room) {
		s.handleGameOver(finished)
	})
	s.rooms[id] = r
	return r
}

func (s *Server) disconnectClient(client *Client) {
	room := client.Room
	// Match the join lock order so room removal cannot race with a new connection.
	s.mu.Lock()
	room.mu.Lock()
	if room.Clients[client.ID] == client {
		delete(room.Clients, client.ID)
	}
	if len(room.Clients) == 0 {
		room.stop()
		if s.rooms[room.ID] == room {
			delete(s.rooms, room.ID)
			if s.quickMatchID == room.ID {
				s.clearQuickMatchLocked()
			}
		}
	}
	room.mu.Unlock()
	s.mu.Unlock()
	close(client.SendCh)
}

func (s *Server) handleGameOver(r *Room) {
	r.mu.Lock()
	snakesSnapshot := r.orderedSnakesLocked()
	replayPayload := map[string]interface{}{
		"replayId":     r.ReplayID,
		"winnerId":     r.WinnerID,
		"reason":       r.Reason,
		"totalTicks":   r.Tick,
		"frames":       r.Frames,
		"inputHistory": r.InputHistory,
		"snakes":       snakesSnapshot,
		"createdAt":    time.Now().UTC().Format(time.RFC3339),
	}
	winnerCopy := r.WinnerID
	r.mu.Unlock()

	s.store.SaveMatch(replayPayload, snakesSnapshot, winnerCopy)
	r.broadcastGameOver(nil)

	go func() {
		var analytics map[string]interface{}
		body, _ := json.Marshal(replayPayload)
		client := &http.Client{Timeout: 3 * time.Second}
		resp, err := client.Post(s.aiURL+"/analyze-match", "application/json", bytes.NewBuffer(body))
		if err == nil {
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusOK && json.NewDecoder(resp.Body).Decode(&analytics) == nil && analytics != nil {
				enrichedReplay := maps.Clone(replayPayload)
				enrichedReplay["analytics"] = analytics
				s.store.SaveMatch(enrichedReplay, snakesSnapshot, winnerCopy)
			}
		}
	}()
}

func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	roomID := r.URL.Query().Get("roomId")
	name := r.URL.Query().Get("name")
	isBot := r.URL.Query().Get("isBot") == "true"
	if roomID == "" {
		roomID = "default"
	}
	if name == "" {
		name = fmt.Sprintf("Player_%d", rand.Intn(999))
	}

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}

	s.mu.Lock()
	if isBot && s.rooms[roomID] == nil {
		s.mu.Unlock()
		_ = conn.Close()
		return
	}
	room := s.getOrCreateRoomLocked(roomID)
	playerID := fmt.Sprintf("p_%020d", s.nextPlayerID.Add(1))
	client := &Client{
		ID:     playerID,
		Room:   room,
		Conn:   conn,
		SendCh: make(chan []byte, 32),
	}

	room.mu.Lock()
	room.Clients[playerID] = client
	room.mu.Unlock()
	s.mu.Unlock()

	room.AddPlayer(playerID, name, isBot)

	go func() {
		defer conn.Close()
		for msg := range client.SendCh {
			if err := conn.WriteMessage(websocket.TextMessage, msg); err != nil {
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
			client.SendCh <- pong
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

func main() {
	srv := NewServer()

	health := withCORS(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "ts": time.Now().UnixMilli()})
	})
	http.HandleFunc("/health", health)
	http.HandleFunc("/api/health", health)

	http.HandleFunc("/api/rooms/spawn-bot", withCORS(func(w http.ResponseWriter, r *http.Request) {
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

	http.HandleFunc("/api/rooms", withCORS(func(w http.ResponseWriter, r *http.Request) {
		mode := r.URL.Query().Get("mode")

		if mode == "quick_match" {
			srv.mu.Lock()
			if srv.quickMatchID != "" {
				matchedID := srv.clearQuickMatchLocked()
				srv.mu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]string{"roomId": matchedID, "matched": "human"})
				return
			}

			id := fmt.Sprintf("%04x", rand.Intn(0xffff))
			srv.quickMatchID = id
			srv.quickTimer = time.AfterFunc(quickMatchWait, func() {
				srv.spawnWaitingQuickMatchBot(id)
			})
			srv.mu.Unlock()

			srv.getOrCreateRoom(id)
			_ = json.NewEncoder(w).Encode(map[string]string{"roomId": id, "matched": "waiting"})
			return
		}

		id := fmt.Sprintf("%04x", rand.Intn(0xffff))
		srv.getOrCreateRoom(id)
		if mode == "bot" {
			srv.spawnBotAsync(id)
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"roomId": id})
	}))

	http.HandleFunc("/api/replays", withCORS(func(w http.ResponseWriter, r *http.Request) {
		srv.store.mu.RLock()
		list := make([]map[string]interface{}, 0, len(srv.store.Replays))
		for _, rep := range srv.store.Replays {
			list = append(list, map[string]interface{}{
				"replayId":   rep["replayId"],
				"winnerId":   rep["winnerId"],
				"reason":     rep["reason"],
				"totalTicks": rep["totalTicks"],
				"createdAt":  rep["createdAt"],
			})
		}
		srv.store.mu.RUnlock()
		_ = json.NewEncoder(w).Encode(list)
	}))

	http.HandleFunc("/api/replays/", withCORS(func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Path[len("/api/replays/"):]
		srv.store.mu.RLock()
		rep, ok := srv.store.Replays[id]
		srv.store.mu.RUnlock()
		if !ok {
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(rep)
	}))

	http.HandleFunc("/api/leaderboard", withCORS(func(w http.ResponseWriter, r *http.Request) {
		srv.store.mu.RLock()
		entries := make([]*LeaderboardEntry, 0, len(srv.store.Leaderboard))
		for _, e := range srv.store.Leaderboard {
			entries = append(entries, e)
		}
		srv.store.mu.RUnlock()

		sort.Slice(entries, func(i, j int) bool {
			if entries[i].Wins == entries[j].Wins {
				return entries[i].Points > entries[j].Points
			}
			return entries[i].Wins > entries[j].Wins
		})
		_ = json.NewEncoder(w).Encode(entries)
	}))

	http.HandleFunc("/ws", srv.handleWS)

	if webDir := os.Getenv("WEB_DIR"); webDir != "" {
		http.Handle("/", http.FileServer(http.Dir(webDir)))
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Printf("Go Game Server listening on :%s", port)
	log.Fatal(http.ListenAndServe(":"+port, nil))
}
