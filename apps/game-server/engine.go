package main

import (
	"fmt"
	"math/rand"
	"slices"
	"sort"
	"sync"
	"time"
)

const (
	GridSize      = 40
	TickRate      = 100 * time.Millisecond
	MatchMaxTicks = 600 // 60 seconds at 10Hz
	StunDuration  = 15  // 1.5 seconds stun on collision
)

type Direction string

const (
	DirUp    Direction = "UP"
	DirDown  Direction = "DOWN"
	DirLeft  Direction = "LEFT"
	DirRight Direction = "RIGHT"
)

type Point struct {
	X int `json:"x"`
	Y int `json:"y"`
}

type Snake struct {
	ID         string      `json:"id"`
	Name       string      `json:"name"`
	Body       []Point     `json:"body"`
	Dir        Direction   `json:"dir"`
	InputQueue []Direction `json:"-"`
	Score      int         `json:"score"`
	Boosting   bool        `json:"boosting"`
	Alive      bool        `json:"alive"`
	Ready      bool        `json:"ready"`
	StunTicks  int         `json:"stunTicks"`
	IsBot      bool        `json:"isBot"`
	boostTick  int
}

type InputRecord struct {
	Tick     int       `json:"tick"`
	PlayerID string    `json:"playerId"`
	Dir      Direction `json:"dir"`
	Boost    bool      `json:"boost"`
}

type TickFrame struct {
	Events []string `json:"events"`
	Tick   int      `json:"tick"`
	Snakes []*Snake `json:"snakes"`
	Food   []Point  `json:"food"`
}

type StateTickMsg struct {
	CountdownSecs int      `json:"countdownSecs,omitempty"`
	Type          string   `json:"type"`
	Tick          int      `json:"tick"`
	RemainingSecs int      `json:"remainingSecs"`
	Status        string   `json:"status"` // WAITING | READY_CHECK | COUNTDOWN | PLAYING | GAME_OVER
	Snakes        []*Snake `json:"snakes"`
	Food          []Point  `json:"food"`
	Events        []string `json:"events"`
}

type GameOverMsg struct {
	Type      string                 `json:"type"`
	WinnerID  *string                `json:"winnerId"`
	Reason    string                 `json:"reason"`
	ReplayID  string                 `json:"replayId"`
	Analytics map[string]interface{} `json:"analytics,omitempty"`
}

type Room struct {
	CountdownSecs       int
	countdownGeneration int
	quick               bool
	fallback            *time.Timer
	botRequested        bool
	botToken            string
	difficulty          string
	expires             *time.Timer
	ID                  string
	mu                  sync.Mutex
	Tick                int
	Status              string
	SnakesMap           map[string]*Snake
	Food                []Point
	Events              []string
	WinnerID            *string
	Reason              string
	ReplayID            string
	InputHistory        []InputRecord
	Frames              []TickFrame
	Clients             map[string]*Client
	rng                 *rand.Rand
	stopCh              chan struct{}
	stopOnce            sync.Once
	onGameOver          func(room *Room)
}

func NewRoom(id string, onGameOver func(room *Room)) *Room {
	seed := time.Now().UnixNano()
	r := &Room{
		ID:         id,
		Status:     "WAITING",
		SnakesMap:  make(map[string]*Snake),
		Food:       make([]Point, 0),
		Events:     make([]string, 0),
		Clients:    make(map[string]*Client),
		rng:        rand.New(rand.NewSource(seed)),
		stopCh:     make(chan struct{}),
		onGameOver: onGameOver,
	}
	for i := 0; i < 6; i++ {
		r.spawnFoodLocked()
	}
	return r
}

func (r *Room) stop() {
	r.stopOnce.Do(func() { close(r.stopCh) })
}

