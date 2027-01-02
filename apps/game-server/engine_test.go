package main

import (
	"testing"
)

func TestInputQueuePrevents180Turn(t *testing.T) {
	r := NewRoom("test_180", nil)
	r.AddPlayer("p1", "Alice", false)
	r.AddPlayer("p2", "Bob", false)
	r.Status = "PLAYING"

	// p1 starts moving DirRight at (8,20). Queue UP then LEFT inside one tick -> valid 90-deg chain.
	r.QueueInput("p1", DirUp, false)
	r.QueueInput("p1", DirLeft, false)

	r.stepLocked() // applies DirUp -> head moves to (8,19)
	if r.SnakesMap["p1"].Dir != DirUp {
		t.Fatalf("expected DirUp on tick 1, got %s", r.SnakesMap["p1"].Dir)
	}

	r.stepLocked() // applies DirLeft -> head moves to (7,19)
	if r.SnakesMap["p1"].Dir != DirLeft || !r.SnakesMap["p1"].Alive {
		t.Fatalf("expected p1 alive moving DirLeft, got dir=%s alive=%v", r.SnakesMap["p1"].Dir, r.SnakesMap["p1"].Alive)
	}

	// Direct opposite input (DirRight while moving DirLeft) must be ignored
	r.QueueInput("p1", DirRight, false)
	if len(r.SnakesMap["p1"].InputQueue) != 0 {
		t.Fatalf("expected direct 180-degree input to be rejected")
	}
}

func TestBoostSpeedAndTailShedding(t *testing.T) {
	r := NewRoom("test_boost", nil)
	r.AddPlayer("p1", "Alice", false)
	r.AddPlayer("p2", "Bob", false)
	r.Status = "PLAYING"
	r.Food = nil // clear food for deterministic length math

	// Give p1 length 6 so it can shed tail segments on boost
	r.SnakesMap["p1"].Body = []Point{
		{10, 10}, {9, 10}, {8, 10}, {7, 10}, {6, 10}, {5, 10},
	}
	r.SnakesMap["p1"].Dir = DirRight

	// Tick 1 with boost: moves 2 cells (10 -> 12)
	r.QueueInput("p1", DirRight, true)
	r.stepLocked()
	if r.SnakesMap["p1"].Body[0].X != 12 {
		t.Fatalf("expected head X=12 after 2-step boost, got %d", r.SnakesMap["p1"].Body[0].X)
	}

	// Tick 2 with boost (boostTick == 2): moves 2 cells (12 -> 14) and sheds 1 tail segment as food
	r.stepLocked()
	if len(r.SnakesMap["p1"].Body) != 5 {
		t.Fatalf("expected body length reduced to 5 after tail shed, got %d", len(r.SnakesMap["p1"].Body))
	}
	if len(r.Food) != 1 {
		t.Fatalf("expected 1 dropped food item on grid, got %d", len(r.Food))
	}
}

func TestWallWrapAround(t *testing.T) {
	r := NewRoom("test_wrap", nil)
	r.AddPlayer("p1", "Alice", false)
	r.Status = "PLAYING"
	r.Food = nil

	snake := r.SnakesMap["p1"]
	snake.Body = []Point{{10, 0}, {10, 1}, {10, 2}}
	snake.Dir = DirUp

	r.stepLocked()
	if snake.Body[0] != (Point{10, GridSize - 1}) || !snake.Alive || snake.StunTicks != 0 {
		t.Fatalf("expected a safe wrap to the bottom edge, got %+v", snake)
	}
}

func TestBodyCollisionStunsWithoutEndingMatch(t *testing.T) {
	r := NewRoom("test_stun", nil)
	r.AddPlayer("p1", "Alice", false)
	r.AddPlayer("p2", "Bob", false)
	r.Status = "PLAYING"
	r.Food = nil

	snake := r.SnakesMap["p1"]
	snake.Body = []Point{{10, 10}, {9, 10}, {8, 10}}
	snake.Score = 45
	opponent := r.SnakesMap["p2"]
	opponent.Body = []Point{{11, 10}, {11, 11}, {11, 12}}
	opponent.Dir = DirUp

	r.stepLocked()
	if !snake.Alive || snake.Score != 15 || snake.StunTicks != StunDuration || r.Status != "PLAYING" {
		t.Fatalf("expected an active match and a single 30-point stun penalty, got %+v", snake)
	}
	head := snake.Body[0]
	for range StunDuration - 1 {
		r.stepLocked()
		if snake.Body[0] != head || snake.Score != 15 {
			t.Fatalf("stunned snake moved or lost points again: %+v", snake)
		}
	}

	// Remain overlapped on the last frozen tick. Collision checks resume when the snake moves.
	opponent.Body = []Point{{11, 10}, {11, 11}, {11, 12}}
	r.stepLocked()
	if snake.Body[0] != head || snake.StunTicks != 0 || snake.Score != 15 {
		t.Fatalf("expected stun to clear without another penalty, got %+v", snake)
	}
	r.stepLocked()
	if snake.Body[0] != (Point{12, 10}) {
		t.Fatalf("expected the snake to move after recovery, got %v", snake.Body[0])
	}
}

func TestReadyCheckWaitsForBothPlayers(t *testing.T) {
	r := NewRoom("test_ready", nil)
	defer r.stop()
	r.AddPlayer("p1", "Alice", false)
	r.AddPlayer("p2", "Bob", false)
	r.SetReady("p1")
	if r.Status != "READY_CHECK" || r.Tick != 0 {
		t.Fatalf("one READY must leave the match at tick zero, got %s tick %d", r.Status, r.Tick)
	}
	r.SetReady("p2")
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.Status != "COUNTDOWN" || r.CountdownSecs != 3 {
		t.Fatalf("expected COUNTDOWN after both players were ready, got %s", r.Status)
	}
}

func TestTimeUpSelectsHighestScore(t *testing.T) {
	r := NewRoom("test_timer", nil)
	r.AddPlayer("p1", "Alice", false)
	r.AddPlayer("p2", "Bob", false)
	r.Food = nil
	r.Status = "PLAYING"
	r.Tick = MatchMaxTicks - 1
	r.SnakesMap["p2"].Score = 30

	r.stepLocked()
	if r.Tick != 600 || r.Status != "GAME_OVER" || r.Reason != "TIME_UP" || r.WinnerID == nil || *r.WinnerID != "p2" {
		t.Fatalf("expected Bob to win at tick 600, got status=%s reason=%s winner=%v", r.Status, r.Reason, r.WinnerID)
	}
}

func TestFoodDensity(t *testing.T) {
	r := NewRoom("food", nil)
	r.AddPlayer("a", "A", false)
	r.Status = "PLAYING"
	r.Food = []Point{{9, 20}, {10, 20}, {11, 20}, {12, 20}, {13, 20}, {14, 20}, {15, 20}}
	r.stepLocked()
	if len(r.Food) != 6 {
		t.Fatalf("surplus replenished: %d", len(r.Food))
	}
	r.stepLocked()
	if len(r.Food) != 6 {
		t.Fatal("base supply lost")
	}
	r.Food = nil
	for i := range 12 {
		r.Food = append(r.Food, Point{i, 0})
	}
	r.SnakesMap["a"].boostTick = 1
	r.QueueInput("a", DirRight, true)
	r.stepLocked()
	if len(r.Food) != 12 {
		t.Fatal("tail exceeded cap")
	}
}
