package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"
)

func (s *Server) handleGameOver(r *Room) {
	r.mu.Lock()
	rep := Replay{
		Summary: Summary{ReplayID: r.ReplayID, WinnerID: r.WinnerID, Reason: r.Reason, TotalTicks: r.Tick,
			Snakes: r.orderedSnakesLocked(), CreatedAt: time.Now().UTC().Format(time.RFC3339Nano), AnalyticsStatus: "pending"},
		Frames: r.Frames, InputHistory: r.InputHistory,
	}
	r.mu.Unlock()
	if err := s.store.SaveMatch(rep); err != nil {
		slog.Error("save replay", "room", r.ID, "error", err)
		r.mu.Lock()
		r.ReplayID = ""
		r.mu.Unlock()
		r.broadcastGameOver(nil)
		return
	}
	r.broadcastGameOver(nil)
	go s.analyze(rep)
}

func (s *Server) analyze(rep Replay) {
	data, err := s.fetchAnalytics(rep)
	status := "ready"
	if err != nil {
		slog.Warn("analytics unavailable", "replay", rep.ReplayID, "error", err)
		status = "failed"
		data = nil
	}
	if err = s.store.setAnalytics(rep.ReplayID, status, data); err != nil {
		slog.Error("save analytics", "replay", rep.ReplayID, "error", err)
	}
}

func (s *Server) fetchAnalytics(rep Replay) ([]byte, error) {
	body, err := json.Marshal(rep)
	if err != nil {
		return nil, err
	}
	client := http.Client{Timeout: 5 * time.Second}
	resp, err := client.Post(s.aiURL+"/analyze-match", "application/json", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("analytics status %d", resp.StatusCode)
	}
	var raw json.RawMessage
	if err = json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		return nil, err
	}
	var analytics struct{ Heatmap [][]float64 }
	if json.Unmarshal(raw, &analytics) != nil || len(analytics.Heatmap) != GridSize {
		return nil, fmt.Errorf("invalid heatmap")
	}
	for _, row := range analytics.Heatmap {
		if len(row) != GridSize {
			return nil, fmt.Errorf("invalid heatmap row")
		}
	}
	return raw, nil
}