func (r *Room) orderedSnakesLocked() []*Snake {
	ids := make([]string, 0, len(r.SnakesMap))
	for id := range r.SnakesMap {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	out := make([]*Snake, 0, len(ids))
	for _, id := range ids {
		s := r.SnakesMap[id]
		bodyCopy := make([]Point, len(s.Body))
		copy(bodyCopy, s.Body)
		sCopy := *s
		sCopy.Body = bodyCopy
		out = append(out, &sCopy)
	}
	return out
}

func (r *Room) AddPlayer(id, name string, isBot bool) {
	r.mu.Lock()
	defer r.mu.Unlock()

	r.addPlayerLocked(id, name, isBot)
}

func (r *Room) addPlayerLocked(id, name string, isBot bool) {
	if _, exists := r.SnakesMap[id]; exists || len(r.SnakesMap) >= 2 || r.Status != "WAITING" {
		return
	}

	var startBody []Point
	var startDir Direction
	leftFree := true
	for _, other := range r.SnakesMap {
		leftFree = other.Body[0].X != 8
	}
	if leftFree {
		startBody = []Point{{X: 8, Y: 20}, {X: 7, Y: 20}, {X: 6, Y: 20}}
		startDir = DirRight
	} else {
		startBody = []Point{{X: 31, Y: 20}, {X: 32, Y: 20}, {X: 33, Y: 20}}
		startDir = DirLeft
	}

	r.SnakesMap[id] = &Snake{
		ID:         id,
		Name:       name,
		Body:       startBody,
		Dir:        startDir,
		InputQueue: make([]Direction, 0, 2),
		Alive:      true,
		Ready:      isBot, // Bots are ready immediately
		IsBot:      isBot,
	}

	if len(r.SnakesMap) >= 2 && r.Status == "WAITING" {
		r.Status = "READY_CHECK"
	}
	r.broadcastStateLocked()
}

func (r *Room) SetReady(playerID string) {
	r.mu.Lock()
	defer r.mu.Unlock()

	s, ok := r.SnakesMap[playerID]
	if !ok || r.Status != "READY_CHECK" {
		return
	}
	s.Ready = true

	allReady := len(r.SnakesMap) >= 2
	for _, snake := range r.SnakesMap {
		if !snake.Ready {
			allReady = false
			break
		}
	}

	if allReady {
		r.Status = "COUNTDOWN"
		r.CountdownSecs = 3
		r.countdownGeneration++
		go r.startCountdown(r.countdownGeneration)
	}
	r.broadcastStateLocked()
}

func (r *Room) QueueInput(playerID string, dir Direction, boost bool) {
	r.mu.Lock()
	defer r.mu.Unlock()

	snake, ok := r.StateSnake(playerID)
	if !ok || r.Status != "PLAYING" {
		return
	}

	if dir != "" && dir != DirLeft && dir != DirRight && dir != DirUp && dir != DirDown {
		return
	}
	snake.Boosting = boost
	if dir != "" && len(snake.InputQueue) < 2 {
		lastDir := snake.Dir
		if len(snake.InputQueue) > 0 {
			lastDir = snake.InputQueue[len(snake.InputQueue)-1]
		}
		if !isOpposite(lastDir, dir) && lastDir != dir {
			snake.InputQueue = append(snake.InputQueue, dir)
		}
	}

	r.InputHistory = append(r.InputHistory, InputRecord{
		Tick:     r.Tick,
		PlayerID: playerID,
		Dir:      dir,
		Boost:    boost,
	})
}

func (r *Room) StateSnake(id string) (*Snake, bool) {
	s, ok := r.SnakesMap[id]
	return s, ok
}

func isOpposite(a, b Direction) bool {
	return (a == DirUp && b == DirDown) ||
		(a == DirDown && b == DirUp) ||
		(a == DirLeft && b == DirRight) ||
		(a == DirRight && b == DirLeft)
}

func (r *Room) startCountdown(generation int) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-r.stopCh:
			return
		case <-ticker.C:
			r.mu.Lock()
			if r.Status != "COUNTDOWN" || generation != r.countdownGeneration {
				r.mu.Unlock()
				return
			}
			r.CountdownSecs--
			start := r.CountdownSecs == 0
			if start {
				r.Status = "PLAYING"
			}
			r.broadcastStateLocked()
			r.mu.Unlock()
			if start {
				r.runLoop()
				return
			}
		}
	}
}

func (r *Room) runLoop() {
	ticker := time.NewTicker(TickRate)
	defer ticker.Stop()

	for {
		select {
		case <-r.stopCh:
			return
		case <-ticker.C:
			r.mu.Lock()
			if r.Status == "PLAYING" {
				r.stepLocked()
				r.broadcastStateLocked()
				if r.Status == "GAME_OVER" {
					r.mu.Unlock()
					if r.onGameOver != nil {
						r.onGameOver(r)
					}
					return
				}
			}
			r.mu.Unlock()
		}
	}
}

