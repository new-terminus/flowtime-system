package api

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"time"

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
			writeError(w, http.StatusBadRequest, "limit no válido")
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

// weekSessions devuelve el trabajo por día de los últimos 7 días en la zona del usuario.
func (s *Server) weekSessions(w http.ResponseWriter, r *http.Request, u store.User) {
	st, err := s.q.GetSettings(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	rows, err := s.q.WeekWork(r.Context(), store.WeekWorkParams{UserID: u.ID, Tz: st.Timezone})
	if err != nil {
		serverError(w, r, err)
		return
	}
	type day struct {
		Date        string `json:"date"`
		WorkSeconds int64  `json:"work_seconds"`
	}
	days := make([]day, len(rows))
	var total int64
	for i, row := range rows {
		days[i] = day{Date: row.Day.Time.Format("2006-01-02"), WorkSeconds: row.WorkSeconds}
		total += row.WorkSeconds
	}
	writeJSON(w, http.StatusOK, map[string]any{"timezone": st.Timezone, "days": days, "total_seconds": total})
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
	bad := func(msg string) { writeError(w, http.StatusBadRequest, msg) }
	switch {
	case in.Mode != "flowtime" && in.Mode != "pomodoro":
		bad("mode debe ser flowtime o pomodoro")
	case in.StartedAt.IsZero() || in.EndedAt.IsZero():
		bad("Faltan started_at o ended_at")
	case in.EndedAt.Before(in.StartedAt):
		bad("ended_at no puede ser anterior a started_at")
	case in.EndedAt.After(time.Now().Add(5 * time.Minute)):
		bad("La sesión no puede terminar en el futuro")
	case in.WorkSeconds < 0 || in.RestSeconds < 0 || in.CyclesCompleted < 0:
		bad("Los valores no pueden ser negativos")
	case in.WorkSeconds == 0:
		bad("La sesión no tiene tiempo de trabajo")
	case float64(in.WorkSeconds+in.RestSeconds) > in.EndedAt.Sub(in.StartedAt).Seconds()+60:
		bad("El tiempo registrado supera la duración de la sesión")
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

var modeName = map[string]string{"flowtime": "Flowtime", "pomodoro": "Pomodoro"}

// exportSessions descarga el historial completo en CSV (inicio y fin en la zona del usuario).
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
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="flowtime-historial.csv"`)
	w.Header().Set("Cache-Control", "no-store")
	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"modo", "inicio", "fin", "trabajo_min", "descanso_min", "ciclos"})
	for _, row := range rows {
		_ = cw.Write([]string{
			modeName[row.Mode],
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
