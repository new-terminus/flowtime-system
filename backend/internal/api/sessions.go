package api

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"flowtime/backend/internal/store"
)

type sessionJSON struct {
	ID              int64     `json:"id"`
	Mode            string    `json:"mode"`
	StartedAt       time.Time `json:"started_at"`
	EndedAt         time.Time `json:"ended_at"`
	WorkSeconds     int32     `json:"work_seconds"`
	RestSeconds     int32     `json:"rest_seconds"`
	CyclesCompleted int32     `json:"cycles_completed"`
}

func toSession(s store.Session) sessionJSON {
	return sessionJSON{
		ID: s.ID, Mode: s.Mode, StartedAt: s.StartedAt.Time, EndedAt: s.EndedAt.Time,
		WorkSeconds: s.WorkSeconds, RestSeconds: s.RestSeconds, CyclesCompleted: s.CyclesCompleted,
	}
}

// listSessions devuelve las últimas sesiones y el total para "Ver todo (n)".
func (s *Server) listSessions(w http.ResponseWriter, r *http.Request, u store.User) {
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			writeError(w, http.StatusBadRequest, "invalid_limit", "limit no válido")
			return
		}
		limit = min(n, 500)
	}
	rows, err := s.q.ListSessions(r.Context(), store.ListSessionsParams{UserID: u.ID, Limit: int32(limit)})
	if err != nil {
		serverError(w, r, err)
		return
	}
	total, err := s.q.CountSessions(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	items := make([]sessionJSON, len(rows))
	for i, row := range rows {
		items[i] = toSession(row)
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "total": total})
}

// weekSessions devuelve el trabajo por día de la semana actual (según week_start) en la
// zona horaria del usuario: siempre 7 días en orden, con hoy y los días futuros marcados.
func (s *Server) weekSessions(w http.ResponseWriter, r *http.Request, u store.User) {
	st, err := s.q.GetSettings(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	loc, err := time.LoadLocation(st.Timezone)
	if err != nil {
		loc = time.UTC
	}
	now := time.Now()
	start := weekStartDate(now, loc, st.WeekStart)
	end := start.AddDate(0, 0, 6)
	date := func(t time.Time) pgtype.Date {
		return pgtype.Date{Time: time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC), Valid: true}
	}
	rows, err := s.q.WorkByDay(r.Context(), store.WorkByDayParams{
		Tz: loc.String(), UserID: u.ID, FromDay: date(start), ToDay: date(end),
	})
	if err != nil {
		serverError(w, r, err)
		return
	}
	work := make(map[string]int64, len(rows))
	for _, row := range rows {
		work[row.Day.Time.Format(time.DateOnly)] = row.WorkSeconds
	}
	days, total := buildWeek(now, loc, st.WeekStart, work)
	writeJSON(w, http.StatusOK, map[string]any{
		"timezone": loc.String(), "week_start": st.WeekStart, "days": days, "total_seconds": total,
	})
}

func (s *Server) createSession(w http.ResponseWriter, r *http.Request, u store.User) {
	var in struct {
		Mode            string    `json:"mode"`
		StartedAt       time.Time `json:"started_at"`
		EndedAt         time.Time `json:"ended_at"`
		WorkSeconds     int32     `json:"work_seconds"`
		RestSeconds     int32     `json:"rest_seconds"`
		CyclesCompleted int32     `json:"cycles_completed"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	bad := func(code, msg string) { writeError(w, http.StatusBadRequest, code, msg) }
	switch {
	case in.Mode != "flowtime" && in.Mode != "pomodoro":
		bad("invalid_mode", "mode debe ser flowtime o pomodoro")
	case in.StartedAt.IsZero() || in.EndedAt.IsZero():
		bad("missing_times", "Faltan started_at o ended_at")
	case in.EndedAt.Before(in.StartedAt):
		bad("end_before_start", "ended_at no puede ser anterior a started_at")
	case in.EndedAt.After(time.Now().Add(5 * time.Minute)):
		bad("end_in_future", "La sesión no puede terminar en el futuro")
	case in.WorkSeconds < 0 || in.RestSeconds < 0 || in.CyclesCompleted < 0:
		bad("negative_values", "Los valores no pueden ser negativos")
	case in.WorkSeconds == 0:
		bad("no_work", "La sesión no tiene tiempo de trabajo")
	case float64(in.WorkSeconds+in.RestSeconds) > in.EndedAt.Sub(in.StartedAt).Seconds()+60:
		bad("time_exceeds_duration", "El tiempo registrado supera la duración de la sesión")
	default:
		row, err := s.q.CreateSession(r.Context(), store.CreateSessionParams{
			UserID: u.ID, Mode: in.Mode, StartedAt: ts(in.StartedAt), EndedAt: ts(in.EndedAt),
			WorkSeconds: in.WorkSeconds, RestSeconds: in.RestSeconds, CyclesCompleted: in.CyclesCompleted,
		})
		if err != nil {
			serverError(w, r, err)
			return
		}
		writeJSON(w, http.StatusCreated, toSession(row))
	}
}

// Cabeceras, nombres de modo y nombre de archivo del CSV en cada idioma de la interfaz.
var csvText = map[string]struct {
	header   []string
	modes    map[string]string
	filename string
}{
	"es": {
		header:   []string{"modo", "inicio", "fin", "trabajo_min", "descanso_min", "ciclos"},
		modes:    map[string]string{"flowtime": "Flowtime", "pomodoro": "Pomodoro"},
		filename: "flowtime-historial.csv",
	},
	"en": {
		header:   []string{"mode", "start", "end", "work_min", "rest_min", "cycles"},
		modes:    map[string]string{"flowtime": "Flowtime", "pomodoro": "Pomodoro"},
		filename: "flowtime-history.csv",
	},
}

// exportSessions descarga el historial completo en CSV (inicio y fin en la zona del usuario).
// El idioma es el de ?lang= (es o en) o, si no se indica, el guardado en los ajustes.
func (s *Server) exportSessions(w http.ResponseWriter, r *http.Request, u store.User) {
	st, err := s.q.GetSettings(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	loc, err := time.LoadLocation(st.Timezone)
	if err != nil {
		loc = time.UTC
	}
	rows, err := s.q.ListAllSessions(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	lang := r.URL.Query().Get("lang")
	if lang == "" {
		lang = st.Lang
	}
	txt, ok := csvText[lang]
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_lang", "Idioma no válido")
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+txt.filename+`"`)
	w.Header().Set("Cache-Control", "no-store")
	cw := csv.NewWriter(w)
	_ = cw.Write(txt.header)
	for _, row := range rows {
		_ = cw.Write([]string{
			txt.modes[row.Mode],
			row.StartedAt.Time.In(loc).Format(time.RFC3339),
			row.EndedAt.Time.In(loc).Format(time.RFC3339),
			fmt.Sprintf("%.0f", float64(row.WorkSeconds)/60),
			fmt.Sprintf("%.0f", float64(row.RestSeconds)/60),
			strconv.Itoa(int(row.CyclesCompleted)),
		})
	}
	cw.Flush()
}

func (s *Server) deleteSessions(w http.ResponseWriter, r *http.Request, u store.User) {
	n, err := s.q.DeleteSessions(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]int64{"deleted": n})
}