func (r *Room) stepLocked() {
	r.Tick++
	r.Events = []string{}

	ids := make([]string, 0, len(r.SnakesMap))
	for id := range r.SnakesMap {
		ids = append(ids, id)
	}
	sort.Strings(ids)

	// 1. Move snakes (or decrement stun timer)
	recovering := make(map[string]bool)
	for _, id := range ids {
		s := r.SnakesMap[id]
		if s.StunTicks > 0 {
			s.StunTicks--
			if s.StunTicks == 0 {
				recovering[id] = true
			}
			s.Boosting = false
			continue
		}

		if len(s.InputQueue) > 0 {
			s.Dir = s.InputQueue[0]
			s.InputQueue = s.InputQueue[1:]
		}

		steps := 1
		if s.Boosting && len(s.Body) > 3 {
			steps = 2
			s.boostTick++
			r.Events = append(r.Events, s.ID+"_BOOST")
		} else {
			s.Boosting = false
		}

		for step := 0; step < steps; step++ {
			head := s.Body[0]
			next := wrapPoint(nextPoint(head, s.Dir))
			s.Body = append([]Point{next}, s.Body...)

			if r.consumeFoodLocked(next) {
				s.Score += 10
				r.Events = append(r.Events, s.ID+"_EAT")
				if len(r.Food) < 6 {
					r.spawnFoodLocked()
				}
			} else {
				s.Body = s.Body[:len(s.Body)-1]
				if steps == 2 && step == 1 && s.boostTick%2 == 0 && len(s.Body) > 3 {
					dropped := s.Body[len(s.Body)-1]
					s.Body = s.Body[:len(s.Body)-1]
					if len(r.Food) < 12 && !slices.Contains(r.Food, dropped) {
						r.Food = append(r.Food, dropped)
					}
				}
			}
		}
	}

	// 2. Body collisions -> Stun + Score Penalty (No Death!)
	var hits []string
	for _, id := range ids {
		s := r.SnakesMap[id]
		if s.StunTicks > 0 || recovering[id] {
			continue
		}
		head := s.Body[0]
		hit := false

		// Self body collision
		for i := 1; i < len(s.Body); i++ {
			if head == s.Body[i] {
				hit = true
				break
			}
		}
		// Opponent collision (only against active non-stunned opponent)
		for _, otherID := range ids {
			if id == otherID {
				continue
			}
			other := r.SnakesMap[otherID]
			if other.StunTicks > 0 || recovering[otherID] {
				continue
			}
			for _, seg := range other.Body {
				if head == seg {
					hit = true
					break
				}
			}
		}

		if hit {
			hits = append(hits, id)
		}
	}
	for _, id := range hits {
		s := r.SnakesMap[id]
		s.StunTicks = StunDuration
		s.Boosting = false
		s.Score = max(0, s.Score-30)
		r.Events = append(r.Events, id+"_STUNNED")
	}

	foodCopy := make([]Point, len(r.Food))
	copy(foodCopy, r.Food)
	r.Frames = append(r.Frames, TickFrame{
		Tick:   r.Tick,
		Snakes: r.orderedSnakesLocked(),
		Food:   foodCopy,
		Events: r.Events,
	})

	// 3. End match at 60 seconds (600 ticks)
	if r.Tick >= MatchMaxTicks {
		r.Status = "GAME_OVER"
		r.ReplayID = fmt.Sprintf("rep_%s_%016x", r.ID, rand.Uint64())
		r.Reason = "TIME_UP"

		if len(ids) >= 2 {
			s1, s2 := r.SnakesMap[ids[0]], r.SnakesMap[ids[1]]
			if s1.Score > s2.Score {
				w := s1.ID
				r.WinnerID = &w
			} else if s2.Score > s1.Score {
				w := s2.ID
				r.WinnerID = &w
			}
		}
	}
}

func wrapPoint(p Point) Point {
	return Point{
		X: (p.X%GridSize + GridSize) % GridSize,
		Y: (p.Y%GridSize + GridSize) % GridSize,
	}
}

func nextPoint(p Point, d Direction) Point {
	switch d {
	case DirUp:
		return Point{X: p.X, Y: p.Y - 1}
	case DirDown:
		return Point{X: p.X, Y: p.Y + 1}
	case DirLeft:
		return Point{X: p.X - 1, Y: p.Y}
	case DirRight:
		return Point{X: p.X + 1, Y: p.Y}
	}
	return p
}

func (r *Room) consumeFoodLocked(p Point) bool {
	for i, f := range r.Food {
		if f == p {
			r.Food = append(r.Food[:i], r.Food[i+1:]...)
			return true
		}
	}
	return false
}

func (r *Room) spawnFoodLocked() {
	for tries := 0; tries < 50; tries++ {
		cand := Point{X: r.rng.Intn(GridSize), Y: r.rng.Intn(GridSize)}
		occupied := slices.Contains(r.Food, cand) || (cand.Y == 20 && (cand.X >= 6 && cand.X <= 8 || cand.X >= 31 && cand.X <= 33))
		for _, s := range r.SnakesMap {
			for _, seg := range s.Body {
				if seg == cand {
					occupied = true
					break
				}
			}
		}
		if !occupied {
			r.Food = append(r.Food, cand)
			return
		}
	}
}
