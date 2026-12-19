package api

import (
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5"

	"flowtime/backend/internal/store"
)

type pairJSON struct {
	ID         int64 `json:"id"`
	WorkMin    int32 `json:"work_min"`
	RestMin    int32 `json:"rest_min"`
	Position   int32 `json:"position"`
	IsSelected bool  `json:"is_selected"`
}

func toPair(p store.FlowPair) pairJSON {
	return pairJSON{ID: p.ID, WorkMin: p.WorkMin, RestMin: p.RestMin, Position: p.Position, IsSelected: p.IsSelected}
}

func toPairs(ps []store.FlowPair) []pairJSON {
	out := make([]pairJSON, len(ps))
	for i, p := range ps {
		out[i] = toPair(p)
	}
	return out
}

func validMinutes(v int32) bool { return v >= 1 && v <= 600 }

var errNotFound = errors.New("no encontrado")

// pairsResponse devuelve la lista completa tras cada cambio para que el cliente no tenga
// que deducir qué par quedó seleccionado.
func (s *Server) pairsResponse(w http.ResponseWriter, r *http.Request, status int, userID int64) {
	ps, err := s.q.ListPairs(r.Context(), userID)
	if err != nil {
		serverError(w, r, err)
		return
	}
	writeJSON(w, status, toPairs(ps))
}

func (s *Server) listPairs(w http.ResponseWriter, r *http.Request, u store.User) {
	s.pairsResponse(w, r, http.StatusOK, u.ID)
}

func (s *Server) createPair(w http.ResponseWriter, r *http.Request, u store.User) {
	var in struct {
		WorkMin int32 `json:"work_min"`
		RestMin int32 `json:"rest_min"`
		Select  *bool `json:"select"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	if !validMinutes(in.WorkMin) || !validMinutes(in.RestMin) {
		writeError(w, http.StatusBadRequest, "invalid_minutes", "Los minutos deben estar entre 1 y 600")
		return
	}
	sel := in.Select == nil || *in.Select // por defecto el par nuevo queda seleccionado, como en la maqueta
	err := pgx.BeginFunc(r.Context(), s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		pos, err := q.NextPairPosition(r.Context(), u.ID)
		if err != nil {
			return err
		}
		if sel {
			if err := q.ClearSelectedPair(r.Context(), u.ID); err != nil {
				return err
			}
		}
		_, err = q.CreatePair(r.Context(), store.CreatePairParams{
			UserID: u.ID, WorkMin: in.WorkMin, RestMin: in.RestMin, Position: pos, IsSelected: sel,
		})
		return err
	})
	if err != nil {
		serverError(w, r, err)
		return
	}
	s.pairsResponse(w, r, http.StatusCreated, u.ID)
}

func (s *Server) patchPair(w http.ResponseWriter, r *http.Request, u store.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	var in struct {
		WorkMin    *int32 `json:"work_min"`
		RestMin    *int32 `json:"rest_min"`
		Position   *int32 `json:"position"`
		IsSelected *bool  `json:"is_selected"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	if (in.WorkMin != nil && !validMinutes(*in.WorkMin)) || (in.RestMin != nil && !validMinutes(*in.RestMin)) {
		writeError(w, http.StatusBadRequest, "invalid_minutes", "Los minutos deben estar entre 1 y 600")
		return
	}
	if in.IsSelected != nil && !*in.IsSelected {
		writeError(w, http.StatusBadRequest, "pair_select_other", "Para cambiar de par, selecciona otro")
		return
	}
	err := pgx.BeginFunc(r.Context(), s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		p, err := q.GetPair(r.Context(), store.GetPairParams{ID: id, UserID: u.ID})
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		params := store.UpdatePairParams{ID: id, UserID: u.ID, WorkMin: p.WorkMin, RestMin: p.RestMin, Position: p.Position, IsSelected: p.IsSelected}
		if in.WorkMin != nil {
			params.WorkMin = *in.WorkMin
		}
		if in.RestMin != nil {
			params.RestMin = *in.RestMin
		}
		if in.Position != nil {
			params.Position = *in.Position
		}
		if in.IsSelected != nil && !p.IsSelected {
			if err := q.ClearSelectedPair(r.Context(), u.ID); err != nil {
				return err
			}
			params.IsSelected = true
		}
		_, err = q.UpdatePair(r.Context(), params)
		return err
	})
	if errors.Is(err, errNotFound) {
		writeError(w, http.StatusNotFound, "pair_not_found", "Par no encontrado")
		return
	}
	if err != nil {
		serverError(w, r, err)
		return
	}
	s.pairsResponse(w, r, http.StatusOK, u.ID)
}

var errLastPair = errors.New("último par")

func (s *Server) deletePair(w http.ResponseWriter, r *http.Request, u store.User) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	err := pgx.BeginFunc(r.Context(), s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		// Bloquea los pares del usuario para que dos borrados simultáneos no dejen la lista vacía.
		if _, err := tx.Exec(r.Context(), "SELECT 1 FROM flow_pairs WHERE user_id = $1 FOR UPDATE", u.ID); err != nil {
			return err
		}
		ps, err := q.ListPairs(r.Context(), u.ID)
		if err != nil {
			return err
		}
		idx := -1
		for i, p := range ps {
			if p.ID == id {
				idx = i
			}
		}
		if idx < 0 {
			return errNotFound
		}
		if len(ps) <= 1 {
			return errLastPair
		}
		if err := q.DeletePair(r.Context(), store.DeletePairParams{ID: id, UserID: u.ID}); err != nil {
			return err
		}
		if ps[idx].IsSelected {
			// Igual que la maqueta: se selecciona el par anterior (o el primero).
			next := idx - 1
			if next < 0 {
				next = 1
			}
			return q.SelectPair(r.Context(), store.SelectPairParams{ID: ps[next].ID, UserID: u.ID})
		}
		return nil
	})
	switch {
	case errors.Is(err, errNotFound):
		writeError(w, http.StatusNotFound, "pair_not_found", "Par no encontrado")
	case errors.Is(err, errLastPair):
		writeError(w, http.StatusConflict, "last_pair", "No se puede borrar el último par")
	case err != nil:
		serverError(w, r, err)
	default:
		s.pairsResponse(w, r, http.StatusOK, u.ID)
	}
}
