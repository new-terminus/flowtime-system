package api

import "time"

// weekStartDate devuelve la fecha (a medianoche, en loc) del primer día de la semana que
// contiene a now, según el inicio de semana del usuario ("mon" o "sun").
func weekStartDate(now time.Time, loc *time.Location, weekStart string) time.Time {
	local := now.In(loc)
	today := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, loc)
	first := time.Monday
	if weekStart == "sun" {
		first = time.Sunday
	}
	back := (int(today.Weekday()) - int(first) + 7) % 7
	return today.AddDate(0, 0, -back)
}

// weekDay es un día de la semana actual en la respuesta de GET /sessions/week.
type weekDay struct {
	Date        string `json:"date"`
	WorkSeconds int64  `json:"work_seconds"`
	Future      bool   `json:"future"`
	Today       bool   `json:"today"`
}

// buildWeek arma los 7 días de la semana actual en orden, con el trabajo de cada uno (work,
// por fecha "2006-01-02") y marcando hoy y los días que aún no han llegado.
func buildWeek(now time.Time, loc *time.Location, weekStart string, work map[string]int64) ([]weekDay, int64) {
	start := weekStartDate(now, loc, weekStart)
	today := now.In(loc).Format(time.DateOnly)
	days := make([]weekDay, 7)
	var total int64
	for i := range days {
		d := start.AddDate(0, 0, i).Format(time.DateOnly)
		days[i] = weekDay{Date: d, WorkSeconds: work[d], Future: d > today, Today: d == today}
		total += work[d]
	}
	return days, total
}
