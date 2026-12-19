package api

import (
	"net/http"
	"time"

	"flowtime/backend/internal/store"
)

type settingsJSON struct {
	Lang             string `json:"lang"`
	StartView        string `json:"start_view"`
	WeekStart        string `json:"week_start"`
	H12              bool   `json:"h12"`
	ShowSeconds      bool   `json:"show_seconds"`
	ChainPhases      bool   `json:"chain_phases"`
	Timezone         string `json:"timezone"`
	PomoWorkMin      int32  `json:"pomo_work_min"`
	PomoRestMin      int32  `json:"pomo_rest_min"`
	PomoCycles       int32  `json:"pomo_cycles"`
	NotifySystem     bool   `json:"notify_system"`
	NotifySound      bool   `json:"notify_sound"`
	SoundVolume      int32  `json:"sound_volume"`
	NotifyPomo       bool   `json:"notify_pomo"`
	NotifyFlow       bool   `json:"notify_flow"`
	BreakReminderMin int32  `json:"break_reminder_min"`
}

func toSettings(s store.Setting) settingsJSON {
	return settingsJSON{
		Lang: s.Lang, StartView: s.StartView, WeekStart: s.WeekStart, H12: s.H12,
		ShowSeconds: s.ShowSeconds, ChainPhases: s.ChainPhases, Timezone: s.Timezone,
		PomoWorkMin: s.PomoWorkMin, PomoRestMin: s.PomoRestMin, PomoCycles: s.PomoCycles,
		NotifySystem: s.NotifySystem, NotifySound: s.NotifySound, SoundVolume: s.SoundVolume,
		NotifyPomo: s.NotifyPomo, NotifyFlow: s.NotifyFlow, BreakReminderMin: s.BreakReminderMin,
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

func oneOf[T comparable](v T, opts ...T) bool {
	for _, o := range opts {
		if v == o {
			return true
		}
	}
	return false
}

// settingsPatch es el cuerpo de PATCH /settings: todos los campos son opcionales.
type settingsPatch struct {
	Lang             *string `json:"lang"`
	StartView        *string `json:"start_view"`
	WeekStart        *string `json:"week_start"`
	H12              *bool   `json:"h12"`
	ShowSeconds      *bool   `json:"show_seconds"`
	ChainPhases      *bool   `json:"chain_phases"`
	Timezone         *string `json:"timezone"`
	PomoWorkMin      *int32  `json:"pomo_work_min"`
	PomoRestMin      *int32  `json:"pomo_rest_min"`
	PomoCycles       *int32  `json:"pomo_cycles"`
	NotifySystem     *bool   `json:"notify_system"`
	NotifySound      *bool   `json:"notify_sound"`
	SoundVolume      *int32  `json:"sound_volume"`
	NotifyPomo       *bool   `json:"notify_pomo"`
	NotifyFlow       *bool   `json:"notify_flow"`
	BreakReminderMin *int32  `json:"break_reminder_min"`
}

// BreakReminders son los minutos permitidos para el recordatorio de pausa (0 = desactivado).
var breakReminders = []int32{0, 25, 50, 90}

// applySettings valida un cambio parcial sobre los ajustes actuales y devuelve los parámetros
// de la actualización. Las mismas reglas están en la base como CHECK.
func applySettings(cur store.Setting, in settingsPatch) (store.UpdateSettingsParams, *fieldErr) {
	p := store.UpdateSettingsParams{
		UserID: cur.UserID, Lang: cur.Lang, StartView: cur.StartView, WeekStart: cur.WeekStart, H12: cur.H12,
		ShowSeconds: cur.ShowSeconds, ChainPhases: cur.ChainPhases, Timezone: cur.Timezone,
		PomoWorkMin: cur.PomoWorkMin, PomoRestMin: cur.PomoRestMin, PomoCycles: cur.PomoCycles,
		NotifySystem: cur.NotifySystem, NotifySound: cur.NotifySound, SoundVolume: cur.SoundVolume,
		NotifyPomo: cur.NotifyPomo, NotifyFlow: cur.NotifyFlow, BreakReminderMin: cur.BreakReminderMin,
	}
	choices := []struct {
		v    *string
		dst  *string
		opts []string
		code string
		msg  string
	}{
		{in.Lang, &p.Lang, []string{"es", "en"}, "invalid_lang", "Idioma no válido"},
		{in.StartView, &p.StartView, []string{"home", "flow", "pomo"}, "invalid_start_view", "Pantalla al abrir no válida"},
		{in.WeekStart, &p.WeekStart, []string{"mon", "sun"}, "invalid_week_start", "Inicio de semana no válido"},
	}
	for _, c := range choices {
		if c.v == nil {
			continue
		}
		if !oneOf(*c.v, c.opts...) {
			return p, &fieldErr{c.code, c.msg}
		}
		*c.dst = *c.v
	}
	if in.Timezone != nil {
		if !validTimezone(*in.Timezone) {
			return p, &fieldErr{"invalid_timezone", "Zona horaria no válida"}
		}
		p.Timezone = *in.Timezone
	}
	ranges := []struct {
		v        *int32
		dst      *int32
		min, max int32
		code     string
		msg      string
	}{
		{in.PomoWorkMin, &p.PomoWorkMin, 5, 120, "pomo_work_range", "El trabajo de Pomodoro debe estar entre 5 y 120 min"},
		{in.PomoRestMin, &p.PomoRestMin, 1, 30, "pomo_rest_range", "El descanso de Pomodoro debe estar entre 1 y 30 min"},
		{in.PomoCycles, &p.PomoCycles, 1, 8, "pomo_cycles_range", "Los ciclos deben estar entre 1 y 8"},
		{in.SoundVolume, &p.SoundVolume, 0, 100, "sound_volume_range", "El volumen debe estar entre 0 y 100"},
	}
	for _, rg := range ranges {
		if rg.v == nil {
			continue
		}
		if *rg.v < rg.min || *rg.v > rg.max {
			return p, &fieldErr{rg.code, rg.msg}
		}
		*rg.dst = *rg.v
	}
	if in.BreakReminderMin != nil {
		if !oneOf(*in.BreakReminderMin, breakReminders...) {
			return p, &fieldErr{"invalid_break_reminder", "El recordatorio de pausa debe ser 0, 25, 50 o 90 min"}
		}
		p.BreakReminderMin = *in.BreakReminderMin
	}
	flags := []struct {
		v   *bool
		dst *bool
	}{
		{in.H12, &p.H12}, {in.ShowSeconds, &p.ShowSeconds}, {in.ChainPhases, &p.ChainPhases},
		{in.NotifySystem, &p.NotifySystem}, {in.NotifySound, &p.NotifySound},
		{in.NotifyPomo, &p.NotifyPomo}, {in.NotifyFlow, &p.NotifyFlow},
	}
	for _, f := range flags {
		if f.v != nil {
			*f.dst = *f.v
		}
	}
	return p, nil
}

func (s *Server) patchSettings(w http.ResponseWriter, r *http.Request, u store.User) {
	var in settingsPatch
	if !readJSON(w, r, &in) {
		return
	}
	cur, err := s.q.GetSettings(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	p, ferr := applySettings(cur, in)
	if ferr != nil {
		badRequest(w, ferr)
		return
	}
	st, err := s.q.UpdateSettings(r.Context(), p)
	if err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, toSettings(st))
}
