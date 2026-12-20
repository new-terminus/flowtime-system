package api

import (
	"net/http"

	"flowtime/backend/internal/store"
)

type presetJSON struct {
	ID      int64 `json:"id"`
	WorkMin int32 `json:"work_min"`
	RestMin int32 `json:"rest_min"`
	Cycles  int32 `json:"cycles"`
}

func (s *Server) listPresets(w http.ResponseWriter, r *http.Request, u store.User) {
	rows, err := s.q.ListPresets(r.Context(), u.ID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	out := make([]presetJSON, len(rows))
	for i, row := range rows {
		out[i] = presetJSON{ID: row.ID, WorkMin: row.WorkMin, RestMin: row.RestMin, Cycles: row.Cycles}
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) savePreset(w http.ResponseWriter, r *http.Request, u store.User) {
	var in struct {
		WorkMin int32 `json:"work_min"`
		RestMin int32 `json:"rest_min"`
		Cycles  int32 `json:"cycles"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	// Los intervalos guardados y los ajustes activos comparten los mismos límites.
	_, invalid := applySettings(store.Setting{}, settingsPatch{
		PomoWorkMin: &in.WorkMin, PomoRestMin: &in.RestMin, PomoCycles: &in.Cycles,
	})
	if invalid != nil {
		badRequest(w, invalid)
		return
	}
	err := s.q.SavePreset(r.Context(), store.SavePresetParams{
		UserID: u.ID, WorkMin: in.WorkMin, RestMin: in.RestMin, Cycles: in.Cycles,
	})
	if err != nil {
		serverError(w, r, err)
		return
	}
	s.listPresets(w, r, u)
}

func (s *Server) deletePreset(w http.ResponseWriter, r *http.Request, u store.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	if err := s.q.DeletePreset(r.Context(), store.DeletePresetParams{UserID: u.ID, ID: id}); err != nil {
		serverError(w, r, err)
		return
	}
	s.listPresets(w, r, u)
}
