package api

import (
	"net/http"
	"time"

	"flowtime/backend/internal/store"
)

type settingsJSON struct {
	Lang        string `json:"lang"`
	StartView   string `json:"start_view"`
	WeekStart   string `json:"week_start"`
	H12         bool   `json:"h12"`
	ShowSeconds bool   `json:"show_seconds"`
	ChainPhases bool   `json:"chain_phases"`
	Timezone    string `json:"timezone"`
	PomoWorkMin int32  `json:"pomo_work_min"`
	PomoRestMin int32  `json:"pomo_rest_min"`
	PomoCycles  int32  `json:"pomo_cycles"`
}

func toSettings(s store.Setting) settingsJSON {
	return settingsJSON{
		Lang: s.Lang, StartView: s.StartView, WeekStart: s.WeekStart, H12: s.H12,
		ShowSeconds: s.ShowSeconds, ChainPhases: s.ChainPhases, Timezone: s.Timezone,
		PomoWorkMin: s.PomoWorkMin, PomoRestMin: s.PomoRestMin, PomoCycles: s.PomoCycles,
	}
}

func validTimezone(tz string) bool {
	if tz == "" || tz == "Local" {
		return false
	}
	_, err := time.LoadLocation(tz)
	return err == nil
}

func (s *Server) getSettings(w http.ResponseWriter, r *http.Request, u store.User) {
	st, err := s.q.GetSettings(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toSettings(st))
}

func oneOf(v string, opts ...string) bool {
	for _, o := range opts {
		if v == o {
			return true
		}
	}
	return false
}

func (s *Server) patchSettings(w http.ResponseWriter, r *http.Request, u store.User) {
	var in struct {
		Lang        *string `json:"lang"`
		StartView   *string `json:"start_view"`
		WeekStart   *string `json:"week_start"`
		H12         *bool   `json:"h12"`
		ShowSeconds *bool   `json:"show_seconds"`
		ChainPhases *bool   `json:"chain_phases"`
		Timezone    *string `json:"timezone"`
		PomoWorkMin *int32  `json:"pomo_work_min"`
		PomoRestMin *int32  `json:"pomo_rest_min"`
		PomoCycles  *int32  `json:"pomo_cycles"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	cur, err := s.q.GetSettings(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	p := store.UpdateSettingsParams{
		UserID: u.ID, Lang: cur.Lang, StartView: cur.StartView, WeekStart: cur.WeekStart, H12: cur.H12,
		ShowSeconds: cur.ShowSeconds, ChainPhases: cur.ChainPhases, Timezone: cur.Timezone,
		PomoWorkMin: cur.PomoWorkMin, PomoRestMin: cur.PomoRestMin, PomoCycles: cur.PomoCycles,
	}
	bad := func(msg string) { writeError(w, http.StatusBadRequest, msg) }
	if in.Lang != nil {
		if !oneOf(*in.Lang, "es", "en", "pt", "ca") {
			bad("Idioma no válido")
			return
		}
		p.Lang = *in.Lang
	}
	if in.StartView != nil {
		if !oneOf(*in.StartView, "home", "flow", "pomo") {
			bad("Pantalla al abrir no válida")
			return
		}
		p.StartView = *in.StartView
	}
	if in.WeekStart != nil {
		if !oneOf(*in.WeekStart, "mon", "sun") {
			bad("Inicio de semana no válido")
			return
		}
		p.WeekStart = *in.WeekStart
	}
	if in.Timezone != nil {
		if !validTimezone(*in.Timezone) {
			bad("Zona horaria no válida")
			return
		}
		p.Timezone = *in.Timezone
	}
	if in.H12 != nil {
		p.H12 = *in.H12
	}
	if in.ShowSeconds != nil {
		p.ShowSeconds = *in.ShowSeconds
	}
	if in.ChainPhases != nil {
		p.ChainPhases = *in.ChainPhases
	}
	ranges := []struct {
		v        *int32
		dst      *int32
		min, max int32
		msg      string
	}{
		{in.PomoWorkMin, &p.PomoWorkMin, 5, 120, "El trabajo de Pomodoro debe estar entre 5 y 120 min"},
		{in.PomoRestMin, &p.PomoRestMin, 1, 30, "El descanso de Pomodoro debe estar entre 1 y 30 min"},
		{in.PomoCycles, &p.PomoCycles, 1, 8, "Los ciclos deben estar entre 1 y 8"},
	}
	for _, rg := range ranges {
		if rg.v == nil {
			continue
		}
		if *rg.v < rg.min || *rg.v > rg.max {
			bad(rg.msg)
			return
		}
		*rg.dst = *rg.v
	}
	st, err := s.q.UpdateSettings(r.Context(), p)
	if err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toSettings(st))
}
