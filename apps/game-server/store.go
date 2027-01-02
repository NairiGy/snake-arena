package main

import (
	"bytes"
	"compress/gzip"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sort"

	_ "modernc.org/sqlite"
)

const replayLimit = 100

type Summary struct {
	ReplayID        string   `json:"replayId"`
	WinnerID        *string  `json:"winnerId"`
	Reason          string   `json:"reason"`
	TotalTicks      int      `json:"totalTicks"`
	CreatedAt       string   `json:"createdAt"`
	Snakes          []*Snake `json:"snakes"`
	AnalyticsStatus string   `json:"analyticsStatus"`
}

type Replay struct {
	Summary
	Frames       []TickFrame     `json:"frames"`
	InputHistory []InputRecord   `json:"inputHistory"`
	Analytics    json.RawMessage `json:"analytics,omitempty"`
}

type Store struct{ db *sql.DB }

func NewStore(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0755); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", filepath.Join(dir, "arena.sqlite"))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	st := &Store{db}
	_, err = db.Exec(`
 CREATE TABLE IF NOT EXISTS replays(id TEXT PRIMARY KEY, summary BLOB NOT NULL, payload BLOB NOT NULL, status TEXT NOT NULL, analytics BLOB);
 CREATE TABLE IF NOT EXISTS scores(name TEXT, bot INTEGER, wins INTEGER, points INTEGER, PRIMARY KEY(name,bot));
 CREATE TABLE IF NOT EXISTS imports(file TEXT PRIMARY KEY);
 UPDATE replays SET status='failed' WHERE status='pending';`)
	if err == nil {
		err = st.importLegacy(filepath.Join(dir, "store.json"))
	}
	if err != nil {
		db.Close()
		return nil, err
	}
	return st, nil
}

// Preserve old totals independently from replay retention. Leave the source untouched.
func (st *Store) importLegacy(path string) error {
	var done int
	if err := st.db.QueryRow("SELECT count(*) FROM imports").Scan(&done); err != nil || done != 0 {
		return err
	}
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var old struct {
		Replays     map[string]Replay
		Leaderboard map[string]LeaderboardEntry
	}
	if err = json.Unmarshal(raw, &old); err != nil {
		return err
	}
	matches := make([]Replay, 0, len(old.Replays))
	for _, r := range old.Replays {
		matches = append(matches, r)
	}
	sort.Slice(matches, func(i, j int) bool { return matches[i].CreatedAt < matches[j].CreatedAt })
	tx, err := st.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, r := range matches[max(0, len(matches)-replayLimit):] {
		r.AnalyticsStatus = "failed"
		if len(r.Analytics) > 0 {
			r.AnalyticsStatus = "ready"
		}
		if _, err = insertReplay(tx, r); err != nil {
			return err
		}
	}
	for _, e := range old.Leaderboard {
		if _, err = tx.Exec("INSERT OR REPLACE INTO scores VALUES(?,?,?,?)", e.Name, e.IsBot, e.Wins, e.Points); err != nil {
			return err
		}
	}
	if _, err = tx.Exec("INSERT INTO imports VALUES('store.json')"); err != nil {
		return err
	}
	return tx.Commit()
}

func compressReplay(r Replay) ([]byte, error) {
	var buf bytes.Buffer
	writer, err := gzip.NewWriterLevel(&buf, gzip.BestSpeed)
	if err != nil {
		return nil, err
	}
	if err = json.NewEncoder(writer).Encode(r); err != nil {
		return nil, err
	}
	if err = writer.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func insertReplay(tx *sql.Tx, r Replay) (bool, error) {
	summary, err := json.Marshal(r.Summary)
	if err != nil {
		return false, err
	}
	analytics := r.Analytics
	r.Analytics = nil
	payload, err := compressReplay(r)
	if err != nil {
		return false, err
	}
	res, err := tx.Exec("INSERT INTO replays VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING", r.ReplayID, summary, payload, r.AnalyticsStatus, []byte(analytics))
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}

func (st *Store) SaveMatch(r Replay) error {
	tx, err := st.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	inserted, err := insertReplay(tx, r)
	if err != nil || !inserted {
		return err
	}
	for _, s := range r.Snakes {
		win := r.WinnerID != nil && *r.WinnerID == s.ID
		_, err = tx.Exec(`INSERT INTO scores VALUES(?,?,?,?) ON CONFLICT(name,bot)
 DO UPDATE SET wins=wins+excluded.wins,points=points+excluded.points`, s.Name, s.IsBot, win, s.Score)
		if err != nil {
			return err
		}
	}
	if _, err = tx.Exec("DELETE FROM replays WHERE rowid IN (SELECT rowid FROM replays ORDER BY rowid DESC LIMIT -1 OFFSET ?)", replayLimit); err != nil {
		return err
	}
	return tx.Commit()
}

func (st *Store) setAnalytics(id, status string, data []byte) error {
	_, err := st.db.Exec("UPDATE replays SET status=?, analytics=? WHERE id=?", status, data, id)
	return err
}

func (st *Store) replay(id string) (Replay, error) {
	var r Replay
	var data, analytics []byte
	var status string
	err := st.db.QueryRow("SELECT payload,status,analytics FROM replays WHERE id=?", id).Scan(&data, &status, &analytics)
	if err != nil {
		return r, err
	}
	rd, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return r, err
	}
	defer rd.Close()
	raw, err := io.ReadAll(rd)
	if err != nil {
		return r, err
	}
	if err = json.Unmarshal(raw, &r); err != nil {
		return r, err
	}
	r.AnalyticsStatus = status
	r.Analytics = analytics
	return r, nil
}

func (st *Store) summaries() ([]Summary, error) {
	rows, err := st.db.Query("SELECT summary,status FROM replays ORDER BY rowid DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []Summary{}
	for rows.Next() {
		var raw []byte
		var s Summary
		var status string
		if err = rows.Scan(&raw, &status); err != nil {
			return nil, err
		}
		if err = json.Unmarshal(raw, &s); err != nil {
			return nil, err
		}
		s.AnalyticsStatus = status
		list = append(list, s)
	}
	return list, rows.Err()
}

func (st *Store) scores() ([]LeaderboardEntry, error) {
	rows, err := st.db.Query("SELECT name,bot,wins,points FROM scores ORDER BY wins DESC,points DESC,name LIMIT 100")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []LeaderboardEntry{}
	for rows.Next() {
		var e LeaderboardEntry
		if err = rows.Scan(&e.Name, &e.IsBot, &e.Wins, &e.Points); err != nil {
			return nil, err
		}
		list = append(list, e)
	}
	return list, rows.Err()
}
