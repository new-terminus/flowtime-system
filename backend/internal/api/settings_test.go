package api

import (
	"testing"

	"flowtime/backend/internal/store"
)

// Ajustes por defecto de una cuenta nueva (los DEFAULT de las migraciones).
func defaultSettings() store.Setting {
	return store.Setting{
		UserID: 7, Lang: "es", StartView: "home", WeekStart: "mon", ShowSeconds: true, ChainPhases: true,
		Timezone: "UTC", PomoWorkMin: 25, PomoRestMin: 5, PomoCycles: 4,
		NotifySound: true, SoundVolume: 60, NotifyPomo: true, NotifyFlow: true,
	}
}

func ptr[T any](v T) *T { return &v }

func TestApplySettingsNotificaciones(t *testing.T) {
	cur := defaultSettings()
	p, err := applySettings(cur, settingsPatch{
		NotifySystem: ptr(true), NotifySound: ptr(false), SoundVolume: ptr(int32(0)),
		NotifyPomo: ptr(false), NotifyFlow: ptr(false), BreakReminderMin: ptr(int32(50)),
	})
	if err != nil {
		t.Fatalf("error inesperado: %+v", err)
	}
	if !p.NotifySystem || p.NotifySound || p.SoundVolume != 0 || p.NotifyPomo || p.NotifyFlow || p.BreakReminderMin != 50 {
		t.Fatalf("no se aplicaron los cambios: %+v", p)
	}
	// El resto queda como estaba.
	if p.UserID != 7 || p.Lang != "es" || p.PomoWorkMin != 25 || !p.ShowSeconds || !p.ChainPhases {
		t.Fatalf("cambió algo que no se pidió: %+v", p)
	}
}

func TestApplySettingsParcial(t *testing.T) {
	cur := defaultSettings()
	cur.BreakReminderMin = 90
	cur.NotifySystem = true
	p, err := applySettings(cur, settingsPatch{Lang: ptr("en")})
	if err != nil {
		t.Fatal(err)
	}
	if p.Lang != "en" || p.BreakReminderMin != 90 || !p.NotifySystem || p.SoundVolume != 60 || !p.NotifySound {
		t.Fatalf("un cambio parcial tocó otros campos: %+v", p)
	}
}

func TestApplySettingsValidacion(t *testing.T) {
	cases := []struct {
		name string
		in   settingsPatch
		code string
	}{
		{"idioma", settingsPatch{Lang: ptr("pt")}, "invalid_lang"},
		{"pantalla", settingsPatch{StartView: ptr("set")}, "invalid_start_view"},
		{"semana", settingsPatch{WeekStart: ptr("tue")}, "invalid_week_start"},
		{"zona", settingsPatch{Timezone: ptr("Marte/Olympus")}, "invalid_timezone"},
		{"zona Local", settingsPatch{Timezone: ptr("Local")}, "invalid_timezone"},
		{"trabajo", settingsPatch{PomoWorkMin: ptr(int32(4))}, "pomo_work_range"},
		{"descanso", settingsPatch{PomoRestMin: ptr(int32(31))}, "pomo_rest_range"},
		{"ciclos", settingsPatch{PomoCycles: ptr(int32(0))}, "pomo_cycles_range"},
		{"volumen alto", settingsPatch{SoundVolume: ptr(int32(101))}, "sound_volume_range"},
		{"volumen negativo", settingsPatch{SoundVolume: ptr(int32(-1))}, "sound_volume_range"},
		{"recordatorio 30", settingsPatch{BreakReminderMin: ptr(int32(30))}, "invalid_break_reminder"},
		{"recordatorio negativo", settingsPatch{BreakReminderMin: ptr(int32(-25))}, "invalid_break_reminder"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := applySettings(defaultSettings(), c.in)
			if err == nil || err.code != c.code {
				t.Fatalf("quería %s, obtuve %+v", c.code, err)
			}
			if err.msg == "" {
				t.Fatal("falta el mensaje en español")
			}
		})
	}
	for _, m := range breakReminders {
		if _, err := applySettings(defaultSettings(), settingsPatch{BreakReminderMin: ptr(m)}); err != nil {
			t.Fatalf("recordatorio %d rechazado: %+v", m, err)
		}
	}
}
