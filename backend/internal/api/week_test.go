package api

import (
	"testing"
	"time"
)

func TestBuildWeek(t *testing.T) {
	lima, err := time.LoadLocation("America/Lima")
	if err != nil {
		t.Fatal(err)
	}
	at := func(s string) time.Time {
		v, err := time.ParseInLocation("2006-01-02 15:04", s, lima)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	cases := []struct {
		name      string
		now       time.Time
		weekStart string
		first     string
		today     int // posición de hoy en la semana
	}{
		// 2026-12-20 es domingo y 2026-12-21, lunes.
		{"domingo con semana de lunes", at("2026-12-20 10:00"), "mon", "2026-12-14", 6},
		{"domingo con semana de domingo", at("2026-12-20 10:00"), "sun", "2026-12-20", 0},
		{"lunes con semana de lunes", at("2026-12-21 00:05"), "mon", "2026-12-21", 0},
		{"lunes con semana de domingo", at("2026-12-21 23:59"), "sun", "2026-12-20", 1},
		{"sábado con semana de lunes", at("2026-12-19 12:00"), "mon", "2026-12-14", 5},
		{"sábado con semana de domingo", at("2026-12-19 12:00"), "sun", "2026-12-13", 6},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			work := map[string]int64{c.first: 600, c.now.Format(time.DateOnly): 1200, "2026-12-01": 999}
			days, total := buildWeek(c.now, lima, c.weekStart, work)
			if len(days) != 7 || days[0].Date != c.first {
				t.Fatalf("semana %+v, quería empezar en %s", days, c.first)
			}
			for i, d := range days {
				if want, _ := time.ParseInLocation(time.DateOnly, c.first, lima); d.Date != want.AddDate(0, 0, i).Format(time.DateOnly) {
					t.Errorf("día %d = %s, fuera de orden", i, d.Date)
				}
				if d.Today != (i == c.today) || d.Future != (i > c.today) {
					t.Errorf("día %d (%s): today=%v future=%v", i, d.Date, d.Today, d.Future)
				}
			}
			want := int64(1200)
			if c.today != 0 {
				want += 600
			}
			if total != want {
				t.Errorf("total = %d, quería %d", total, want)
			}
		})
	}
}

func TestBuildWeekZonaHoraria(t *testing.T) {
	// Lunes 21 a las 03:00 UTC sigue siendo domingo 20 en Lima (UTC-5).
	lima, _ := time.LoadLocation("America/Lima")
	now := time.Date(2026, 12, 21, 3, 0, 0, 0, time.UTC)
	days, _ := buildWeek(now, lima, "mon", nil)
	if days[0].Date != "2026-12-14" || !days[6].Today {
		t.Fatalf("en Lima hoy es domingo 20: %+v", days)
	}
	days, _ = buildWeek(now, time.UTC, "mon", nil)
	if days[0].Date != "2026-12-21" || !days[0].Today {
		t.Fatalf("en UTC hoy es lunes 21: %+v", days)
	}
}
